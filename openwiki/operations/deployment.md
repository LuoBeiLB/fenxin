---
type: operations-guide
title: 部署与发布 — Docker 构建、健康检查与运行时形态
description: 本服务的镜像如何分两阶段构建（builder/runner、npm ci、非 root、tini）、docker-compose 定义的两个服务与卷/网络/健康依赖拓扑、compose 与 .env.example 在 DB_SYNC/SWAGGER_ENABLED/密钥必填等处的行为差异，以及健康探针、端口与反代假设、日志输出模式、发布交接与回滚演练的实际内容。
tags: [deployment, docker, docker-compose, healthcheck, release, rollback, operations]
verified:
  - by: openwiki/0.9.0
    at: 2026-11-10T06:51:51.918Z
sources:
  - id: openwiki-source-715dace563ef484b6e8bd1e2
    resource: repo://.dockerignore
  - id: openwiki-source-5f5b95b3d6a215fa02ceb945
    resource: repo://.env.example
  - id: openwiki-source-8037e2358a2c4f9b2c722a11
    resource: repo://AGENTS.md
  - id: openwiki-source-b79fbbd921df689b4bbdc82f
    resource: repo://docker-compose.yml
  - id: openwiki-source-bb1ebe868e35e9e500714501
    resource: repo://Dockerfile
  - id: openwiki-source-bc1cdb33efff8d43749a8a47
    resource: repo://docs/DEPLOY_HANDOFF.md
  - id: openwiki-source-d4832e4d685ad9f51155f9c3
    resource: repo://docs/MIGRATION_RUNBOOK.md
  - id: openwiki-source-50e7d5b0c919fbaedb622245
    resource: repo://docs/TEST_REHEARSAL.md
  - id: openwiki-source-5b54a58d1b51cd490b0e7162
    resource: repo://package.json
  - id: openwiki-source-8337eb990207567f23dbcad5
    resource: repo://scripts/test-rehearsal.sh
  - id: openwiki-source-cf53749fe0782cec4dd67049
    resource: repo://src/app.controller.ts
  - id: openwiki-source-8f7fe5967c33ec70065500a4
    resource: repo://src/app.module.ts
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-487cd2a78830f7701ca3e29f
    resource: repo://src/modules/push/push.service.ts
generated: { by: "openwiki/0.9.0", at: "2026-11-10T06:51:51.918Z" }
---

# 部署与发布 — Docker 构建、健康检查与运行时形态

生产形态只有一个进程类型：`node dist/main.js` 跑起来的 NestJS 单实例，外加一个 MySQL 8 容器。没有多副本、没有负载均衡配置、也没有容器外的迁移作业 —— 迁移要么由人在容器里跑，要么用 `docker compose run` 起一个一次性进程。这决定了本页的每个运维结论：**发布是"停旧容器、起新容器"的一次性替换，期间约 10 秒不可用**（`docs/DEPLOY_HANDOFF.md` 开篇自述），且所有跨进程状态都只能落在 MySQL 里（多实例后果见 [系统总览](../architecture/system-overview.md)）。

## 镜像构建：两阶段 `Dockerfile`

[`Dockerfile`](../../Dockerfile) 用 `# syntax=docker/dockerfile:1.7`，基镜像 `ARG NODE_VERSION=20.18.0` → `node:20.18.0-alpine`。

| 阶段 | 做了什么 | 为什么 |
|---|---|---|
| `builder` | `apk add python3 make g++` → `COPY package.json package-lock.json` → `npm ci --no-audit --no-fund` → 拷 `tsconfig*.json`、`nest-cli.json`、`src` → `npm run build` → `npm prune --omit=dev` | `argon2` 是原生模块，alpine 无预编译包时走源码编译，必须有工具链；先只拷 lockfile 是为了最大化层缓存 |
| `runner` | `apk add wget tini` → 设三个默认 env → 建 `app` 用户 → 只拷 `dist`、`node_modules`、`package.json` | 不带源码与 devDependencies，镜像瘦身 |

几条必须知道的约束：

- **包管理器是 npm，不是 pnpm。** 文件头部注释记录了一次真实失败：以前用 `pnpm --frozen-lockfile`，仓库里却只有 `package-lock.json`，构建直接报 `ERR_PNPM_NO_LOCKFILE`。现在 `npm ci` 要求 lockfile 与 `package.json` 严格一致；任何沿用「pnpm 构建流水线」的 CI 步骤都要一并改掉，否则镜像构建失败（`docs/DEPLOY_HANDOFF.md` 的报错对照表单独列了这一行）。
- **`COPY` 显式列文件名，不用通配符。** 源码注释写明理由：通配符匹配不到文件时 `COPY` 直接失败，显式列出能让缺失变成明确的构建错误。
- **构建产物路径是 `dist/main.js`**，与 `package.json` 的 `start` / `start:prod` 脚本一致。
- **`openapi.yaml` 不会进镜像。** 它既不在 `.dockerignore` 排除列表里，也不在 `Dockerfile` 的 `COPY` 白名单里，因此生产容器里 `process.cwd()/openapi.yaml` 不存在 —— 即使开 `SWAGGER_ENABLED=true`，`main.ts` 也会回退到 `DocumentBuilder` 自动生成的文档，而不是仓库里那份逐字段描述的中文完整版。

[`.dockerignore`](../../.dockerignore) 的取舍同样值得一读：它排除 `node_modules`、`dist`、`uploads`、`.env*`、`*.log`、`coverage`、`.git`，以及 **`Dockerfile` / `docker-compose.yml` / `.dockerignore` 自身**和所有 `*.md`（`!src/**/*.md` 除外）。最后一条意味着代码库内的 `docs/` 不会污染构建上下文。

## 运行时形态（`runner` 阶段）

```dockerfile
ENV NODE_ENV=production PORT=9091 UPLOAD_DIR=/app/uploads
USER app            # 非 root
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/main.js"]
EXPOSE 9091
```

- **非 root 用户 `app`**，`/app` 整体 `chown app:app`，并预建 `/app/uploads`。源码注释提到 argon2 启动期会读 `/dev/shm`，所以容器需要正常的 `/dev/shm`；以非 root 运行时如果 `/dev/shm` 过小（`--shm-size` 默认 64MB），高并发哈希可能出现异常。
- **`tini` 是 PID 1**，负责回收僵尸进程并把 `SIGTERM` 转发给 node。NestJS 应用本身没有 `enableShutdownHooks()`，所以 `docker stop` 走的是默认信号终止，没有优雅排空逻辑。
- **三个 ENV 是镜像内默认值**：`NODE_ENV=production` 决定 pino 默认级别 `info` 与默认 JSON 输出；`PORT=9091` 决定 `app.listen`；`UPLOAD_DIR=/app/uploads` 决定附件落盘与静态目录。
- 镜像内 `dist/` 同时包含编译后的 `database/migrations/*.js` 与 `database/data-source.js`，所以**迁移可以直接在这个镜像里跑**，但**不能**用 compose 里带 `dotenv` 的 `npm run migration:run`（`typeorm-ts-node-commonjs` 是 devDependency，`npm prune --omit=dev` 之后已不存在）。生产用的是直连 CLI：`node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js`。迁移的完整顺序与验证留在 [迁移与表结构变更](migrations-and-schema.md)。

## compose 拓扑

[`docker-compose.yml`](../../docker-compose.yml) 的 project 名是 `burnmsg`，只有两个服务、两个命名卷、一个 bridge 网络：

<!-- openwiki: mermaid parse failed and this diagram was converted to a text fence so it does not break rendering. Fix the diagram source and restore the mermaid fence. Parser error: Heuristic: an unescaped angle bracket inside a label breaks rendering; rephrase the label. -->
```text
flowchart TB
    Host["宿主 / 反向代理<br/>外部端口 PORT 默认 9091"] -->|"发布端口 9091:9091"| App

    subgraph Net["网络 burnmsg-net（bridge）"]
      direction TB
      App["服务 app<br/>container_name: burnmsg-app<br/>NODE_ENV=production / PORT=9091"]
      MySQL["服务 mysql<br/>container_name: burnmsg-mysql<br/>image mysql:8.0"]
      App -->|"DB_HOST=mysql DB_PORT=3306"| MySQL
      App -.->|"depends_on condition service_healthy"| MySQL
    end

    App --- VolA[("卷 app_uploads<br/>挂到 /app/uploads")]
    MySQL --- VolM[("卷 mysql_data<br/>挂到 /var/lib/mysql")]
    Host -->|"发布端口 DB_PORT 默认 3306"| MySQL
    Init[("./docker/mysql-init<br/>只读挂载到 /docker-entrypoint-initdb.d")] -.-> MySQL
```

图：compose 的两个服务、两个命名卷、单个 bridge 网络，以及 `app` 依赖 `mysql` 健康检查通过才启动的启动顺序。

逐个细节：

- **`mysql` 服务**：`mysql:8.0`，`--character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci --default-authentication-plugin=mysql_native_password`，`TZ: Asia/Shanghai`。`MYSQL_ROOT_PASSWORD` 取 `${DB_PASSWORD:-root}`、`MYSQL_DATABASE` 取 `${DB_DATABASE:-burnmsg}`。
- **缺失的 init SQL 目录**：compose 声明把 `./docker/mysql-init` 只读挂到 `/docker-entrypoint-initdb.d`，但**仓库里没有 `docker/` 目录**。compose 会给缺失的宿主路径自动创建一个 root 拥有的空目录，所以 `up` 不会失败，但「首次启动自动建表/建库」这一步实际不会发生 —— 表结构完全靠迁移。生产库名与用户（`yy` / `fenxin`，见 AGENTS.md 环境速查）也和镜像默认的 `burnmsg` / `root` 不同，说明生产并非直接用这份 compose 的默认值。
- **`mysql` 健康检查**用 `mysqladmin ping -u root -p${DB_PASSWORD:-root}`，10s 间隔、10 次重试、30s `start_period`；`app` 的 `depends_on` 写的是 `condition: service_healthy`，因此 DB 未就绪时 app 容器**不会被启动**（而不是启动后疯狂重连）。
- **`app` 服务**：`build.context: .`、`dockerfile: Dockerfile`、`restart: unless-stopped`、`container_name: burnmsg-app`。注意容器名与生产实际名（`fenxin-backend`）不同，`docs/DEPLOY_HANDOFF.md` 因此要求运维先用 `docker inspect` 的 compose label 反查真实服务名，再执行后续命令。
- **端口**：`"${PORT:-9091}:9091"` —— 宿主侧可改，容器内恒为 9091（与镜像 `EXPOSE`、健康检查 URL 硬编码一致）。MySQL 端口 `"${DB_PORT:-3306}:3306"` 同样映射到宿主，默认对公网暴露 3306，**生产应自行收敛或用防火墙屏蔽**。
- **卷**：只有 `mysql_data`（数据）与 `app_uploads`（附件），都是命名卷，`docker compose down -v` 会清空它们。`.dockerignore` 排除 `uploads` 是为了不让本地附件进镜像，运行时靠这个卷持久化。

### compose 与 `.env.example` 的行为差异

这是部署时最容易踩的一类坑：同一份 `.env` 在「本地 `npm run start:dev`」与「compose 起容器」两条路径下效果不同，因为 compose 的 `environment:` 是一份**独立的默认值与校验层**，它不读 `.env.example`，只读 `.env` 或 shell 环境。

| 变量 | `.env.example` | compose 里的取值 | 部署后果 |
|---|---|---|---|
| `DB_SYNC` | `true`（注释要求正式运行改 false） | `${DB_SYNC:-false}` | 直接用 `.env.example` 起步时**本地**会开 synchronize；compose 默认不开。反过来，`.env` 里留成 `DB_SYNC=true` 时 compose 会照搬进容器，于是出现「迁移建的索引被 synchronize 删掉」的经典故障 |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` / `DESTROY_RECEIPT_SECRET` | 各有 `change-me-*` 占位或留空 | `${VAR:?请在 .env 中设置 …}` | 缺任意一个，`docker compose up` **直接失败**；而本地非 compose 启动会退回到代码里的弱默认密钥并照常运行。这三个必填是 compose 独有的安全网 |
| `SWAGGER_ENABLED` | `true` | `${SWAGGER_ENABLED:-false}` | 本地默认开 `/api-docs`，容器默认关 |
| `CORS_ORIGINS` | 两个 `localhost` 端口 | `${CORS_ORIGINS:-}`（空） | 不显式设置时容器内 REST 跨域**全禁**；而 `.env.example` 的本地值会让浏览器调通。空值的判定逻辑见 [配置与环境变量](configuration.md) |
| `UPLOAD_DIR` | `./uploads` | 硬编码 `/app/uploads`（不可覆盖） | 容器里附件一定落在 `app_uploads` 卷上 |
| `DB_HOST` / `DB_PORT` / `DB_USERNAME` | `localhost` / `3306` / `root` | 硬编码 `mysql` / `3306` / `root` | 容器内连的是服务名 `mysql`，与本地 `.env` 无关 |
| `INITIAL_ADMIN_PHONE` / `INITIAL_ADMIN_PASSWORD` | `13800000000` / 空 | `${INITIAL_ADMIN_PHONE:-13800000000}` / `${INITIAL_ADMIN_PASSWORD:-}` | 留空则自动生成 14 位随机密码并打印一次到启动日志。账号创建逻辑见 [引导与管理员账号](bootstrap-and-admin.md) |
| `ACCESS_TOKEN_TTL` / `REFRESH_TOKEN_TTL` | `7200` / `2592000` | `${…:-7200}` / `${…:-2592000}` | 一致 |
| `JPUSH_*` | `false` + 空密钥 | `${JPUSH_ENABLED:-false}` 等五项 | 一致；但**旧容器里没有这些变量**是「改了 env 却不推」的常见原因 |
| `BURN_FALLBACK_TTL_HOURS`、`ACK_FALLBACK_DAYS`、`PURGE_ACK_THRESHOLD`、`BURN_MEDIA_*`、`AUTH_CACHE_TTL_MS`、`SESSION_POLICY`、`MAX_DEVICES_PER_USER`、`ONLINE_TTL_SECONDS`、`OSS_*`、`LOG_LEVEL`、`LOG_PRETTY` | 有默认值 | **compose 完全不传** | 容器内这些变量未设置，全部按代码默认值运行。想把它们带进容器，必须显式改 `docker-compose.yml` 的 `environment:`，只改 `.env` 无效 |

最后一行是最需要警觉的：compose 的 `environment:` 是白名单，`.env` 里写了但没在 compose 映射的变量进不了容器；`docker exec <容器> printenv | sed 's/=.*/=***/'` 是核实「容器里到底有什么」的唯一可靠手段，`docs/DEPLOY_HANDOFF.md` 把它写进了前置确认步骤。

## 健康检查与端口

[`AppController`](../../src/app.controller.ts) 只提供 `GET /api/v1/health`，标了 `@Public()`，返回 `{ status: 'ok', timestamp }`（外层再被 `TransformInterceptor` 包成 `{ code, data }`）。

```typescript
@Public()
@Get('health')
health() {
  return { status: 'ok', timestamp: new Date().toISOString() };
}
```

关键性质是**它不碰数据库、不碰缓存、不做任何 IO** —— 这就是探针返回 200 不代表依赖可用。镜像与 compose 的健康检查都打这个 URL：

| 位置 | 命令 | 参数 |
|---|---|---|
| `Dockerfile` | `wget -qO- http://127.0.0.1:9091/api/v1/health` | `interval=30s timeout=5s start-period=20s retries=3` |
| `docker-compose.yml`（`app`） | 同一条 `wget` | 同上 |

`Dockerfile` 的注释在此与实现矛盾：注释说「仅 TCP 探测端口（`/health` 也可，但 healthcheck 在 DB 不可用时会误报）」，实际执行的是 HTTP GET；不过结论仍然成立 —— 因为 `/health` 不查库，DB 挂了它照样返 200，「误报」方向是**假阴性**（服务健康但依赖已死）。运维据此应把「DB 连接是否健康」的判据放在**启动日志**（`ECONNREFUSED`、`Unknown column`）而不是探针状态上。

`GET /api/v1/health` 的访问日志被 pino 的 `autoLogging.ignore` 特意排除，探针不会刷日志；但它**仍经过 `ThrottlerGuard`**（全局每 IP 每分钟 300 次），探针间隔 30s 远低于阈值。

端口与反代假设：

- 应用只监听 `PORT`（默认 9091），`app.listen` 不处理 TLS，也**没有** `trust proxy` 配置 —— 因此 `req.ip` 是全局限流的分区键时取到的是反代地址，多层反代后所有客户端会共享一个限流桶。
- 生产上 `9091` 由 `fenxin-frontend` 容器反向代理（AGENTS.md 环境速查），REST 与 WebSocket 都走同一个上游；socket.io 的 `path` 是 `/api/v1/socket.io`，反代必须转发 Upgrade 头并保持长连接。
- **单实例**：compose 里没有副本数、没有 Redis adapter、限流计数在进程内。扩成两个副本会静默损坏实时推送与限流语义，详见 [系统总览](../architecture/system-overview.md) 的「单实例假设」一节；部署时请把「不要横向扩容」当成硬约束。

## 日志输出模式

日志装配只有一处：`src/app.module.ts` 的 `LoggerModule.forRoot`，`main.ts` 用 `bufferLogs: true` + `app.useLogger(app.get(PinoNestLogger))` 让所有 `new Logger('X')` 都走 pino。输出形态由两个变量决定：

| 变量 | 生产默认 | 容器内实际值 |
|---|---|---|
| `LOG_LEVEL` | `NODE_ENV==='production' ? 'info' : 'debug'` | `info`（compose 未传 `LOG_LEVEL`） |
| `LOG_PRETTY` | `(process.env.LOG_PRETTY ?? String(NODE_ENV !== 'production')) === 'true'` | 未设置 → `'false'` → **JSON 行** |

因此生产容器默认输出**逐行 JSON**（含 `reqId`、status、latency），适合 `docker logs` 采集；`LOG_PRETTY=true` 才会切到 `pino-pretty` 彩色单行 —— 注意 `pino-pretty` 是 devDependency，镜像里 `npm prune --omit=dev` 之后**不存在**，所以在生产镜像上开 `LOG_PRETTY=true` 会在装配 transport 时失败。开发环境才适合开它。

另外两条与发布排障直接相关的日志行为：

- **请求 ID 透传**：优先用上游 `X-Request-Id` / `X-Correlation-Id` 并回写响应头，否则生成 UUID。反代若自带请求 ID，两端日志可以对齐。
- **应用日志正文刻意用纯 ASCII**：`PushService.onModuleInit` 打印 `push enabled: channel=… small_icon=… ttl=…s endpoint=…` 或 `push disabled (no push will be sent): JPUSH_ENABLED!=true / …`。源码注释说明原因是下游 docker / 面板 / ELK 只要有任意一环按 GBK 解码，中文就会变乱码。这条日志是判断「env 是否真的注入到运行中的进程」的第一手证据。

日志语法与级别细节见 [配置与环境变量](configuration.md)；请求链路对日志的影响见 [请求管线](../architecture/request-pipeline.md)。

## 发布交接流程（`docs/DEPLOY_HANDOFF.md`）

交接单描述的是 V6 那次发布，但它给出的顺序可以当作模板。核心论断：**结构迁移必须先于新镜像上线**，否则登录与消息接口直接 500（`Unknown column`），搜索报 1191。

| 步 | 动作 | 验证点 |
|---|---|---|
| 0 | 反查 compose 服务名、记录当前 env 与镜像 ID、统计「上线即被焚毁」消息数 | 只读，出问题可对照回滚 |
| 1 | `mysqldump --single-transaction --no-tablespaces …` 备份 | 文件存在且非空 |
| 2 | 确认 `DB_SYNC=false` | 关掉 synchronize，避免与迁移抢改表并删掉迁移建的索引 |
| 3 | `git pull` + `docker compose build <服务名>` | `docker run --rm <镜像> sh -c 'ls /app/dist/database/migrations/*.js \| wc -l'` 数量符合预期；`dist/database/data-source.js` 存在 |
| 4 | 用新镜像跑迁移：`docker compose run --rm <服务名> node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js` | 迁移日志逐条成功；**此时线上仍是旧容器** |
| 5 | 用 `information_schema` 数四组对象（迁移记录数、新表数、新列数、FULLTEXT 索引数） | 任一不符就停手，不切容器 |
| 6 | `docker compose up -d <服务名>` | `curl /api/v1/health` 返回 200、日志出现 `Nest application successfully started`、无 `Unknown column` / `1191` / `ECONNREFUSED` |
| 7 | 观察 10 分钟 | 出现 `[Push] push enabled/disabled: …`、定时清扫任务在跑、无 5xx |

值得记住的三条不变量，它们解释了「为什么这么啰嗦」：

1. **迁移是幂等的**（每个都先查 `information_schema`），所以可以先跑迁移、后切镜像，也可以中断后重跑。迁移本身的执行顺序与验证细节见 [迁移与表结构变更](migrations-and-schema.md)。
2. **这次迁移只做加表/加列/加索引，旧代码能在新结构上继续跑**，所以最坏情况只需回滚镜像，不必回滚数据库。
3. **密钥类变量不要重新生成**：`JWT_SECRET` / `JWT_REFRESH_SECRET` 换掉等于强制全员登出，`DESTROY_RECEIPT_SECRET` 换掉会让已有销毁回执校验失败，`OSS_*` 换掉会让历史附件地址失效。

回滚路径有三条：切回旧镜像（`docker compose up -d` 或 `docker tag <旧ID> …` 后 up）、恢复 `mysqldump` 备份、迁移中断则修好原因后重跑。交接单明确禁止在线上用 `migration:revert` 批量回滚（`BurnV6SoftDelete.down()` 会删表删列）。

### 一次性的只读冒烟：`scripts/test-rehearsal.sh`

发布后的验收可以交给脚本，它只依赖 `curl` + `docker`（POSIX `sh`，不需要 jq/node/python），以退出码 0/1 表达结果：

```bash
BASE=http://127.0.0.1:9091/api/v1 PHONE='<测试账号>' PASS='<密码>' KW='<常用词>' \
MYSQL_CONTAINER=fenxin-mysql MYSQL_PASS='<密码>' DB=yy BACKEND_CONTAINER=fenxin-backend \
sh scripts/test-rehearsal.sh --no-write
```

它跑 9 组检查：健康、登录、`/auth/devices` 与 `/presence/me`（devices 新列）、会话与历史（含 `include_destroyed=1`）、搜索并扫日志里的「降级为 LIKE」（说明 FULLTEXT 索引缺失，`message.service.ts` 会降级 LIKE 而不是 500）、发普通/焚毁消息、按 id 已读与回执（要求含 `is_sender`）、已下线的 `readers` 必须返 404、最后是四组数据库结构计数与焚毁影响面。两个开关决定副作用：`--no-write` 跳过发消息（生产冒烟必须加），`--skip-db` 跳过需要 `docker exec` 的库检查。脚本对「`GET /health` 不通」和「登录失败」是**硬终止**（`exit 1`），其余失败继续跑完再汇总。

演练环境与生产用同一套脚本、不同默认值：`docs/TEST_REHEARSAL.md` 的默认容器是 `fenxin-mysql-test` / `fenxin-backend-test`、端口 `19091`、库 `yy`。它同时记录了两个常见运维事故的判定方法 —— 迁移没跑（`messages` 接口报 `Unknown column`）与中文变成问号（用 `HEX(LEFT(content,3))` 区分「只是显示编码问题」和「数据真的被写成 `3F3F3F`」）。

## 部署时最容易忘的清单

- **`.env` 只对 compose 生效，且只对 `environment:` 里列出的变量生效。** 新增必需变量时，必须同时改 `.env.example`、`docker-compose.yml` 的 `app.environment`（参考 `JWT_SECRET` 用 `${VAR:?}` 让缺失变成立即失败），否则容器里根本没有这个变量。
- **改了 env 必须重建容器**（`docker compose up -d` 会重建），`restart` 不会重新读取改过的 `.env`。推送开关没生效、Swagger 突然对外开放，都是这一类。
- **`DB_SYNC` 在任何环境下都保持 `false`**；只有首次建库可以临时打开，建完立刻关掉。`main.ts` 会在启动时对 `DB_SYNC=true` 打一段显眼警告，但**不会退出**。
- **`/docker-entrypoint-initdb.d` 挂的是空目录**，首次启动不会自动建表；表结构由迁移负责。
- **不要横向扩容**（限流、鉴权缓存、socket.io 房间、定时任务都是进程内状态）。
- **镜像里没有 `src/`、`openapi.yaml` 与 devDependencies**：任何指望在容器里执行 `npm run migration:*` 或 `ts-node` 的操作都会失败，要用 `node node_modules/typeorm/cli.js -d dist/...`。

## 相关页面

- [引导与管理员账号](bootstrap-and-admin.md) — `SeedService` 首次启动创建 admin、随机密码打印一次
- [配置与环境变量](configuration.md) — 每个变量的默认值、消费位置与危险开关
- [迁移与表结构变更](migrations-and-schema.md) — 迁移文件、`data-source.js`、执行与验证顺序
- [测试策略](../testing/test-strategy.md) — 单测与端到端覆盖边界
- [系统总览](../architecture/system-overview.md) — 启动顺序与单实例假设
