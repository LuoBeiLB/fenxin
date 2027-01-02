---
type: "参考"
title: "请求管线 — 鉴权、限流、响应封套与错误码"
description: "服务端所有 HTTP 接口共享的横切层：AppModule 注册的守卫/拦截器/过滤器顺序、每 IP 限流与 @Throttle 逐路由收紧（含 /calls 各端点的 10/30/200/6/120 限额）、身份与设备 ID 只来自 JWT、ValidationPipe 层的 DTO 尺寸上限、{code:0} 成功封套与 {code:<httpStatus>} 错误封套，以及 AuthCache 的 30s 窗口、主动失效钩子与「设备行存在性即令牌有效性」决定的删除顺序。"
tags: [request-pipeline, authentication, rate-limiting, response-envelope, error-codes, call-signaling]
verified:
  - by: openwiki/0.9.0
    at: 2027-01-02T15:02:25.881Z
sources:
  - id: openwiki-source-827e7e3d0b1e5569b0a4c3da
    resource: repo://jest.config.js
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
  - id: openwiki-source-edf6bb1282a7491be8dce4cc
    resource: repo://test/modules/secret-chat/device-cleanup.spec.ts
generated: { by: "openwiki/0.9.0", at: "2027-01-02T15:02:25.881Z" }
---

# 请求管线 — 鉴权、限流、响应封套与错误码

服务端所有 HTTP 接口共享同一套横切层，注册点在 [`AppModule`](../../src/app.module.ts)，启动期装配在 [`main.ts`](../../src/main.ts)。控制器里几乎看不到鉴权、限流、响应包装的代码——它们全部由全局管道 / 守卫 / 拦截器 / 过滤器承担。因此**改动这一层会同时改变全部接口的行为**（包括 V7.0 新增的通话信令 `/calls/*`），是仓库里影响面最大的代码之一。

WebSocket 侧不走这条管线（网关自己握手鉴权、自己推事件），差异见 [实时事件网关](./realtime-events.md)；`/calls` 的对端数据（`call:incoming` / `accepted` / `ice` / `ended`）同样只经 WS 下发，HTTP 侧只做上行信令。

## 装配：从 bootstrap 到全局提供者

`bootstrap()` 按以下顺序装配：

| 步骤 | 代码位置 | 作用 |
| --- | --- | --- |
| 1 | `app.setGlobalPrefix('api/v1')` | 所有路由前缀 `/api/v1`（`/health` → `/api/v1/health`）。守卫里的强制改密白名单正则、socket.io 的 `path` 都硬编码了这个前缀 |
| 2 | `app.useGlobalPipes(new ValidationPipe(...))` | `whitelist: true`（丢弃 DTO 之外的字段）、`transform: true` + `enableImplicitConversion: true`（按 DTO 类型隐式转换） |
| 3 | `app.enableCors({ origin, credentials: true })` | 来源白名单取自 `CORS_ORIGINS` 逗号列表；含 `*` 时用 `origin: true` 反射请求方 Origin（不能回字面 `*`，浏览器在带凭证模式下会拒绝）；列表为空则禁止跨域浏览器调用 |
| 4 | `SWAGGER_ENABLED=true` 时挂载 `/api-docs` | 优先加载仓库根目录手工维护的 `openapi.yaml`，文件缺失时回退装饰器自动生成 |
| 5 | `app.listen(PORT || 9091)` | 端口默认 9091 |

守卫、拦截器、过滤器不是在 `main.ts` 里 `useGlobalXxx` 注册的，而是通过 `providers` 里的 `APP_GUARD` / `APP_INTERCEPTOR` / `APP_FILTER` 令牌注册为**依赖注入的全局提供者**——这样它们才能注入 `Reflector`、`DataSource`、`AuthCacheService` 等依赖，并按数组顺序串联。

请求处理顺序（NestJS 语义）：

```
CORS → ThrottlerGuard → JwtAuthGuard → RolesGuard → ValidationPipe(参数绑定)
     → 控制器 handler → TransformInterceptor → 响应
异常发生在任一环节 → HttpExceptionFilter（@Catch() 全捕获）
```

即：**限流先于鉴权**（未登录的暴力请求也会被限流拦下），**鉴权先于 DTO 校验**（非法 token 不会拿到参数校验细节）。

## 全局守卫链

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
3. **查账号与设备**：优先命中 `AuthCacheService`（键 `${userId}:${deviceId}`）；未命中才查库。账号必须存在、`status === 'active'`、`deleted_at` 为空，否则 401 `账号已被停用或不存在`；设备行必须同时匹配 `id = payload.deviceId` 且 `user_id = payload.userId`，否则 401 `设备已下线，请重新登录`。**这里的设备行查询就是「令牌吊销」的唯一判据**——系统没有 token 黑名单表，删掉一行 `devices` 就等于让那台设备的 token 失效；但这条查询只在缓存未命中时执行，所以「删行」与「失效缓存」必须成对出现（见下文《设备行存在性 = 令牌有效性判据》）。
4. **强制改密门**：命中缓存的 `user.force_change_pwd === true` 时，只有 `FORCE_CHANGE_PWD_WHITELIST` 里的 `(method, path)` 组合能通过；其余一律抛 `ForbiddenException({ code: 'FORCE_CHANGE_PASSWORD', ... })`。
5. **挂载上下文**：写 `req.user = payload`（`AuthPayload` 含 `userId / phone / role / deviceId`，供 `RolesGuard` 与 `@CurrentUser()` 使用），并把完整 `user` / `device` 挂到 `req.authUser` / `req.authDevice`。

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

## 鉴权缓存、30s 窗口与设备删除顺序

[`AuthCacheService`](../../src/common/cache/auth-cache.service.ts) 由 `@Global()` 的 `AuthCacheModule` 提供，因此 `AuthService` / `AccountService` 等无需 import 即可注入同一份单例 Map。目的很直接：把每个已认证请求的 2 次 SQL（`users` + `devices`）降到 0 次。

设计上的关键约束：

- **只缓存判权最小集**：`user`（`id / phone / role / status / force_change_pwd / deleted_at`）与 `device`（`id / user_id`）。`display_name`、`avatar_url`、`department` 等字段**不进缓存**，`GET /auth/profile` 等接口自己查完整实体——避免缓存膨胀，也避免"缓存里的昵称是旧值"。
- **键带 device 维度**：`${userId}:${deviceId}`，踢一台设备不影响同账号其它在线设备。
- **TTL 默认 30000ms**，由 `AUTH_CACHE_TTL_MS` 控制；设为 `0` 即整体关闭（`isEnabled()` 为假，`get` 恒返回 `null`、`set` 不写），启动日志会打印 `AuthCache disabled`。压测对比用的就是这个开关：关缓存后业务读接口 p(95) 会从 <200ms 涨到 300-500ms。
- **in-memory、进程内**：不依赖 Redis。多实例部署时每个实例有独立缓存，失效钩子只清本进程；替 Redis 的接口已被注释预留（`get` / `set` / `invalidate` 三方法语义兼容）。
- `invalidate(userId?, deviceId?)` 三种粒度：双参数清单条、单 `userId` 清该用户全部设备、无参全清。`onModuleDestroy` 清空 Map。

> **30s 窗口的语义**：缓存未命中后的判定依据是数据库，命中后 30 秒内不再回落数据库。假如没有任何主动失效，管理员停用账号或踢掉设备之后，该凭证最多还能继续通过鉴权 **30 秒**；`force_change_pwd` 翻回 `true`（重置密码）同样有这段延迟。仓库用「主动失效」把这段窗口压到接近 0，但**只能压到下一次请求为止的语义**——缓存里是数据库写入完成之后的再次查询结果，不存在"必然过期"的保证，所以任何**绕过 `AuthCacheService` 的写路径**（直接 SQL 改 `users.status` / 手工删 `devices` 行、脚本修数据）都会留下完整的 30s 盲区。

主动失效钩子（每一处都紧跟对应的数据库写入之后）：

| 触发动作 | 代码 | 失效粒度 | 为什么必须失效 |
| --- | --- | --- | --- |
| 用户自己改密 `changePassword` | [`auth.service.ts`](../../src/modules/auth/auth.service.ts) | `invalidate(userId)` | 缓存里 `force_change_pwd` 仍是 `true`，不清会让刚改密的用户继续被 403 拦截 |
| 下线设备 `removeDevice`（含 `logout` 复用） | 同上 | `invalidate(userId, deviceId)` | 设备行已删，但该设备凭旧缓存仍能通过校验；`removeDevice` 同时会结束该设备参与的通话、关闭它绑定的私密会话并删除其设备公钥，这些清理失败只 `console.warn`、不阻塞主流程 |
| 单点登录踢人 / 超出设备数上限 | 同上（登录流程内） | `invalidate(userId, d.id)` 逐台 | 被踢设备立即 401 |
| 重置密码 `resetPassword` | [`account.service.ts`](../../src/modules/account/account.service.ts) | `invalidate(targetUserId)` | `force_change_pwd` 翻回 `true`，不清会让该用户 30s 内仍能正常用 |
| 停用/启用账号 `toggleAccountStatus` | 同上 | `invalidate(targetUserId)` | 停用慢 30s = 被禁用户还能继续操作 30s；停用时同时删除该用户全部 `devices` 行作为第二道闸 |
| 软删除账号 `softDeleteAccount` | 同上 | `invalidate(targetUserId)` | `deleted_at` 已写入，且同样删除全部 `devices` 行 |

这些链路由 [`test/common/auth-cache-invalidation.spec.ts`](../../test/common/auth-cache-invalidation.spec.ts) 锁定（`changePassword → invalidate('u1')`、`removeDevice → invalidate('u1','d1')`、停用/启用/重置各调一次 `invalidate('u1')`——该套件**不覆盖** `softDeleteAccount`）；登录期的会话策略由 [`test/modules/auth/session-policy.spec.ts`](../../test/modules/auth/session-policy.spec.ts) 锁定（`single` 模式逐台 `invalidate('u-1', d.id)`，`notify` / `allow` 一次都不调）；缓存自身行为由 [`test/common/auth-cache.service.spec.ts`](../../test/common/auth-cache.service.spec.ts) 覆盖（TTL 过期清条目、三种失效粒度、device 维度隔离、TTL=0 关闭）。单元测试环境在 [`test/jest.setup.ts`](../../test/jest.setup.ts) 里把 `AUTH_CACHE_TTL_MS=0` 以换取确定性。

### 设备行存在性 = 令牌有效性判据，所以先清会话、再删行、最后失效缓存

因为判据是设备行，**「下线一台设备」的落地动作就是删它的 `devices` 行**（`removeDevice` 的注释直接写着「因 JWT 守卫每请求校验设备存在性，该设备 token 立即失效」），「停用 / 注销账号」则是批量删掉该用户全部设备行。这带来一个必须靠顺序兜住的副作用：私密（E2E）会话只对绑定设备可见，设备行一删，会话在客户端就永远看不见，但只要会话行还在，同一对用户下次发起新会话就会撞上 `E2E_PAIR_EXISTS`。于是仓库里**每条删除设备行的路径都在删行之前（或按已知 deviceId）回收该设备绑定的加密会话**，而对按 `user_id` 批量删行的路径，清理必须先枚举设备，两步顺序不可交换：

| 删除路径 | 代码 | 顺序（自上而下） | 失效鉴权缓存 |
| --- | --- | --- | --- |
| 用户下线设备 `removeDevice`（`logout` 复用） | [`auth.service.ts`](../../src/modules/auth/auth.service.ts) | 删设备行 → `callService.endByDevice(deviceId)` → `closeSecretChatsBoundTo(deviceId)` + 删设备公钥 → `invalidate(userId, deviceId)` → 推 `device:removed` | 有 |
| 单点登录踢人（`SESSION_POLICY=single`） | 同上 | 逐台 `closeSecretChatsOf(d.id)` → 删该行 → `invalidate(userId, d.id)` → 推 `session:conflict` | 有 |
| 超出 `MAX_DEVICES_PER_USER` 淘汰 | 同上 | 逐台 `closeSecretChatsOf(d.id)` → 删该行 → `invalidate(userId, d.id)` → 推 `device:removed` | 有 |
| 停用账号 `toggleAccountStatus('disabled')` | [`account.service.ts`](../../src/modules/account/account.service.ts) | 改 `status` → `closeSecretChatsOfUser`（先按 `user_id` 查出设备）→ 按 `user_id` 批量删设备行 → `invalidate(targetUserId)` | 有 |
| 注销账号 `softDeleteAccount` | 同上 | 写 `deleted_at` + `status='disabled'` → `closeSecretChatsOfUser` → 批量删设备行 → `invalidate(targetUserId)` → 级联解散其为群主的群 | 有 |
| 管理员强制下线 `forceOfflineDevice` | [`admin-message.service.ts`](../../src/modules/admin/admin-message.service.ts) | `closeSecretChatsBoundTo` → 删设备行 → 推 `device:removed` → 写审计 | **没有** |

两条容易被改坏的地方：

- **`removeDevice` 是唯一「删行在前」的路径**，因为 `deviceId` 已在参数里，回收不依赖枚举设备行；把清理挪到删行之后在单台路径上仍能工作，但一旦照着它去写批量路径（先 `delete({ user_id })` 再回收）就会让 `closeSecretChatsOfUser` 查不到任何设备、把会话行永久留下。`test/modules/secret-chat/device-cleanup.spec.ts` 用 `invocationCallOrder` 把「先关会话、再删设备」的顺序钉死（管理员强制下线、停用账号、注销账号三条路径）。
- **管理员强制下线是当前唯一没有 `invalidate` 的设备删除路径**（`AdminMessageService` 没有注入 `AuthCacheService`）。因为守卫在缓存命中时不复查设备行，被强制下线的设备凭旧缓存最多还能继续通过鉴权 30s，直到 TTL 到期；要把它压到 0 得给 `AdminMessageService` 注入 `AuthCacheService` 并在删行后补一次 `invalidate(device.user_id, deviceRecordId)`——这也是判断「某台设备为什么还没掉线」时第一个要查的分支。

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
    Note over J,AC: 命中分支不复查 device 行：删设备行即吊销 token，但最坏要等 TTL（默认 30s）到期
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

图注：一次通过全部守卫的成功请求，与关键失败分支（429 / 401 / 403）的落点。缓存命中时 `DB` 不参与。`/calls/*` 与其它业务路由走的是完全相同的链路——通话专属的差异只有 `@Throttle` 限额、`@HttpCode(200)` 与 DTO 校验规则。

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

- 这一层的单测集中在 `test/common/`：`roles.guard.spec.ts`（无注解 / 空数组放行、多角色其一、未登录受限）、`transform.interceptor.spec.ts`、`http-exception.filter.spec.ts`、`auth-cache.service.spec.ts`、`auth-cache-invalidation.spec.ts`（`changePassword` / `removeDevice` / 停用 / 启用 / 重置密码五条 `invalidate` 链路）。缓存与设备生命周期相关的断言则落在 `test/modules/auth/session-policy.spec.ts`（`single` 模式逐台 `invalidate`、`notify` / `allow` 不 `invalidate`、设备数上限淘汰）和 `test/modules/secret-chat/device-cleanup.spec.ts`（「先关会话再删设备」的调用顺序）。**`JwtAuthGuard` 本身没有独立单测**（`test/` 下没有任何 `JwtAuthGuard` 引用），其行为只被端到端链路与压测间接覆盖——改守卫时优先补一条针对"缓存命中 / 未命中 / 白名单 / 停用账号"的单测。
- `/calls` 侧的单测是 [`test/modules/call/call.service.spec.ts`](../../test/modules/call/call.service.spec.ts)，覆盖的是服务层分支（成员/群聊/私密会话绑定设备/对端离线/忙线、状态机、超时与设备下线清理），**不覆盖**控制器上的 `@Throttle`、`@HttpCode` 与路由顺序——这三者只能靠阅读控制器或手工请求验证。
- `AUTH_CACHE_TTL_MS=0` 是唯一的运行时开关：调试鉴权问题、复现"已被停用却还能请求"的报告时，先关缓存再复现，能立刻区分是缓存窗口还是逻辑漏洞。排查「已被下线却还能请求」时按这个顺序看：① 该路径是否调了 `invalidate`（管理员强制下线目前不调，只能是 30s 窗口）；② 设备行是否真的被删（删行才是吊销凭证的唯一手段）；③ 是否存在绕过 `AuthCacheService` 的直接改库。
- 加新的 `@Public()` 接口意味着跳过账号/设备校验；登录、刷新 token、版本检查、健康检查之外应避免使用。
- 调整 `setGlobalPrefix`、`ThrottlerModule` 默认值或 `ACCESS_TOKEN_TTL` 会同时影响白名单正则、压测脚本阈值与刷新节奏，需一并检查；调整通话限额时应同步 `openapi.yaml` 里对应的 429 / 403 描述与客户端退避策略。

相关：整体模块拼装见 [系统概览](./system-overview.md)，设备与会话语义见 [设备与在线状态](../concepts/devices-and-presence.md)，认证/设备生命周期见 [认证与设备会话](../workflows/auth-and-device-sessions.md)，通话上行接口与状态机见 [通话信令流程](../workflows/call-signaling.md)，通话加密模型见 [通话加密边界](../concepts/call-encryption-boundary.md)，WS 推送通道见 [WebSocket 客户端](../integrations/websocket-clients.md)，测试分层见 [测试策略](../testing/test-strategy.md)。
