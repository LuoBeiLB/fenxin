---
type: 参考
title: 请求管线 — bootstrap、全局守卫链、鉴权缓存与异常封套
description: 一次 REST 请求在 NestJS 侧的完整路径：main.ts 的 bootstrap 装配、ThrottlerGuard → JwtAuthGuard → RolesGuard 的全局守卫链、AuthCacheService 的 30s 缓存与「写操作 → 主动失效」对照表，以及 TransformInterceptor / HttpExceptionFilter 的成功与异常封套（响应里的 code 永远是 HTTP 状态码）。
tags: [request-pipeline, bootstrap, guards, auth-cache, cache-invalidation, response-envelope, error-codes]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-05T16:47:42.423Z
sources:
  - id: openwiki-source-2af3421ebc474ea55fea8a3b
    resource: repo://openapi.yaml
  - id: openwiki-source-cf53749fe0782cec4dd67049
    resource: repo://src/app.controller.ts
  - id: openwiki-source-8f7fe5967c33ec70065500a4
    resource: repo://src/app.module.ts
  - id: openwiki-source-37acd8738c6661ad8c100703
    resource: repo://src/common/cache/auth-cache.module.ts
  - id: openwiki-source-cae0868f8b7258675a4a2ca7
    resource: repo://src/common/cache/auth-cache.service.ts
  - id: openwiki-source-f3475ecc5bdf9c454f8ccb08
    resource: repo://src/common/decorators/response-message.decorator.ts
  - id: openwiki-source-ff9c6c05ccf26c7f5f7a899c
    resource: repo://src/common/filters/http-exception.filter.ts
  - id: openwiki-source-8702013a1a0b1ec8366508d7
    resource: repo://src/common/guards/jwt-auth.guard.ts
  - id: openwiki-source-0128696b763875bbf5a4ccaf
    resource: repo://src/common/guards/roles.guard.ts
  - id: openwiki-source-1827e2697423fae2bbb94779
    resource: repo://src/common/interceptors/transform.interceptor.ts
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
  - id: openwiki-source-98738a4e7763b1293cd34998
    resource: repo://src/modules/account/account.controller.ts
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-dca8032cff00afa199d061e5
    resource: repo://src/modules/admin/admin-presence.controller.ts
  - id: openwiki-source-3eede7090e4c6ad942b87c41
    resource: repo://src/modules/app-version/app-version.controller.ts
  - id: openwiki-source-acd473c84f08cfc0d3ad8e46
    resource: repo://src/modules/auth/auth.controller.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-3a6323d22114c3bcad743034
    resource: repo://src/modules/auth/token.service.ts
  - id: openwiki-source-e00680ea691cefc47e6be250
    resource: repo://src/modules/call/call.constants.ts
  - id: openwiki-source-e4cde3030979011109e061e9
    resource: repo://src/modules/call/call.controller.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-7885c0f92afb58f2ba92d465
    resource: repo://src/modules/call/dto/index.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-32cb9e035201ed7213720657
    resource: repo://src/modules/keys/keys.controller.ts
  - id: openwiki-source-7cd0ae86db11d0b3c3dd8376
    resource: repo://src/modules/message/destroy.service.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-dc3b97dc9d36b6b3b9863ecf
    resource: repo://src/modules/upload/upload.controller.ts
  - id: openwiki-source-6f310ef2539c2805ae18251e
    resource: repo://test/common/auth-cache-invalidation.spec.ts
  - id: openwiki-source-0a7181a80a3ffff900e8ddb2
    resource: repo://test/common/auth-cache.service.spec.ts
  - id: openwiki-source-3d357010f158beb07eea7255
    resource: repo://test/common/http-exception.filter.spec.ts
  - id: openwiki-source-79fa126687a9be03b713dc12
    resource: repo://test/common/roles.guard.spec.ts
  - id: openwiki-source-2eda573db77c1564b26b8bc8
    resource: repo://test/common/transform.interceptor.spec.ts
  - id: openwiki-source-9cf9d00fd090429c1467fac9
    resource: repo://test/jest.setup.ts
  - id: openwiki-source-6f406b7369f6be0a972a45ea
    resource: repo://test/modules/auth/session-policy.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-05T16:47:42.423Z" }
---

# 请求管线 — bootstrap、全局守卫链、鉴权缓存与异常封套

服务端所有 HTTP 接口共享同一套横切层，注册点在 [`AppModule`](../../src/app.module.ts)，启动期装配在 [`main.ts`](../../src/main.ts)。控制器里几乎看不到鉴权、限流、响应包装的代码——它们全部由全局管道 / 守卫 / 拦截器 / 过滤器承担。因此**改动这一层会同时改变全部接口的行为**（包括 V7.0 新增的通话信令 `/calls/*`），是仓库里影响面最大的代码之一。

WebSocket 侧不走这条管线（网关自己握手鉴权、自己推事件），差异见 [实时事件网关](./realtime-events.md)；HTTP 与 WS 之间共享的唯一契约是响应/事件里的状态语义，见 [WebSocket 客户端](../integrations/websocket-clients.md)。`/calls` 的对端数据（`call:incoming` / `accepted` / `ice` / `ended`）同样只经 WS 下发，HTTP 侧只做上行信令。

## 装配：从 bootstrap 到全局提供者

`bootstrap()` 按以下顺序装配：

| 步骤 | 代码位置 | 作用 |
| --- | --- | --- |
| 1 | `app.setGlobalPrefix('api/v1')` | 所有路由前缀 `/api/v1`（`/health` → `/api/v1/health`）。守卫里的强制改密白名单正则、socket.io 的 `path` 都硬编码了这个前缀 |
| 2 | `app.useGlobalPipes(new ValidationPipe(...))` | `whitelist: true`（丢弃 DTO 之外的字段）、`transform: true` + `enableImplicitConversion: true`（按 DTO 类型隐式转换） |
| 3 | `app.enableCors({ origin, credentials: true })` | 来源白名单取自 `CORS_ORIGINS` 逗号列表；含 `*` 时用 `origin: true` 反射请求方 Origin（不能回字面 `*`，浏览器在带凭证模式下会拒绝）；列表为空则禁止跨域浏览器调用 |
| 4 | `SWAGGER_ENABLED=true` 时挂载 `/api-docs` | 优先加载仓库根目录手工维护的 `openapi.yaml`，文件缺失时回退装饰器自动生成 |
| 5 | `app.listen(PORT || 9091)` | 端口默认 9091 |

启动前还会 `mkdir -p` 上传目录，并在 `DB_SYNC=true` 时打印显眼告警（同步会删掉迁移建的索引与生成列）。日志由 `LoggerModule`（pino）接管，`genReqId` 优先复用上游 `X-Request-Id` / `X-Correlation-Id`。

守卫、拦截器、过滤器不是在 `main.ts` 里 `useGlobalXxx` 注册的，而是通过 `providers` 里的 `APP_GUARD` / `APP_INTERCEPTOR` / `APP_FILTER` 令牌注册为**依赖注入的全局提供者**——这样它们才能注入 `Reflector`、`DataSource`、`AuthCacheService` 等依赖，并按数组顺序串联：

```ts
// src/app.module.ts：全局守卫顺序：限流 → JWT 认证（含账号状态/设备吊销校验）→ 角色
{ provide: APP_GUARD, useClass: ThrottlerGuard },
{ provide: APP_GUARD, useClass: JwtAuthGuard },
{ provide: APP_GUARD, useClass: RolesGuard },
{ provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
{ provide: APP_FILTER, useClass: HttpExceptionFilter },
```

请求处理顺序（NestJS 语义）：

```
CORS → ThrottlerGuard → JwtAuthGuard → RolesGuard → ValidationPipe(参数绑定)
     → 控制器 handler → TransformInterceptor → 响应
异常发生在任一环节 → HttpExceptionFilter（@Catch() 全捕获）
```

即：**限流先于鉴权**（未登录的暴力请求也会被限流拦下），**鉴权先于 DTO 校验**（非法 token 不会拿到参数校验细节）。

## 全局守卫链

```mermaid
flowchart TD
    REQ["REST 请求 /api/v1/*"] --> THR{"ThrottlerGuard：本 IP 未超 300 次/分?"}
    THR -- "超限" --> E429["429 限流"]
    THR -- "放行" --> PUB{"@Public 命中?"}
    PUB -- "是" --> HDL["进入 handler"]
    PUB -- "否" --> BEARER{"Authorization Bearer 存在且验签通过?"}
    BEARER -- "否" --> E401A["401 缺少头或 token 无效"]
    BEARER -- "是" --> HIT{"AuthCache 命中 userId:deviceId?"}
    HIT -- "命中（TTL 内）" --> CACHED["用缓存的 user 与 device 判权，0 次 SQL，不校验 devices 行是否还在"]
    HIT -- "未命中" --> DBQ["查 users 判 status 与 deleted_at，查 devices 判 id 与 user_id"]
    DBQ -- "账号不可用" --> E401B["401 账号已被停用或不存在"]
    DBQ -- "设备行不存在" --> E401C["401 设备已下线，请重新登录"]
    DBQ -- "通过" --> WRITE["set 写回缓存，TTL 默认 30s"]
    WRITE --> FORCE{"force_change_pwd 为真?"}
    CACHED --> FORCE
    FORCE -- "是且路径在白名单六条内" --> ROLEG{"RolesGuard：无 @Roles 或 role 命中?"}
    FORCE -- "是且不在白名单" --> E403A["403 FORCE_CHANGE_PASSWORD"]
    ROLEG -- "通过" --> HDL
    ROLEG -- "role 不匹配" --> E403B["403 Admin access required"]
    HDL --> INT["TransformInterceptor 包成 code 0 封套"]
    INT --> RESP["200 或 201 响应"]
    HDL -- "抛异常" --> FIL["HttpExceptionFilter"]
    E429 --> FIL
    E401A --> FIL
    E401B --> FIL
    E401C --> FIL
    E403A --> FIL
    E403B --> FIL
    FIL --> ERESP["响应 code 等于 HTTP 状态码"]
```

图注：守卫链与鉴权缓存的命中/未命中分支。注意 `CACHED` 这条支线是**唯一跳过 `devices` 行存在性检查**的路径——它决定了「删设备行 = 令牌立即失效」只在删行同时清掉缓存条目时才成立。

### 1. ThrottlerGuard — 全局限流

`ThrottlerModule.forRoot([{ ttl: 60000, limit: 300 }])`：每 IP 每 60 秒 300 次请求。超限由 `ThrottlerGuard` 抛 429，经错误封套返回 `{ code: 429, message: ... }`。

敏感接口用方法级 `@Throttle({ default: { limit, ttl } })` 单独收紧（方法级覆盖全局默认，`ttl` 全部是 60000）。仓库里所有覆盖点：

| 接口 | 限额 | 目的 |
| --- | --- | --- |
| `POST /api/v1/auth/login` | 5 / 60s | 防手机号遍历与密码爆破（与数据库侧 `login_fail_count ≥ 5` 锁定 15 分钟互为补充） |
| `POST /api/v1/auth/refresh-token` | 30 / 60s | 刷新频率上限 |
| `POST /api/v1/auth/devices/:deviceId/heartbeat` | 60 / 60s | 客户端每 45~60s 一次，留一倍余量 |
| `POST /api/v1/keys/device` | 5 / 60s | 设备公钥写入低频，防脚本反复覆盖 |
| `GET /api/v1/keys/device/me` | 30 / 60s | 本设备公钥自检 |
| `GET /api/v1/keys/device/:conversationId` | 60 / 60s | 取私密会话对端公钥 |
| `POST /api/v1/upload` | 30 / 60s | 单 IP 每分钟 30 个文件 |
| App 版本检查 / 发版 | 30 / 60s、5 / 60s | 公开读宽松、发版收紧 |
| `POST /api/v1/calls` | 10 / 60s | 发起通话：一次呼叫推一条 `call:incoming`，收紧防呼叫轰炸 |
| `POST /api/v1/calls/:id/accept`、`/reject`、`/hangup` | 30 / 60s（各一条） | 状态机操作，正常只有一两次点击 |
| `POST /api/v1/calls/:id/ice` | 200 / 60s | trickle ICE 天然高频（每批几百字节），是仓库里最宽松的覆盖 |
| `GET /api/v1/calls/turn-credentials` | 6 / 60s | 一通电话通常只取一次 ICE 配置，凭据本身 1 小时有效 |
| `GET /api/v1/calls/:id` | 120 / 60s | 重连 / 多标签对齐，容忍短时轮询 |

注意限流按 IP 计：单机 k6 压测很容易先撞全局 300/min（[`loadtest/README.md`](../../loadtest/README.md) 的「限流边界速查」记录了这些阈值）。仓库里**没有**使用 `@SkipThrottle`，也没有配置 `ThrottlerStorage` 外置存储——多实例部署时每个实例独立计数。

### 2. JwtAuthGuard — 认证 + 账号/设备状态 + 强制改密门

[`JwtAuthGuard`](../../src/common/guards/jwt-auth.guard.ts) 是整条管线里逻辑最重的部分，一次 `canActivate` 依次做五件事：

1. **公开路由短路**：`reflector.getAllAndOverride(IS_PUBLIC_KEY, [handler, class])`，命中则直接放行（`@Public()` 只标在 `/health`、`/auth/login`、`/auth/refresh-token`、App 版本检查这四处）。
2. **取 token 并验签**：必须 `Authorization: Bearer <token>`，缺失抛 401 `Missing or invalid authorization header`；`TokenService.verifyAccessToken()`（`JWT_SECRET`，TTL 由 `ACCESS_TOKEN_TTL` 控制，默认 7200s）失败抛 401 `Invalid or expired token`。refresh token 用独立密钥 `JWT_REFRESH_SECRET` 且带 `type: 'refresh'`，不能被当作 access token 使用。
3. **查账号与设备**：优先命中 `AuthCacheService`（键 `${userId}:${deviceId}`）；未命中才查库。账号必须存在、`status === 'active'`、`deleted_at` 为空，否则 401 `账号已被停用或不存在`；设备行必须同时匹配 `id = payload.deviceId` 且 `user_id = payload.userId`，否则 401 `设备已下线，请重新登录`。**命中缓存时这两条校验都不再执行**（缓存里存的就是当时的判定快照）。
4. **强制改密门**：命中缓存的 `user.force_change_pwd === true` 时，只有 `FORCE_CHANGE_PWD_WHITELIST` 里的 `(method, path)` 组合能通过；其余一律抛 `ForbiddenException({ code: 'FORCE_CHANGE_PASSWORD', ... })`。
5. **挂载上下文**：写 `req.user = payload`（`AuthPayload` 含 `userId / phone / role / deviceId`，供 `RolesGuard` 与 `@CurrentUser()` 使用），并把完整 `user` / `device` 挂到 `req.authUser` / `req.authDevice`。

守卫本身**不写任何缓存失效**——它只读缓存、miss 时回填。失效是写路径（`AuthService` / `AccountService`）的责任，见下文[「写操作 → 缓存失效」](#写操作--缓存失效对照表)。

**身份唯一的来源是这些 JWT claim**。DTO 里不携带 `userId` / `deviceId`（`whitelist: true` 也会把它们剥掉），控制器一律用 `@CurrentUser() user: AuthPayload` 取身份；需要设备维度鉴权时用 `user.deviceId`。

`FORCE_CHANGE_PWD_WHITELIST` 是正则数组，**只有六条**：

| 方法 | 路径 | 理由 |
| --- | --- | --- |
| `POST` | `/api/v1/auth/change-password` | 改密本身 |
| `GET` / `PUT` | `/api/v1/auth/profile` | 前端需要展示姓名/部门提示 |
| `GET` | `/api/v1/auth/devices` | 让用户能看到并处理其它设备 |
| `POST` | `/api/v1/auth/devices/[^/]+/offline` | 下线设备 |
| `GET` | `/api/v1/?` | 根路径放行 |

不在表内的业务接口（包括 `POST /auth/logout`、`POST /auth/devices/:id/heartbeat`、以及全部 `/calls/*`）在改密前都会 403。新增"改密前也要能用"的接口时必须同步扩这张表，否则前端会卡在改密页。正则里写死了 `/api/v1` 前缀——若调整 `setGlobalPrefix`，这里会静默失配（所有路由都不再白名单）。

`force_change_pwd` 的默认值为 `true`（实体 `@Column({ default: true })`）：新建账号与重置密码都置 `true`，改密成功才翻回 `false`。这意味着**新开通账号在改密前几乎不能调任何业务接口**，是设计意图而非缺陷。

### 3. RolesGuard — 角色门

[`RolesGuard`](../../src/common/guards/roles.guard.ts) 读 `ROLES_KEY` 元数据（`@Roles('admin')`）：无注解或空数组视为不限制；否则要求 `req.user.role` 在列表中，不满足抛 `ForbiddenException('Admin access required')`。它**信任 `req.user`**——这依赖 `JwtAuthGuard` 先跑（`APP_GUARD` 数组顺序保证），所以角色判断使用的是 token 里的 `role`，而不是缓存/数据库里的最新角色：管理员被降级后，旧 access token 在 2h TTL 内仍带 `admin`。

`@Roles()` 可以放在类上（`AccountController` 整个类是 `@Roles('admin')`），也可以放在方法上（群组管理、反馈回复、审计、统计、公告、版本管理等部分路由）。`CallController` 没有 `@Roles()`，登录用户（含 admin）走同一条路径。

## 控制器约定：以通话信令（`/calls`）为例

[`CallController`](../../src/modules/call/call.controller.ts) 是这条管线最新的消费方，同时把三个容易踩坑的约定集中演示了一遍。

### 身份只从 JWT 来，从不从 body 来

每个 handler 的第一个参数都是 `@CurrentUser() user: AuthPayload`，并把 `user.userId` / `user.deviceId` 显式传给 service（`create(user.userId, user.deviceId, dto)`、`ice(id, user.userId, user.deviceId, dto.payload)`），因此**主叫/接听方是哪台设备由 token 决定，伪造不了**。请求体里唯一与设备有关的字段是 `CreateCallDto.to_device_id`，语义是"**指定被叫**设备"，服务端会校验它是否属于对端用户、或在私密会话里是否是另一台绑定设备，不合法就报 `CALL_DEVICE_INVALID` / `CALL_PEER_OFFLINE`。

DTO 里既没有 `device_id` 也没有 `user_id` 字段，`whitelist: true` 会把客户端硬塞的同名字段直接丢弃——所以"在 body 里传别人的 deviceId 从而替别人接听"这条路在参数绑定阶段就被堵死了。新增通话类接口时必须延续这个模式。

### DTO 层尺寸上限：ValidationPipe 的实际用法

`payload`（SDP / ICE）是客户端用 `call_key` 加密后的 base64，服务端**不解析**，只做格式与长度校验：

```ts
export const CALL_PAYLOAD_MAX_BYTES = 64 * 1024; // SDP 3~8KB，加密+base64 后 64KB 足够
export const CALL_ICE_MAX_BYTES = 8 * 1024;      // 单次 trickle 批次只有几百字节

const PAYLOAD_MAX_CHARS = Math.ceil((CALL_PAYLOAD_MAX_BYTES * 4) / 3) + 64;
const ICE_MAX_CHARS = Math.ceil((CALL_ICE_MAX_BYTES * 4) / 3) + 64;
```

[`call/dto/index.ts`](../../src/modules/call/dto/index.ts) 用 `@MaxLength(PAYLOAD_MAX_CHARS | ICE_MAX_CHARS)` + `@MinLength(1)` 施加限制，`eph_pub` / `fp_mac` 用 `@Matches(CALL_PUBKEY_RE / CALL_FP_MAC_RE)`（43/44 字符 base64）。要点：

- 常量名义上是**字节**上限，实际执行的是 **base64 字符**上限（`bytes × 4/3 + 64` 余量），因此真实字节数略宽松，属于防内存滥用的粗粒度闸门，不是精确配额。
- 校验失败由全局 `ValidationPipe` 抛 `BadRequestException`，`message` 是字符串数组（如 `payload 过大`、`eph_pub 必须是 32 字节 X25519 公钥的 base64（43/44 字符）`），再经 `HttpExceptionFilter` 用 `'; '` 拼接成 `400` 响应——这就是"参数校验错误长什么样"的标准范例。
- 分档限额与限流是两套独立闸门：`ice` 每次 ≤8KB 但允许 200 次/分钟，`create` 每次 ≤64KB 但只允许 10 次/分钟。

### 路由顺序：`GET /calls/turn-credentials` 必须声明在 `GET /calls/:id` 之前

Nest/Express 按**声明顺序**匹配同一前缀下的路由。`turnCredentials()`（返回 ICE 服务器与 TURN 临时凭据）在文件里被放在最前面（紧跟 `hangup` 之后、`get` 之前），并在注释里写明了这条约束。若把它挪到 `GET :id` 之后，请求会被 `:id` 吞掉、拿 `"turn-credentials"` 当通话 ID 去查库，最终变成 404 `CALL_NOT_FOUND`（而不是凭据下发）——一个典型的"顺序改错、接口静默失效"缺陷，任何新增 `/calls/<字面量子路径>` 的路由都必须保持在 `:id` 之前。

`POST /calls` 与 `POST /calls/:id/{accept,reject,ice,hangup}` 之间不存在这种冲突（没有 `POST /calls/:id` 这种兜底路由），但新增 `POST /calls/:id` 之类路由时要重新检查顺序。

### 成功状态码：显式 `@HttpCode(200)`，但 `POST /calls` 是例外

`accept` / `reject` / `ice` / `hangup` 上都标了 `@HttpCode(200)`，因此它们的 HTTP 状态是 200 而不是 Nest 对 POST 的默认 201。**`POST /calls`（发起通话）没有 `@HttpCode`**，实际返回 201，而 `openapi.yaml` 的 `/calls` 只声明了 `'200'`——客户端不应把"发起成功"硬编码成 `status === 200`，用封套里的 `code === 0` 判断更稳。

## 鉴权缓存与 30s 窗口

[`AuthCacheService`](../../src/common/cache/auth-cache.service.ts) 由 `@Global()` 的 `AuthCacheModule` 提供，因此 `AuthService` / `AccountService` 等无需 import 即可注入同一份单例 Map。目的很直接：把每个已认证请求的 2 次 SQL（`users` + `devices`）降到 0 次。

设计上的关键约束：

- **只缓存判权最小集**：`user`（`id / phone / role / status / force_change_pwd / deleted_at`）与 `device`（`id / user_id`）。`display_name`、`avatar_url`、`department` 等字段**不进缓存**，`GET /auth/profile` 等接口自己查完整实体——避免缓存膨胀，也避免"缓存里的昵称是旧值"。
- **键带 device 维度**：`${userId}:${deviceId}`，踢一台设备不影响同账号其它在线设备。
- **TTL 默认 30000ms**，由 `AUTH_CACHE_TTL_MS` 控制；设为 `0` 即整体关闭（`isEnabled()` 为假，`get` 恒返回 `null`、`set` 不写），启动日志会打印 `AuthCache disabled`。压测对比用的就是这个开关：关缓存后业务读接口 p(95) 会从 <200ms 涨到 300-500ms。
- **in-memory、进程内**：不依赖 Redis。多实例部署时每个实例有独立缓存，失效钩子只清本进程；替 Redis 的接口已被注释预留（`get` / `set` / `invalidate` 三方法语义兼容）。
- `invalidate(userId?, deviceId?)` 三种粒度：双参数清单条、单 `userId` 清该用户全部设备、无参全清（返回清除条目数）。`onModuleDestroy` 清空 Map。

### 30s 窗口与「删设备行 = 令牌立即失效」的真相

缓存未命中后的判定依据是数据库，命中后 30 秒内不再回落数据库。所以「删掉 `devices` 行，该设备 token 立即失效」这句话有一个隐藏前提：**下一次请求必须未命中缓存**。命中缓存的请求直接用缓存里的 `device` 对象通过校验、连 SQL 都不发，因此：

- 删行**同时**调 `invalidate(userId, deviceId)`（`removeDevice` 的写法）→ 下一请求必然 miss → 查库发现设备行没了 → 401，淘汰延迟≈0。
- 只删行、不失效（或失效漏了）→ 该设备最长还能用旧 token 继续请求一个 TTL（默认 30s）。

同理，停用账号 / 软删账号 / 重置密码 / 改密改变的都是**缓存里存着的判权字段**（`status`、`deleted_at`、`force_change_pwd`），不主动清就一定留窗口。据此得出本层的硬规矩：**任何改变 `users` 判权字段或删除 `devices` 行的写路径，都必须在写库之后紧跟一次 `invalidate`**。守卫不会替你兜底，缓存也不会自己知道数据库变了。

### 写操作 → 缓存失效对照表

| 写操作 | 代码位置 | 失效粒度 | 为什么必须失效（不清会怎样） |
| --- | --- | --- | --- |
| 用户自己改密 `AuthService.changePassword` | [`auth.service.ts`](../../src/modules/auth/auth.service.ts) `L192-L211` | `invalidate(userId)` | `force_change_pwd` 由 `true` 翻成 `false`，但缓存里仍是 `true`；不清会让刚改密的用户在所有设备上继续被 403 拦住 |
| 自助下线设备 `removeDevice`（`POST /auth/devices/:deviceId/offline`） | 同上 `L300-L336` | `invalidate(userId, deviceId)` | 设备行已删，该设备凭旧缓存仍能通过；单参数会误清同账号其它在线设备，所以必须带 `deviceId` |
| 退出登录 `logout` | 同上 `L338-L357` | 间接 `invalidate(userId, deviceId)` | 先 `closeSecretChatsBoundTo(deviceId, 'logout')`，再**复用 `removeDevice`**，因此失效粒度与下线完全一致 |
| 单点登录踢人 `applySessionPolicy`（`SESSION_POLICY=single`） | 同上 `L421-L440` | 对被删的每台设备 `invalidate(userId, d.id)` | 循环里逐台 `delete({ id: d.id })`，就逐台失效；一次 `invalidate(userId)` 也行但会连带清掉新设备刚写入的条目 |
| 超出设备数上限淘汰（`MAX_DEVICES_PER_USER`） | 同上 `L452-L467` | 同上，逐台 `invalidate(userId, d.id)` | 与策略无关、所有策略都会执行；只删行不失效等于被淘汰设备还能再用一个 TTL |
| 管理员重置密码 `AccountService.resetPassword` | [`account.service.ts`](../../src/modules/account/account.service.ts) `L167-L190` | `invalidate(targetUserId)` | 写回 `force_change_pwd = true`，不清会让该用户在自己的 30s 窗口里继续正常用 |
| 管理员停用/启用账号 `toggleAccountStatus` | 同上 `L192-L223` | `invalidate(targetUserId)`（两种状态都调） | 停用慢 30s = 被禁用户还能继续操作 30s；停用时还额外 `delete({ user_id })` 删掉该用户全部设备行作为第二道闸 |
| 管理员软删除账号 `softDeleteAccount` | 同上 `L225-L259` | `invalidate(targetUserId)` | 写入 `deleted_at` + `status='disabled'` 并删光设备行，不清会让已注销账号凭旧缓存继续通行；之后还级联解散其群主的群 |

补充说明：

- 每条 `invalidate` 都写在数据库写入**之后**（`resetPassword` 在 `userRepo.update` 之后、`toggleAccountStatus` 在改状态与删设备之后、`softDeleteAccount` 在删设备之后），顺序颠倒等于没清。
- 这些写路径里还夹着**非鉴权副作用**，全部"失败只告警、不阻塞主流程"：`removeDevice` 调 `CallService.endByDevice(deviceId)`（失败 `console.warn`）、`E2eService.closeSecretChatsBoundTo(deviceId, 'device_removed')` 与 `KeysService.deleteDeviceKeyByDeviceId(deviceId)`（失败 `console.warn`）；`toggleAccountStatus` / `softDeleteAccount` 通过 `closeSecretChatsOfUser` 逐台回收并 `logger.warn`。这些副作用的业务语义分别属于 [设备与在线状态](../concepts/devices-and-presence.md)、[私密会话的设备绑定](../concepts/secret-chat-device-binding.md) 与 [通话信令流程](../workflows/call-signaling.md)，本页只关心它们与失效调用的先后关系。
- `createAccount` 不需要失效：新账号在缓存里没有任何条目。
- `AuthService.refresh()` 既不读也不写这份缓存——它用 refresh token 里的 `deviceId` / `userId` 直接查 `devices` 与 `users`，设备行被删或账号停用立刻 401。所以缓存窗口影响的是 access token 的通行，不影响 refresh 的吊销判定。

### 已知缺口：管理端强制下线没有失效缓存

`POST /api/v1/admin/devices/:deviceId/offline`（[`admin-presence.controller.ts`](../../src/modules/admin/admin-presence.controller.ts)）的控制器注释写着「删设备记录 + 失效鉴权缓存 + WS 通知 + 审计」，但实际落到 [`AdminMessageService.forceOfflineDevice()`](../../src/modules/admin/admin-message.service.ts) `L525-L553`：`closeSecretChatsBoundTo` → `Device.delete({ id })` → `emitToUsers(DEVICE_REMOVED)` → 审计，**没有 `invalidate`**（`AdminMessageService` 的构造参数里根本没有 `AuthCacheService`）。按上面的语义，这台被踢设备最长还能用一个 TTL 的旧 token 继续请求；排障时看到"已强制下线但仍有一个请求成功"属于这一窗口，而不是守卫失效。要压到 0 延迟，就得在删行后补 `invalidate(device.user_id, deviceRecordId)`。同一缺口在 [设备与在线状态](../concepts/devices-and-presence.md) 与 [初始化与管理员运维](../operations/bootstrap-and-admin.md) 里有更详细的记录。

## 一个已认证请求的完整时序

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant T as ThrottlerGuard
    participant J as JwtAuthGuard
    participant AC as AuthCacheService
    participant DB as MySQL
    participant R as RolesGuard
    participant H as Controller handler
    participant I as TransformInterceptor
    participant F as HttpExceptionFilter

    C->>T: HTTP 请求 + Authorization Bearer
    T-->>C: 超限即 429（{code:429, message}）
    T->>J: 放行（IP 未超限）
    J->>J: @Public 命中则直接放行
    J->>J: verifyAccessToken(JWT_SECRET)
    J-->>C: 验签失败即 401
    J->>AC: get(userId, deviceId)
    alt 缓存命中（30s 内）
        AC-->>J: CachedAuthContext（0 次 SQL）
    else 缓存未命中
        AC-->>J: null
        J->>DB: SELECT users(id, status, force_change_pwd, deleted_at)
        J->>DB: SELECT devices(id, user_id)
        DB-->>J: 账号 active 且设备存在
        J-->>C: 否则 401（账号停用 / 设备已下线）
        J->>AC: set(userId, deviceId, ctx)
    end
    alt force_change_pwd 为真
        J->>J: 比对 FORCE_CHANGE_PWD_WHITELIST
        J-->>C: 不在白名单即 403 FORCE_CHANGE_PASSWORD
    end
    J->>J: req.user = payload
    J->>R: 放行
    R-->>C: 缺角色即 403（Admin access required）
    R->>H: 进入 handler（DTO 已由 ValidationPipe 校验）
    H-->>I: 返回值
    I-->>C: {code: 0, message, data}
    Note over H,F: handler 内抛 HttpException 时不经过拦截器，直接落到过滤器
    H-->>F: ForbiddenException 等
    F-->>C: {code: httpStatus, message}
```

图注：一次通过全部守卫的成功请求，与关键失败分支（429 / 401 / 403）的落点。缓存命中时 `DB` 不参与，这一事实同时是"性能优化"和"必须主动失效"的来源。`/calls/*` 与其它业务路由走的是完全相同的链路——通话专属的差异只有 `@Throttle` 限额、`@HttpCode(200)` 与 DTO 校验规则。

## 响应封套

### 成功：`{ code: 0, message, data }`

[`TransformInterceptor`](../../src/common/interceptors/transform.interceptor.ts) 对每个控制器返回值做 `map`：

```ts
return next.handle().pipe(map((data) => ({ code: 0, message, data: data ?? null })));
```

- `code` 恒为 `0`（与旧 Express 版保持一致；前端判断成功只看 `code === 0`）。
- `message` 默认 `'ok'`，可用 `@ResponseMessage('登录成功')` 逐接口覆盖——中文文案全部由装饰器提供，控制器一般 `return null` 让 `data` 为 `null`（删除/下线/改密/ICE 转发这类无返回体的操作；`/calls/:id/ice` 就是 `await service` 后 `return null`，响应体 `data: null`、`message: 'ok'`）。
- `data` 为 `undefined` 时归一成 `null`，**不吞字段**：`data: null` 一定存在，客户端不用做 `'data' in res` 判断。测试 [`test/common/transform.interceptor.spec.ts`](../../test/common/transform.interceptor.spec.ts) 锁定了这四条（默认 message、自定义 message、`null` 透传、`undefined → null`）。
- 拦截器对**任何**返回类型生效，包括 `@Res()` 直写、流式响应等场景——仓库里没有使用 `@Res()`/`StreamableFile` 的控制器，所以不存在"封套被绕过"的分支。

### 错误：`{ code: <httpStatus>, message }`

[`HttpExceptionFilter`](../../src/common/filters/http-exception.filter.ts) 用 `@Catch()` 捕获一切异常（不只是 `HttpException`），写出：

| 异常 | `status` | `message` 取值 |
| --- | --- | --- |
| `HttpException` 且 body 是字符串 | 异常自带状态码 | 该字符串 |
| `HttpException` 且 body 是对象，`message` 为数组（class-validator） | 同上 | 用 `'; '` 拼接，如 `phone must be string; password too short` |
| `HttpException` 且 body 是对象，`message` 为字符串 | 同上 | 该字符串 |
| 普通 `Error` | 500 | 固定 `服务器内部错误`，`stack` 只写日志 |
| 非 `Error` 抛出值 | 500 | 固定 `服务器内部错误`，字符串化后写日志 |

关键性质：**错误体的 `code` 永远是 HTTP 状态码数字，业务错误码字符串不会出现在响应里**。`ForbiddenException({ code: 'FORCE_CHANGE_PASSWORD', message })` 里的 `code` 被过滤器丢弃，只保留 `message`；测试 [`test/common/http-exception.filter.spec.ts`](../../test/common/http-exception.filter.spec.ts) 明确断言了这一点（用例名里写着"master 无 errorCode 体系"）。内部错误细节（SQL、磁盘）一律不外泄。

这块契约与客户端侧文档必须保持一致：[WebSocket 客户端](../integrations/websocket-clients.md) 的「HTTP 封套」小节写的就是同一件事——成功只认 `code === 0`、失败只能按状态码分支、业务码字符串不出现。改过滤器就得同时改那份文档（以及前端），否则两边会对不上。

响应日志的级别由 pino 的 `customLogLevel` 决定（4xx → warn，5xx/err → error），与过滤器是否处理无关。

## 业务错误语义：靠 HTTP 状态 + message，不靠 code 字符串

由于 `code` 被状态码占用，服务端区分"哪一类业务拒绝"只能靠 **HTTP 状态 + 中文 message**，而客户端目前实际上只能依据状态码做分支（例如 401 → 跳登录页、403 → 提示无权限、429 → 退避重试）。仓库中通过异常 body 携带 `code` 字符串的位置如下，它们的作用是**服务端内部可读性与日志线索**，不构成对客户端的契约：

| 字符串 code | HTTP | 抛出点 | 语义 |
| --- | --- | --- | --- |
| `FORCE_CHANGE_PASSWORD` | 403 | `JwtAuthGuard` | 必须先改初始/重置密码 |
| `E2E_NOT_BOUND_DEVICE` | 403 | `message.service.ts`、`destroy.service.ts`、`e2e.service.ts` | 私密会话只对两台绑定设备可见，本设备非绑定方 |
| `E2E_NOT_MEMBER` | 403 | `e2e.service.ts` | 非私密会话成员 |
| `E2E_STATE_INVALID` | 403 / 409 | `message.service.ts`、`e2e.service.ts` | 私密会话尚未建立 / 请求已被处理 |
| `E2E_ENCRYPTION_REQUIRED` | 400 类 | `message.service.ts` | 私密会话强制密文 |
| `E2E_PAIR_EXISTS` / `E2E_EXPIRED` / `E2E_SESSION_GONE` | 409 / 410 / 4xx | `e2e.service.ts` | 配对冲突 / 请求过期 / 会话已消失 |
| `CALL_NOT_SUPPORTED` / `CALL_SESSION_CLOSED` / `CALL_DEVICE_INVALID` | 400 | [`call.service.ts`](../../src/modules/call/call.service.ts) | 群通话未支持 / 会话已解散 / 指定的被叫设备不存在 |
| `CALL_NOT_MEMBER` / `CALL_NOT_BOUND_DEVICE` | 403 | 同上 | 非通话参与者 / 非私密会话绑定设备 |
| `CALL_NOT_FOUND` | 404 | 同上 | 会话或通话不存在 |
| `CALL_BUSY` / `CALL_PEER_OFFLINE` / `CALL_STATE_INVALID` | 409 | 同上 | 已有进行中的通话 / 对端无在线设备 / 状态机不允许该操作 |

`openapi.yaml` 也在**描述文本**里使用这类说法（如 `/calls` 的"群/频道返回 400 CALL_NOT_SUPPORTED"），而它的 `Error` schema 仍然写着 `code` 是 HTTP 状态码整数（400/401/403/404/409/413/429/500），`message` 为描述文本——两者是一致的：码只是文档里的语义标签，不是响应字段。若要让客户端真正按码分支，需要扩展过滤器把业务 `code` 透出（例如新增 `errorCode` 字段或改用字符串 `code`）——那是契约破坏性变更，必须同时改前端与 `openapi.yaml`。这是本层最重要的扩展边界。

## 测试与运维要点

- 这一层的单测集中在 `test/common/`：`roles.guard.spec.ts`（无注解 / 空数组放行、多角色其一、未登录受限）、`transform.interceptor.spec.ts`、`http-exception.filter.spec.ts`（含"业务 code 字符串被丢弃""数组 message 用 `; ` 拼接""非 HttpException → 500 通用消息"）、`auth-cache.service.spec.ts`（TTL 过期清条目、三种失效粒度、device 维度隔离、`TTL=0` 关闭）。
- [`test/common/auth-cache-invalidation.spec.ts`](../../test/common/auth-cache-invalidation.spec.ts) 用五个用例断言上表的五条链路：`changePassword` → `invalidate('u1')`、`removeDevice` → `invalidate('u1', 'd1')`、`toggleAccountStatus('disabled')` → 先 `Device.delete({ user_id: 'u1' })` 再 `invalidate('u1')`、`toggleAccountStatus('active')` → 不删设备但仍 `invalidate('u1')`、`resetPassword` → `invalidate('u1')`。它**不接 DB**：`DataSource` / `AuditService` / `AuthCacheService` 全是 `jest.fn` 替身，服务对象直接 `new` 出来，因此**构造签名一变就会编译/运行失败**——当前是 `AuthService` 8 个依赖（含 `keysService` / `e2eService` / `callService` 替身）与 `AccountService` 5 个依赖（含 `groupService` 与 `e2eService` 替身）。它只断言 `invalidate` 被调用，**不断言** `removeDevice` 里的 `endByDevice` / 私密会话清理顺序，改那段级联时不会有回归保护。
- `single` 策略与设备上限的逐台失效由 [`test/modules/auth/session-policy.spec.ts`](../../test/modules/auth/session-policy.spec.ts) 覆盖：`single` 用例断言删两台设备并 `invalidate('u-1', 'd-old-1')`、`notify` 用例断言 `invalidate` **一次都没调**；超限淘汰用例只断言删行与私密会话回收，没有断言 `invalidate`。
- 单元测试环境在 [`test/jest.setup.ts`](../../test/jest.setup.ts) 里把 `AUTH_CACHE_TTL_MS=0`，缓存整体关闭以换取确定性（缓存自身行为由 `auth-cache.service.spec.ts` 显式开关 TTL 来测）。
- **`JwtAuthGuard` 本身没有独立单测**（`test/` 下没有任何 `JwtAuthGuard` 引用），其行为只被端到端链路与压测间接覆盖——改守卫时优先补一条针对"缓存命中 / 未命中 / 白名单 / 停用账号"的单测。
- `/calls` 侧的单测是 [`test/modules/call/call.service.spec.ts`](../../test/modules/call/call.service.spec.ts)，覆盖的是服务层分支（成员/群聊/私密会话绑定设备/对端离线/忙线、状态机、超时与设备下线清理），**不覆盖**控制器上的 `@Throttle`、`@HttpCode` 与路由顺序——这三者只能靠阅读控制器或手工请求验证。
- `AUTH_CACHE_TTL_MS=0` 是唯一的运行时开关：调试鉴权问题、复现"已被停用却还能请求"的报告时，先关缓存再复现，能立刻区分是缓存窗口还是逻辑漏洞。
- 加新的 `@Public()` 接口意味着跳过账号/设备校验；登录、刷新 token、版本检查、健康检查之外应避免使用。
- **新增/修改任何删除 `devices` 行或改 `users.status` / `deleted_at` / `force_change_pwd` / `role` 的写路径，都必须补 `invalidate` 并加一条 `auth-cache-invalidation.spec.ts` 风格的断言**；管理端强制下线就是漏了这一步的现成例子。
- 调整 `setGlobalPrefix`、`ThrottlerModule` 默认值或 `ACCESS_TOKEN_TTL` 会同时影响白名单正则、压测脚本阈值与刷新节奏，需一并检查；调整通话限额时应同步 `openapi.yaml` 里对应的 429 / 403 描述与客户端退避策略。

相关：整体模块拼装见 [系统概览](./system-overview.md)，设备与会话语义见 [设备与在线状态](../concepts/devices-and-presence.md)，认证/设备生命周期见 [认证与设备会话](../workflows/auth-and-device-sessions.md)，私密会话的设备绑定见 [私密会话设备绑定](../concepts/secret-chat-device-binding.md)，通话上行接口与状态机见 [通话信令流程](../workflows/call-signaling.md)，通话加密模型见 [通话加密边界](../concepts/call-encryption-boundary.md)，WS 推送通道与客户端契约见 [WebSocket 客户端](../integrations/websocket-clients.md)，启动与管理员运维见 [初始化与管理员运维](../operations/bootstrap-and-admin.md)，测试分层见 [测试策略](../testing/test-strategy.md)。
