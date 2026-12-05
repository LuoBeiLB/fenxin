---
type: operations-reference
title: 配置与环境变量 — 认证策略、设备上限、私密会话与运行参数
description: 按子系统编目本服务读取的每个环境变量，给出默认值、源码里的读取文件与函数、非法值回退方式，以及改动对登录、设备淘汰、私密会话、推送、通话与数据生命周期的影响，并标出 .env.example 与代码/compose 的偏差。
tags: [configuration, environment-variables, operations, session-policy, device-limit, db-sync, auth-cache, turn]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-05T16:47:42.423Z
sources:
  - id: openwiki-source-5f5b95b3d6a215fa02ceb945
    resource: repo://.env.example
  - id: openwiki-source-8037e2358a2c4f9b2c722a11
    resource: repo://AGENTS.md
  - id: openwiki-source-b79fbbd921df689b4bbdc82f
    resource: repo://docker-compose.yml
  - id: openwiki-source-cc0b101db5f3a323263f5adc
    resource: repo://docs/CALL_ENCRYPTION.md
  - id: openwiki-source-bc1cdb33efff8d43749a8a47
    resource: repo://docs/DEPLOY_HANDOFF.md
  - id: openwiki-source-d4832e4d685ad9f51155f9c3
    resource: repo://docs/MIGRATION_RUNBOOK.md
  - id: openwiki-source-8f7fe5967c33ec70065500a4
    resource: repo://src/app.module.ts
  - id: openwiki-source-cae0868f8b7258675a4a2ca7
    resource: repo://src/common/cache/auth-cache.service.ts
  - id: openwiki-source-8702013a1a0b1ec8366508d7
    resource: repo://src/common/guards/jwt-auth.guard.ts
  - id: openwiki-source-297f7331187d24afb2b16eba
    resource: repo://src/database/data-source.ts
  - id: openwiki-source-dfce0906732bec6aeb0eece9
    resource: repo://src/database/seed.service.ts
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-62cfa5c0afb9ce29090f99b5
    resource: repo://src/modules/admin/admin-settings.controller.ts
  - id: openwiki-source-7e3f35d5874be17192d2fa26
    resource: repo://src/modules/app-version/app-version.service.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-76b180792080282088b51d99
    resource: repo://src/modules/auth/presence.scheduler.ts
  - id: openwiki-source-3a6323d22114c3bcad743034
    resource: repo://src/modules/auth/token.service.ts
  - id: openwiki-source-e00680ea691cefc47e6be250
    resource: repo://src/modules/call/call.constants.ts
  - id: openwiki-source-e4cde3030979011109e061e9
    resource: repo://src/modules/call/call.controller.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-c34a6d1fbba74a443ee6112f
    resource: repo://src/modules/call/turn.service.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-bfd70ba958cc4ad8a6a63901
    resource: repo://src/modules/events/events.gateway.ts
  - id: openwiki-source-287e86deb9630ba278195d56
    resource: repo://src/modules/message/burn.scheduler.ts
  - id: openwiki-source-7cd0ae86db11d0b3c3dd8376
    resource: repo://src/modules/message/destroy.service.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-75cd666c35a6c2eb7239a4d2
    resource: repo://src/modules/push/jpush.provider.ts
  - id: openwiki-source-487cd2a78830f7701ca3e29f
    resource: repo://src/modules/push/push.service.ts
  - id: openwiki-source-45362568a8488c3a8ddd0aec
    resource: repo://src/modules/stats/stats.service.ts
  - id: openwiki-source-da7bcc3d05d542e8cac190bb
    resource: repo://src/modules/upload/oss.service.ts
  - id: openwiki-source-dc3b97dc9d36b6b3b9863ecf
    resource: repo://src/modules/upload/upload.controller.ts
  - id: openwiki-source-0a7181a80a3ffff900e8ddb2
    resource: repo://test/common/auth-cache.service.spec.ts
  - id: openwiki-source-9cf9d00fd090429c1467fac9
    resource: repo://test/jest.setup.ts
  - id: openwiki-source-6f406b7369f6be0a972a45ea
    resource: repo://test/modules/auth/session-policy.spec.ts
  - id: openwiki-source-78f73fe3efd74421674e534c
    resource: repo://test/modules/call/turn.service.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-05T16:47:42.423Z" }
---

# 配置与环境变量 — 认证策略、设备上限、私密会话与运行参数

本服务的配置面**只有一个来源：进程环境变量**。`src/main.ts` 第 2 行的 `import 'dotenv/config'` 只负责把工作目录下的 `.env` 注入 `process.env`，此后每一次读取都是模块内直接的 `process.env.X || '默认值'`；没有配置中心、没有数据库里的运行期配置表，也没有热加载接口。由此有三条贯穿全页的运维事实：

- **改配置必须重启进程**。`.env` 只在进程启动那一刻被注入一次，之后文件改动不会反映到 `process.env`；容器里还必须重建容器（见 [部署与容器](deployment.md)）。
- **默认值散落在消费点**，不在集中式 schema 里。同一变量被多处读取时（`ONLINE_TTL_SECONDS` 三处、保留策略两处、`UPLOAD_DIR` 五处）默认值是**各自复制**的，改默认值必须多点同步。
- **`.env.example` 是唯一成文的清单**（`.env` 被忽略、不在仓库里）。但它与代码/compose 并不完全等价，差异集中在下一节的前提与文末的「模板与代码一致性核对」。

"读时解析"的时机分两类，影响的是"改了什么时候生效"与"单测能否中途改 env"：

- **构造时取一次快照**：`AuthCacheService`（`this.ttlMs`）与 `OssService`（`this.enabled`、`client`/`signer`）。
- **每次调用重读 `process.env`**：`TokenService` 的四个工厂函数、`AuthService.sessionPolicy()/maxDevicesPerUser()/onlineTtlSeconds()`、`E2eService.deviceGoneDays()`、`TurnService`、`call.constants.ts` 的两个计时函数、`PresenceScheduler.onlineTtlSeconds()`、`JpushProvider` 的各个 getter、保留策略解析函数。在生产进程里两类等价——都要重启。

```mermaid
flowchart LR
    subgraph sources["变量来源"]
      A[".env 由 dotenv 注入"]
      B["docker-compose.yml environment 白名单"]
      C["容器或宿主进程环境"]
    end
    sources --> D["process.env"]
    D --> E["启动期 main.ts：UPLOAD_DIR 建目录 / DB_SYNC 警告 / CORS / Swagger / PORT"]
    D --> F["模块初始化 app.module.ts：LoggerModule / TypeOrmModule / ServeStatic"]
    D --> G["构造期一次快照：AuthCacheService / OssService"]
    D --> H["每次调用重读：TokenService / AuthService / E2eService / TurnService / JpushProvider / 保留策略"]
    D --> I["定时任务执行时重读：PresenceScheduler / E2eService.closeGoneDeviceChats / CallService.sweepTimeouts"]
```

图：变量从三个来源进入 `process.env`，按五种时机被消费；只有 `AuthCacheService` 与 `OssService` 是真正的构造期快照。

## 运行环境与日志

| 变量 | 默认值 | 读取处（文件 + 函数） | 改动影响 |
|---|---|---|---|
| `NODE_ENV` | 未设（等同非 production） | `src/app.module.ts` → `LoggerModule.forRoot`（`pinoHttp.level`、`transport`）、`TypeOrmModule.forRoot`（`logging`）；`src/database/data-source.ts` → DataSource 定义 | 只有 `development` 会打开 TypeORM SQL 日志；`production` 决定 pino 默认级别 `info` 与 JSON 行输出。容器里被 compose 硬编码为 `production`（`docker-compose.yml#L41`），因此 `.env` 写成 `development` 对容器内的日志级别与 SQL 日志**无效** |
| `PORT` | `9091` | `src/main.ts` → `bootstrap()`（`app.listen(port)`） | 无 `Number.isFinite` 兜底：`PORT=abc` → `parseInt` 得 `NaN` → `app.listen(NaN)` 启动失败。compose 里容器内 `PORT` 固定 `9091`，`${PORT:-9091}` 只改宿主映射端口 |
| `LOG_LEVEL` | `NODE_ENV === 'production' ? 'info' : 'debug'` | `src/app.module.ts` → `LoggerModule.forRoot`（`pinoHttp.level`） | pino 对未知级别按 `info` 处理；模板里该行是注释。不在 compose 白名单，容器内恒为代码默认值 |
| `LOG_PRETTY` | `NODE_ENV !== 'production'` 时按 `'true'` 处理 | `src/app.module.ts` → `LoggerModule.forRoot`（`transport` 判定） | 判定式是 `(LOG_PRETTY ?? String(NODE_ENV !== 'production')) === 'true'`：等号后留空（`LOG_PRETTY=`）取到空串 → 关彩色；源码注释专门记录「写成 `LOG_PRETTY \|\| NODE_ENV !== 'production'` 会因布尔与字符串恒不相等而永远关彩色」的 v5.8 事故。不在 compose 白名单 |

其余日志行为**硬编码、不可配**：请求 ID 优先取上游 `X-Request-Id` / `X-Correlation-Id`，否则生成 UUID 并回写响应头；`4xx → warn`、`5xx/err → error`；`/api/v1/health` 的访问日志被忽略（细节见 [请求管线](../architecture/request-pipeline.md)）。

## MySQL 与 `DB_SYNC`

| 变量 | 默认值 | 读取处（文件 + 函数） | 改动影响 |
|---|---|---|---|
| `DB_HOST` | `localhost` | `src/app.module.ts` → `TypeOrmModule.forRoot`；`src/database/data-source.ts` → DataSource | 容器内被 compose 硬编码为 `mysql`（服务名）；本机跑 migration 时同样读这两个变量，两处同源，不会出现「迁移连 A 库、服务连 B 库」 |
| `DB_PORT` | `3306` | 同上 | 同上（compose 内固定 `3306`） |
| `DB_USERNAME` | `root` | 同上 | 同上 |
| `DB_PASSWORD` | 空串 | 同上 | 密码错/空的表现是启动期 `TypeOrmModule` 连接失败重试，而不是配置校验报错 |
| `DB_DATABASE` | `burnmsg` | 同上 | 库不存在时服务起不来；迁移与运行共用同名库 |
| `DB_SYNC` | `false` | `src/app.module.ts` → `TypeOrmModule.forRoot`（`synchronize`）；`src/main.ts` → `bootstrap()`（启动横幅） | **必须为 `false`**，见下节；它不影响 `migration:*`（`data-source.ts` 里 `synchronize` 硬编码为 `false`） |

`data-source.ts` 是 `npm run migration:*` 用的 CLI DataSource，`synchronize` 被写死为 `false` 并在注释里说明「CLI 必须关闭 synchronize，避免和 migrations 抢着改表」，因此迁移命令不受 `DB_SYNC` 影响。字符集两处都固定 `utf8mb4`。

### `DB_SYNC` 必须是 `false`

`DB_SYNC` 的三处取值现在**已经对齐**：代码（`(process.env.DB_SYNC || 'false') === 'true'`）、`docker-compose.yml`（`${DB_SYNC:-false}`）、`.env.example`（`DB_SYNC=false` 且带「生产与日常开发都必须为 false」的注释）都是 `false`。所以照模板起步的部署不会因为模板误开同步——剩下的触发方式只有「有人手工改成 `true`」，`docs/DEPLOY_HANDOFF.md` 仍把它单列为上线前的必查项。

`DB_SYNC=true` 时 `synchronize` 打开，TypeORM 会按实体重建表结构。`src/main.ts` 检测到它时**不退出流程**（兼容首次建库），而是往 stderr 打一块警告横幅，点名两件后果：「会删除迁移创建的索引（含 messages 全文索引）与生成列 `e2e_pair_key`」。

- **删除迁移建的索引与生成列**：`uk_e2e_pair`、`idx_e2e_state`、`idx_e2e_devices` 与 `conversations.e2e_pair_key` 生成列会被同步模式抹掉，`ft_messages_search`（FULLTEXT）与 `devices.idx_devices_online` 也在受害者名单里——它们在实体上没有 `@Index` 声明，删掉后**不会自愈**。后果不是报错，而是中文全文搜索退化（1191）与在线统计变慢，见 [持久化模型](../architecture/persistence-model.md)。
- **历史启动失败已修复、但危害仍在**：`e2e_pair_key` 是 MySQL `STORED GENERATED` 生成列，同步模式读表结构时要查 TypeORM 簿记表 `typeorm_metadata`，而本项目一直只跑迁移、没让 TypeORM 建过表，于是报 `QueryFailedError: Table ... doesn't exist` 并无限重试。迁移 `1768200003000-AddTypeormMetadata` 补建该表后此路径不再启动失败——**这反而让误开更隐蔽**。

自愈流程：改回 `false` → 删掉 `typeorm_migrations` 里对应记录 → 重跑迁移（迁移均带 `information_schema` 幂等判断）。上线固定顺序「备份 → `DB_SYNC=false` → `migration:run`」见 [迁移与表结构变更](migrations-and-schema.md)。

## JWT 与 Token 有效期

| 变量 | 默认值 | 读取处（文件 + 函数） | 改动影响 |
|---|---|---|---|
| `JWT_SECRET` | `burnmsg-jwt-secret-key-change-in-production` | `src/modules/auth/token.service.ts` → `ACCESS_SECRET()` 工厂函数 | 换掉等于让全部 access token 立即失效（全员强制重新登录）；留空不报错，代码用 `\|\|` 兜底到写死的弱默认串，因此安全性只能靠部署纪律（compose 的 `${VAR:?}`）保证 |
| `JWT_REFRESH_SECRET` | `burnmsg-refresh-secret-key-change-in-production` | `REFRESH_SECRET()` | 换掉等于让所有「记住登录」失效；与 access 密钥应不同，但即使相同也不能跨用途混用——refresh token 带 `type: 'refresh'`，`verifyRefreshToken` 会拒绝类型不符的令牌 |
| `ACCESS_TOKEN_TTL` | `7200`（2 小时） | `ACCESS_TTL()`，同时回填响应的 `expires_in` | 无 `Number.isFinite` 兜底：`parseInt` 得 `NaN` 直接进 `jwt.sign` 的 `expiresIn`，表现为登录 500，而不是回落到 2h |
| `REFRESH_TOKEN_TTL` | `2592000`（30 天） | `REFRESH_TTL()` | 同上，非法值不会回落到 30 天 |

四个值都是工厂函数形式、每次签发重读，因此单测可以中途改 `process.env`。`.env.example` 给的是 `change-me-*` 占位串——能跑，但不能上线，也不能把它当作「密钥已配置」的证据（`docker compose` 的 `:?` 校验只检查非空）。

## CORS 白名单

| 变量 | 默认值 | 读取处（文件 + 函数） | 改动影响 |
|---|---|---|---|
| `CORS_ORIGINS` | 空（= 禁止一切跨域浏览器调用） | `src/main.ts` → `bootstrap()`（`app.enableCors`）；`src/modules/events/events.gateway.ts` → socket.io `origin` 回调 | `*` = 任意站点都能带凭证调用 REST 与 WS（只应调试用）；留空 = 浏览器端全断，但原生 App 的 WS 仍可连（无 Origin 头的握手在 WS 侧一律放行）。REST 与 WS 两处实现不同，改语义必须同时改两个文件 |

REST 侧：切成数组后含 `*` → 传 `origin: true`（回显请求方 Origin，为了与 `credentials: true` 兼容，字面 `'*'` 会被浏览器在带凭证时拒绝）；非空且无 `*` → 传数组；空数组 → 传 `false`。WS 侧在 socket.io 的 `origin` 回调里做同样的切分，但**没有 Origin 头的握手一律放行**。注意模板给的是两个 `localhost` 端口、compose 默认值是空串（`${CORS_ORIGINS:-}`）——「不显式设置就容器内全禁」。

## 上传与 OSS

| 变量 | 默认值 | 读取处（文件 + 函数） | 改动影响 |
|---|---|---|---|
| `UPLOAD_DIR` | `./uploads` | `src/main.ts` → `bootstrap()`（`mkdirSync`）；`src/app.module.ts` → `ServeStaticModule.forRoot`；`upload.controller.ts`、`destroy.service.ts`（`uploadDir` getter）、`stats.service.ts`、`app-version.service.ts` / `app-version.controller.ts` | 相对 `process.cwd()` 解析，**不是**相对仓库根；改到新目录后旧附件不会自动迁移，历史附件 404。静态服务固定 `maxAge: '30d', immutable: true`。容器里固定 `/app/uploads` + `app_uploads` 卷（不可覆盖），换容器不丢文件 |
| `OSS_ENABLED` | `false` | `src/modules/upload/oss.service.ts` → `OssService` 构造函数 | 必须为字符串 `'true'`；与 `OSS_BUCKET` / `OSS_ACCESS_KEY_ID` / `OSS_ACCESS_KEY_SECRET` **四项全有**才启用，缺一即整条链路降级本地存储并打 warn。这是构造期快照，运行期改无效 |
| `OSS_BUCKET` | 空 | `OssService` 构造函数；`extractKey()` 每次现读 | 决定「URL 是否属于本 bucket」（焚毁时删除对象的前置判断）；与 URL 生成不一致会导致删除被静默跳过 |
| `OSS_REGION` | `oss-cn-hangzhou` | `OssService` 构造函数 | 区域错 → 上传/签名失败，但消息删除流程只告警不回滚 |
| `OSS_ACCESS_KEY_ID` / `OSS_ACCESS_KEY_SECRET` | 空 | `OssService` 构造函数 | 泄露即可被任意读写 bucket；只能放服务端，绝不能进 APK 或前端仓库 |
| `OSS_INTERNAL` | `true` | `OssService` 构造函数 | 只影响上传/删除用的 `client`；生成下载链接的 `signer` 永远走外网。本地开发机不在阿里云机房，必须设 `false`，否则连不通 `oss-*-internal` |
| `OSS_URL_EXPIRES` | `315360000`（10 年） | `OssService.signedUrl()`（每次调用现读） | 决定下发给客户端的签名 URL 有效期；与「URL 即永久凭证」的旧语义对齐，调小会让历史附件链接提前失效 |

`OSS_*` 七项都不在 compose 白名单里：容器里恒为「未启用 + 本地存储」，要外置存储必须改 `docker-compose.yml`。上传链路细节见 [上传与存储](../integrations/upload-and-storage.md)。

## 焚毁与真删除（保留策略）

这一组变量决定「消息能被真删得多快」，是爆炸半径第二大的配置，改动前先读 [焚毁与销毁生命周期](../workflows/burn-destruction-lifecycle.md)。

| 变量 | 默认值 | 读取处（文件 + 函数） | 改动影响 |
|---|---|---|---|
| `BURN_FALLBACK_TTL_HOURS` | `24` | `src/modules/message/message.service.ts` → `burnFallbackTtlMs()`（发送时写 `destroy_at`）、`reveal` 里的 `destroy_at` 后推；`src/modules/admin/admin-message.service.ts` → `burnFallbackHours()`（保留策略回显） | 语义是**下限而非上限**：写入的是 `now + max(本值, burn_ttl_seconds)`，`reveal` 时若用户这份的 `burn_at` 更晚，还会把 `messages.destroy_at` 往后推。调小它不会让消息更快焚毁（用户选的 `burn_ttl_seconds` 被 clamp 到 `[1, 30 天]` 内优先），只会削弱「无人阅读也终将销毁」的兜底。`parseInt` 后要求 `> 0`，0/负数/非数字回落 24 |
| `ACK_FALLBACK_DAYS` | `7` | `src/modules/message/destroy.service.ts` → `ackFallbackDays()`（`purgeConfirmedOrExpired`）；`admin-message.service.ts` → 同名私有方法 | `is_destroyed=1` 后超过该天数仍无确认则强制真删；**`0` 或负数 = 关闭兜底**，阶段②只剩客户端确认一条路径——从不打开会话的用户会让 `messages` 行、回执与磁盘附件永久堆积（墓碑只在真删时写，积压看 `pending_purge`）。守卫只要求 `Number.isFinite`，因此 0/负数是有效取值 |
| `PURGE_ACK_THRESHOLD` | `1` | `destroy.service.ts` → `ackThreshold()`、`meetsPurgePolicy`/sweep；`admin-message.service.ts` → `purgeAckThreshold()` | `>= 1` 表示达到该确认人数即删；**`0` 表示必须全部非发送方成员（n-1）确认**。阈值 0 的群聊消息在 sweep 里被有意跳过（不在后台按人数推断），全员确认只由 `ack()` 即时判定，否则每轮都要为每条消息重算群成员。守卫是 `Number.isFinite(n) && n >= 0`，负数回落到 1 |
| `BURN_MEDIA_BUFFER_SECONDS` | `30` | `message.service.ts` → `burnMediaWindowSeconds()`（`reveal` 时使用） | 只在音视频「播完才焚」消息上生效：窗口 = `duration + buffer`；调大等于延长「播完但仍可重看」的宽限 |
| `BURN_MEDIA_DEFAULT_WINDOW_SECONDS` | `300` | 同 `burnMediaWindowSeconds()` | 媒体时长缺失时的窗口；两种取值都与用户 `burn_ttl_seconds` 取 `max`，因此用户设定更大时以用户为准 |

这两组解析函数在 `DestroyService` / `MessageService` 与 `AdminMessageService` **各有一份**，默认值必须一起改，否则管理台显示与线上实际执行会分裂。`GET /admin/settings/retention` 只回显、固定 `editable: false`，`AdminSettingsController` 刻意没有 `PUT`/`PATCH`：运行期改动会让同一批数据的生命周期一半按旧值、一半按新值处理。管理端视角见 [首次启动与管理端能力](bootstrap-and-admin.md)。

## 鉴权缓存：`AUTH_CACHE_TTL_MS`

| 变量 | 默认值 | 读取处（文件 + 函数） | 改动影响 |
|---|---|---|---|
| `AUTH_CACHE_TTL_MS` | `30000` 毫秒 | `src/common/cache/auth-cache.service.ts` → `AuthCacheService` 构造函数（字段 `this.ttlMs`），被 `JwtAuthGuard` 消费 | `0` = 关闭缓存，每请求回到 2 次 SQL（调试用）；调大 = 放大「未被 `invalidate` 覆盖的吊销路径」的影响窗口。写成非数字（如 `30s`）不会回落到 30000：`NaN > 0` 为 false → **缓存被静默关闭**，启动日志还会打出误导性的 `AuthCache disabled (AUTH_CACHE_TTL_MS=0)` |

它是全部配置里对安全语义影响最直接的一个。`JwtAuthGuard` 每个请求都要确认「账号 active 且未软删 + 设备行仍存在」，命中缓存后这两条 SQL 归零；代价是吊销类操作最坏有 TTL 的延迟，而下面这些路径都显式调用了 `invalidate`（单设备按 `userId:deviceId` 精准清除，账号级按 `userId:` 前缀清除），把延迟压到 0：

- `AuthService.changePassword()`（`auth.service.ts#L207`，改密后 `force_change_pwd` 变化不能让守卫继续用旧缓存拦截）；
- `AuthService.removeDevice()`（`#L322`，设备下线）；
- `AuthService.applySessionPolicy()` 的 `single` 踢人与设备上限淘汰（`#L428`、`#L460`，逐台 `invalidate(userId, d.id)`）；
- `AccountService.resetPassword()`（`account.service.ts#L179`）、`toggleAccountStatus()`（`#L213`）、`softDeleteAccount()`（`#L242`）。

未覆盖的路径（直接改库、或未来新增吊销入口忘记 `invalidate`）只剩 TTL 兜底。缓存是**进程内 `Map`**、不依赖 Redis：单实例够用，多实例部署时 `invalidate` 只对处理该请求的实例生效——这是当前架构的已知边界。单测里 `test/jest.setup.ts` 默认把它设成 `0` 以保证确定性，命中/过期/三种失效粒度/`TTL=0` 关闭由 `test/common/auth-cache.service.spec.ts` 覆盖。

## 会话策略、设备上限与在线状态

| 变量 | 默认值 | 读取处（文件 + 函数） | 改动影响 |
|---|---|---|---|
| `SESSION_POLICY` | `notify` | `src/modules/auth/auth.service.ts` → `sessionPolicy()`，经 `applySessionPolicy()` 在**每次登录、设备落库之后、签发 token 之前**执行 | 见下方三档差异；非法值 / 空值一律 `notify`（源码注释强调不会静默降级成 `allow`，宽松方向的降级不可接受） |
| `MAX_DEVICES_PER_USER` | `5` | `auth.service.ts` → `maxDevicesPerUser()`，经同一次 `applySessionPolicy()` 执行 | `<= 0` = 不限制（`max > 0` 才进入淘汰分支）；超限时按 `last_active_at DESC` 保留「当前设备 + 最近活跃的 max-1 台」，其余全部淘汰。守卫只要求 `Number.isFinite`，因此 0/负数是有意义的有效取值 |
| `ONLINE_TTL_SECONDS` | `150` | `src/modules/auth/presence.scheduler.ts` → `onlineTtlSeconds()`（`@Cron(EVERY_MINUTE)` 的 `sweepOffline()`）、`auth.service.ts` → `onlineTtlSeconds()`（心跳响应回填 `online_ttl`）、`src/modules/admin/admin-message.service.ts` → `onlineTtlSeconds()`（保留策略回显） | 判定式是 `socket_count > 0` **或** `last_active_at` 在窗口内才算在线，否则置离线、写 `offline_at` 并广播 `device:offline`。它同时是离线推送的前置条件：判迟了会给在线用户发通知，判早了会漏推。三处解析都是 `parseInt` + `Number.isFinite(n) && n > 0`，非法值安全回落 150 |

三档策略的实际行为（源码位置 `auth.service.ts` 的 `applySessionPolicy()`，覆盖测试 `test/modules/auth/session-policy.spec.ts`）：

- **`allow`**：多端并存，不发任何冲突事件、不删设备。
- **`notify`**：多端并存，只向**其他在线设备**推 `session:conflict`（`reason: 'new_device_login'`，payload 带 `new_device`），不推给刚登录的这台；不删任何设备。
- **`single`**：逐台删除该账号其他所有 `devices` 行，删前先回收其绑定的私密会话，并推 `session:conflict`（`reason: 'kicked_by_new_login'`），最后写 `session_kicked_by_new_login` 审计；`single` 分支处理完直接 `return`，因此不会再触发下面的上限淘汰。

设备上限在**所有非 `single` 路径下都执行**（`single` 已把其他设备清空）。淘汰链路的连带动作与本页其它配置强相关，改 `MAX_DEVICES_PER_USER` 时必须知道它会触发这些副作用：

1. `closeSecretChatsOf(d.id)` → `E2eService.closeSecretChatsBoundTo(deviceId, 'device_removed')`：该设备参与的**进行中私密会话被物理删除**，对端设备收到 `e2e:closed`。若不回收，会话在客户端永远不可见，但同对用户无法再发起新会话（`E2E_PAIR_EXISTS`）。失败只告警，不阻塞登录。
2. `authCache.invalidate(userId, d.id)`：被淘汰设备的缓存条目立即清除，否则它还能凭缓存通过守卫。
3. WS 通知：被淘汰设备收 `device:removed`（payload `{ device_id }`）。
4. 审计：`device_limit_exceeded`，`detail` 记录 `max` 与 `evicted` 台数。

因此把上限调小（例如从 5 调到 2）不只是「踢掉几台设备」，而是**同时结束这些设备上的加密会话**——这是最容易忽略的副作用。私密会话与设备绑定的完整语义见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)，策略与心跳的行为细节见 [设备与在线状态](../concepts/devices-and-presence.md) 与 [登录与设备会话](../workflows/auth-and-device-sessions.md)。

`ONLINE_TTL_SECONDS` 的 150 秒取法与前端 45~60 秒的心跳周期相关（容错 2~3 个周期）。上线过渡期（前端还没接心跳）的平滑手段是临时调大（如 `600`），前端发版后调回。

## 私密会话：`E2E_DEVICE_GONE_DAYS`

| 变量 | 默认值 | 读取处（文件 + 函数） | 改动影响 |
|---|---|---|---|
| `E2E_DEVICE_GONE_DAYS` | `7` | `src/modules/e2e/e2e.service.ts` → `deviceGoneDays()`，被 `@Cron('0 * * * *')` 的 `closeGoneDeviceChats()` 消费 | 僵尸私密会话判定天数（`parseInt` + `> 0` 守卫，非法值回落 7）。调大 = 延长「设备丢失后加密会话仍存活」的窗口；调小 = 可能误杀长假期间未活跃的绑定设备 |

两条路径容易混淆：

- **定时清理**先筛出 `e2e_mode = 1`、`e2e_state IN (1,2)` 且 **`created_at` 早于 `now - N 天`** 的会话（每轮最多 200 条），再逐条检查两台绑定设备：设备行不存在、或 `last_active_at`/`online_at`/`created_at` 全部早于 cutoff，就以 `reason = device_gone` 结束会话。注意「设备记录已删除」也仍然要求**会话本身**超过 N 天才被这轮扫到。
- **立即结束**走的是 `AuthService.removeDevice()/logout()` → `E2eService.closeSecretChatsBoundTo()`，与这个天数无关——这也是 `.env.example` 注释里「设备记录被删除时是立即结束，不等这个天数」所指的路径。

## 极光推送（Android 离线推送）

| 变量 | 默认值 | 读取处（文件 + 函数） | 改动影响 |
|---|---|---|---|
| `JPUSH_ENABLED` | `false` | `src/modules/push/jpush.provider.ts` → `enabled` getter；`src/modules/push/push.service.ts` → `notifyNewMessage()`、`onModuleInit()` | 必须为字符串 `'true'`；关掉时完全不发请求（本地开发/灰度不会误推） |
| `JPUSH_APP_KEY` | 空 | `jpush.provider.ts` → `enabled`、请求的 Basic Auth 用户名 | 与 Master Secret 任一为空 → 视同未启用，`pushToUsers` 直接返回 `false` |
| `JPUSH_MASTER_SECRET` | 空 | `jpush.provider.ts` → `enabled`、Basic Auth 密码 | 只放服务端；`onModuleInit` 只打印「哪项缺失」，不打印任何密钥值 |
| `JPUSH_CHANNEL_ID` | `messages` | `jpush.provider.ts` → `channelId` getter | 必须与 APK 里创建的 `NotificationChannel` id 一致，否则 Android 8+ 不显示通知 |
| `JPUSH_SMALL_ICON` | 空（用极光默认） | `jpush.provider.ts` → `smallIcon` getter | 留空则彩色图标在 Android 8+ 被渲染成方块，建议配纯白剪影；不在 compose 白名单，容器内恒为空 |
| `JPUSH_TTL_SECONDS` | `3600` | `jpush.provider.ts` → `ttlSeconds` getter（`options.time_to_live`） | 离线消息保留时长；`parseInt` + `> 0` 守卫，非法值回落 3600。调小会让长时间离线的用户彻底收不到提醒 |
| `JPUSH_ENDPOINT` | `https://api.jpush.cn/v3/push` | `jpush.provider.ts` → `endpoint` getter | 用于指向 mock 服务或私有网关；不在 compose 白名单。模板里该行被注释 |

启用判据是**三个条件同时满足**：`JPUSH_ENABLED === 'true'` 且 `JPUSH_APP_KEY`、`JPUSH_MASTER_SECRET` 均非空。`PushService.onModuleInit()` 会在启动日志里打印 `push enabled: channel=... small_icon=... ttl=... endpoint=...` 或 `push disabled (no push will be sent): <缺失项>`（纯 ASCII，避免下游编码错乱），用来排查「改 `.env` 没重启」「容器没注入 env」这类静默不推。链路与 alias 清洗规则见 [推送（极光）](../integrations/push-jpush.md)。

## 通话与媒体：ICE / TURN 与通话计时

| 变量 | 默认值 | 读取处（文件 + 函数） | 改动影响 |
|---|---|---|---|
| `STUN_URLS` | 空 | `src/modules/call/turn.service.ts` → `stunUrls()`（每次 `issue()` 现读） | 逗号分隔、无认证，只用于发现公网映射。代码**不内置任何第三方公共 STUN**：留空即空列表，客户端只剩 host 候选 |
| `TURN_URLS` | 空 | `turn.service.ts` → `turnUrls()` | 决定是否具备中继能力（与 `TURN_SECRET` 同时非空才 `turn_enabled=true`）；可混入 `stun:` 条目一并下发 |
| `TURN_SECRET` | 空 | `turn.service.ts` → `enabled()`、`issue()`（现算 HMAC-SHA1） | 必须与 coturn 的 `static-auth-secret` 逐字一致；不一致时**服务端毫无感知**，错误只在客户端向 coturn Allocate 时以 401 暴露。轮换必须两端同时改 |
| `TURN_TTL_SECONDS` | `3600` | `turn.service.ts` → `issue()` 内（非法/0/负数回落 3600） | 只约束「凭据何时还能用于新建/刷新分配」，不是「在途中继何时断流」。调到远小于通话时长时，长通话的 ICE restart 取不到新中继，表现为中途掉线 |
| `CALL_RING_TIMEOUT_SECONDS` | `45` | `src/modules/call/call.constants.ts` → `callRingingTimeoutSeconds()`，被 `CallService.sweepTimeouts()`（`@Cron('* * * * *')`）消费 | `ringing` 且 `created_at` 早于 `now - 超时` → `missed` + `end_reason=timeout`，并给主叫推 `call:rejected(timeout)`。设得过小会让弱网下正常接听被误判未接听；实际判超时最坏晚一个 sweep 周期 |
| `CALL_MAX_HOURS` | `4` | `call.constants.ts` → `callMaxDurationHours()`，同样只被 `sweepTimeouts()` 消费 | `active` 且 `accepted_at` 早于 `now - 该值` → `ended` + `reason=timeout`（判据是 `accepted_at`，振铃阶段不计入）。两个计时变量都用 `parseInt` + `Number.isFinite(n) && n > 0`，非法/0/负数回落 45 / 4 |

四条运维要点：

1. **空 TURN 配置是合法的降级状态，不是配置错误。** 启用判据是「`TURN_SECRET` 非空 **且** `TURN_URLS` 至少一项」，缺任一即走降级分支：`GET /api/v1/calls/turn-credentials` 仍返回 **200**，`turn_enabled=false`、`username`/`credential` 为 `null`、`ttl=0`、`urls` 只保留 `stun:` 条目（可能为空数组）。四项全空时额外打一条 `no STUN/TURN configured, only host candidates available`。所以「通话能打通、偶发连不上」的投诉不该看这个接口的状态码，而要看 `turn_enabled` 与 coturn 侧日志。
2. **`TURN_SECRET` 不进日志、不进响应、不进异常 message。** 后端只做一次 HMAC-SHA1（`username = "<秒级过期时间戳>:<userId>"`，`credential = base64(HMAC-SHA1(secret, username))`），从不校验自己签出的凭据。
3. **`TURN_TTL_SECONDS`（1h）与 `CALL_MAX_HOURS`（4h）刻意错位。** 超过 1 小时的通话若发生 ICE restart 或需要重新分配中继，客户端必须重新拉一次凭据；`CallController` 注释里的「1 小时有效」只是默认值描述。
4. **不要填第三方公共 STUN**（如 `stun.l.google.com`）：公共 STUN 能看到用户的公网 IP、端口与呼叫时间（元数据外泄），境内可达性也不稳定。推荐复用自建 coturn 的 `3478`（同时提供 STUN 与 TURN）；单测断言响应里不含 `google`。

`sweepTimeouts` 用进程内 `sweeping` 标志防重入，多实例没有分布式锁（与 WS 一样是当前的单实例前提）。配置状态与 coturn 参数、媒体路径排错见 [TURN/STUN 与通话媒体路径](../integrations/turn-stun-coturn.md)。

## 初始管理员与 Swagger

| 变量 | 默认值 | 读取处（文件 + 函数） | 改动影响 |
|---|---|---|---|
| `INITIAL_ADMIN_PHONE` | `13800000000` | `src/database/seed.service.ts` → `SeedService.onApplicationBootstrap()` | 只在库中不存在任何 `role='admin'` 时生效；若该手机号已被普通用户占用，只把 `role` 提升为 admin、**不重置密码**。改它对已有部署毫无影响 |
| `INITIAL_ADMIN_PASSWORD` | 空 | 同上 | 留空则随机生成 14 位并只打印一次到启动日志；初始管理员带 `force_change_pwd = true`。落地语义与「不能删最后一个管理员」等陷阱见 [首次启动与管理端能力](bootstrap-and-admin.md) |
| `SWAGGER_ENABLED` | `false` | `src/main.ts` → `bootstrap()` | 必须为字符串 `'true'` 才在 `/api-docs` 挂载文档，优先加载仓库根 `openapi.yaml`、缺失时回退装饰器自动生成。开启即把**完整接口契约**暴露给任何访问者，生产务必 `false`。模板里是 `true`（方便开发），compose 默认 `false` |

## 模板与代码一致性核对

这一节不是抄模板，而是逐项对照 `.env.example`、`src/` 的读取点与 `docker-compose.yml` 的注入白名单后得到的差异。

| 变量组 | `.env.example` | `src/` 读取点 | 结论 |
|---|---|---|---|
| `STUN_URLS` / `TURN_URLS` / `TURN_SECRET` / `TURN_TTL_SECONDS` | 已有独立「语音 / 视频通话」段，三个地址/密钥留空、`TURN_TTL_SECONDS=3600`，并写了「不要填公共 STUN」 | `TurnService.stunUrls()/turnUrls()/enabled()/issue()` | **已对齐**：模板默认值 = 代码默认值 = 空（除 ttl 3600）。空地址是合法降级，不是缺配 |
| `CALL_RING_TIMEOUT_SECONDS` / `CALL_MAX_HOURS` | 已有，`45` / `4` | `call.constants.ts` 的两个函数 | **已对齐**，无差异 |
| `E2E_DEVICE_GONE_DAYS` | 已有（私密会话段），`7` | `E2eService.deviceGoneDays()` | **已对齐**。唯一需要知道的是模板注释「设备记录被删除时立即结束」只描述 `removeDevice()` 那条路径；cron 清理仍要求会话本身超过 N 天 |
| `NODE_ENV` | `development` | `app.module.ts` / `data-source.ts` | **模板值与容器运行值不同**：compose 把容器内 `NODE_ENV` 硬编码为 `production`，容器里看到的是 info 级 JSON 日志、SQL 日志关闭；只有单进程直跑时模板值才生效 |
| `DB_SYNC` | `false`，并附「生产与日常开发都必须为 false」的注释 | `app.module.ts` 的 `synchronize` + `main.ts` 的警告 | **已对齐**（代码 `\|\| 'false'`、compose `${DB_SYNC:-false}`、模板 `false` 三处一致），历史陷阱只剩「手工改成 true」 |
| `LOG_LEVEL` / `LOG_PRETTY` / `JPUSH_ENDPOINT` | 只有注释掉的行（`# LOG_LEVEL=debug` 等） | 三处都真实读取 | **模板「有注释、无生效值」**：照模板起步时取代码默认值。想要自定义必须取消注释并重启 |
| `PORT` | `9091` | `main.ts` 的 `app.listen` | 容器内端口被 compose 固定为 `9091`，模板/`.env` 的 `PORT` 只改变宿主映射——在容器里调 `PORT` 不会换监听端口 |
| `CORS_ORIGINS` | 两个 `localhost` 端口 | `main.ts`（REST）+ `events.gateway.ts`（WS） | **模板值可用于开发，但不能上线**；compose 默认空串 = 容器内全禁 |
| `SWAGGER_ENABLED` | `true` | `main.ts` | **模板与代码默认值相反**（代码/compose 为 `false`）：这是有意为开发方便，生产必须显式关掉 |
| `DESTROY_RECEIPT_SECRET` | **模板里完全没有** | `src/` 下**没有任何读取点**，只有 `test/jest.setup.ts` 注入测试值 | **代码/compose 需要、模板缺**：compose 用 `${DESTROY_RECEIPT_SECRET:?}` 把它设为必需，因此 `cp .env.example .env && docker compose up` 会失败，需手工补一行任意长随机串。`docs/DEPLOY_HANDOFF.md` 把它列为「不要重新生成」的高危凭证，但当前源码并不消费它——文档语义与实现存在偏差，取任意长串不影响运行行为 |

反过来「模板有、代码完全不读」的变量集合是**空的**：除上述三项注释行外，模板里每个键都能在 `src/` 找到读取点（`JPUSH_SMALL_ICON`、`OSS_*`、`BURN_*`、`INITIAL_ADMIN_*` 均已核对）。真正的坑在**注入层**：compose 的 `app.environment` 是逐条白名单且没有 `env_file`，`.env` 只参与 `${...}` 替换而不会整体注入容器——`STUN/TURN` 六项、`OSS_*` 七项、`SESSION_POLICY`、`MAX_DEVICES_PER_USER`、`ONLINE_TTL_SECONDS`、`E2E_DEVICE_GONE_DAYS`、`BURN_*` 三项、`ACK_FALLBACK_DAYS`、`PURGE_ACK_THRESHOLD`、`AUTH_CACHE_TTL_MS`、`LOG_LEVEL`、`LOG_PRETTY`、`JPUSH_SMALL_ICON`、`JPUSH_ENDPOINT` 都不进容器，容器内一律取代码默认值。逐项对照见 [部署与容器](deployment.md)。

## 解析容错速查

| 解析写法 | 覆盖变量 | 非法值后果 |
|---|---|---|
| `parseInt` + `Number.isFinite(n) && n > 0`，否则回落默认 | `ONLINE_TTL_SECONDS`、`BURN_FALLBACK_TTL_HOURS`、`BURN_MEDIA_*`、`JPUSH_TTL_SECONDS`、`TURN_TTL_SECONDS`、`CALL_RING_TIMEOUT_SECONDS`、`CALL_MAX_HOURS`、`E2E_DEVICE_GONE_DAYS` | 静默用默认值——写错不会启动失败，只会「改了不生效」 |
| `parseInt` + `Number.isFinite(n)`，不要求 `> 0` | `MAX_DEVICES_PER_USER`（`<=0` = 不限）、`ACK_FALLBACK_DAYS`（`<=0` = 关闭兜底） | 0/负数是**有效业务取值**，不是错误 |
| `parseInt` + `Number.isFinite(n) && n >= 0` | `PURGE_ACK_THRESHOLD` | 0 = 全员确认；负数回落到 1 |
| **无守卫**，直接 `parseInt` | `PORT`、`ACCESS_TOKEN_TTL`、`REFRESH_TOKEN_TTL` | `NaN` 传到 `app.listen` / `jwt.sign`，表现为启动失败或登录 500 |
| 无守卫，`NaN > 0` 为 false | `AUTH_CACHE_TTL_MS` | 静默关闭鉴权缓存，并打出误导性的 `AUTH_CACHE_TTL_MS=0` 日志 |
| 字符串等值比较 | `DB_SYNC`、`SWAGGER_ENABLED`、`OSS_ENABLED`、`OSS_INTERNAL`、`JPUSH_ENABLED`、`LOG_PRETTY` | 只认 `'true'`/`'false'` 字面量；`TRUE`、`1` 一律视为关 |
| 逗号分隔列表 | `CORS_ORIGINS`、`STUN_URLS`、`TURN_URLS` | 空项被过滤；空列表即「未配置」 |

部署后要核对实际生效值，可用 `docs/DEPLOY_HANDOFF.md` 建议的自查命令：`docker exec <容器> printenv DB_SYNC DB_DATABASE DB_USERNAME SESSION_POLICY OSS_ENABLED JPUSH_ENABLED`——但记住，这些变量若不在 compose 白名单里，打出来就是空。

## 危险开关速查

| 变量 | 危险方向 | 爆炸半径 | 兜底/纠正手段 |
|---|---|---|---|
| `DB_SYNC` 设为 `true` | 打开 | 删掉迁移建的索引（含 FULLTEXT）与 `e2e_pair_key` 生成列，搜索退化与慢查询；曾导致启动失败 | 启动横幅警告；改回 `false` 后删迁移记录重跑可自愈 |
| `CORS_ORIGINS=*` | 放开 | 任意站点可带凭证调用 REST + WS | 显式列白名单；留空则浏览器端全禁 |
| `SWAGGER_ENABLED` 设为 `true` | 打开 | 完整接口契约对外可读 | 生产保持 `false`（代码与 compose 默认都是 `false`） |
| `ACK_FALLBACK_DAYS` 设 `0` | 关闭兜底 | 已焚毁未确认的行与附件永不真删，磁盘无限增长 | 保持默认 7；监控 `pending_purge` |
| `PURGE_ACK_THRESHOLD` 设 `0` | 收紧 | 群聊必须全员确认才真删，长期积压 | 保持默认 1 |
| `MAX_DEVICES_PER_USER` 调小 | 收紧 | 超出即淘汰设备**并结束这些设备上绑定的加密会话** | 变更前评估用户的多端数量；0/负数才会关闭上限 |
| `AUTH_CACHE_TTL_MS` 过大 | 调大 | 未被 `invalidate` 覆盖的吊销场景延迟放大 | 关键操作已显式失效；调试可设 0 |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` 用默认值 | 未设置 | 任何人都能伪造令牌 | compose 的 `${VAR:?}` 强制必填；生产换随机长串 |
| `TURN_SECRET` 为空 / 与 coturn 不一致 | 未配置或不匹配 | 空值 → 静默降级为仅 STUN（`turn_enabled=false`，不是错误）；不匹配 → 客户端在 coturn 拿 401，服务端日志无痕迹 | 用 `GET /calls/turn-credentials` 看 `turn_enabled`，并同步 coturn 的 `static-auth-secret` |
| `TURN_TTL_SECONDS` 远小于通话时长 | 调小 | 长通话在 ICE restart 时取不到新中继，中途掉线 | 保持 3600 与 `CALL_MAX_HOURS=4` 的组合；客户端需要新分配时重取凭据 |
| 变量写进 `.env` 却没加进 compose `environment:` | 未注入 | 容器内取代码默认值，改「不生效」且 `printenv` 为空 | 改 `docker-compose.yml` 后 `up -d` 重建容器 |

## 其它不可配项

- **限流阈值硬编码**：全局 `ThrottlerModule.forRoot([{ ttl: 60000, limit: 300 }])`、上传接口 30 次/分钟、通话接口 6/10/30/200 次每分钟都在代码里。
- **上传大小上限硬编码**：`multer` 的 `limits.fileSize = 50MB` 写在 `upload.controller.ts`。
- **日志的请求 ID 与级别映射不可配**（见「运行环境与日志」）。
- **没有 `dotenv` 以外的加载层**：`src/main.ts` 与 `src/database/data-source.ts` 各自 `import 'dotenv/config'`，迁移 CLI 与运行时读**同一份** `.env`。

## 相关页面

- [部署与容器](deployment.md) — compose 白名单与 `.env.example` 的逐项差异、端口/卷/健康检查、单实例约束
- [迁移与表结构变更](migrations-and-schema.md) — `synchronize` 与迁移系统的分工、误开 `DB_SYNC` 后的自愈流程
- [首次启动与管理端能力](bootstrap-and-admin.md) — `INITIAL_ADMIN_*` 的落地语义、保留策略只读的管理端视角
- [登录与设备会话](../workflows/auth-and-device-sessions.md) — `SESSION_POLICY` / `MAX_DEVICES_PER_USER` / 心跳与在线状态的行为链
- [设备与在线状态](../concepts/devices-and-presence.md) — `ONLINE_TTL_SECONDS` 的判定式、清扫任务与多端并存语义
- [私密会话与设备绑定](../concepts/secret-chat-device-binding.md) — 设备被删除/淘汰时私密会话为什么必须回收
- [焚毁与销毁生命周期](../workflows/burn-destruction-lifecycle.md) — 保留策略四项在阶段①与阶段②里如何起作用
- [推送（极光）](../integrations/push-jpush.md) — 三条件启用判据、alias 清洗与离线判定
- [TURN/STUN 与通话媒体路径](../integrations/turn-stun-coturn.md) — 四种 ICE 配置状态下的降级矩阵与 coturn 对接
- [通话加密边界](../concepts/call-encryption-boundary.md) — 为什么 `TURN_SECRET`/凭据不能进日志与响应
- [上传与存储](../integrations/upload-and-storage.md) — `UPLOAD_DIR` 与 OSS 的降级关系
- [持久化模型](../architecture/persistence-model.md) — `DB_SYNC` 一旦误开会带走哪些索引与生成列
