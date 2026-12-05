---
type: architecture
title: 系统概览 — 单体进程、模块依赖图与三条跨模块协作通道
description: 焚信后端的运行形态（单进程同时承载 REST、WebSocket、Cron 与管理端）、AppModule 的模块依赖图与「无循环依赖」约束、三条跨模块协作通道，以及设备生命周期等强制联动点为何决定了模块图形状、单实例假设在哪里会碎。
tags: [architecture, nestjs, module-graph, bootstrap, global-modules, single-instance, module-coupling, deployment]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-05T16:47:42.423Z
sources:
  - id: openwiki-source-5f5b95b3d6a215fa02ceb945
    resource: repo://.env.example
  - id: openwiki-source-b79fbbd921df689b4bbdc82f
    resource: repo://docker-compose.yml
  - id: openwiki-source-bb1ebe868e35e9e500714501
    resource: repo://Dockerfile
  - id: openwiki-source-fc283225a65b356b2a30a8bd
    resource: repo://docs/ER_DIAGRAM.md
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
  - id: openwiki-source-0b835da2a1363844e36bb071
    resource: repo://src/database/migrations/1768300000000-AddCalls.ts
  - id: openwiki-source-dfce0906732bec6aeb0eece9
    resource: repo://src/database/seed.service.ts
  - id: openwiki-source-e18a142351fdc06d175ff04f
    resource: repo://src/entities/call.entity.ts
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
generated: { by: "openwiki/0.9.0", at: "2026-12-05T16:47:42.423Z" }
---

# 系统概览 — 单体进程、模块依赖图与三条跨模块协作通道

整个后端是**一个进程、一个 NestJS 应用**：入口 [`src/main.ts`](../../src/main.ts) 的 `bootstrap()` 创建唯一的根模块 [`AppModule`](../../src/app.module.ts)，`AppModule` 再一次性平铺 `import` 全部业务模块。没有微服务、没有消息队列、没有 Redis —— 跨模块协作只有三种形态，本页称为**三条通道**：NestJS 依赖注入、共享的 MySQL 行、进程内 WS 事件广播。

这个形态几乎决定了全部运维假设：定时任务留在进程里、鉴权缓存是 `Map`、socket.io 没有跨实例适配器、限流计数按进程算。本页先讲「怎么装起来的」，再讲「模块之间靠什么连在一起」，最后讲「为什么只能跑一个实例」。各领域的业务规则不在这里重复，只保留边界与联动点并链到对应页面。

## 一、运行形态：一个进程，四种入口

| 入口 | 实现 | 边界说明 |
| --- | --- | --- |
| REST `/api/v1/**` | `main.ts` 的 `setGlobalPrefix('api/v1')` + 全局守卫链 | 全部业务模块的 controller，见 [请求管线](./request-pipeline.md) |
| WebSocket | [`EventsGateway`](../../src/modules/events/events.gateway.ts)，socket.io 挂在同一 HTTP server 上 | 房间模型见 [实时事件网关](./realtime-events.md) |
| 定时任务 | `ScheduleModule.forRoot()` + 6 个 `@Cron` 方法 | 无独立 worker、无队列，见本文第五节 |
| 管理端 REST | `@Roles('admin')` 装饰的 controller，分布在 `Admin` / `Account` / `Announcement` 等模块 | **同一进程、同一条守卫链**，只靠角色区分，权限模型见 [请求管线](./request-pipeline.md) |
| 静态附件 `/uploads` | `ServeStaticModule`，`maxAge: 30d` + `immutable` | 附件本地兜底，对象存储路径见 [上传与存储](../integrations/upload-and-storage.md) |

换句话说：**管理端不是独立的部署单元，Cron 不是独立的部署单元，WS 也不是**。这三者与业务 REST 共享同一个 `DataSource`、同一个 DI 容器、同一个进程生命周期 —— 这是理解后面所有约束的前提。

## 二、bootstrap 的装配顺序

`main.ts` 只做一件事：按固定顺序把 HTTP 服务器层面的关注点挂到应用上。顺序有意义 —— 前缀影响守卫里的正则、CORS 要在监听前设置、Swagger 依赖已创建的应用实例。

| 步骤 | 代码 | 说明 |
| --- | --- | --- |
| 1 | `fs.mkdirSync(uploadDir, { recursive: true })` | 先确保 `UPLOAD_DIR`（默认 `./uploads`）存在，`ServeStaticModule` 与上传接口都依赖它 |
| 2 | `DB_SYNC=true` 时打印显式警告 | 不退出（兼容首次建库），但把「会删掉迁移建的索引与生成列」写在启动日志里 |
| 3 | `NestFactory.create(AppModule, { bufferLogs: true })` + `app.useLogger(app.get(PinoNestLogger))` | 先缓冲日志再统一交给 pino，保证容器启动期日志也是结构化 JSON |
| 4 | `app.setGlobalPrefix('api/v1')` | 所有 REST 路由统一前缀；socket.io 的 `path` 与 `FORCE_CHANGE_PWD_WHITELIST` 正则里都**硬编码**了这个字符串 |
| 5 | `app.useGlobalPipes(new ValidationPipe({ whitelist, transform, enableImplicitConversion }))` | DTO 之外的字段被剥掉，因此身份信息只能来自 token 而不能来自 body（设备 ID 一律取自 JWT） |
| 6 | `app.enableCors({ origin, credentials: true })` | 白名单来自 `CORS_ORIGINS`；含 `*` 时用 `origin: true` 反射（带凭证模式下不能用字面 `*`）；为空则 `false` |
| 7 | `SWAGGER_ENABLED=true` 时挂 `/api-docs` | 优先加载仓库根目录手工维护的 `openapi.yaml`（文件缺失才回退装饰器自动生成） |
| 8 | `app.listen(PORT \|\| 9091)` | 端口默认 9091，与 `Dockerfile` 的 `EXPOSE` / compose 的端口映射一致 |

关键分界：**`main.ts` 管 HTTP 服务器层面，`app.module.ts` 管请求处理链路**。守卫、拦截器、过滤器不是在这里 `useGlobalXxx` 注册的，而是通过 `APP_GUARD` / `APP_INTERCEPTOR` / `APP_FILTER` 令牌在 `AppModule.providers` 里注册为 DI 全局提供者 —— 只有这样它们才能注入 `Reflector`、`DataSource`、`TokenService`、`AuthCacheService`。

## 三、AppModule：三层职责

`AppModule` 同时承担三件事，改它等于同时改这三层：

**① 进程级基础设施**

| 注册项 | 配置 | 关键点 |
| --- | --- | --- |
| `LoggerModule.forRoot`（nestjs-pino） | 级别 `LOG_LEVEL` 或 prod=info/dev=debug；`LOG_PRETTY` 或非 production 时挂 `pino-pretty` | `genReqId` 优先复用上游 `X-Request-Id` / `X-Correlation-Id` 并回写响应头，否则生成 UUID；`/api/v1/health` 不进访问日志；4xx→warn、5xx→error |
| `TypeOrmModule.forRoot` | `mysql`，`charset: utf8mb4`，`entities: join(__dirname, '/**/*.entity{.ts,.js}')` | `synchronize` 由 `DB_SYNC` 决定，默认 `false`；实体按目录通配加载，因此**新增实体文件不需要改 `AppModule`** |
| `ScheduleModule.forRoot()` | — | 打开 `@Cron` 支持，进程内定时任务是本仓库唯一的「后台作业」机制 |
| `ThrottlerModule.forRoot([{ ttl: 60000, limit: 300 }])` | 每 IP 每分钟 300 次 | 使用**默认进程内存储**，没有配置 `ThrottlerStorage`；敏感接口在 controller 上单独收紧 |
| `ServeStaticModule.forRoot` | `serveRoot: '/uploads'`，`maxAge: '30d'` + `immutable` | 文件名为 UUID、内容不可变，所以可以强缓存 |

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
- **`RolesGuard` 必须在 `JwtAuthGuard` 之后**：`RolesGuard` 直接读 `req.user.role`，而 `req.user` 只有 `JwtAuthGuard` 会写。顺序颠倒会让所有 `@Roles('admin')` 接口对管理员也 403。NestJS 按 `APP_GUARD` 数组顺序执行，所以这个顺序是锁在源码数组里的隐式契约。

还有一层顺序约束来自 NestJS 本身：**守卫先于管道**。因此非法 token 拿到的是 401，而不是 DTO 校验细节 —— 攻击者无法通过报错探测参数结构。

**③ 模块清单** —— **24 个模块类**直接平铺在 `imports` 里（`src/modules/*/` 下 23 个，另加 `src/common/cache/` 的 `AuthCacheModule`），没有父级 feature module 分层。代价是：想知道「某接口归属哪个模块」只能看 `src/modules/*/`。

其中 `SeedService` 是唯一直接列在根模块 `providers` 里的业务类，实现 `OnApplicationBootstrap`：系统内不存在任何 `admin` 时按 `INITIAL_ADMIN_PHONE` 创建初始管理员（密码留空则随机生成并**只打印一次**到启动日志）。它是幂等的 —— 已有 admin 就直接 return。引导细节见 [引导与初始管理员](../operations/bootstrap-and-admin.md)。

## 四、模块依赖图

大部分模块是「controller + service + `TypeOrmModule` 全局注入的 `DataSource`」，彼此不 import。真正写在某个模块 `imports` 里的跨模块边共 **12 条**，全部单向，且全仓库 `forwardRef` 出现次数为 **0**：

```mermaid
flowchart TD
    APP["AppModule 根模块"]

    subgraph GLOBAL["@Global 全局模块 — 不写 import 也能注入"]
        AUTHCACHE["AuthCacheModule"]
        TOKEN["TokenModule"]
        EVENTS["EventsModule"]
        AUDIT["AuditModule"]
        OSS["OssModule"]
    end

    subgraph FEATURE["业务模块 — 24 个全部平铺在 AppModule.imports"]
        AUTH["AuthModule"]
        E2E["E2eModule"]
        KEYS["KeysModule"]
        CALL["CallModule"]
        MSG["MessageModule"]
        BURN["BurnSettingModule"]
        PUSH["PushModule"]
        ACCOUNT["AccountModule"]
        GROUP["GroupModule"]
        ADMIN["AdminModule"]
        REST["Contact / Conversation / Channel / Upload / Stats / Announcement / Feedback / AppVersion / Presence"]
    end

    APP --> GLOBAL
    APP --> FEATURE

    AUTH -->|"删设备时结束该设备参与的通话"| CALL
    AUTH -->|"删设备时关闭其绑定的私密会话"| E2E
    AUTH -->|"删设备级公钥"| KEYS
    E2E -->|"硬删除会话前结束其上通话"| CALL
    CALL -->|"通话记录复用 sendMessage 落库"| MSG
    MSG -->|"未传 ttl 时解析按人默认值"| BURN
    MSG -->|"离线成员极光推送"| PUSH
    MSG -->|"附件直传与删除"| OSS
    ACCOUNT -->|"停用或注销时关闭其全部设备私密会话"| E2E
    ACCOUNT -->|"注销时级联解散其为群主的群"| GROUP
    ADMIN -->|"强制下线设备前关闭其私密会话"| E2E
    ADMIN -->|"管理端动作留痕"| AUDIT
```

图注：箭头方向即 `imports` 方向。`EventsGateway` 由 `@Global` 的 `EventsModule` 提供，所以 `CallModule` 里只 import `MessageModule`，图上根本看不到 `EventsModule` 这条边。

| 边 | 为什么存在 | 导出项 |
| --- | --- | --- |
| `AuthModule → E2eModule` | 设备被移除 / 退出登录 → 关闭该设备绑定的私密会话 | `E2eService` |
| `AuthModule → KeysModule` | 同一场景 → 删除设备级公钥，防止再被当作加密目标 | `KeysService` |
| `AuthModule → CallModule` | 同一场景 → `callService.endByDevice(deviceId)` 结束该设备参与的通话 | `CallService` |
| `E2eModule → CallModule` | 私密会话物理删除前先 `endByConversation(conversationId, 'session_closed')` | `CallService` |
| `CallModule → MessageModule` | 通话记录不是新表，而是走 `MessageService.sendMessage(type: 'call')`，自动继承焚毁/回执/WS 推送 | `MessageService` |
| `MessageModule → BurnSettingModule` | 发送消息未显式传 `ttl` 时按「按人设置」解析默认值 | `BurnSettingService` |
| `MessageModule → PushModule` | 发送后给离线成员推极光（不 `await`，不阻塞主流程） | `PushService` |
| `MessageModule → OssModule` | 附件直传 / 删除复用 `OssService` | `OssService` |
| `AccountModule → E2eModule` | 停用 / 注销账号会批量删除设备 → 必须先关闭这些设备绑定的私密会话 | `E2eService` |
| `AccountModule → GroupModule` | 注销账号级联解散其为群主的群 | `GroupService` |
| `AdminModule → E2eModule` | 管理端「强制下线设备」= 删设备记录 → 同样要先关闭其私密会话 | `E2eService` |
| `AdminModule → AuditModule` | 管理端动作留痕 | `AuditService` |

三条容易看错的边：

- `MessageModule → OssModule` 与 `AdminModule → AuditModule` 指向的模块**本身已经是 `@Global()`**，所以这两行 `imports` 在运行时是冗余的，但它们是**真实存在的源码边** —— 不要因为 `@Global` 就断言「图里没有这条依赖」；反过来说，删掉这两行也不会报错（这正是 `@Global` 让图变得不可信的地方）。
- `CallModule → MessageModule` 是**单向**的，这条方向是硬约束：一旦 `MessageModule` 反过来需要 `CallService`（例如发消息时查通话状态），就会形成 `CallModule ↔ MessageModule` 循环，必须引入 `forwardRef`。当前 `forwardRef` 计数为 0，改动前请先想清楚是否值得打破这个性质。
- **`AccountModule` 与 `AdminModule` 的 `E2eModule` 边是「设备生命周期」逼出来的**，不是可选的优化项：只要一个模块会删 `devices` 行，它就必须能调用 `E2eService.closeSecretChatsBoundTo`，否则会留下「绑定设备已消失、谁也看不见、又阻断新会话」的僵尸私密会话。

为什么通话记录要绕道 `MessageModule`：`CallService` 只写一条摘要（`语音通话 · 01:23` / `视频通话 · 未接听`），不新建实体、不新建模块能力，于是「通话记录随会话焚毁或私密会话关闭一起物理删除」这条语义自动成立；写入失败只 `warn` 不抛错，因为会话可能刚被并发删除，不能影响信令主流程。状态机与信令细节见 [通话信令](../workflows/call-signaling.md)。

### `@Global` 是本仓库的主要解耦手段

五个模块标了 `@Global()`：`AuthCacheModule`、`TokenModule`、`EventsModule`、`AuditModule`、`OssModule`。结果是十余个 service 直接 `import { EventsGateway }` 并构造函数注入，**模块文件里看不到任何对应 import** —— 消息、会话、群组、频道、公告、App 版本、E2E、通话、认证、管理端都这么用。

这条捷径的代价必须写清楚：模块图**不再能表达「谁依赖推送 / 谁依赖审计 / 谁依赖鉴权缓存」**。新增一个会推 WS 事件的模块时，`imports` 不会变，编译也不会报错，只有在运行时缺 provider 才会炸。反过来说，这五个之所以能全局，是因为它们的依赖极少（`EventsGateway` 只要 `TokenService` + `DataSource`；`OssService` 基本是 env 配置），没有把巨型依赖树带进全局作用域。给新的 `@Global` 模块前先确认这一点 —— `CallModule` 就**没有**被标 `@Global`，而是老老实实 `exports: [CallService]` 让上游按需 import。

## 五、三条跨模块协作通道

「跨模块协作」在本仓库只有三种落地方式，判断一条耦合属于哪一类，决定了它是否会出现在模块图上：

| # | 通道 | 机制 | 是否出现在模块依赖图 | 失败模式 |
| --- | --- | --- | --- | --- |
| ① | **依赖注入** | 上游 `imports` 下游模块 → 下游 `exports` service → 构造函数注入。`@Global()` 模块免 `imports` 但仍是 DI | 显式的会，`@Global` 的不会 | 改 `imports`/`exports` 时编译期无感，运行时 `Nest can't resolve dependencies` |
| ② | **共享数据库行** | 全库 **0 个外键**，关联由代码保证；别的模块的 service 直接 `dataSource.getRepository(Entity)` 读写同一批表 | 完全不出现 | 删表 / 改列 / 改语义时，没有任何编译期或迁移期检查会拦住 |
| ③ | **进程内 WS 广播** | 注入全局 `EventsGateway`，`emitToUsers` / `emitToDevices` 往房间推事件；调用方 fire-and-forget，不 `await` | 不出现（`EventsModule` 是 `@Global`） | 广播失败只记日志；多实例下房间不跨进程（见第六节） |

三条通道的共同点是**没有 HTTP 回调、没有消息队列、没有跨进程事件总线**。所以要新增跨模块协作时，选择只有：导出 service（通道①）、直接写/读表（通道②）、推 WS 事件（通道③）。第三类的清单与命名规范见 [实时事件网关](./realtime-events.md)。

## 六、跨模块强制联动

「强制联动」指那些**不是可选优化、漏掉就会留下不一致数据**的跨模块调用。它们都用通道①（导出 service 直接调用）实现 —— 而不是推事件 —— 因为必须拿到返回值并保证顺序。

### 设备生命周期：模块图变化的真实原因

删 `devices` 行在语义上等于「该设备的 token 立即失效」（`JwtAuthGuard` 每请求校验设备存在性）。但设备还牵连三类数据：它绑定的私密会话、它的设备级公钥、它参与的通话。全仓库只有 4 处删设备，分布在 3 个模块，**每一处都要负责清理这些关联**：

```mermaid
sequenceDiagram
    participant Caller as 调用方
    participant Auth as AuthService
    participant Call as CallService
    participant E2E as E2eService
    participant Keys as KeysService
    participant DB as MySQL
    participant WS as EventsGateway

    Caller->>Auth: removeDevice
    Auth->>DB: delete devices 行
    Auth->>Call: endByDevice
    Call->>DB: 进行中通话置 missed 或 ended
    Call->>WS: 推 call ended 给对端
    Auth->>E2E: closeSecretChatsBoundTo device_removed
    E2E->>Call: endByConversation session_closed
    E2E->>DB: 物理删除会话 消息 回执 墓碑
    E2E->>WS: 推 e2e closed
    Auth->>Keys: deleteDeviceKeyByDeviceId
    Auth->>WS: 推 device removed
```

图注：`AuthService.removeDevice` 的联动顺序。注意 `E2eService` 内部会**反向**调用 `CallService`，这正是 `E2eModule → CallModule` 这条边的来源。

| 删设备入口 | 所属模块 | 私密会话清理 | 设备公钥清理 | 通话结束 | 因此需要的 `imports` |
| --- | --- | --- | --- | --- | --- |
| `AuthService.removeDevice`（单设备下线 / 退出登录） | `AuthModule` | ✅ `closeSecretChatsBoundTo` | ✅ `deleteDeviceKeyByDeviceId` | ✅ `endByDevice` | `[E2eModule, KeysModule, CallModule]` |
| `AdminMessageService.forceOfflineDevice`（管理端强制下线） | `AdminModule` | ✅ `closeSecretChatsBoundTo` | ❌ | ❌ | `[AuditModule, E2eModule]` |
| `AccountService.toggleAccountStatus('disabled')` | `AccountModule` | ✅ `closeSecretChatsOfUser`（遍历该用户全部设备） | ❌ | ❌ | `[GroupModule, E2eModule]` |
| `AccountService.softDeleteAccount`（注销） | `AccountModule` | ✅ `closeSecretChatsOfUser` | ❌ | ❌ | `[GroupModule, E2eModule]` |

这张表就是模块依赖图的解释：**「会删设备的模块」必须引 `E2eModule`**，所以 `AuthModule`、`AdminModule`、`AccountModule` 三家都出现了指向 `E2eModule` 的边；只有 `AuthModule` 额外需要 `KeysModule` 与 `CallModule`。

两处值得注意的不对称（改动前请确认是否有意为之）：

- 管理端强制下线与账号停用/注销都**不清理设备公钥**、也**不主动结束通话**。前者靠 `JwtAuthGuard` 与私密会话清理间接失效；后者靠 `CallService.sweepTimeouts` 兜底推进（`ringing` 默认 45s、`active` 最长 `CALL_MAX_HOURS`=4h 后才被置 `ended`），期间对端不会立刻收到 `call:ended`。
- 所有联动调用都包在 `try/catch` 里，失败只 `warn` 不抛 —— **删设备的主流程优先于关联数据清理**。读代码时不要以为「删成功」等于「清理成功」。

### 其它强制联动点

| 联动 | 触发方 | 被调用方 | 通道 |
| --- | --- | --- | --- |
| 私密会话关闭 → 结束其上通话 | `E2eService.hardDelete` | `CallService.endByConversation` | ① DI（`E2eModule → CallModule`） |
| 通话结束 → 写一条 call 类型消息 | `CallService` | `MessageService.sendMessage` | ① DI（`CallModule → MessageModule`） |
| 账号注销 → 解散其为群主的群 | `AccountService.softDeleteAccount` | `GroupService.dissolveGroupsOnAccountDelete` | ① DI（`AccountModule → GroupModule`） |
| 消息发送 → 解析默认 `ttl` | `MessageService` | `BurnSettingService` | ① DI |
| 消息发送 → 离线成员推送 | `MessageService` | `PushService`（不 `await`） | ① DI，行为见 [极光推送](../integrations/push-jpush.md) |
| 任何模块 → 写审计日志 | 各处 | `AuditService.log` | ① DI，靠 `@Global` 免 `imports` |
| 任何模块 → 推实时事件 | 各处 | `EventsGateway.emitToUsers/emitToDevices` | ③ WS，靠 `@Global` 免 `imports` |
| 任何模块 → 失效鉴权缓存 | 设备/账号状态变更处 | `AuthCacheService.invalidate` | ① DI，靠 `@Global`；直接影响见第六节 |

领域语义（私密会话如何绑定设备、焚毁如何推进、通话如何选设备）分别在 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)、[焚毁语义](../concepts/burn-semantics.md)、[设备与在线态](../concepts/devices-and-presence.md)、[通话信令](../workflows/call-signaling.md) 展开。

## 七、进程内定时任务与单实例前提

`ScheduleModule.forRoot()` 打开后，仓库里有 **6 个 `@Cron` 方法，分布在 4 个 provider 里**（没有 `@Interval` / `@Timeout`），全部长在业务模块的 `providers` 链上，靠进程活着：

| 作业 | 位置 | 频率 | 做什么 |
| --- | --- | --- | --- |
| `CallService.sweepTimeouts` | `CallModule`（cron 直接写在业务 service 上） | 每分钟 | ① `state=ringing` 且 `created_at` 超过 `CALL_RING_TIMEOUT_SECONDS`（默认 45s）→ `missed` 并给主叫推 `call:rejected(timeout)`；② `state=active` 且 `accepted_at` 超过 `CALL_MAX_HOURS`（默认 4h）→ `ended(timeout)`。单批上限 100 |
| `PresenceScheduler.sweepOffline` | `AuthModule` | 每分钟 | 把 `is_online=1` 且 `socket_count<=0` 且 `last_active_at` 超过 `ONLINE_TTL_SECONDS`（默认 150s）的设备置离线，并按用户合并广播 `device:offline`；单批上限 500 |
| `BurnScheduler.markDestroyed` | `MessageModule` | 每分钟 | 两阶段销毁的**阶段①**：只标记 `is_destroyed=1`（兜底到期 + 阅读完成两条规则），单批 500，并广播 `message:destroyed` |
| `BurnScheduler.purgeSweep` | `MessageModule` | 每小时 | **阶段②**兜底：`DestroyService.purgeConfirmedOrExpired()` 推进真删除（`ACK_FALLBACK_DAYS` 到期强制删） |
| `E2eService.closeGoneDeviceChats` | `E2eModule` | 每小时 | 僵尸私密会话清理：绑定设备记录已消失、或最后活跃超过 `E2E_DEVICE_GONE_DAYS`（默认 7 天）→ 以 `device_gone` 关闭；单批 200 |
| `E2eService.expirePendingRequests` | `E2eModule` | 每 10 分钟 | `e2e_state=pending` 且创建超过 7 天的请求直接删行；单批 200 |

两点结构性观察：

- `CallService` 是唯一把 `@Cron` 写在**业务 service** 内部的（其余都拆出了 `*.scheduler.ts` 或独立方法），并用 `private sweeping = false` 做**单进程重入保护**：上一轮没跑完就直接 return。这在单实例下足够，多实例下不成立。
- 「阶段①只标记、不删除」意味着**焚毁语义不依赖定时器的精确性**：进程停摆一段时间，过期消息只是晚一点被标记，数据不会丢。但反过来，进程若长期不跑，`is_destroyed` 永不推进，消息就一直可见 —— 定时任务是功能的一部分，不是清理工具。通话清扫同理：`sweepTimeouts` 停摆时，振铃中的通话会一直停在 `ringing`（`assertNotBusy` 会让双方都「忙线」），通话记录也不会写。

`PresenceScheduler` 的类注释里留了一处与代码已不完全一致的表述（说断开时只减 `socket_count`），实际 `EventsGateway.handleDisconnect` 已在计数归 0 时**立即置离线**，清扫任务退化为「覆盖断连事件丢失」的兜底。改这一块时以网关代码为准。

### 一处假设，六处后果

应用没有一处跨进程共享的**运行时内存**（`@Global` 的都是进程内单例，MySQL 是唯一共享存储）。这在单实例下完全成立，`docker-compose.yml` 也只定义 `mysql` + 单个 `app`。横向扩成两个副本时，各处会以不同方式出错：

| 状态 | 位置 | 单实例语义 | 多实例下实际行为 |
| --- | --- | --- | --- |
| 鉴权缓存 | `AuthCacheService` 的 `Map`，TTL `AUTH_CACHE_TTL_MS`（默认 30s） | 踢设备/停用账号后 `invalidate()` 立刻全局生效 | `invalidate()` 只清**当前副本**；另一副本缓存里仍旧数据，直到 TTL 自然过期。表现为「管理员停用了账号，用户还能继续操作最多 30 秒」，且行为随请求落到哪个副本而抖动 |
| 限流计数 | `ThrottlerModule` 默认进程内存储 | 每 IP 每分钟 300 次是**全局**上限 | 变成「每 IP 每副本每分钟 300 次」，实际放行量按副本数线性放大。登录爆破防线、通话建链 10 次/60s 的防抖同样被稀释成 N 倍 |
| socket.io 广播 | `EventsGateway.server`，无 Redis adapter | `server.to(room).emit()` 覆盖全部在线连接 | `emitToUsers` / `emitToDevices` 只覆盖连在**当前副本**上的 socket。用户在 A 副本连接、消息从 B 副本发出时推送静默丢失（消息已写库，只表现为「要刷新才看到」） |
| **通话信令** | `CallService` 全部经 `emitToDevices` 推 `call:incoming` / `accepted` / `rejected` / `ended` / `ice` | 被叫设备一定能收到振铃 | 通话是 **HTTP 进、WS 出**：`POST /calls` 落在 A 副本、被叫 socket 连在 B 副本 → 对方永远不响铃。比消息推送更致命：消息只是延迟可见，通话**根本没有建立的机会**，且没有补偿路径 |
| 定时任务 | `@Cron` | 每个作业每分钟跑一次 | **每个副本各跑一次**：`PresenceScheduler` 重复广播 `device:offline`；`BurnScheduler` 阶段①重复标记（幂等，可容忍）；阶段②真删除被并发推进；`CallService.sweeping` 只是进程内布尔量，两个副本会**同时**清扫同一批通话，而 `finish()` 既不重新校验状态也不加行锁，于是同一通电话可能被推进两次并**重复写一条通话记录消息** |
| 通话状态本身 | `calls` 表 + `devices.is_online` 列 | 忙线判断、被叫设备选择、状态迁移都读 DB | **这一层在多副本下仍然正确**：`assertNotBusy`、`pickCalleeDevice`、状态迁移都是数据库行上的判断 |

**在线统计（`devices.socket_count` / `is_online`）是表中唯一「多实例仍然正确」的运行指标**：`socket_count` 是数据库列，各副本的 `increment` / `decrement`（断开时用 `GREATEST(socket_count - 1, 0)`）打在同一个行上，`PresenceScheduler` 也是查表判定。错的只是「房间广播」与「作业执行次数」—— 也就是说**数据对，推送不对**：管理端看到的在线数准确，但用户收不到实时事件。

要在多实例下保持正确，需要的改动是：`AuthCacheService` 换 Redis（`get`/`set`/`invalidate` 三方法语义已按可替换设计）、`ThrottlerModule` 配外置 `ThrottlerStorage`、socket.io 挂 Redis adapter（通话信令依赖它才成立）、定时任务加分布式锁或拆成独立 worker（通话清扫尤其需要，因为它写业务数据）。这些都不在仓库里，见 [部署](../operations/deployment.md)。

## 八、数据层快照

[`docs/ER_DIAGRAM.md`](../../docs/ER_DIAGRAM.md) 是一份**数据库层快照**，可作为速查：共 **18 张表**（16 张有实体 + `destroy_receipts` + `typeorm_metadata`）、**0 个数据库级外键**（所有关联由代码保证，ER 图里的连线是逻辑外键）、主键多为应用生成的 `varchar(36)` uuid，删除策略三分（会话/消息物理删除、账号软删除 `deleted_at`、群软解散 `dissolved_at`）。

但那只是快照：**表结构的真源始终是 `src/entities/*.entity.ts` 与 `src/database/migrations/*`**，文档与源码冲突时以源码为准。对照阅读见 [持久化模型](./persistence-model.md) 与 [迁移与 schema](../operations/migrations-and-schema.md)；本文的模块边界不依赖任何具体表定义，只依赖「模块之间靠行共享状态」这一点。

## 九、部署形态

镜像分两阶段（[`Dockerfile`](../../Dockerfile)）：`builder` 用 `npm ci` 装全量依赖 + `npm run build`，再 `npm prune --omit=dev`；`runner` 只拷 `dist` + 生产 `node_modules` + `package.json`，运行时是 `node:20-alpine`、非 root 用户 `app`、`tini` 当 PID 1 收僵尸进程，`CMD ["node", "dist/main.js"]`。

健康检查（镜像 `HEALTHCHECK` 与 compose 都是）打 **HTTP** `GET /api/v1/health`，由 [`AppController`](../../src/app.controller.ts) 提供并标了 `@Public()` —— 不走 `JwtAuthGuard`，但**照样经过 `ThrottlerGuard`**，也照样被 `TransformInterceptor` 包成 `{ code: 0, data: { status, timestamp } }`。pino 的 `autoLogging.ignore` 特意排除了这个路径，避免每分钟的健康探针刷日志。

`docker-compose.yml` 两个服务：`mysql`（`mysql:8.0`、utf8mb4、`/docker-entrypoint-initdb.d` 首次启动初始化脚本）与 `app`（`depends_on` 等 mysql healthcheck 通过）。`app` 侧把 `JWT_SECRET` / `JWT_REFRESH_SECRET` / `DESTROY_RECEIPT_SECRET` 标成**必需变量**（`${VAR:?...}`），缺失时 `docker compose up` 直接失败而不是启动一个密钥为空的实例；`DB_SYNC` 默认 `false`、`SWAGGER_ENABLED` 默认 `false`；上传目录挂命名卷 `app_uploads`。生产拓扑上还有一层反向代理，因此 `app.listen` 不处理 TLS。

**一个容易踩的通话配置坑**：compose 的 `app.environment` 里**没有** `STUN_URLS` / `TURN_URLS` / `TURN_SECRET` / `TURN_TTL_SECONDS` / `CALL_RING_TIMEOUT_SECONDS` / `CALL_MAX_HOURS`，也没有 `env_file`。按当前 compose 起容器，这些变量全部取代码默认值 —— `GET /api/v1/calls/turn-credentials` 会以 `turn_enabled=false` 返回（只剩空的 STUN 列表，前端只能拿到 host 候选），振铃超时固定 45s、最长通话 4h。跑通跨网段通话必须在 compose 里补 `TURN_*`，中继部署见 [TURN/STUN 与 coturn](../integrations/turn-stun-coturn.md)。

**配置热更新的边界**：绝大多数 env 在**请求时**读取（`process.env.X` 散落在 service 里，`TurnService.stunUrls()`/`turnUrls()`/`enabled()` 也是每次现读），改 `.env` 必须重启容器才生效。例外是 `AuthCacheService` 的 TTL 与 `OssService` 的 client，它们在**构造函数里一次性读取**。env 全表见 [配置](../operations/configuration.md)。

## 十、测试边界

Jest 配置（[`jest.config.js`](../../jest.config.js)）排除 `/e2e/`，并把 `src/**/*.module.ts`、`src/main.ts` 排除出覆盖率统计 —— 这是诚实的：**模块装配本身没有被单元测试覆盖**，仓库里也没有任何用 `Test.createTestingModule` 创建 `AppModule` 的集成测试。`test/jest.setup.ts` 只注入 JWT 密钥与 `AUTH_CACHE_TTL_MS=0`（让单测里的鉴权缓存确定性关闭）。

业务逻辑是有单测的 —— 例如 `test/modules/call/call.service.spec.ts` 覆盖 `sweepTimeouts`、`endByDevice`、`endByConversation`，`test/modules/call/turn.service.spec.ts` 覆盖 TURN 凭据派生与无配置时的降级。但**这些测试都直接 new 出 service 并注入 mock**，所以「`AccountModule` 是否真的 import 了 `E2eModule`」「`E2eService` 是否真能从 DI 拿到 `CallService`」这类问题没有任何测试能拦住。

结论：改 `AppModule` 的 `imports` / `providers` 顺序、改 `main.ts` 的 bootstrap 顺序、给某个模块加/删一行 `imports`，回归只会体现在端到端行为上。这一层唯一的护栏是 `npm run lint`（`tsc --noEmit`）与手工验证。测试分层见 [测试策略](../testing/test-strategy.md)，知识地图见 [知识地图](../testing/knowledge-map.md)。

## 扩展点 Checklist

想加一个新领域模块时，按这个顺序检查：

1. 新建 `src/modules/<name>/<name>.module.ts`，`controllers` + `providers`；实体放 `src/entities/*.entity.ts`（通配加载，无需改 `TypeOrmModule`）。
2. 需要推送事件 → 直接注入 `EventsGateway`，**不要**在 `imports` 里加 `EventsModule`（它已 `@Global`）。
3. 需要鉴权 → 默认就有（全局 `JwtAuthGuard`）。要公开就在方法/类上 `@Public()`；要管理端就 `@Roles('admin')`；敏感写接口在 controller 上加 `@Throttle` 单独收紧。
4. 需要导出给别的模块用 → 在 `exports` 里显式列出，并在下游模块 `imports` 里引用；**不要**为了省一行 `imports` 就标 `@Global()`。
5. 需要「被其它模块强制结束」这类反向调用能力 → 导出 service 方法而不是事件（参考 `CallService.endByDevice` / `endByConversation`），并保持单向依赖；**反向就会成环**，当前仓库 `forwardRef` 计数为 0。
6. **会删 `devices` 行 → 必须同时 `imports: [E2eModule]` 并调用 `E2eService.closeSecretChatsBoundTo`**，否则留下僵尸私密会话；如果还要让通话立刻结束，再加 `CallModule`（参考 `AuthModule`）。
7. 在 `AppModule.imports` 里追加模块类 —— 这是唯一必须改根模块的地方。
8. 有后台作业 → 用 `@Cron`（`ScheduleModule` 已全局打开），并想清楚多副本会重复执行、是否会重复写业务数据；作业内若写业务数据，需要像 `CallService.sweeping` 那样至少有进程内重入保护。
9. 有新的必需 env → 同步加进 `.env.example` 与 `docker-compose.yml` 的 `app.environment`，参考 `JWT_SECRET` 用 `${VAR:?}` 让缺失变成立即失败；可选能力（如 `TURN_*`）漏加 compose 不会报错，但会在容器里静默退回默认值。

相关：请求链路见 [请求管线](./request-pipeline.md)，WebSocket 与房间模型见 [实时事件网关](./realtime-events.md)，表结构与迁移见 [持久化模型](./persistence-model.md)，通话信令见 [通话信令](../workflows/call-signaling.md)，登录与设备会话见 [认证与设备会话](../workflows/auth-and-device-sessions.md)，自建实例见 [快速开始](../quickstart.md)。
