---
type: architecture
title: 系统总览 — NestJS 模块拓扑、依赖方向与全局管线
description: 焚信服务端作为单个 NestJS 应用的模块拓扑：AppModule 平铺的 24 个模块类、12 条单向跨模块 imports 边（谁 import 谁、为什么），Auth/Account/Admin 三个「删设备」入口为何都反过来源依赖 E2eModule 却不构成循环，以及 HTTP 请求管线（AppModule.providers 的全局守卫/拦截器/过滤器）与 WS 推送管线（@Global EventsModule 的 EventsGateway）在模块图上的落位。
tags: [architecture, nestjs, module-graph, dependency-direction, global-providers, bootstrap, single-instance, deployment]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-25T15:27:17.537Z
sources:
  - id: openwiki-source-5f5b95b3d6a215fa02ceb945
    resource: repo://.env.example
  - id: openwiki-source-b79fbbd921df689b4bbdc82f
    resource: repo://docker-compose.yml
  - id: openwiki-source-bb1ebe868e35e9e500714501
    resource: repo://Dockerfile
  - id: openwiki-source-023eccd1264ca0acc2f6f030
    resource: repo://docs/ONLINE_PRESENCE.md
  - id: openwiki-source-827e7e3d0b1e5569b0a4c3da
    resource: repo://jest.config.js
  - id: openwiki-source-cf53749fe0782cec4dd67049
    resource: repo://src/app.controller.ts
  - id: openwiki-source-8f7fe5967c33ec70065500a4
    resource: repo://src/app.module.ts
  - id: openwiki-source-37acd8738c6661ad8c100703
    resource: repo://src/common/cache/auth-cache.module.ts
  - id: openwiki-source-cae0868f8b7258675a4a2ca7
    resource: repo://src/common/cache/auth-cache.service.ts
  - id: openwiki-source-8702013a1a0b1ec8366508d7
    resource: repo://src/common/guards/jwt-auth.guard.ts
  - id: openwiki-source-dfce0906732bec6aeb0eece9
    resource: repo://src/database/seed.service.ts
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
  - id: openwiki-source-c5063c27a89dd22a097675d9
    resource: repo://src/modules/account/account.module.ts
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-7a1379ffda8f093e137193cb
    resource: repo://src/modules/admin/admin.module.ts
  - id: openwiki-source-e2d5e36cc8c6759dea8fd851
    resource: repo://src/modules/audit/audit.module.ts
  - id: openwiki-source-79a60b5386a6e43591e22b01
    resource: repo://src/modules/auth/auth.module.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-76b180792080282088b51d99
    resource: repo://src/modules/auth/presence.scheduler.ts
  - id: openwiki-source-6f42883e66624d93a3bb0474
    resource: repo://src/modules/auth/token.module.ts
  - id: openwiki-source-e00680ea691cefc47e6be250
    resource: repo://src/modules/call/call.constants.ts
  - id: openwiki-source-4afaea5a4d511c8241974098
    resource: repo://src/modules/call/call.module.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-c34a6d1fbba74a443ee6112f
    resource: repo://src/modules/call/turn.service.ts
  - id: openwiki-source-170311a9acbfa2bd5c3b2b23
    resource: repo://src/modules/e2e/e2e.module.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-bfd70ba958cc4ad8a6a63901
    resource: repo://src/modules/events/events.gateway.ts
  - id: openwiki-source-7ff5d9478b5324c4034755da
    resource: repo://src/modules/events/events.module.ts
  - id: openwiki-source-287e86deb9630ba278195d56
    resource: repo://src/modules/message/burn.scheduler.ts
  - id: openwiki-source-7d472ec932ade1dc1ba48029
    resource: repo://src/modules/message/message.module.ts
  - id: openwiki-source-487cd2a78830f7701ca3e29f
    resource: repo://src/modules/push/push.service.ts
  - id: openwiki-source-188b9e89e8257371abee6d58
    resource: repo://src/modules/upload/oss.module.ts
  - id: openwiki-source-da7bcc3d05d542e8cac190bb
    resource: repo://src/modules/upload/oss.service.ts
  - id: openwiki-source-9cf9d00fd090429c1467fac9
    resource: repo://test/jest.setup.ts
  - id: openwiki-source-62d1e4c91f9ac93591b6e58c
    resource: repo://test/modules/call/call.service.spec.ts
  - id: openwiki-source-78f73fe3efd74421674e534c
    resource: repo://test/modules/call/turn.service.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-25T15:27:17.537Z" }
---

# 系统总览 — NestJS 模块拓扑、依赖方向与全局管线

整个后端是**一个进程、一个 NestJS 应用**：入口 [`src/main.ts`](../../src/main.ts) 的 `bootstrap()` 创建唯一的根模块 [`AppModule`](../../src/app.module.ts)，`AppModule` 再一次性 `import` 全部业务模块。没有微服务、没有消息队列、没有 Redis —— 所有「跨模块协作」要么是 TypeScript `import`，要么是 NestJS 的依赖注入，要么是数据库行。

读这张模块图只需要抓住三件事：

1. **模块清单是平的** —— 24 个模块类直接平铺在 `AppModule.imports`，没有父级 feature module 分层；
2. **模块之间只有 12 条单向 `imports` 边** —— 全部指向上层 → 下层，仓库里 `forwardRef` 出现 0 次；
3. **两条全局管线都不在模块图里** —— HTTP 管线挂在 `AppModule.providers`（`APP_GUARD` 等令牌），WS 推送管线挂在 `@Global()` 的 `EventsModule`，所以「谁依赖推送」在 `imports` 上永远看不出来。

本页先把装配说明白，再讲清依赖方向（尤其 Auth/Account/Admin 对 `E2eModule` 的三条边为什么安全），最后是这两条全局管线的落位、进程内定时任务、单实例前提，以及这些选择在多实例部署下具体碎在哪里。

## 一、装配：一个根模块 + 固定顺序的 bootstrap

`main.ts` 只做一件事：按固定顺序把横切关注点挂到应用上。顺序有意义 —— 前缀影响守卫里的正则、CORS 要在监听前设置、Swagger 依赖已创建的应用实例。

| 步骤 | 代码 | 说明 |
| --- | --- | --- |
| 1 | `fs.mkdirSync(uploadDir, { recursive: true })` | 先确保 `UPLOAD_DIR`（默认 `./uploads`）存在，`ServeStaticModule` 与上传接口都依赖它 |
| 2 | `DB_SYNC=true` 时打印显式警告 | 不退出（兼容首次建库），但把「会删掉迁移建的索引与生成列」写在启动日志里 |
| 3 | `NestFactory.create(AppModule, { bufferLogs: true })` + `app.useLogger(app.get(PinoNestLogger))` | 先缓冲日志再统一交给 pino，保证容器启动期日志也是结构化 JSON 而不是被丢弃 |
| 4 | `app.setGlobalPrefix('api/v1')` | 所有 REST 路由统一前缀；socket.io 的 `path` 与 `FORCE_CHANGE_PWD_WHITELIST` 正则里都**硬编码**了这个字符串 |
| 5 | `app.useGlobalPipes(new ValidationPipe({ whitelist, transform, enableImplicitConversion }))` | DTO 之外的字段被剥掉，因此身份信息只能来自 token 而不能来自 body（通话接口的设备 ID 同样一律取自 JWT） |
| 6 | `app.enableCors({ origin, credentials: true })` | 白名单来自 `CORS_ORIGINS`；含 `*` 时用 `origin: true` 反射（带凭证模式下不能用字面 `*`）；为空则 `false`，禁止浏览器跨域 |
| 7 | `SWAGGER_ENABLED=true` 时挂 `/api-docs` | 优先加载仓库根目录手工维护的 `openapi.yaml`（文件缺失才回退装饰器自动生成） |
| 8 | `app.listen(PORT \|\| 9091)` | 端口默认 9091，与 Dockerfile 的 `EXPOSE` / compose 的端口映射一致 |

注意**第 3 步与第 4 步之间没有注册任何守卫/拦截器/过滤器**：它们不是在这里 `useGlobalXxx` 注册的，而是通过 `APP_GUARD` / `APP_INTERCEPTOR` / `APP_FILTER` 令牌在 `AppModule.providers` 里注册为 DI 全局提供者 —— 只有这样它们才能注入 `Reflector`、`DataSource`、`TokenService`、`AuthCacheService`。换句话说：**`main.ts` 管 HTTP 服务器层面，`app.module.ts` 管请求处理链路**。

## 二、请求管线在模块图上的落位：`AppModule.providers`

`AppModule` 同时承担三种职责，改动它等于同时改动这三层：

**① 进程级基础设施**

| 注册项 | 配置 | 关键点 |
| --- | --- | --- |
| `LoggerModule.forRoot`（nestjs-pino） | 级别 `LOG_LEVEL` 或 prod=info/dev=debug；`LOG_PRETTY` 或非 production 时挂 `pino-pretty` | `genReqId` 优先复用上游 `X-Request-Id` / `X-Correlation-Id` 并回写响应头，否则生成 UUID；`/api/v1/health` 不进访问日志；4xx→warn、5xx→error |
| `TypeOrmModule.forRoot` | `mysql`，`charset: utf8mb4`，`entities: join(__dirname, '/**/*.entity{.ts,.js}')` | `synchronize` 由 `DB_SYNC` 决定，默认 `false`；实体按目录通配加载，因此**新增实体文件（如 `call.entity.ts`）不需要改 `AppModule`** |
| `ScheduleModule.forRoot()` | — | 打开 `@Cron` 支持，进程内定时任务是本仓库唯一的「后台作业」机制 |
| `ThrottlerModule.forRoot([{ ttl: 60000, limit: 300 }])` | 每 IP 每分钟 300 次 | 使用默认进程内存储，没有配置 `ThrottlerStorage`；通话接口在控制器上单独收紧（建链 10 次/60s） |
| `ServeStaticModule.forRoot` | `serveRoot: '/uploads'`，`maxAge: '30d'` + `immutable` | 附件本地静态兜底：文件名为 UUID、内容不可变，所以可以强缓存 |

**② 全局 HTTP 横切链**（顺序即执行顺序）

```ts
providers: [
  SeedService,
  { provide: APP_GUARD, useClass: ThrottlerGuard },      // 1. 限流
  { provide: APP_GUARD, useClass: JwtAuthGuard },        // 2. 认证 + 账号/设备状态 + 强制改密门
  { provide: APP_GUARD, useClass: RolesGuard },          // 3. 角色
  { provide: APP_INTERCEPTOR, useClass: TransformInterceptor }, // 4. 成功封套
  { provide: APP_FILTER, useClass: HttpExceptionFilter },       // 5. 异常封套
]
```

两条排序约束必须记住：

- **`ThrottlerGuard` 必须在 `JwtAuthGuard` 之前**：未登录的暴力请求也要被限流拦下，不能等到验签才拒。
- **`RolesGuard` 必须在 `JwtAuthGuard` 之后**：`RolesGuard` 直接读 `req.user.role`，而 `req.user` 只有 `JwtAuthGuard` 会写。顺序颠倒会让所有 `@Roles('admin')` 接口对管理员也 403。NestJS 按 `APP_GUARD` 数组顺序执行，所以这个顺序是在源码数组里锁定的隐式契约。

还有一层顺序约束来自 NestJS 本身：**守卫先于管道**。因此非法 token 拿到的是 401，而不是 DTO 校验细节 —— 攻击者无法通过报错探测参数结构。

**③ 模块清单** —— **24 个模块类**直接平铺在 `imports` 里（23 个位于 `src/modules/*/`，另加 `src/common/cache/` 的 `AuthCacheModule`），没有父级 feature module 分层。这带来一个可读性代价：想知道「某接口归属哪个模块」只能看 `src/modules/*/`。V7.0 的通话模块 `CallModule` 就是直接加进这份平铺清单（紧跟 `E2eModule` 之后），而不是挂到 `E2eModule` 或 `MessageModule` 下面。

其中 `SeedService` 是唯一直接列在根模块 `providers` 里的业务类，实现 `OnApplicationBootstrap`：系统内不存在任何 `admin` 时按 `INITIAL_ADMIN_PHONE` 创建初始管理员（密码留空则随机生成并**只打印一次**到启动日志），`force_change_pwd` 置 `true`。它是幂等的 —— 已有 admin 就直接 return。

请求链路本身的内部细节（鉴权五步、缓存窗口、响应封套、错误码取舍）见 [请求管线](./request-pipeline.md)。

## 三、模块依赖图：12 条单向边

大部分模块是「controller + service + `TypeOrmModule` 全局注入的 `DataSource`」，彼此不 import。真正写在某个模块 `imports` 里的跨模块边共 **12 条**，全部单向，且没有任何 `forwardRef`：

```mermaid
flowchart TD
    APP["AppModule 根模块"]

    subgraph UPPER["上层编排 · 会删除 devices 行的入口"]
        AUTH["AuthModule"]
        ACCOUNT["AccountModule"]
        ADMIN["AdminModule"]
    end

    subgraph DOMAIN["领域模块 · 依赖只向下"]
        E2E["E2eModule"]
        CALL["CallModule"]
        MSG["MessageModule"]
        KEYS["KeysModule"]
        GROUP["GroupModule"]
        BURN["BurnSettingModule"]
        PUSH["PushModule"]
    end

    subgraph GLOBAL["@Global 模块 · 不出现在任何 imports 里"]
        AUTHCACHE["AuthCacheModule"]
        TOKEN["TokenModule"]
        EVENTS["EventsModule"]
        AUDIT["AuditModule"]
        OSS["OssModule"]
    end

    APP --> UPPER
    APP --> DOMAIN
    APP --> GLOBAL

    AUTH -->|"下线/退出前关闭加密会话"| E2E
    AUTH -->|"删除设备级公钥"| KEYS
    AUTH -->|"结束该设备进行中的通话"| CALL
    ACCOUNT -->|"停用/注销前回收加密会话"| E2E
    ACCOUNT -->|"注销时解散其群主的群"| GROUP
    ADMIN -->|"强制下线前回收加密会话"| E2E
    ADMIN -->|"管理端动作留痕 · 冗余边"| AUDIT
    E2E -->|"会话删除前结束其上通话"| CALL
    CALL -->|"通话记录走 sendMessage"| MSG
    MSG -->|"附件直传 · 冗余边"| OSS
    MSG -->|"未传 ttl 解析默认值"| BURN
    MSG -->|"离线成员极光推送"| PUSH
```

图：模块级依赖方向。箭头即 NestJS `imports` 方向，共 12 条；`EventsGateway` 由 `@Global` 的 `EventsModule` 提供，所以 `CallModule` 里只 import `MessageModule`，看不到任何 `EventsModule` 边。

| # | 边 | 为什么 |
| --- | --- | --- |
| 1 | `AuthModule → E2eModule` | 移除设备 / 退出登录前关闭该设备绑定的私密会话（`E2eService.closeSecretChatsBoundTo`，reason 为 `device_removed` / `logout`） |
| 2 | `AuthModule → KeysModule` | 同一路径删除该设备的设备级公钥；`KeysService` 导出 |
| 3 | `AuthModule → CallModule` | 同一路径调 `callService.endByDevice(deviceId)` 结束该设备参与的通话（V7.0） |
| 4 | `AccountModule → E2eModule` | 停用账号（会删掉该用户全部 `devices` 行）与软删除账号之前，按设备逐个回收其绑定的私密会话 |
| 5 | `AccountModule → GroupModule` | 注销账号时级联解散其为群主的群；`GroupService` 注释确认「无反向依赖」 |
| 6 | `AdminModule → E2eModule` | 管理端强制下线设备（`forceOfflineDevice`）时先回收该设备绑定的私密会话，再删设备行 |
| 7 | `AdminModule → AuditModule` | 管理端动作留痕（**冗余边**，见下） |
| 8 | `E2eModule → CallModule` | 私密会话物理删除前，先 `endByConversation(conversationId, 'session_closed')` 结束其上的通话（V7.0） |
| 9 | `CallModule → MessageModule` | 通话结束时的「通话记录」不是新表，而是走 `MessageService.sendMessage(type: 'call')`，从而自动继承焚毁/回执/WS 推送（V7.0） |
| 10 | `MessageModule → OssModule` | 附件直传/删除复用 `OssService`（**冗余边**，见下） |
| 11 | `MessageModule → BurnSettingModule` | 发送消息未显式传 `ttl` 时按「按人设置」解析默认值 |
| 12 | `MessageModule → PushModule` | 发送后给离线成员推极光（异步、不阻塞，`notifyNewMessage` 不 `await`） |

### E2eModule 的三条「反向依赖」：为什么安全，以及哪里会破

`E2eModule` 是私密会话生命周期的**唯一所有者**：会话行的创建、状态流转，以及「关闭 = 物理删除」这套语义全部封在它内部的 `E2eService` 里（业务细节见 [私密会话（Secret Chat）](../workflows/secret-chat-e2e.md)，本页不重复）。

于是所有**会让 `devices` 行消失的路径**都必须反过来调用它。仓库里一共有三个这样的入口模块：

- `AuthModule`：`removeDevice` / `logout`；
- `AccountModule`：停用账号（`toggleAccountStatus('disabled')` 会删除该用户全部设备记录）、软删除账号；
- `AdminModule`：`AdminMessageService.forceOfflineDevice`（管理端强制下线）。

它们在删设备行之前都要先调 `E2eService.closeSecretChatsBoundTo(deviceId, 'device_removed')`，否则会话行会残留成「任何设备都看不见、却又以 `E2E_PAIR_EXISTS` 阻断双方重新配对」的僵尸记录。这正是 `E2eModule` 必须 `exports: [E2eService]`、且上述三个模块各自在 `imports` 里显式写上 `E2eModule` 的原因 —— 与 `EventsGateway` 的处理方式正好相反（`EventsModule` 是 `@Global()`，谁都不写 import）。

说它「反向」，是因为依赖方向在**分层语义**上是上游依赖下游：Auth / Account / Admin 是编排「删设备」这一动作的上层模块，`E2eModule` 是被它们调用的下层领域模块。**方向仍然是上层 → 下层，所以不构成循环**：

- `E2eModule` 只依赖两处：`CallModule`（删会话前结束其上通话）、以及两个 `@Global` 模块的 `EventsGateway` 与 `OssService`；
- `CallModule` 只依赖 `MessageModule`；`MessageModule` 只依赖 `BurnSettingModule`、`PushModule` 与 `@Global` 的 `OssModule`；
- `KeysModule`、`GroupModule`、`BurnSettingModule`、`PushModule` 是叶子（零 `imports`），`AuthModule` / `AccountModule` / `AdminModule` / `E2eModule` 这条链上没有任何模块 import 它们。

因此整张图仍是有向无环图，`forwardRef` 出现次数为 0。**需要守住的边界**：如果哪天 `E2eService` 反过来需要账号或管理端能力（例如在关闭会话时调 `AccountService` / `AdminMessageService`），会立刻形成 `AccountModule ↔ E2eModule` 与 `AdminModule ↔ E2eModule` 两个环，必须引入 `forwardRef` —— 一旦出现，这条原本清晰的「上层编排 → 领域服务」的单向纪律就失效了。同理，每新增一条删除设备的入口（比如未来的「批量清理僵尸设备」任务模块），就要再加一条 `→ E2eModule` 的边，图会持续长胖；这仍然比让 `E2eModule` 变成 `@Global` 更可取（见第五节）。

### 两条容易看错的边

- `MessageModule → OssModule` 与 `AdminModule → AuditModule` 指向的模块**本身已经是 `@Global()`**，所以这两行 `imports` 在功能上是冗余的，但它们是**真实存在的源码边** —— 不要因为 `@Global` 就断言「模块图里没有这条依赖」；反过来说，删掉这两行也不会报错（这正是 `@Global` 让图变得不可信的地方）。注意紧挨着 `AdminModule → AuditModule` 的 `AdminModule → E2eModule` **不是**冗余边：`E2eModule` 没有 `@Global()`，删掉它 `AdminMessageService` 会注入失败。
- `CallModule → MessageModule` 是**单向**的，这条方向是硬约束：一旦 `MessageModule` 反过来需要 `CallService`（例如发消息时查通话状态），就会形成 `CallModule ↔ MessageModule` 循环，必须引入 `forwardRef`。改动前请先想清楚是否值得打破「零 `forwardRef`」这个性质。

### 为什么通话记录要绕道 `MessageModule`

`CallService.writeRecord()` 只发一条摘要消息（`语音通话 · 01:23` / `视频通话 · 未接听`），不新建实体、不新建模块能力，于是「通话记录随会话焚毁或私密会话关闭一起物理删除」这条语义自动成立；写入失败只 `warn` 不抛错，因为会话可能刚被并发删除，不能影响信令主流程。这也解释了为什么 `CallModule` 只 import 一个模块。

## 四、WS 管线在模块图上的落位：`@Global` 的 `EventsModule`

第二条全局管线完全不在 `imports` 上：

- `EventsGateway` 由 `EventsModule` 提供并导出，而 `EventsModule` 标了 `@Global()`，因此**任何模块都不需要在 `imports` 里写 `EventsModule`**，只要构造函数注入 `EventsGateway` 即可。消息、会话、群组、频道、公告、App 版本、私密会话、通话、认证、管理端都这么用。
- 网关只做**服务端 → 客户端**的单向推送：客户端不提交业务事件，所有写操作仍走 REST（享受校验管道、限流、审计）。
- 握手鉴权在 `handleConnection` 里自己做（`TokenService` 验签 + 账号 `active` + 签发设备记录仍存在），**不经过全局 `APP_GUARD` 链**；所以「停用账号 / 下线设备」对已建立的 WS 连接同样具备吊销语义的唯一原因是重连时会被拒。
- 路径 `/api/v1/socket.io`：同一个 `/api/v1` 字符串被硬编码在网关装饰器里，与 `setGlobalPrefix` 对齐（改前缀会同时打断 REST、WS 与强制改密白名单三处）。

```mermaid
flowchart TD
    ROOT["AppModule"]
    ROOT -->|"providers: APP_GUARD / APP_INTERCEPTOR / APP_FILTER"| HTTP["HTTP 管线 · 5 个全局提供者"]
    ROOT -->|"imports: 平铺 24 个模块类"| MODS["业务模块 Controller / Service"]
    HTTP --> MODS
    WS["WS 客户端 · path /api/v1/socket.io"] --> GEV["EventsGateway · @Global EventsModule"]
    GEV -->|"握手指派房间 user:{id} / device:{id}"| WS
    MODS -->|"emitToUsers / emitToDevices"| GEV
```

图：两条全局管线如何挂在同一张模块图上 —— HTTP 管线在 `AppModule.providers`，WS 管线在 `@Global` 的 `EventsModule`，两者都不体现在业务模块的 `imports` 里。

房间模型、事件清单与在线状态维护见 [实时事件网关](./realtime-events.md)；通话信令「HTTP 进、WS 出」的路径见 [通话信令](../workflows/call-signaling.md)。

## 五、`@Global` 是本仓库的主要解耦手段（以及它的代价）

五个模块标了 `@Global()`：`AuthCacheModule`、`TokenModule`、`EventsModule`、`AuditModule`、`OssModule`。结果就是十余个 service 直接 `import { EventsGateway }` / `OssService` / `AuditService` 并构造函数注入，**模块文件里看不到任何对应 import**。

这条捷径的代价必须写清楚：模块图**不再能表达「谁依赖推送 / 谁依赖审计 / 谁依赖对象存储」**。新增一个会推 WS 事件的模块时，`imports` 不会变，编译也不会报错，只有在运行时缺 provider 才会炸；依赖关系只能靠 grep 构造函数参数重建（本页第三节的边表就是这样得到的）。

反过来说，`EventsGateway` 与 `OssService` 之所以能全局，是因为它们的依赖极少（`TokenService` + `DataSource`；纯 env 配置），没有把巨型依赖树带进全局作用域。给新的 `@Global` 模块前先确认这一点 —— `CallModule` 就**没有**被标 `@Global`，而是老老实实 `exports: [CallService]` 让上游按需 import；`E2eModule` 同样如此（`exports: [E2eService]`），否则三条「删设备」边连「有这个依赖」都看不出来。

## 六、进程内定时任务

`ScheduleModule.forRoot()` 打开后，仓库里有 **6 个 `@Cron` 方法，分布在 4 个 provider 里**，全部长在业务模块的 `providers` 链上，靠进程活着：

| 作业 | 位置 | 频率 | 做什么 |
| --- | --- | --- | --- |
| `CallService.sweepTimeouts` | `CallModule`（cron 直接写在业务 service 上） | 每分钟 | ① `state=ringing` 且 `created_at` 超过 `CALL_RING_TIMEOUT_SECONDS`（默认 45s）→ `missed`，并给主叫推 `call:rejected(reason=timeout)`；② `state=active` 且 `accepted_at` 超过 `CALL_MAX_HOURS`（默认 4h）→ `ended(reason=timeout)`。单批上限 100 |
| `PresenceScheduler.sweepOffline` | `AuthModule` | 每分钟 | 把 `is_online=1` 且 `socket_count<=0` 且 `last_active_at` 超过 `ONLINE_TTL_SECONDS`（默认 150s）的设备置离线，并按用户合并广播 `device:offline`；单批上限 500 |
| `BurnScheduler.markDestroyed` | `MessageModule` | 每分钟 | 两阶段销毁的**阶段①**：只标记 `is_destroyed=1`，命中「兜底到期」与「阅读完成」两条规则，单批 500，并广播 `message:destroyed` |
| `BurnScheduler.purgeSweep` | `MessageModule` | 每小时 | **阶段②**兜底：调 `DestroyService.purgeConfirmedOrExpired()` 推进真删除（`ACK_FALLBACK_DAYS` 到期强制删） |
| `E2eService.closeGoneDeviceChats` | `E2eModule` | 每小时 | 僵尸私密会话清理：绑定设备记录已消失、或最后活跃超过 `E2E_DEVICE_GONE_DAYS`（默认 7 天）→ 以 `device_gone` 关闭会话；单批 200 |
| `E2eService.expirePendingRequests` | `E2eModule` | 每 10 分钟 | `e2e_state=pending` 且创建超过 `PENDING_TTL_DAYS`（7 天）的请求直接删行；单批 200 |

`CallService` 是唯一把 `@Cron` 写在**业务 service** 内部的（其余三个都拆出了独立的 `*.scheduler.ts` / 服务方法），并且用 `private sweeping = false` 做**单进程重入保护**：上一轮还没跑完就直接 return。这点在单实例下足够，多实例下不成立（见下节）。

「阶段①只标记、不删除」这个设计意味着**焚毁语义不依赖定时器的精确性**：即使进程停摆一段时间，过期消息也只是晚一点被标记，数据不会丢。但反过来说，进程若长期不跑，`is_destroyed` 永不推进，消息就一直可见 —— 定时任务是功能的一部分，不是清理工具。通话清扫同理：`sweepTimeouts` 停摆时，振铃中的通话会一直停在 `ringing`（`assertNotBusy` 会让双方都「忙线」），通话记录也不会写。

`PresenceScheduler` 的注释里留了一处与代码已不完全一致的表述（说断开时只减 `socket_count`），实际 `EventsGateway.handleDisconnect` 已经在计数归 0 时**立即置离线**，清扫任务退化为「覆盖断连事件丢失」的兜底。改这一块时以网关代码为准。

## 七、单实例前提：一处假设，六处后果

整个应用**没有一处跨进程共享的运行时状态**（`@Global` 的都是进程内单例，MySQL 是唯一共享存储）。这在单实例下完全成立，`docker-compose.yml` 也只定义了 `mysql` + 单个 `app` 服务。但把它横向扩成两个副本时，下面几处会各自以不同方式出错：

| 状态 | 位置 | 单实例语义 | 多实例下实际行为 |
| --- | --- | --- | --- |
| 鉴权缓存 | `AuthCacheService` 的 `Map`，TTL `AUTH_CACHE_TTL_MS`（默认 30s） | 踢设备/停用账号后 `invalidate()` 只清本进程，全部请求立刻生效 | `invalidate()` 只清**当前副本**；另一副本缓存里仍旧数据，直到 30s TTL 自然过期。表现为「管理员停用了账号，用户还能继续操作最多 30 秒」，且行为随请求被路由到哪个副本而抖动 |
| 限流计数 | `ThrottlerModule` 默认进程内存储 | 每 IP 每分钟 300 次是**全局**上限 | 变成「每 IP 每副本每分钟 300 次」，实际放行量按副本数线性放大。登录 5 次/60s 的爆破防线、通话建链 10 次/60s 的防抖都同理被稀释成 N 倍 |
| socket.io 广播 | `EventsGateway.server`，无 Redis adapter | `server.to(room).emit()` 覆盖全部在线连接 | `emitToUsers` / `emitToDevices` 只覆盖**连在当前副本上的** socket。用户在 A 副本建立连接、消息从 B 副本发出时，推送静默丢失（消息已写库，所以只表现为「要刷新才看到」） |
| **通话信令** | `CallService` 全部经 `emitToDevices` 推 `call:incoming` / `accepted` / `rejected` / `ended` / `ice` | 被叫设备一定能收到振铃 | 通话是**HTTP 进、WS 出**：`POST /calls` 落在 A 副本，被叫的 socket 连在 B 副本 → 对方永远不响铃；接听/ICE/挂断的反向事件同样可能推不到。比消息推送更致命 —— 消息只是延迟可见，通话**根本没有建立的机会**，且没有补偿路径 |
| 定时任务 | `@Cron` | 每个作业每分钟跑一次 | **每个副本各跑一次**：`PresenceScheduler` 重复广播 `device:offline`，`BurnScheduler` 阶段①重复标记（幂等，可容忍），阶段②真删除会被并发推进；`CallService.sweeping` 只是进程内的布尔量，两个副本会**同时**清扫同一批通话，而 `finish()` 既不重新校验状态也不加行锁，于是同一通电话可能被推进两次并**重复写一条通话记录消息** |
| 通话状态本身 | `calls` 表 + `devices.is_online` 列 | 忙线判断、被叫设备选择、状态机迁移都读 DB | **这一层在多副本下仍然正确**：`assertNotBusy`（同用户/同会话只能一通）、`pickCalleeDevice`（按 `is_online`、`last_active_at` 选设备）、状态迁移都是数据库行上的判断，不依赖进程内内存 |

值得注意的是 `devices.socket_count` 是**数据库列**，多实例下各副本的 `increment`/`decrement` 仍打在同一个行上，所以在线计数本身仍然正确 —— 错的只是「房间广播」与「作业执行次数」。`docs/ONLINE_PRESENCE.md` 的风险表、`docs/CALL_ENCRYPTION.md` §12 与 `loadtest/README.md` 都把 socket.io Redis adapter 与「Redis 共享态」列为待办，尚未实现。

要在多实例下保持正确，需要的改动是：`AuthCacheService` 换 Redis（`get`/`set`/`invalidate` 三方法语义已按可替换设计）、`ThrottlerModule` 配外置 `ThrottlerStorage`、socket.io 挂 Redis adapter（通话信令依赖它才成立）、定时任务加分布式锁或拆成独立 worker（通话清扫尤其需要，因为它会写业务数据）。这些都不在仓库里。

## 八、部署形态

镜像分两阶段（[`Dockerfile`](../../Dockerfile)）：`builder` 用 `npm ci` 装全量依赖 + `nest build`，再 `npm prune --omit=dev`；`runner` 只拷 `dist` + 生产 `node_modules` + `package.json`。运行时是 `node:20-alpine`、非 root 用户 `app`、`tini` 当 PID 1 收僵尸进程，`CMD ["node", "dist/main.js"]`。

健康检查打的是 **HTTP** `GET /api/v1/health`（镜像内与 `docker-compose.yml` 都是），而 `/health` 由 [`AppController`](../../src/app.controller.ts) 提供并标了 `@Public()` —— 不走 `JwtAuthGuard`，但**照样经过 `ThrottlerGuard`**，也照样被 `TransformInterceptor` 包成 `{ code: 0, data: { status, timestamp } }`。pino 的 `autoLogging.ignore` 特意排除了这个路径，避免每分钟的健康探针刷日志。

`docker-compose.yml` 定义两个服务：`mysql`（`mysql:8.0`、utf8mb4、`/docker-entrypoint-initdb.d` 首次启动初始化脚本）与 `app`（`depends_on` 等 mysql healthcheck 通过）。`app` 侧把 `JWT_SECRET` / `JWT_REFRESH_SECRET` / `DESTROY_RECEIPT_SECRET` 标成**必需变量**（`${VAR:?...}` 语法），缺失时 `docker compose up` 直接失败而不是启动一个密钥为空的实例；`DB_SYNC` 默认 `false`；`SWAGGER_ENABLED` 默认 `false`；上传目录挂成命名卷 `app_uploads`。生产拓扑上还有一层反向代理（AGENTS.md 记录 `fenxin-backend` 由 `fenxin-frontend` 反代），因此 `app.listen` 不处理 TLS。

**一个容易踩的通话配置坑**：compose 的 `app.environment` 里**没有** `STUN_URLS` / `TURN_URLS` / `TURN_SECRET` / `TURN_TTL_SECONDS` / `CALL_RING_TIMEOUT_SECONDS` / `CALL_MAX_HOURS`，也没有 `env_file`。也就是说按当前 compose 起容器，这些变量全部取代码默认值 —— `GET /api/v1/calls/turn-credentials` 会以 `turn_enabled=false` 返回（只可能下发已配置的 STUN，通常为空，前端只剩 host 候选），振铃超时固定 45s、最长通话 4h。要跑通跨网段通话必须在 compose 里补 `TURN_*`（同时 `.env.example` 已在调用侧列好这几项）。中继本身的部署见 [TURN/STUN 与 coturn](../integrations/turn-stun-coturn.md)。

**配置热更新的边界**：绝大多数 env 在**请求时**读取（`process.env.X` 散落在 service 里，`TurnService` 的 `stunUrls()`/`turnUrls()`/`enabled()` 也是每次调用现读），改 `.env` 必须重启容器才生效 —— `PushService.onModuleInit` 专门打印推送配置状态，就是为了消除「改了 env 没重启，表现为静默不推」这一类误判。例外是 `AuthCacheService` 的 TTL 与 `OssService` 的 client，它们在**构造函数里一次性读取**。

## 九、测试边界

Jest 配置（[`jest.config.js`](../../jest.config.js)）排除 `/e2e/`、把 `src/**/*.module.ts`、`src/main.ts` 排除出覆盖率统计 —— 这是诚实的：**模块装配与依赖方向本身没有被任何测试覆盖**，仓库里也没有 `Test.createTestingModule` 创建 `AppModule` 的集成测试。`test/jest.setup.ts` 只注入 JWT 密钥与 `AUTH_CACHE_TTL_MS=0`（让单元测试的鉴权缓存确定性地关闭）。

具体到通话能力：业务逻辑是有单测的 —— `test/modules/call/call.service.spec.ts` 覆盖发起鉴权（非成员、群聊、私密会话未建立、非绑定设备、对端离线、忙线）、私密会话双向选设备、接听/拒接/挂断/幂等，以及 `sweepTimeouts` 的振铃超时、`endByDevice`、`endByConversation`；`test/modules/call/turn.service.spec.ts` 覆盖 TURN 凭据派生与「无 STUN/TURN 配置时不抛错」的降级。但**这些测试都是直接 new 出 service 并注入 mock**，所以 `CallModule` 是否真的被 `AuthModule` / `E2eModule` import、`AccountModule` / `AdminModule` 会不会漏掉 `E2eModule`（当前两条边都在，但删掉一行没有任何测试会红）、`CallService` 是否真的能从 `MessageModule` 拿到 `MessageService`，都没有测试能拦住。

这意味着：改 `AppModule` 的 `imports` / `providers` 顺序、改 `main.ts` 的 bootstrap 顺序、给某个模块加/删一行 `imports`，都不会被任何测试拦住 —— 回归只会体现在端到端行为上（最典型的是启动时 NestJS 的「Nest can't resolve dependencies」直接崩溃，那也只有在真正 boot 应用时才会暴露）。这一层唯一的护栏是 `npm run lint`（`tsc --noEmit`）与手工验证。相关测试分层见 [测试策略](../testing/test-strategy.md)。

## 扩展点 Checklist

想加一个新领域模块时，按这个顺序检查：

1. 新建 `src/modules/<name>/<name>.module.ts`，`controllers` + `providers`；实体放 `src/entities/*.entity.ts`（通配加载，无需改 `TypeOrmModule`）。
2. 需要推送事件 → 直接注入 `EventsGateway`，**不要**在 `imports` 里加 `EventsModule`（它已 `@Global`）。通话模块就是这么做的。
3. 需要鉴权 → 默认就有（全局 `JwtAuthGuard`）。要公开就在方法/类上 `@Public()`；要管理端就 `@Roles('admin')`；敏感写接口在控制器上加 `@Throttle` 单独收紧（参考 `CallController` 的建链 10 次/60s）。
4. 需要导出给别的模块用 → 在 `exports` 里显式列出，并在下游模块 `imports` 里引用（参考 `BurnSettingModule` → `MessageModule`、`E2eModule` → `AuthModule`/`AccountModule`/`AdminModule`、`CallModule` → `AuthModule`/`E2eModule`）；**不要**为了省一行 `imports` 就标 `@Global()`。
5. 需要「被其它模块强制结束 / 回收」这类反向调用能力 → 导出 service 方法而不是事件（参考 `CallService.endByDevice` / `endByConversation`、`E2eService.closeSecretChatsBoundTo`），并保持单向依赖：新增一条「谁在某动作前要先调它」的边之前，先确认对方模块不会反过来 import 你（`forwardRef` 目前在仓库里是 0 次，别做第一个）。
6. 在 `AppModule.imports` 里追加模块类 —— 这是唯一必须改根模块的地方。
7. 有后台作业 → 用 `@Cron`（`ScheduleModule` 已全局打开），并想清楚多副本会重复执行、是否会重复写业务数据（`CallService.sweepTimeouts` 是现成的反面教材）。
8. 有新的必需 env → 同步加进 `.env.example` 与 `docker-compose.yml` 的 `app.environment`，参考 `JWT_SECRET` 用 `${VAR:?}` 让缺失变成立即失败；可选能力（如 `TURN_*`）漏加 compose 不会报错，但会在容器里静默退回默认值。

相关：请求链路细节见 [请求管线](./request-pipeline.md)，WebSocket 与房间模型见 [实时事件网关](./realtime-events.md)，私密会话的关闭/回收语义见 [私密会话（Secret Chat）](../workflows/secret-chat-e2e.md)，通话信令与状态机见 [通话信令](../workflows/call-signaling.md)，表结构与迁移见 [持久化模型](./persistence-model.md)，env 全表见 [配置](../operations/configuration.md)，部署与多实例见 [部署](../operations/deployment.md)，本地起服务见 [快速开始](../quickstart.md)。
