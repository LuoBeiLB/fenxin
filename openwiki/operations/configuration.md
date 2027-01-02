---
type: operations-reference
title: 配置与环境变量 — 生效位置、默认值与危险开关
description: 按子系统编目本服务读取的全部环境变量（运行环境、MySQL、JWT、CORS、上传与 OSS、焚毁与真删除时序、鉴权缓存、会话策略、在线状态、推送、通话与 ICE/TURN、日志、初始管理员、Swagger），给出默认值、消费位置与解析容错，并说明 DB_SYNC、SWAGGER_ENABLED、CORS_ORIGINS、保留策略开关、AUTH_CACHE_TTL_MS 与 TURN 配置的真实爆炸半径，以及这些变量与「删除设备记录 / 回收私密会话 / 鉴权缓存失效」治理路径的耦合关系。
tags: [configuration, environment-variables, operations, deployment, db-sync, cors, retention, auth-cache, turn, call, session-policy, device-cleanup]
verified:
  - by: openwiki/0.9.0
    at: 2027-01-02T15:02:25.881Z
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
  - id: openwiki-source-176fe1b4af39b0ef45634913
    resource: repo://src/database/migrations/1767900000000-AddDevicePresence.ts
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
generated: { by: "openwiki/0.9.0", at: "2027-01-02T15:02:25.881Z" }
---

# 配置与环境变量 — 生效位置、默认值与危险开关

本服务的配置面**只有一个来源：进程环境变量**。没有配置中心、没有数据库里的运行期配置表，也没有远程热加载接口；`src/main.ts` 第 2 行 `import 'dotenv/config'` 只负责把工作目录下的 `.env` 注入 `process.env`，之后的每一次读取都是模块内直接的 `process.env.X || '默认值'`。由此产生三条贯穿全页的运维事实：

- **改配置必须重启进程**。这是 `dotenv` 的注入时机决定的，不是代码做了缓存：`.env` 只在进程启动那一刻被读一次，之后即便文件改了，`process.env` 里的值也不会变。
- **默认值散落在消费点**，不在一个集中的 schema 里。同一变量被多处读取时（`ONLINE_TTL_SECONDS`、保留策略三项）各处的默认值与非法值处理是**各自复制**的，改动必须多点同步（下文逐处标出）。
- **`.env.example` 是唯一成文的清单**（`.env` 被 `.gitignore` 忽略、不在仓库里），它按子系统分组并在注释里写清了危险语义；`docker-compose.yml` 则是另一层：它用 `${VAR:-default}` / `${VAR:?message}` 决定容器内环境，而且是一份**显式白名单**（详见下文「`docker-compose.yml` 的差异与注入白名单」一节）。

"读时解析"这件事在两种读取方式下差别很实际：`AUTH_CACHE_TTL_MS` 与 OSS 六项配置在**构造时**取一次快照（`this.ttlMs`、`this.enabled` 都是字段），其余（`TokenService` 的工厂函数、保留策略、`TurnService`、`call.constants.ts` 的两个计时函数、`PresenceScheduler`、`JpushProvider`）每次调用都重新 `process.env` + `parseInt`。后者让单测可以中途改 `process.env`，但在生产进程里两者等价——都要求重启。

```mermaid
flowchart LR
    subgraph sources["变量来源"]
      A[".env 由 dotenv 注入"]
      B["docker-compose.yml environment 白名单"]
      C["容器或宿主进程环境"]
    end
    sources --> D["process.env"]
    D --> E["启动期 main.ts：PORT / CORS_ORIGINS / SWAGGER_ENABLED / DB_SYNC 警告 / UPLOAD_DIR 建目录"]
    D --> F["模块初始化 app.module.ts：LoggerModule / TypeOrmModule / ServeStatic"]
    D --> G["构造期取一次快照：AuthCacheService / OssService"]
    D --> H["每次调用重读：TokenService 工厂函数 / DestroyService / MessageService / AuthService / PresenceScheduler / JpushProvider / TurnService / call.constants"]
    D --> I["定时任务执行时重读：CallService.sweepTimeouts / E2eService.closeGoneDeviceChats / PresenceScheduler"]
```

图：环境变量从三处来源进入 `process.env`，并按「启动期 / 模块初始化 / 构造期一次 / 每次调用 / 定时任务执行时」五种时机被消费；只有构造期两次是真正的快照。

## 运行环境：`NODE_ENV` 与 `PORT`

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `NODE_ENV` | 环境判定（`production` / `development` / `test`） | 未设（等同非 production） | `src/app.module.ts#L46-L58`（日志级别与 pretty 默认值）、`src/app.module.ts#L108-L109`（TypeORM `logging`）；`src/database/data-source.ts#L26`（同） |
| `PORT` | HTTP 监听端口 | `9091` | `src/main.ts#L85-L86`（`app.listen`） |

`.env.example` 把这两项放在最前面（`#L15-L20`），本地的 `NODE_ENV=development` 只影响本地进程：`docker-compose.yml` 把容器内 `NODE_ENV` **硬编码成 `production`**（`#L41`），宿主侧端口才用 `${PORT:-9091}` 映射到容器内的 `9091`。

`NODE_ENV` 有两个副作用值得记住：其一，`NODE_ENV === 'development'` 时 TypeORM 会打开 SQL 日志（`app.module.ts` 的 `logging`，`data-source.ts` 同样逻辑），生产不要设成 `development`；其二，`NODE_ENV === 'production'` 同时决定了 pino 的默认级别与默认输出格式。

`PORT` 是少数**没有容错**的数值变量：`parseInt(process.env.PORT || '9091', 10)` 没有 `Number.isFinite` 兜底，写成 `PORT=abc` 会得到 `NaN` 并在 `app.listen(NaN)` 处启动失败。同一类「无兜底」的还有 `ACCESS_TOKEN_TTL` / `REFRESH_TOKEN_TTL`（见下文）。

## 日志（`LoggerModule`）

日志配置在 `src/app.module.ts` 的 `LoggerModule.forRoot` 里（`#L46-L58`），它是全应用唯一的日志装配点（`main.ts` 通过 `bufferLogs` + `useLogger` 让所有 `new Logger('X')` 都走 pino）。

| 变量 | 含义 | 默认 | 注意 |
|---|---|---|---|
| `LOG_LEVEL` | pino 级别 | `NODE_ENV==='production' ? 'info' : 'debug'` | 未知级别会被 pino 视为 `info` |
| `LOG_PRETTY` | `'true'` 开彩色单行（`pino-pretty`），其它值关 | `NODE_ENV !== 'production'` 时 `'true'` | 判定写法是 `(process.env.LOG_PRETTY ?? String(NODE_ENV !== 'production')) === 'true'`；源码注释专门记录了「写成 `LOG_PRETTY \|\| NODE_ENV !== 'production'` 会因布尔与字符串恒不相等而永远关彩色」这个 v5.8 踩过的坑。等号后**留空**（`LOG_PRETTY=`）取到空串，等于 `false` |

其余日志行为是**硬编码**的，不可配：请求 ID 优先取上游 `X-Request-Id` / `X-Correlation-Id`，否则生成 UUID 并回写响应头；`4xx → warn`、`5xx/err → error`；`/api/v1/health` 的访问日志被忽略。这些细节见 [请求管线](../architecture/request-pipeline.md)。两项都**不在** `docker-compose.yml` 的白名单里，因此容器里跑的是代码默认值。

## MySQL

运行时与 CLI 用**两份**独立配置，但变量名相同。

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `DB_HOST` | 主机 | `localhost` | `src/app.module.ts#L102`、`src/database/data-source.ts#L18` |
| `DB_PORT` | 端口 | `3306` | 同上 |
| `DB_USERNAME` | 用户 | `root` | 同上 |
| `DB_PASSWORD` | 密码 | 空串 | 同上 |
| `DB_DATABASE` | 库名 | `burnmsg` | 同上 |
| `DB_SYNC` | 是否让 TypeORM 按实体同步表结构 | `false` | `src/app.module.ts#L108`（`synchronize`）、`src/main.ts#L17-L33`（启动警告） |

`data-source.ts` 是 `npm run migration:*` 用的 CLI DataSource，它把 `synchronize` **硬编码为 `false`**（`#L25`）并注释「CLI 必须关闭 synchronize，避免和 migrations 抢着改表」，因此迁移命令不受 `DB_SYNC` 影响，只有运行时 `TypeOrmModule.forRoot` 会读它。字符集 `utf8mb4` 两处都写死。

### `DB_SYNC`：本仓库最有历史包袱的开关

`DB_SYNC` 的三处默认值现在**已经对齐**：代码（`(process.env.DB_SYNC || 'false') === 'true'`）、`docker-compose.yml`（`${DB_SYNC:-false}`）、`.env.example`（`DB_SYNC=false`，配一段「生产与日常开发都必须为 false」的注释）都是 `false`。因此从模板复制 `.env` 起步的部署不会因为模板而误开同步模式——这条历史陷阱只剩「有人手工改成 `true`」一种触发方式。

`DB_SYNC=true` 时 `synchronize` 打开，TypeORM 会按实体重建表结构。`src/main.ts` 在检测到它为 `true` 时**不退出流程**（为了兼容首次建库），而是往 stderr 打一块显式警告横幅，点名两件事：「会删除迁移创建的索引（含 messages 全文索引）与生成列 `e2e_pair_key`」。

有两段真实的失败史被记录在仓库里，运维读到这里应该知道「为什么不能只是"记得关掉"」：

1. **启动直接失败（2026-11-02 故障）**：`conversations.e2e_pair_key` 是 MySQL 的 `STORED GENERATED` 生成列。synchronize 模式读表结构时要为每个生成列查 TypeORM 的簿记表 `typeorm_metadata`，而这张表在本项目一直不存在（全程用迁移、从没让 TypeORM 建过表），查询又发生在建表之前 —— 于是启动报 `QueryFailedError: Table 'yy.typeorm_metadata' doesn't exist`，`TypeOrmModule` 无限重试。这条路径已由迁移 `1768200003000-AddTypeormMetadata` 补建表并登记生成列而修复，所以现在误开 `DB_SYNC=true` **不会再启动失败**。
2. **静默丢索引/生成列**：修复启动问题后危险并未消失 —— 同步模式会把迁移建的 `uk_e2e_pair`、`idx_e2e_state`、`idx_e2e_devices` 与 `e2e_pair_key` 生成列删掉，`AGENTS.md` 记录「本项目已实测复现多次」。同类受害者还有只在迁移里存在的 `ft_messages_search`（FULLTEXT）与 `devices.idx_devices_online`，这些在实体上根本没有 `@Index` 声明，删掉后也不会自愈。后果不是报错，而是全文搜索退化（见 [持久化模型](../architecture/persistence-model.md)）与在线统计变慢。注意这两个丢掉的索引正好是设备治理路径的扫描索引：`idx_devices_online (is_online, last_active_at)` 供 `PresenceScheduler.sweepOffline` 与在线统计使用，`idx_e2e_devices` / `uk_e2e_pair` 供 `closeGoneDeviceChats` 与 `closeSecretChatsBoundTo` 按 `e2e_device_a/b` 反查会话——缺索引不会让清理失效，但每小时/每分钟的清扫会退化成全表扫描。

自愈方式只有一条：把 `DB_SYNC` 改回 `false`，删掉 `typeorm_migrations` 里对应记录后重跑迁移（迁移均带 `information_schema` 幂等判断，缺什么补什么）。`docs/MIGRATION_RUNBOOK.md` 与 `docs/DEPLOY_HANDOFF.md` 都把「备份 → `DB_SYNC=false` → `migration:run`」写成上线固定顺序，流程详见 [迁移与表结构变更](migrations-and-schema.md)。

### `docker-compose.yml` 的差异与注入白名单

compose 与单进程运行的差别有两层，第一层是**默认值**：`DB_SYNC` 默认成 `false`（`${DB_SYNC:-false}`）、`SWAGGER_ENABLED` 默认 `false`（与代码默认一致）、`UPLOAD_DIR` 固定为 `/app/uploads` 并挂成命名卷 `app_uploads`（不可覆盖）；同时把 `JWT_SECRET`、`JWT_REFRESH_SECRET`、`DESTROY_RECEIPT_SECRET` 写成 `${VAR:?...}` —— 缺失时 `docker compose up` 直接失败，而不是启动一个密钥为空的实例。`DB_HOST` / `DB_PORT` / `DB_USERNAME` 也被硬编码成 `mysql` / `3306` / `root`，容器里连的是服务名。

第二层更隐蔽：`app` 的 `environment:` 是**逐条列出的白名单**（`docker-compose.yml#L40-L64`），整个文件没有 `env_file:`。`.env` 在这里只用于 `${...}` 变量替换，**不会整体注入容器**。所以下列变量在容器内根本不存在，一律取代码默认值：

`STUN_URLS` / `TURN_URLS` / `TURN_SECRET` / `TURN_TTL_SECONDS` / `CALL_RING_TIMEOUT_SECONDS` / `CALL_MAX_HOURS`、`OSS_*`（7 项）、`SESSION_POLICY`、`MAX_DEVICES_PER_USER`、`ONLINE_TTL_SECONDS`、`BURN_*` 三项、`ACK_FALLBACK_DAYS`、`PURGE_ACK_THRESHOLD`、`AUTH_CACHE_TTL_MS`、`E2E_DEVICE_GONE_DAYS`、`LOG_LEVEL`、`LOG_PRETTY`、`JPUSH_SMALL_ICON`、`JPUSH_ENDPOINT`。

两条直接后果：

- **想让容器里的 TURN 生效（或调保留策略、会话策略），只改 `.env` 无效**，必须在 `docker-compose.yml` 的 `environment:` 里补上对应行再 `up -d`。反之，`docker exec <容器> printenv SESSION_POLICY OSS_ENABLED` 打出空值不代表"默认值没生效"，而是"变量没进去"。
- **模板少一个 compose 必填项**：`.env.example` 里**没有** `DESTROY_RECEIPT_SECRET`（`src/` 下也没有任何读取点，只有 `test/jest.setup.ts#L8` 注入测试值），而 compose 用 `${DESTROY_RECEIPT_SECRET:?}` 强制它存在。因此 `cp .env.example .env && docker compose up` 仍会因缺这个变量而失败，需要在 `.env` 里自己补一行任意长随机串。这条差异的完整对照表见 [部署与容器](deployment.md)。

## JWT 与 Token 有效期

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `JWT_SECRET` | access token 签名密钥 | `'burnmsg-jwt-secret-key-change-in-production'` | `src/modules/auth/token.service.ts#L5-L10` |
| `JWT_REFRESH_SECRET` | refresh token 签名密钥 | `'burnmsg-refresh-secret-key-change-in-production'` | 同上 |
| `ACCESS_TOKEN_TTL` | access 有效期（秒） | `7200`（2h） | 同上，同时回填 `expires_in` |
| `REFRESH_TOKEN_TTL` | refresh 有效期（秒） | `2592000`（30d） | 同上 |

四个值都以**工厂函数**形式读取（`ACCESS_SECRET()` / `ACCESS_TTL()`），每次签发都重新取；这使单测可以在不重启模块的情况下改 `process.env`。两个密钥留空不会报错——代码里是 `||` 兜底，即**默认密钥是可运行的**，这是必须靠部署纪律（compose 的 `:?`）而非代码保证的环节。refresh token 额外带 `type: 'refresh'` 标记，`verifyRefreshToken` 会拒绝类型不符的令牌，因此两把密钥即使被设成同一个值，令牌也不能跨用途混用（但密钥仍应不同，见 `.env.example` 注释）。

`.env.example` 里的 JWT 段（`#L33-L41`）给的是 `change-me-*` 占位串，不是代码里的默认串——两者都能跑，但都不该上线。

> `ACCESS_TOKEN_TTL` / `REFRESH_TOKEN_TTL` 与 `PORT` 一样**没有非法值兜底**：`parseInt` 得到 `NaN` 会直接传给 `jwt.sign` 的 `expiresIn`，签发时抛错（表现为登录 500），而不是回落到 2h/30d。其它数值变量基本都有 `Number.isFinite` 守卫，这两个是例外。

## CORS 白名单

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `CORS_ORIGINS` | 逗号分隔的来源白名单；`*` 放行全部；留空禁止一切跨域浏览器调用 | 空（= 全禁） | `src/main.ts#L50-L57`（REST）、`src/modules/events/events.gateway.ts#L35-L48`（WS 握手） |

这是一处**两套语义必须保持一致的配置**，而两处的实现并不相同：

- REST 侧（`main.ts`）：切成数组后，含 `*` → 传 `origin: true`（回显请求方 Origin，为了与 `credentials: true` 兼容，字面 `'*'` 会被浏览器在带凭证时拒绝）；非空且无 `*` → 传数组；空数组 → 传 `false`（禁止跨域）。
- WS 侧（`events.gateway.ts`）：在 socket.io 的 `origin` 回调里做同样的切分，但**没有 Origin 头的握手一律放行**（原生 App 不带 Origin），命中 `*` 或精确匹配才放行。

因此：留空 = 浏览器端 REST 与 WS 全断、原生 App 的 WS 仍可连（REST 不受 CORS 限制本身也不阻断非浏览器客户端）；填 `*` = 任意站点都能带凭证调用本 API 与 WS，只应在调试时使用；生产应显式列出管理后台域名。`.env.example` 给的是两个 `localhost` 端口（`#L45`），而 compose 的默认值是**空串**（`${CORS_ORIGINS:-}`）——即"不显式设置就容器内全禁"，部署前务必核对这两者的差别。

## 上传与 OSS

### 本地存储

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `UPLOAD_DIR` | 附件根目录 | `./uploads` | `src/main.ts#L13-L15`（启动时 `mkdirSync`）、`src/app.module.ts#L116-L121`（`ServeStaticModule.rootPath` 挂到 `/uploads`）、`upload.controller.ts`、`destroy.service.ts`、`stats.service.ts`、`app-version.service.ts` / `.controller.ts`（`<dir>/app` 放 APK） |

`UPLOAD_DIR` 是相对 `process.cwd()` 解析的路径，**不是**相对仓库根。`main.ts` 在启动时会先 `fs.mkdirSync(recursive)`，静态服务用 `maxAge: '30d', immutable: true`（文件名是 UUID、内容不可变）。容器里它是固定值 `/app/uploads` + `app_uploads` 卷，换容器不丢文件；本地开发改成别的目录后旧附件不会自动迁移。上传细节见 [上传与存储](../integrations/upload-and-storage.md)。

### 阿里云 OSS（可选外置存储）

| 变量 | 含义 | 默认 | 注意 |
|---|---|---|---|
| `OSS_ENABLED` | 是否启用 | `false` | 必须为字符串 `'true'` |
| `OSS_BUCKET` | bucket 名 | 空 | 同时用于 `extractKey` 判断 URL 是否属于本 bucket（每次调用现读，见 `oss.service.ts#L64-L74`） |
| `OSS_REGION` | 区域 | `oss-cn-hangzhou` | |
| `OSS_ACCESS_KEY_ID` / `OSS_ACCESS_KEY_SECRET` | 凭据 | 空 | 缺失则视同未启用 |
| `OSS_INTERNAL` | 上传/删除走内网 endpoint | `true` | 本地开发机不在阿里云机房，必须设 `false`，否则连不通 `oss-*-internal` |
| `OSS_URL_EXPIRES` | 签名 URL 有效期（秒） | `315360000`（10 年） | 每次 `signedUrl()` 现读（`#L57-L60`） |

`OssService` 在**构造函数里**算一次 `this.enabled = on && bucket && ak && sk`（`oss.service.ts#L20-L33`），四项缺一即整条链路降级为本地存储并打一条 warn；`OSS_INTERNAL` 决定 `client` 走内网还是外网，也在同一处定死。这个快照语义意味着运行期改环境变量无效。生成下载 URL 的 `signer` 永远走外网。焚毁时 `deleteByUrl` 失败只告警、不回滚消息删除，与本地 `unlink` 的容错语义一致。`OSS_*` 七项**都不在** compose 白名单里，容器里恒为「未启用 + 本地存储」，除非改 `docker-compose.yml`。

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

`GET /admin/settings/retention` 会回显当前生效的 `ACK_FALLBACK_DAYS` / `PURGE_ACK_THRESHOLD` / `BURN_FALLBACK_TTL_HOURS` / `ONLINE_TTL_SECONDS`，同时固定返回 `editable: false` 与说明文案（文案里明确写「修改后需重启生效」）。`AdminSettingsController` 只声明了 `@Get`，**没有 `PUT`/`PATCH`，是刻意的**：运行期改动会让同一批数据一半按旧值、一半按新值处理，生命周期不可预测；因此保持 env-only、重启生效，管理台只负责「展示 + 告诉你怎么改」。也因为解析函数在 `AdminMessageService` 与 `DestroyService` 各有一份，改默认值时**两处必须一起改**，否则管理台显示与线上实际执行会不一致。管理端视角见 [首次启动与管理端能力](bootstrap-and-admin.md)。

## 鉴权缓存：`AUTH_CACHE_TTL_MS`

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `AUTH_CACHE_TTL_MS` | `JwtAuthGuard` 的 user+device 缓存 TTL（毫秒）；`0` = 关闭缓存 | `30000` | `src/common/cache/auth-cache.service.ts#L45-L55`（构造时取一次快照） |

这是全部配置里**对安全语义影响最直接**的一个。`JwtAuthGuard` 每个请求都要确认「账号 active 且未软删 + 设备行仍存在」，命中缓存后这两条 SQL 归零（`0 次 SQL`）；代价是**吊销类操作最坏有 `TTL` 的延迟**：

- 除管理员强制下线之外，所有会吊销权限的入口都显式调用了 `authCache.invalidate(...)`（单设备按 `userId:deviceId` 精准清除，账号级按 `userId` 前缀清除），因此把这些延迟压到 0：重置密码 `account.service.ts#L167-L190`（失效点 `#L179`）、停用/启用账号 `#L192-L223`（`#L213`）、软删除账号 `#L225-L259`（`#L242`）、本人改密 `auth.service.ts#L192-L211`（`#L207`）、设备下线 / 退出登录 `#L300-L336`（`#L322`）、`SESSION_POLICY=single` 踢人与 `MAX_DEVICES_PER_USER` 淘汰 `#L407-L471`（`#L428` 与 `#L460`）。
- **唯一没有失效缓存的一条是管理员强制下线** `AdminMessageService.forceOfflineDevice`（`admin-message.service.ts#L525-L555`）：该服务没有注入 `AuthCacheService`，删行只能让「缓存未命中」的下一次守卫请求失败。所以被强制下线的设备最长还能凭缓存通过 `AUTH_CACHE_TTL_MS`（默认 30s）——这段时间里它连 `GET /calls/turn-credentials` 都能再取一份新凭据（见下文通话一节）。
- 其余未覆盖情形是直接改库、或未来新增的吊销入口忘记 invalidate，同样只有 TTL 兜底。把 `AUTH_CACHE_TTL_MS` 调大等于**放大这类遗漏的影响窗口**；调成 `0` 会让每个请求多两次 SQL（源码注释：「调试用，每请求 2 次 SQL」）。
- 写成非数字（`AUTH_CACHE_TTL_MS=30s`）不会报错也不会回落到 30000：`parseInt` 得到 `NaN`，`isEnabled()` 的 `NaN > 0` 为 `false`，于是**缓存被静默关闭**，启动日志还会打出误导性的 `AuthCache disabled (AUTH_CACHE_TTL_MS=0)`。这是全页唯一"非法值导致功能关闭"的数值变量。

缓存是**进程内 `Map`**，不依赖 Redis：单实例够用，多实例部署时各进程各有一份，且 `invalidate` 只对处理该请求的实例生效 —— 这是当前架构的一个已知边界，换成多实例前必须考虑。单测里 `test/jest.setup.ts` 默认把它设成 `0`，以保证行为确定性（`test/common/auth-cache.service.spec.ts` 覆盖命中、过期、三种粒度的失效与 `TTL=0` 关闭）。

## 会话策略与设备上限

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `SESSION_POLICY` | `allow` / `notify` / `single` | `notify` | `src/modules/auth/auth.service.ts#L386-L389`（`sessionPolicy()`）、消费点 `#L407-L471`（`applySessionPolicy`）、WS 事件文档 `src/modules/events/events.types.ts` |
| `MAX_DEVICES_PER_USER` | 单账号设备数上限，`<=0` 不限 | `5` | `src/modules/auth/auth.service.ts#L392-L396`（`maxDevicesPerUser()`）、消费点 `#L453-L470` |

- `allow`：多端并存，不发任何提示。
- `notify`：多端并存，但向**其他在线设备**推 `session:conflict`（`reason: 'new_device_login'`），不推给刚登录的这台；不删任何设备、不失效任何缓存（测试断言了 `emitToDevices('session:conflict', ['d-old-1','d-old-2'], …)` 且 `deviceRepo.delete` / `authCache.invalidate` 均未调用）。
- `single`：**逐台**执行「`closeSecretChatsOf(d.id)` → `deviceRepo.delete({ id })` → `authCache.invalidate(userId, d.id)` → `emitToDevices(session:conflict, kicked_by_new_login)`」，并写一条 `session_kicked_by_new_login` 审计。
- **非法值一律按 `notify`**，源码注释专门强调「不会静默降级成 allow」——宽松方向的降级是不可接受的。
- `MAX_DEVICES_PER_USER` 在**所有策略下都执行**（`single` 分支提前 `return` 除外，因为那时已经没有其他设备），超出时按 `last_active_at DESC` 淘汰最久未用的设备（`others.slice(max - 1)`），并写 `device_limit_exceeded` 审计。它的守卫只有 `Number.isFinite`（不要求 `> 0`），因为 `0` / 负数是"不限制"的有效取值。淘汰分支推的是 `device:removed`，**不是** `session:conflict`。

### 与设备治理路径的耦合（V6.2 起的两处变化）

这两条删行分支都不是「删完就走」，它们现在是设备治理不变量的一部分，改配置前必须知道后果：

1. **先回收私密会话、再删设备行。** 两条分支都调私有助手 `AuthService.closeSecretChatsOf(deviceId)`（`auth.service.ts#L49-L58`）→ `E2eService.closeSecretChatsBoundTo(deviceId, 'device_removed')`，把该设备绑定的进行中私密会话物理删除并通知对方设备，回收异常只 `logger.warn`、不阻塞登录。硬理由：私密会话只对绑定设备可见，设备行一删就变成「客户端永远看不见、却用 `E2E_PAIR_EXISTS`（409）挡住同一对用户重新发起」的僵尸行。`test/modules/auth/session-policy.spec.ts` 的 `single` 与超限用例都断言了每条被处置设备都调过 `closeSecretChatsBoundTo(id, 'device_removed')`。
2. **这两条分支不结束普通会话里的通话。** 只有 `removeDevice` 会调 `callService.endByDevice(deviceId)`（`auth.service.ts#L305`）；被 `single` 踢掉或被上限淘汰的设备，其私密会话中的通话会随会话关闭以 `session_closed` 立即结束（`e2e.service.ts#L626-L631`），但普通/群会话里的进行中通话只能靠 `CALL_RING_TIMEOUT_SECONDS` / `CALL_MAX_HOURS` 的每分钟 sweep 收敛——这两项配置因此也是「策略踢人后的僵尸通话时长」上限。

行为细节与测试（`test/modules/auth/session-policy.spec.ts`）见 [设备与在线状态](../concepts/devices-and-presence.md)。

## 在线状态：`ONLINE_TTL_SECONDS`

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `ONLINE_TTL_SECONDS` | 在线判定 TTL（秒）：`socket_count<=0` 且 `last_active_at` 早于 `now - TTL` 判离线 | `150` | `src/modules/auth/presence.scheduler.ts#L29-L32`（每分钟清扫）、`src/modules/auth/auth.service.ts#L380-L383`（心跳回填 `online_ttl` 供客户端校准）、`src/modules/admin/admin-message.service.ts#L662`（保留策略回显） |

三处读取必须保持一致，否则管理台显示与实际清扫口径会分裂。`150s` 的取法与前端 45~60s 的心跳周期相关（容错 2~3 个周期）。它同时是**离线推送是否发出的前置条件**：`PushService` 用 `devices.is_online` 判断用户是否离线，判迟了会给在线用户发通知，判早了会漏推。上线过渡期（前端还没接心跳）的平滑手段是临时把它调大（如 `600`），前端发版后调回。三处解析都带 `Number.isFinite(n) && n > 0 ? n : 150`，非法值安全回落。

**它不参与任何设备清理判定。** `sweepOffline` 只写 `is_online = false` / `offline_at`，从不删 `devices` 行；删行的触发条件全部来自 `SESSION_POLICY`、`MAX_DEVICES_PER_USER`、管理员停用/注销/强制下线（见下文「配置 × 设备治理路径」）。两处容易想错的地方：①`MAX_DEVICES_PER_USER` 的淘汰顺序按 `last_active_at DESC`（由心跳与登录写入），**不看** `is_online`，所以调 TTL 不会改变谁被淘汰；②僵尸私密会话的判定看 `last_active_at ?? online_at ?? created_at` 与 `E2E_DEVICE_GONE_DAYS`，同样不看 `is_online`。调大它只延长「已经不发心跳的设备仍显示在线」并延后离线推送，不会推迟任何清理。

## 极光推送（Android 离线推送）

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `JPUSH_ENABLED` | 总开关，必须为字符串 `'true'` | `false` | `src/modules/push/jpush.provider.ts#L38-L43`、`push.service.ts` |
| `JPUSH_APP_KEY` | AppKey（服务端 Basic Auth 用户名） | 空 | 同上 |
| `JPUSH_MASTER_SECRET` | Master Secret（Basic Auth 密码） | 空 | 同上 |
| `JPUSH_CHANNEL_ID` | Android 通知渠道 id | `messages` | `jpush.provider.ts#L46-L48`（`channel_id`） |
| `JPUSH_SMALL_ICON` | 通知小图标资源名（APK `res/drawable` 下需存在） | 空（用极光默认） | `#L51-L53` |
| `JPUSH_TTL_SECONDS` | 离线消息保留时长（秒） | `3600` | `#L56-L59`（`options.time_to_live`） |
| `JPUSH_ENDPOINT` | 覆盖推送地址（mock / 私有网关） | `https://api.jpush.cn/v3/push` | `#L33-L35` |

启用判据是**三个条件同时满足**：`JPUSH_ENABLED === 'true'` 且 APP_KEY 与 MASTER_SECRET 都非空；任一不满足则 `pushToUsers` 直接返回 `false`，完整不发任何请求（本地开发与灰度期不会误推）。`PushService.onModuleInit` 会在启动日志里明确打印「缺哪一项」，避免出现「改 .env 不重启、容器没注入 env」这类静默不推的排查黑洞，且**不打印任何密钥值**。`JPUSH_CHANNEL_ID` 必须与 APK 里创建的 `NotificationChannel` 一致，否则 Android 8+ 不显示通知；`JPUSH_SMALL_ICON` 留空则彩色图标会被渲染成方块。`JPUSH_SMALL_ICON` / `JPUSH_ENDPOINT` 不在 compose 白名单里（容器内恒为「不传小图标 / 官方地址」），改这两项同样要动 `docker-compose.yml`。极光链路与 alias 清洗规则见 [推送（极光）](../integrations/push-jpush.md)。

## 通话与媒体：ICE / TURN 与通话计时（V7.0）

通话子系统只读六个变量，`.env.example` 的通话段在 `#L96-L119`。它们分两类：**四个 ICE 凭据变量**（全部由 `TurnService` 在每次请求时现读）与**两个通话计时变量**（由 `call.constants.ts` 的纯函数读取，仅被每分钟的 sweep 消费）。

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `STUN_URLS` | 逗号分隔的自建 STUN 地址（无认证，只用于发现公网映射） | 空 | `src/modules/call/turn.service.ts#L41-L43`（`stunUrls()`） |
| `TURN_URLS` | 逗号分隔的 TURN 地址（可混 `stun:` 条目） | 空 | `turn.service.ts#L46-L48`（`turnUrls()`） |
| `TURN_SECRET` | 与 coturn `static-auth-secret` 完全一致的共享密钥 | 空 | `turn.service.ts#L51-L53`（`enabled()`）、`#L63-L95`（`issue()` 现算 HMAC-SHA1 凭据） |
| `TURN_TTL_SECONDS` | TURN 临时凭据有效期（秒） | `3600` | `turn.service.ts#L81-L82`（`issue()` 内，非法/`0`/负数回落 3600） |
| `CALL_RING_TIMEOUT_SECONDS` | 振铃超时（秒），超时即判未接听 | `45` | `src/modules/call/call.constants.ts#L29-L32`（`callRingingTimeoutSeconds()`），消费点 `call.service.ts#L405-L419` |
| `CALL_MAX_HOURS` | 单次通话最长时长（小时），兜底强制挂断 | `4` | `call.constants.ts#L35-L39`（`callMaxDurationHours()`），消费点 `call.service.ts#L421-L432` |

唯一入口是 `GET /api/v1/calls/turn-credentials`（`CallController.turnCredentials()`，限流 6 次/分钟），它把 `TurnService.issue(userId)` 的返回值原样下发。四条运维要点：

1. **空 TURN 配置是合法的降级状态，不是配置错误。** 启用判据是「`TURN_SECRET` 非空 **且** `TURN_URLS` 至少有一个地址」，缺任一即走降级分支：接口仍返回 **200**，`turn_enabled=false`、`username`/`credential` 为 `null`、`ttl=0`、`urls` 只保留 `stun:` 开头的条目（可能为空数组），前端据此提示「当前网络可能无法建立通话」但仍应尝试直连。四项全空时额外打一条 `no STUN/TURN configured, only host candidates available`。所以「通话能打通、只是偶发连不上」的投诉不该去查这个接口的状态码，要看 `turn_enabled` 与 coturn 侧日志。V7.1 之前这里返回 503，现在**不要再把它当故障告警**。
2. **`TURN_SECRET` 与 coturn 不一致时服务端毫无感知。** 后端只做一次 HMAC-SHA1（`username = "<过期时间戳>:<userId>"`，`credential = base64(HMAC-SHA1(secret, username))`），从不校验自己签出的凭据；错误只会在客户端向 coturn 发起 Allocate 时以 `401` 暴露，服务端日志里没有任何异常。轮换密钥必须同时改后端 `TURN_SECRET` 与 coturn 的 `static-auth-secret`，旧凭据最迟 `ttl` 秒后自然失效，无需吊销列表。`TURN_SECRET` 不进日志、不进响应、不进异常 message。
3. **`TURN_TTL_SECONDS`（默认 1h）与 `CALL_MAX_HOURS`（默认 4h）刻意错位。** `ttl` 约束的是"这套凭据何时还能用于新建/刷新分配"，不是"在途中继何时断流"。超过 1 小时的通话若发生 ICE restart 或需要重新分配中继，客户端必须**重新拉一次凭据**；若把 `TURN_TTL_SECONDS` 调到小于通话时长的量级，长通话的中继恢复会失败。`CallController` 的注释写「TURN 临时凭据（1 小时有效）」只是默认值的描述，实际以环境变量为准。
4. **两个计时变量只在 sweep 里生效，且都安全回落到默认值。** `CALL_RING_TIMEOUT_SECONDS` / `CALL_MAX_HOURS` 的解析都是 `parseInt` + `Number.isFinite(n) && n > 0`，非法值、`0`、负数一律回落到 **45 / 4**。`CallService.sweepTimeouts()` 是 `@Cron('* * * * *')`：`ringing` 且 `created_at` 早于 `now - 超时` 的通话置 `missed` + `end_reason=timeout` 并给主叫推 `call:rejected(timeout)`；`active` 且 `accepted_at` 早于 `now - CALL_MAX_HOURS` 的通话置 `ended` + `reason=timeout`（判据是 `accepted_at` 而不是创建时间，所以振铃阶段不计入最长时长）。因为只有这一条路径，实际判超时最坏会晚约 1 个 sweep 周期；`CALL_RING_TIMEOUT_SECONDS` 设得过小会让弱网下正常接听被误判 `missed`。sweep 用进程内 `sweeping` 标志防重入，多实例没有分布式锁（与 WS 一样是当前的单实例前提）。
5. **`TURN_TTL_SECONDS` 是设备吊销之后的中继凭据残留窗口。** 凭据只按 `userId` 签发（`username = "<过期时间戳>:<userId>"`），与设备无关，服务端也没有任何吊销点：被 `single` 踢掉、被上限淘汰、被管理员强制下线、账号被停用的设备，手里已经签好的凭据在过期前仍能对 coturn 发起新的 Allocate。缩小这个窗口只有两条路：把 `TURN_TTL_SECONDS` 调小，或在 coturn 侧禁用该用户/地址。设备无法**重新**拉取凭据，因为 `GET /calls/turn-credentials` 要过 `JwtAuthGuard` 的设备存在性校验，而删设备行就等于吊销——唯一的空隙是管理员强制下线那条不失效缓存的路径，被强制下线的设备在 `AUTH_CACHE_TTL_MS` 内还能通过守卫再取一份新凭据（上限 ≈ `AUTH_CACHE_TTL_MS` + `TURN_TTL_SECONDS`）。

安全红线上还有一条与配置直接相关：**不要填第三方公共 STUN**（如 `stun.l.google.com`）。公共 STUN 能看到用户的公网 IP、端口与呼叫时间（元数据外泄），境内可达性也不稳定；`.env.example` 与 `turn.service.ts` 的注释都写了这条，单测也断言响应不含 `google`。推荐直接复用自建 coturn 的 `3478`（它同时提供 STUN 与 TURN）。注意 `docs/CALL_ENCRYPTION.md#L258-L262` 的环境变量表把 `TURN_URLS` 的默认值写成「stun 公共服务器」，与代码和模板都不符 —— **代码里没有任何硬编码 STUN 默认值**，默认就是空。

配置状态与接口响应、coturn 侧必须匹配的参数、以及 WSL2/防火墙等媒体路径问题，见 [TURN/STUN 与通话媒体路径](../integrations/turn-stun-coturn.md)；凭据格式为什么必须与 coturn 逐字对齐、以及媒体不经服务端的不变量见 [通话加密边界](../concepts/call-encryption-boundary.md)。

## 初始管理员

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `INITIAL_ADMIN_PHONE` | 首个管理员手机号 | `13800000000` | `src/database/seed.service.ts` |
| `INITIAL_ADMIN_PASSWORD` | 首个管理员初始密码；留空则随机生成 14 位并打印到启动日志（仅一次） | 空 | 同上 |

只在「数据库里一个 `role='admin'` 都没有」时生效，因此**改这两个变量对已有部署毫无影响**。若手机号已被普通用户占用，Seed 只把 `role` 提升为 admin、**不重置密码**。落地语义与陷阱（不能删最后一个管理员等）见 [首次启动与管理端能力](bootstrap-and-admin.md)。

## Swagger：`SWAGGER_ENABLED`

| 变量 | 含义 | 默认 | 消费位置 |
|---|---|---|---|
| `SWAGGER_ENABLED` | 为 `'true'` 时在 `/api-docs` 挂载文档 | `false` | `src/main.ts#L59-L83` |

默认关闭，`docker-compose.yml` 也默认 `false`，而 `.env.example` 里是 `true`（`#L141`，方便开发）。它暴露的是**完整接口契约**（优先加载仓库根的 `openapi.yaml`，缺失时回退为装饰器自动生成），包含请求/响应字段、错误码与参数校验约束 —— 对内部人员是文档，对外网扫描者是一张地图。因此生产环境务必保持 `false`：这是本页第三个「改了之后风险单向变化」的开关。

## 其它与边界情况

- **`E2E_DEVICE_GONE_DAYS`**（默认 `7`）：僵尸私密会话判定天数。它现在**写在 `.env.example` 里**（`#L94`，属 V6.2 私密会话段），读点是 `src/modules/e2e/e2e.service.ts#L317-L320` 的 `deviceGoneDays()`（`parseInt` + `> 0` 守卫，非法值回落 7）。生效路径有两条且容易混淆：①`@Cron('0 * * * *')` 的 `closeGoneDeviceChats()`（`e2e.service.ts#L464-L509`）先筛出 `e2e_mode=1 且 e2e_state IN (1,2)` 且 **`created_at` 早于 `now - N 天`** 的会话（每轮最多 200 条，按 `created_at ASC`），再逐条检查两台绑定设备——设备行不存在、或 `last_active_at`/`online_at`/`created_at` 全部早于 cutoff，就以 `reason=device_gone` 结束会话；②真正的"立即结束"走七条删设备触发路径 → `E2eService.closeSecretChatsBoundTo()`（`e2e.service.ts#L511-L526`），与这个天数无关。**V6.2 之后这个变量只是兜底**：现在每一次删 `devices` 行都会当场回收私密会话（见下文「配置 × 设备治理路径」与 `test/modules/secret-chat/device-cleanup.spec.ts`），所以它只处理「回收调用失败被 try/catch 吞掉」「设备长期不上线但行还在」这类残留。注意「设备记录已删除」也仍然要求会话本身超过 N 天才会被这轮扫到——回收失败留下的僵尸行因此在超过窗口前会一直以 409 `E2E_PAIR_EXISTS` 挡住重新发起。调大它会延长丢失设备后加密会话的存活窗口，调小则可能误杀长假期间的绑定设备。
- **限流阈值不可配**：全局 `ThrottlerModule.forRoot([{ ttl: 60000, limit: 300 }])` 与上传接口的 `@Throttle({ default: { limit: 30, ttl: 60000 } })`、通话接口的 6/10/30/200 次每分钟都是硬编码，改阈值需要改代码。
- **上传大小上限不可配**：`multer` 的 `limits.fileSize = 50MB` 写死在 `upload.controller.ts`。
- **没有 `dotenv` 以外的加载层**：`src/database/data-source.ts` 与 `src/main.ts` 都自带 `import 'dotenv/config'`，因此迁移 CLI 与运行时读**同一份** `.env`，不存在「迁移连 A 库、服务连 B 库」的默认差异 —— 除非你在运行时用容器注入覆盖了它。
- **数值解析普遍是「非法回退到默认值」而不是报错**：`parseInt` 结果用 `Number.isFinite` 判断，`ONLINE_TTL_SECONDS` / `BURN_FALLBACK_TTL_HOURS` / `MAX_DEVICES_PER_USER` / 通话两项还会额外要求 `> 0`（`MAX_DEVICES_PER_USER` 的 `<=0` 是「不限制」的有效值）。三处例外是 `PORT`、`ACCESS_TOKEN_TTL`、`REFRESH_TOKEN_TTL`（无守卫，会 `NaN` 到调用方抛错）与 `AUTH_CACHE_TTL_MS`（`NaN` 静默关缓存）。写错成 `abc` 通常不会启动失败，只会静默用默认值 —— 部署后请像 `docs/DEPLOY_HANDOFF.md` 建议的那样用 `docker exec ... printenv DB_SYNC DB_DATABASE DB_USERNAME SESSION_POLICY OSS_ENABLED JPUSH_ENABLED` 核对实际生效值，但记住：这几个变量若不在 compose 白名单里，打出来就是空。

## 配置 × 设备治理路径（六处删 `devices` 行的代码 / 七条触发路径）

全仓只有这六处会对 `devices` 执行 `DELETE`（`logout` 与用户下线共用 `removeDevice`，因此触发器是七条）。配置只决定**什么时候**走到哪一条，而「先回收私密会话、再删行」这个顺序是不变量，与变量取值无关。下表把触发条件、连带副作用与相关变量放在一起，便于改配置前评估影响面。

| # | 路径 | 触发条件 / 相关变量 | 私密会话回收 | 鉴权缓存失效 | 进行中通话 | 审计 action |
|---|---|---|---|---|---|---|
| 1 | `AuthService.removeDevice`（用户下线设备、`logout` 复用） | 用户主动调 `POST /auth/devices/:id/offline` 或 `/auth/logout` | 删行**之后**调 `closeSecretChatsBoundTo(deviceId,'device_removed')`；`logout` 先以 `'logout'` 再关一次 | `invalidate(userId, deviceId)` | `callService.endByDevice(deviceId)`（`peer_offline`） | `remove_device`（`logout` 另写一条） |
| 2 | `applySessionPolicy` 的 `single` 分支 | `SESSION_POLICY=single` 且已有其它设备 | 删行**之前**逐台 `closeSecretChatsOf(d.id)` | 逐台 `invalidate(userId, d.id)` | 无（私密会话内的通话随会话关闭记 `session_closed`，其余靠 sweep） | `session_kicked_by_new_login` |
| 3 | `applySessionPolicy` 的设备上限淘汰 | `MAX_DEVICES_PER_USER > 0` 且 `others.length + 1 > max`（任意策略） | 同上 | 逐台 `invalidate(userId, d.id)` | 同上；额外推 `device:removed` | `device_limit_exceeded` |
| 4 | `AccountService.toggleAccountStatus('disabled')` | 管理端停用账号 | `closeSecretChatsOfUser()` 逐台回收后再 `delete({ user_id })` | `invalidate(userId)` | 无 | `disable_account` |
| 5 | `AccountService.softDeleteAccount` | 管理端软删除账号（管理员账号、自己除外） | 同上 | `invalidate(userId)` | 无；另有群主群级联解散 | `delete_account` |
| 6 | `AdminMessageService.forceOfflineDevice` | 管理端强制下线单台设备 | 删行**之前**回收 | **无**（该服务未注入 `AuthCacheService`） | 无 | `admin_force_offline_device` |

补充几条容易误判的边界：

- **`toggleAccountStatus('active')` 不删设备、不回收会话**，只调 `invalidate(userId)`——所以「重新启用账号」不会让被停用时清掉的设备回来，用户必须重新登录。
- **只有第 1 条会结束该设备参与的全部通话。** 其余删除路径只间接结束私密会话里的通话，普通/群会话里的进行中通话由 `CALL_RING_TIMEOUT_SECONDS`（默认 45s 只覆盖 `ringing`）与 `CALL_MAX_HOURS`（默认 4h）的 sweep 兜底——换句话说，**这两项变量决定了被策略踢掉或被停用的设备「还能挂着通话多久」**。
- **`ONLINE_TTL_SECONDS` 与 `E2E_DEVICE_GONE_DAYS` 都不参与上表任何一行的判定。** 前者只写 `is_online`，后者只在残留僵尸会话上兜底（且预筛要求会话自身超过该天数）。
- **第 6 条的空缺就是 `AUTH_CACHE_TTL_MS` 的真实残留窗口**：管理员强制下线的设备在缓存过期前仍能通过守卫，也仍能取到新的 TURN 凭据（叠加 `TURN_TTL_SECONDS`）。
- **`DB_SYNC=true` 丢掉的 `idx_e2e_devices` / `uk_e2e_pair` / `devices.idx_devices_online` 正是上表各行的查询索引**，缺了不会让清理逻辑失效，但会把这些清扫与回收查询退化成全表扫描。

## 危险开关速查

| 变量 | 危险方向 | 爆炸半径 | 兜底/纠正手段 |
|---|---|---|---|
| `DB_SYNC=true` | 打开 | 删掉迁移建的索引（含 FULLTEXT、`devices.idx_devices_online`、`idx_e2e_devices`、`uk_e2e_pair`）与生成列；曾导致启动失败；设备在线判定与僵尸会话清扫随之退化为全表扫描 | 启动横幅警告；改回 `false` 后删迁移记录重跑可自愈 |
| `CORS_ORIGINS=*` | 放开 | 任意站点可带凭证调用 REST + WS | 显式列白名单；留空则全禁 |
| `SWAGGER_ENABLED=true` | 打开 | 完整接口契约对外可读 | 生产设 `false`（代码与 compose 默认都是 `false`） |
| `ACK_FALLBACK_DAYS=0` | 关闭兜底 | 已焚毁但未确认的行与附件永不真删，磁盘无限增长 | 保持默认 7；监控 `pending_purge` |
| `PURGE_ACK_THRESHOLD=0` | 收紧 | 群聊必须全员确认才真删，长期积压；sweep 不代判 | 保持默认 1 |
| `BURN_FALLBACK_TTL_HOURS` 过小 | 调小 | 无立即危害（会被 `burn_ttl_seconds` 覆盖），但兜底保护变弱 | 保持 `>=` 用户可选的最大持续时间档位 |
| `AUTH_CACHE_TTL_MS` 过大 | 调大 | 未被 `invalidate` 覆盖的吊销延迟放大：管理员强制下线（`forceOfflineDevice` 不失效缓存）的设备在 TTL 内仍能通过守卫并再取 TURN 凭据 | 关键操作已显式失效，唯一缺口是强制下线；调试可设 0 |
| `MAX_DEVICES_PER_USER` 设成 `0` / 负数 | 关闭上限 | 设备行永不因超限被淘汰，`devices` 表与每次登录的 `find` 结果持续膨胀；同时失去「顺带回收老设备私密会话」这条免费清理 | 保持默认 5（或按端数取值） |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` 使用默认值 | 未设置 | 任何人都能伪造令牌 | compose 的 `${VAR:?}` 强制必填；生产换随机长串 |
| `OSS_ACCESS_KEY_ID` / `SECRET` 泄露进前端或 APK | 外泄 | 对象存储被任意读写 | 只放服务端；`OSS_INTERNAL=true` 时上传走内网 |
| `SESSION_POLICY` 非法值 | 写错 | 按 `notify` 处理（不会错误地宽松成 `allow`） | 无需处理，方向安全 |
| `TURN_SECRET` 为空 / 与 coturn 不一致 | 未配置或不匹配 | 空值 → 静默降级为仅 STUN（`turn_enabled=false`，不是错误）；不匹配 → 客户端在 coturn 拿 `401`，服务端日志无任何痕迹 | 用 `GET /calls/turn-credentials` 看 `turn_enabled`，并同步 coturn 的 `static-auth-secret` |
| `TURN_TTL_SECONDS` 远小于通话时长 | 调小 | 超过 `ttl` 的长通话在 ICE restart 时取不到新中继，表现为中途掉线 | 保持 3600 与 `CALL_MAX_HOURS=4` 的默认组合；前端在需要新分配时重取凭据 |
| 通话 / OSS / 会话策略等变量写进 `.env` 却没加进 compose `environment:` | 未注入 | 容器内取代码默认值，改了"不生效"且 `printenv` 为空 | 改 `docker-compose.yml` 后 `up -d` 重建容器 |

## 相关页面

- [部署与容器](deployment.md) — `.env.example` 与 compose 的逐项取值差异、端口/卷/健康检查、单实例约束
- [首次启动与管理端能力](bootstrap-and-admin.md) — `INITIAL_ADMIN_*` 的落地语义、保留策略只读的管理端视角
- [迁移与表结构变更](migrations-and-schema.md) — `synchronize` 与迁移系统的分工、误开 `DB_SYNC` 后的自愈流程
- [焚毁与销毁生命周期](../workflows/burn-destruction-lifecycle.md) — `ACK_FALLBACK_DAYS` / `PURGE_ACK_THRESHOLD` / `BURN_FALLBACK_TTL_HOURS` 在阶段①与阶段②里如何起作用
- [TURN/STUN 与通话媒体路径](../integrations/turn-stun-coturn.md) — 四种 ICE 配置状态下的降级矩阵、coturn 对接与排错
- [通话加密边界](../concepts/call-encryption-boundary.md) — 为什么 `TURN_SECRET`/凭据不能进日志与响应、通话子系统的不变量
- [设备与在线状态](../concepts/devices-and-presence.md) — `ONLINE_TTL_SECONDS` 与 `SESSION_POLICY` / `MAX_DEVICES_PER_USER` 的行为后果
- [私密会话的设备绑定](../concepts/secret-chat-device-binding.md) — 为什么删设备行必须同时回收私密会话、七条路径的顺序差异与测试
- [持久化模型](../architecture/persistence-model.md) — `DB_SYNC` 一旦误开会带走哪些索引与生成列
