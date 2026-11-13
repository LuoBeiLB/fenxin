---
type: operations-reference
title: 配置与环境变量 — 生效位置、默认值与危险开关
description: 按子系统编目本服务读取的全部环境变量（服务、MySQL、JWT、CORS、上传与 OSS、焚毁与真删除时序、鉴权缓存、会话策略、推送、在线状态、日志、初始管理员、Swagger），给出默认值、在代码里被消费的位置、派生关系与解析容错，并重点说明 DB_SYNC、SWAGGER_ENABLED、CORS_ORIGINS、保留策略开关与 AUTH_CACHE_TTL_MS 的真实爆炸半径。
tags: [configuration, environment-variables, operations, deployment, db-sync, cors, retention, auth-cache]
verified:
  - by: openwiki/0.9.0
    at: 2026-11-10T06:51:51.918Z
sources:
  - id: openwiki-source-5f5b95b3d6a215fa02ceb945
    resource: repo://.env.example
  - id: openwiki-source-8037e2358a2c4f9b2c722a11
    resource: repo://AGENTS.md
  - id: openwiki-source-b79fbbd921df689b4bbdc82f
    resource: repo://docker-compose.yml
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
generated: { by: "openwiki/0.9.0", at: "2026-11-10T06:51:51.918Z" }
---

# 配置与环境变量 — 生效位置、默认值与危险开关

本服务的配置面**只有一个来源：进程环境变量**。没有配置中心、没有数据库里的运行期配置表，也没有远程热加载接口；`src/main.ts` 第一行 `import 'dotenv/config'` 只负责把仓库根目录的 `.env` 注入 `process.env`，之后的每一次读取都是模块内直接的 `process.env.X || '默认值'`。由此产生三条贯穿全页的运维事实：

- **改配置必须重启进程**。所有敏感值（尤其是 `AUTH_CACHE_TTL_MS`、`JWT_*`）在构造函数或首次调用时按需读取，没有订阅机制。
- **默认值散落在消费点**，不在一个集中的 schema 里。同一变量被多处读取时，各处的默认值与非法值处理是**各自复制**的，改动必须多点同步（下文逐处标出）。
- **`.env.example` 是唯一成文的清单**，它按子系统分组并在注释里写清了危险语义；`.env` 是本地实际注入值，`docker-compose.yml` 则用 `${VAR:-default}` / `${VAR:?message}` 决定容器内环境。

```mermaid
flowchart LR
    subgraph sources["变量来源"]
      A[".env（本地/dotenv）"]
      B["docker-compose.yml\nenvironment: ${VAR:-default}"]
      C["容器/宿主进程环境"]
    end
    sources --> D["process.env"]
    D --> E["boot 期：main.ts\nPORT / CORS_ORIGINS / SWAGGER_ENABLED\nDB_SYNC 警告 / UPLOAD_DIR 建目录"]
    D --> F["模块初始化：app.module.ts\nLoggerModule / TypeOrmModule / ServeStatic"]
    D --> G["构造期读取一次：\nAuthCacheService / OssService / TokenService 工厂函数"]
    D --> H["调用期每次重读：\nDestroyService / MessageService / AuthService /\nPresenceScheduler / JpushProvider / AdminMessageService"]
```

注意上图最后一行的区别很实际：`AUTH_CACHE_TTL_MS` 与 OSS 六项配置只在**构造时**取一次快照（`this.ttlMs`、`this.enabled` 都是字段），其余时序类开关每次调用都会重新 `parseInt`，但因为进程不重启通常看不出差别 —— 除非你在同一进程里做端到端测试并中途改 `process.env`。

## 服务与端口

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `PORT` | HTTP 监听端口 | `9091` | `src/main.ts#L85`（`app.listen`） |
| `NODE_ENV` | 环境判定 | 未设 | `src/app.module.ts`（日志级别与 pretty 默认值、TypeORM `logging`）；`src/database/data-source.ts`（同） |
| `LOG_LEVEL` | pino 级别 `debug/info/warn/error` | 生产 `info` / 其它 `debug` | `src/app.module.ts` |
| `LOG_PRETTY` | 控制台彩色单行日志 | 开发 `true`、生产 `false` | `src/app.module.ts` |

`NODE_ENV` 有两个副作用值得记住：其一，`NODE_ENV === 'development'` 时 TypeORM 会打开 SQL 日志（`app.module.ts` 的 `logging`，`data-source.ts` 同样逻辑），生产不要设成 `development`；其二，`NODE_ENV === 'production'` 同时决定了 pino 的默认级别与默认输出格式。

## 日志（`LoggerModule`）

日志配置在 `src/app.module.ts` 的 `LoggerModule.forRoot` 里，它是全应用唯一的日志装配点（`main.ts` 通过 `bufferLogs` + `useLogger` 让所有 `new Logger('X')` 都走 pino）。

| 变量 | 含义 | 默认 | 注意 |
|---|---|---|---|
| `LOG_LEVEL` | pino 级别 | `NODE_ENV==='production' ? 'info' : 'debug'` | 未知级别会被 pino 视为 `info` |
| `LOG_PRETTY` | `'true'` 开彩色单行（`pino-pretty`），其它值关 | `NODE_ENV !== 'production'` 时 `'true'` | 判定写法是 `(process.env.LOG_PRETTY ?? String(NODE_ENV !== 'production')) === 'true'`；源码注释专门记录了「写成 `LOG_PRETTY \|\| NODE_ENV !== 'production'` 会因布尔与字符串恒不相等而永远关彩色」这个 v5.8 踩过的坑。等号后**留空**（`LOG_PRETTY=`）取到空串，等于 `false` |

其余日志行为是**硬编码**的，不可配：请求 ID 优先取上游 `X-Request-Id` / `X-Correlation-Id`，否则生成 UUID 并回写响应头；`4xx → warn`、`5xx/err → error`；`/api/v1/health` 的访问日志被忽略。这些细节见 [请求管线](../architecture/request-pipeline.md)。

## MySQL

运行时与 CLI 用**两份**独立配置，但变量名相同。

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `DB_HOST` | 主机 | `localhost` | `src/app.module.ts`、`src/database/data-source.ts` |
| `DB_PORT` | 端口 | `3306` | 同上 |
| `DB_USERNAME` | 用户 | `root` | 同上 |
| `DB_PASSWORD` | 密码 | 空串 | 同上 |
| `DB_DATABASE` | 库名 | `burnmsg` | 同上 |
| `DB_SYNC` | 是否让 TypeORM 按实体同步表结构 | `false` | `src/app.module.ts`（`synchronize`）、`src/main.ts`（启动警告） |

`data-source.ts` 是 `npm run migration:*` 用的 CLI DataSource，它把 `synchronize` **硬编码为 `false`** 并注释「CLI 必须关闭 synchronize，避免和 migrations 抢着改表」，因此迁移命令不受 `DB_SYNC` 影响，只有运行时 `TypeOrmModule.forRoot` 会读它。字符集 `utf8mb4` 两处都写死。

### `DB_SYNC`：本仓库最有历史包袱的开关

`DB_SYNC=true` 时 `synchronize` 打开，TypeORM 会按实体重建表结构。`src/main.ts` 在检测到它为 `true` 时**不退出流程**（为了兼容首次建库），而是往 stderr 打一块显式警告横幅，点名两件事：「会删除迁移创建的索引（含 messages 全文索引）与生成列 `e2e_pair_key`」。`AGENTS.md` §3.4 把这条写成铁律：生产与开发都保持 `DB_SYNC=false`。

有两段真实的失败史被记录在仓库里，运维读到这里应该知道「为什么不能只是"记得关掉"」：

1. **启动直接失败（2026-11-02 故障）**：`conversations.e2e_pair_key` 是 MySQL 的 `STORED GENERATED` 生成列。synchronize 模式读表结构时要为每个生成列查 TypeORM 的簿记表 `typeorm_metadata`，而这张表在本项目一直不存在（全程用迁移、从没让 TypeORM 建过表），查询又发生在建表之前 —— 于是启动报 `QueryFailedError: Table 'yy.typeorm_metadata' doesn't exist`，`TypeOrmModule` 无限重试。这条路径已由迁移 `1768200003000-AddTypeormMetadata` 补建表并登记生成列而修复，所以现在误开 `DB_SYNC=true` **不会再启动失败**。
2. **静默丢索引/生成列**：修复启动问题后危险并未消失 —— 同步模式会把迁移建的 `uk_e2e_pair`、`idx_e2e_state`、`idx_e2e_devices` 与 `e2e_pair_key` 生成列删掉，`AGENTS.md` 记录「本项目已实测复现多次」。同类受害者还有只在迁移里存在的 `ft_messages_search`（FULLTEXT）与 `devices.idx_devices_online`，这些在实体上根本没有 `@Index` 声明，删掉后也不会自愈。后果不是报错，而是全文搜索退化（见 [持久化模型](../architecture/persistence-model.md)）与在线统计变慢。

自愈方式只有一条：把 `DB_SYNC` 改回 `false`，删掉 `typeorm_migrations` 里对应记录后重跑迁移（迁移均带 `information_schema` 幂等判断，缺什么补什么）。`docs/MIGRATION_RUNBOOK.md` 与 `docs/DEPLOY_HANDOFF.md` 都把「备份 → `DB_SYNC=false` → `migration:run`」写成上线固定顺序，流程详见 [迁移与表结构变更](migrations-and-schema.md)。

### `docker-compose.yml` 的差异

compose 把 `DB_SYNC` 默认成 `false`（`${DB_SYNC:-false}`），并把 `JWT_SECRET`、`JWT_REFRESH_SECRET`、`DESTROY_RECEIPT_SECRET` 三个变量写成 `${VAR:?...}` —— 缺失时 `docker compose up` 直接失败，而不是启动一个密钥为空的实例。`SWAGGER_ENABLED` 在 compose 里默认 `false`（与代码默认一致），`UPLOAD_DIR` 固定为 `/app/uploads` 并挂成命名卷 `app_uploads`。

## JWT 与 Token 有效期

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `JWT_SECRET` | access token 签名密钥 | `'burnmsg-jwt-secret-key-change-in-production'` | `src/modules/auth/token.service.ts` |
| `JWT_REFRESH_SECRET` | refresh token 签名密钥 | `'burnmsg-refresh-secret-key-change-in-production'` | 同上 |
| `ACCESS_TOKEN_TTL` | access 有效期（秒） | `7200`（2h） | 同上，同时回填 `expires_in` |
| `REFRESH_TOKEN_TTL` | refresh 有效期（秒） | `2592000`（30d） | 同上 |

四个值都以**工厂函数**形式读取（`ACCESS_SECRET()` / `ACCESS_TTL()`），每次签发都重新取；这使单测可以在不重启模块的情况下改 `process.env`。两个密钥留空不会报错——代码里是 `||` 兜底，即**默认密钥是可运行的**，这是必须靠部署纪律（compose 的 `:?`）而非代码保证的环节。refresh token 额外带 `type: 'refresh'` 标记，`verifyRefreshToken` 会拒绝类型不符的令牌，因此两把密钥即使被设成同一个值，令牌也不能跨用途混用（但密钥仍应不同，见 `.env.example` 注释）。

> `docker-compose.yml` 里的 `DESTROY_RECEIPT_SECRET` 在 `src/` 下**没有任何读取点**（`grep` 无命中），它只出现在 `test/jest.setup.ts` 的测试环境注入与 compose 的必填校验里 —— 是历史遗留的必填项，填任意长串即可，改动它不影响运行行为。

## CORS 白名单

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `CORS_ORIGINS` | 逗号分隔的来源白名单；`*` 放行全部；留空禁止一切跨域浏览器调用 | 空（= 全禁） | `src/main.ts`（REST）、`src/modules/events/events.gateway.ts`（WS 握手） |

这是一处**两套语义必须保持一致的配置**，而两处的实现并不相同：

- REST 侧（`main.ts`）：切成数组后，含 `*` → 传 `origin: true`（回显请求方 Origin，为了与 `credentials: true` 兼容，字面 `'*'` 会被浏览器在带凭证时拒绝）；非空且无 `*` → 传数组；空数组 → 传 `false`（禁止跨域）。
- WS 侧（`events.gateway.ts`）：在 socket.io 的 `origin` 回调里做同样的切分，但**没有 Origin 头的握手一律放行**（原生 App 不带 Origin），命中 `*` 或精确匹配才放行。

因此：留空 = 浏览器端 REST 与 WS 全断、原生 App 的 WS 仍可连（REST 不受 CORS 限制本身也不阻断非浏览器客户端）；填 `*` = 任意站点都能带凭证调用本 API 与 WS，只应在调试时使用；生产应显式列出管理后台域名。本仓库的 `.env` 实际是 `CORS_ORIGINS=*`，`.env.example` 则是两个 `localhost` 端口 —— 部署前务必核对。

## 上传与 OSS

### 本地存储

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `UPLOAD_DIR` | 附件根目录 | `./uploads` | `src/main.ts`（启动时 `mkdirSync` + `ServeStaticModule.rootPath` 挂到 `/uploads`）、`upload.controller.ts`、`destroy.service.ts`、`stats.service.ts`、`app-version.service.ts` / `.controller.ts`（`<dir>/app` 放 APK） |

`UPLOAD_DIR` 是相对 `process.cwd()` 解析的路径，**不是**相对仓库根。`main.ts` 在启动时会先 `fs.mkdirSync(recursive)`，静态服务用 `maxAge: '30d', immutable: true`（文件名是 UUID、内容不可变）。容器里它是 `app_uploads` 卷，换容器不丢文件；本地开发改成别的目录后旧附件不会自动迁移。上传细节见 [上传与存储](../integrations/upload-and-storage.md)。

### 阿里云 OSS（可选外置存储）

| 变量 | 含义 | 默认 | 注意 |
|---|---|---|---|
| `OSS_ENABLED` | 是否启用 | `false` | 必须为字符串 `'true'` |
| `OSS_BUCKET` | bucket 名 | 空 | 同时用于 `extractKey` 判断 URL 是否属于本 bucket |
| `OSS_REGION` | 区域 | `oss-cn-hangzhou` | |
| `OSS_ACCESS_KEY_ID` / `OSS_ACCESS_KEY_SECRET` | 凭据 | 空 | 缺失则视同未启用 |
| `OSS_INTERNAL` | 上传/删除走内网 endpoint | `true` | 本地开发机不在阿里云机房，必须设 `false`，否则连不通 `oss-*-internal` |
| `OSS_URL_EXPIRES` | 签名 URL 有效期（秒） | `315360000`（10 年） | |

`OssService` 在**构造函数里**算一次 `this.enabled = on && bucket && ak && sk`，四项缺一即整条链路降级为本地存储并打一条 warn。这个快照语义意味着运行期改环境变量无效。`OSS_INTERNAL` 只影响上传/删除 client，生成下载 URL 的 `signer` 永远走外网。焚毁时 `deleteByUrl` 失败只告警、不回滚消息删除，与本地 `unlink` 的容错语义一致。

## 焚毁与真删除时序（保留策略）

这一组变量直接决定「消息能被真删得多快」，是本页**爆炸半径第二大**的配置，改动前请先读 [焚毁与销毁生命周期](../workflows/burn-destruction-lifecycle.md)。

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `BURN_FALLBACK_TTL_HOURS` | 兜底焚毁时长（小时）：`destroy_at = now + max(本值, burn_ttl_seconds)` | `24` | `src/modules/message/message.service.ts#L21-L24`（`burnFallbackTtlMs`，发送时写 `destroy_at`）、`src/modules/admin/admin-message.service.ts` |
| `ACK_FALLBACK_DAYS` | 阶段②真删除兜底（天）：`is_destroyed=1` 后超过该天数仍无确认则强制真删；**`0` 或负数 = 关闭兜底（永不自动真删）** | `7` | `src/modules/message/destroy.service.ts#L56-L59`（`purgeConfirmedOrExpired`）、`admin-message.service.ts` |
| `PURGE_ACK_THRESHOLD` | 群聊真删除确认阈值：`>=1` 表示达到该确认人数即删；**`0` 表示必须全部非发送方成员（n-1）确认** | `1` | `destroy.service.ts#L50-L53`（`meetsPurgePolicy` 与 sweep）、`admin-message.service.ts` |
| `BURN_MEDIA_BUFFER_SECONDS` | 音视频「播完才焚」窗口缓冲（秒） | `30` | `message.service.ts#L38-L45`（`burnMediaWindowSeconds`，在 `reveal` 时使用） |
| `BURN_MEDIA_DEFAULT_WINDOW_SECONDS` | 媒体时长缺失时的默认窗口（秒） | `300` | 同上 |

三条语义必须记住：

1. **`BURN_FALLBACK_TTL_HOURS` 是下限而不是上限**。发送时写库的是 `now + max(兜底, ttl)`，`reveal` 时若本人这份的 `burn_at` 更晚，代码会把 `messages.destroy_at` **往后推**到不早于 `burn_at`。这正是 `.env.example` 里记录的 V6.0 修正点：否则「7 天档消息 24 小时就被删」。它也解释了为什么把它调到很小时并不能让消息更快焚毁——用户选定的 `burn_ttl_seconds`（被 clamp 到 `[1, 30 天]`）始终优先。
2. **`ACK_FALLBACK_DAYS=0` 是一个静默的磁盘增长开关**。它让阶段②只剩「客户端确认」一条路径，从不打开会话的用户会让 `messages` 行、回执与磁盘附件永久堆积（墓碑只在真删时才写，所以积压体量看 `pending_purge` 而不是 `message_tombstones`）；管理端 `pending_purge` 指标会持续上涨。
3. **`PURGE_ACK_THRESHOLD=0` 在 sweep 里是有意的例外**：`purgeConfirmedOrExpired` 对阈值 0 的群聊消息返回 `false`（不在后台按人数推断），全员确认只由 `ack()` 即时判定 —— 否则 sweep 每轮都要为每条消息重算群成员数。两个文件里各有一份 `ackThreshold()`，默认值与「0 的特殊语义」必须同步改。

### 为什么这四个值只有 env 一个入口

<!-- openwiki: broken internal link [../operations/admin-console-backend.md] file "../operations/admin-console-backend.md" does not exist. Fix the href or restore the target, then delete this comment. -->
`GET /admin/settings/retention` 会回显当前生效的 `ACK_FALLBACK_DAYS` / `PURGE_ACK_THRESHOLD` / `BURN_FALLBACK_TTL_HOURS` / `ONLINE_TTL_SECONDS`，同时固定返回 `editable: false` 与说明文案。`AdminSettingsController` 只声明了 `@Get`，**没有 `PUT`/`PATCH`，是刻意的**：运行期改动会让同一批数据一半按旧值、一半按新值处理，生命周期不可预测；因此保持 env-only、重启生效，管理台只负责「展示 + 告诉你怎么改」。也因为解析函数在 `AdminMessageService` 与 `DestroyService` 各有一份，改默认值时**两处必须一起改**，否则管理台显示与线上实际执行会不一致。管理端视角见 [管理端与运维](../operations/admin-console-backend.md)。

## 鉴权缓存：`AUTH_CACHE_TTL_MS`

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `AUTH_CACHE_TTL_MS` | `JwtAuthGuard` 的 user+device 缓存 TTL（毫秒）；`0` = 关闭缓存 | `30000` | `src/common/cache/auth-cache.service.ts#L47-L57`（构造时取一次快照） |

这是全部配置里**对安全语义影响最直接**的一个。`JwtAuthGuard` 每个请求都要确认「账号 active 且未软删 + 设备行仍存在」，命中缓存后这两条 SQL 归零（`0 次 SQL`）；代价是**吊销类操作最坏有 `TTL` 的延迟**：

- 管理员停用账号、软删除账号、重置密码（`force_change_pwd` 翻回 `true`）、用户设备下线、`SESSION_POLICY=single` 踢人、`MAX_DEVICES_PER_USER` 淘汰 —— 这些路径都显式调用了 `authCache.invalidate(...)`（单设备按 `userId:deviceId` 精准清除，账号级按 `userId` 前缀清除），因此把这些延迟压到 0。
- 未覆盖的路径（例如直接改库、或未来新增的吊销入口忘记 invalidate）就只有 TTL 兜底。把 `AUTH_CACHE_TTL_MS` 调大等于**放大这类遗漏的影响窗口**；调成 `0` 会让每个请求多两次 SQL（源码注释：「调试用，每请求 2 次 SQL」）。

缓存是**进程内 `Map`**，不依赖 Redis：单实例够用，多实例部署时各进程各有一份，且 `invalidate` 只对处理该请求的实例生效 —— 这是当前架构的一个已知边界，换成多实例前必须考虑。单测里 `test/jest.setup.ts` 默认把它设成 `0`，以保证行为确定性（`test/common/auth-cache.service.spec.ts` 覆盖命中、过期、三种粒度的失效与 `TTL=0` 关闭）。

## 会话策略与设备上限

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `SESSION_POLICY` | `allow` / `notify` / `single` | `notify` | `src/modules/auth/auth.service.ts#L359-L362`、WS 事件文档 `src/modules/events/events.types.ts` |
| `MAX_DEVICES_PER_USER` | 单账号设备数上限，`<=0` 不限 | `5` | `src/modules/auth/auth.service.ts`（`applySessionPolicy`） |

- `allow`：多端并存，不发任何提示。
- `notify`：多端并存，但向**其他在线设备**推 `session:conflict`（`reason: 'new_device_login'`），不推给刚登录的这台。
- `single`：删掉该账号其他所有 `devices` 行 + `authCache.invalidate(userId, d.id)` + 推 `kicked_by_new_login`。
- **非法值一律按 `notify`**，源码注释专门强调「不会静默降级成 allow」——宽松方向的降级是不可接受的。
- `MAX_DEVICES_PER_USER` 在**所有策略下都执行**，超出时按 `last_active_at DESC` 淘汰最久未用的设备，并写 `device_limit_exceeded` 审计。

行为细节与测试（`test/modules/auth/session-policy.spec.ts`）见 [设备与在线状态](../concepts/devices-and-presence.md)。

## 在线状态：`ONLINE_TTL_SECONDS`

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `ONLINE_TTL_SECONDS` | 在线判定 TTL（秒）：`socket_count<=0` 且 `last_active_at` 早于 `now - TTL` 判离线 | `150` | `src/modules/auth/presence.scheduler.ts`（每分钟清扫）、`src/modules/auth/auth.service.ts`（心跳回填 `online_ttl` 供客户端校准）、`src/modules/admin/admin-message.service.ts`（保留策略回显） |

三处读取必须保持一致，否则管理台显示与实际清扫口径会分裂。`150s` 的取法与前端 45~60s 的心跳周期相关（容错 2~3 个周期）。它同时是**离线推送是否发出的前置条件**：`PushService` 用 `devices.is_online` 判断用户是否离线，判迟了会给在线用户发通知，判早了会漏推。上线过渡期（前端还没接心跳）的平滑手段是临时把它调大（如 `600`），前端发版后调回。

## 极光推送（Android 离线推送）

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `JPUSH_ENABLED` | 总开关，必须为字符串 `'true'` | `false` | `src/modules/push/jpush.provider.ts`、`push.service.ts` |
| `JPUSH_APP_KEY` | AppKey（服务端 Basic Auth 用户名） | 空 | 同上 |
| `JPUSH_MASTER_SECRET` | Master Secret（Basic Auth 密码） | 空 | 同上 |
| `JPUSH_CHANNEL_ID` | Android 通知渠道 id | `messages` | `jpush.provider.ts`（`channel_id`） |
| `JPUSH_SMALL_ICON` | 通知小图标资源名（APK `res/drawable` 下需存在） | 空（用极光默认） | 同上 |
| `JPUSH_TTL_SECONDS` | 离线消息保留时长（秒） | `3600` | 同上（`options.time_to_live`） |
| `JPUSH_ENDPOINT` | 覆盖推送地址（mock / 私有网关） | `https://api.jpush.cn/v3/push` | 同上 |

启用判据是**三个条件同时满足**：`JPUSH_ENABLED === 'true'` 且 APP_KEY 与 MASTER_SECRET 都非空；任一不满足则 `pushToUsers` 直接返回 `false`，完整不发任何请求（本地开发与灰度期不会误推）。`PushService.onModuleInit` 会在启动日志里明确打印「缺哪一项」，避免出现「改 .env 不重启、容器没注入 env」这类静默不推的排查黑洞，且**不打印任何密钥值**。`JPUSH_CHANNEL_ID` 必须与 APK 里创建的 `NotificationChannel` 一致，否则 Android 8+ 不显示通知；`JPUSH_SMALL_ICON` 留空则彩色图标会被渲染成方块。极光链路与 alias 清洗规则见 [推送（极光）](../integrations/push-jpush.md)。

## 初始管理员

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `INITIAL_ADMIN_PHONE` | 首个管理员手机号 | `13800000000` | `src/database/seed.service.ts` |
| `INITIAL_ADMIN_PASSWORD` | 首个管理员初始密码；留空则随机生成 14 位并打印到启动日志（仅一次） | 空 | 同上 |

只在「数据库里一个 `role='admin'` 都没有」时生效，因此**改这两个变量对已有部署毫无影响**。若手机号已被普通用户占用，Seed 只把 `role` 提升为 admin、**不重置密码**。落地语义与陷阱（不能删最后一个管理员等）见 [首次启动与管理端能力](bootstrap-and-admin.md)。

## Swagger：`SWAGGER_ENABLED`

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `SWAGGER_ENABLED` | 为 `'true'` 时在 `/api-docs` 挂载文档 | `false` | `src/main.ts#L60-L84` |

默认关闭，`docker-compose.yml` 也默认 `false`；`.env.example` 与本地 `.env` 里都是 `true`（方便开发）。它暴露的是**完整接口契约**（优先加载仓库根的 `openapi.yaml`，缺失时回退为装饰器自动生成），包含请求/响应字段、错误码与参数校验约束 —— 对内部人员是文档，对外网扫描者是一张地图。因此生产环境务必保持 `false`：这是本页第三个「改了之后风险单向变化」的开关。

## 其它与边界情况

- **`E2E_DEVICE_GONE_DAYS`**：僵尸私密会话判定天数（默认 `7`），`src/modules/e2e/e2e.service.ts` 每小时扫描一次，绑定设备记录不存在或最后活跃早于 `now - N 天` 即结束会话。它**不在** `.env.example` 里，属于源码里存在的隐藏旋钮；不设就用默认值。
- **限流阈值不可配**：全局 `ThrottlerModule.forRoot([{ ttl: 60000, limit: 300 }])` 与上传接口的 `@Throttle({ default: { limit: 30, ttl: 60000 } })` 都是硬编码，改阈值需要改代码。
- **上传大小上限不可配**：`multer` 的 `limits.fileSize = 50MB` 写死在 `upload.controller.ts`。
- **没有 `dotenv` 以外的加载层**：`src/database/data-source.ts` 与 `src/main.ts` 都自带 `import 'dotenv/config'`，因此迁移 CLI 与运行时读**同一份** `.env`，不存在「迁移连 A 库、服务连 B 库」的默认差异 —— 除非你在运行时用容器注入覆盖了它。
- **数值解析普遍是「非法回退到默认值」而不是报错**：`parseInt` 结果用 `Number.isFinite` 判断，`ONLINE_TTL_SECONDS` / `BURN_FALLBACK_TTL_HOURS` / `MAX_DEVICES_PER_USER` 还会额外要求 `> 0`（`MAX_DEVICES_PER_USER` 的 `<=0` 是「不限制」的有效值）。写错成 `abc` 不会启动失败，只会静默用默认值 —— 部署后请像 `docs/DEPLOY_HANDOFF.md` 建议的那样用 `docker exec ... printenv DB_SYNC DB_DATABASE DB_USERNAME SESSION_POLICY OSS_ENABLED JPUSH_ENABLED` 核对实际生效值。

## 危险开关速查

| 变量 | 危险方向 | 爆炸半径 | 兜底/纠正手段 |
|---|---|---|---|
| `DB_SYNC=true` | 打开 | 删掉迁移建的索引（含 FULLTEXT）与生成列；曾导致启动失败 | 启动横幅警告；改回 `false` 后删迁移记录重跑可自愈 |
| `CORS_ORIGINS=*` | 放开 | 任意站点可带凭证调用 REST + WS | 显式列白名单；留空则全禁 |
| `SWAGGER_ENABLED=true` | 打开 | 完整接口契约对外可读 | 生产设 `false`（代码与 compose 默认都是 `false`） |
| `ACK_FALLBACK_DAYS=0` | 关闭兜底 | 已焚毁但未确认的行与附件永不真删，磁盘无限增长 | 保持默认 7；监控 `pending_purge` |
| `PURGE_ACK_THRESHOLD=0` | 收紧 | 群聊必须全员确认才真删，长期积压；sweep 不代判 | 保持默认 1 |
| `BURN_FALLBACK_TTL_HOURS` 过小 | 调小 | 无立即危害（会被 `burn_ttl_seconds` 覆盖），但兜底保护变弱 | 保持 `>=` 用户可选的最大持续时间档位 |
| `AUTH_CACHE_TTL_MS` 过大 | 调大 | 未被 `invalidate` 覆盖的吊销场景延迟放大 | 关键操作已显式失效；调试可设 0 |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` 使用默认值 | 未设置 | 任何人都能伪造令牌 | compose 的 `${VAR:?}` 强制必填；生产换随机长串 |
| `OSS_ACCESS_KEY_ID` / `SECRET` 泄露进前端或 APK | 外泄 | 对象存储被任意读写 | 只放服务端；`OSS_INTERNAL=true` 时上传走内网 |
| `SESSION_POLICY` 非法值 | 写错 | 按 `notify` 处理（不会错误地宽松成 `allow`） | 无需处理，方向安全 |

## 相关页面

- [首次启动与管理端能力](bootstrap-and-admin.md) — `INITIAL_ADMIN_*` 的落地语义、保留策略只读的管理端视角
- [迁移与表结构变更](migrations-and-schema.md) — `synchronize` 与迁移系统的分工、误开 `DB_SYNC` 后的自愈流程
- [焚毁与销毁生命周期](../workflows/burn-destruction-lifecycle.md) — `ACK_FALLBACK_DAYS` / `PURGE_ACK_THRESHOLD` / `BURN_FALLBACK_TTL_HOURS` 在阶段①与阶段②里如何起作用
- [设备与在线状态](../concepts/devices-and-presence.md) — `ONLINE_TTL_SECONDS` 与 `SESSION_POLICY` / `MAX_DEVICES_PER_USER` 的行为后果
- [持久化模型](../architecture/persistence-model.md) — `DB_SYNC` 一旦误开会带走哪些索引与生成列
