---
type: operations-guide
title: 部署与发布 — Docker 构建、健康检查与运行时形态
description: 本服务的镜像如何分两阶段构建（builder/runner、npm ci、非 root、tini）、docker-compose 定义的两个服务与卷/网络/健康依赖拓扑、coturn 为何完全在 compose 之外、compose 与 .env.example 在密钥必填/DB_SYNC/SWAGGER_ENABLED/通话变量等处的实际差异，以及健康探针、端口与反代假设、日志输出模式、V7.0 发布中「16 个迁移先于镜像」的排序约束、回滚边界与冒烟脚本的已知过期断言。
tags: [deployment, docker, docker-compose, healthcheck, release, rollback, coturn, calls, operations]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-02T05:22:49.699Z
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
  - id: openwiki-source-1d96c2b50ef6bb0f059ed314
    resource: repo://docs/COTURN_SETUP.md
  - id: openwiki-source-bc1cdb33efff8d43749a8a47
    resource: repo://docs/DEPLOY_HANDOFF.md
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
  - id: openwiki-source-d596c5ad4748aa6dce1d1cc5
    resource: repo://src/database/migrations/1768200002000-DropUserKeys.ts
  - id: openwiki-source-20d6f300c66705d296838be1
    resource: repo://src/database/migrations/1768200003000-AddTypeormMetadata.ts
  - id: openwiki-source-0b835da2a1363844e36bb071
    resource: repo://src/database/migrations/1768300000000-AddCalls.ts
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
  - id: openwiki-source-e4cde3030979011109e061e9
    resource: repo://src/modules/call/call.controller.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-c34a6d1fbba74a443ee6112f
    resource: repo://src/modules/call/turn.service.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-487cd2a78830f7701ca3e29f
    resource: repo://src/modules/push/push.service.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-02T05:22:49.699Z" }
---

# 部署与发布 — Docker 构建、健康检查与运行时形态

生产形态只有一个进程类型：`node dist/main.js` 跑起来的 NestJS 单实例，外加一个 MySQL 容器，**再加上一个 compose 之外的 coturn**（通话的 TURN/STUN 中继，见下文《coturn 在 compose 之外》）。没有多副本、没有负载均衡配置、也没有容器外的迁移作业 —— 迁移要么由人在容器里跑，要么用 `docker compose run` 起一个一次性进程。这决定了本页的每个运维结论：**发布是"停旧容器、起新容器"的一次性替换，期间约 10 秒不可用**（`docs/DEPLOY_HANDOFF.md` 开篇自述），且所有跨进程状态都只能落在 MySQL 里（多实例后果见 [系统总览](../architecture/system-overview.md)）。

V7.0 给这套形态只加了两样东西，但都不是 compose 的一部分：

- **`calls` 表**（`src/database/migrations/1768300000000-AddCalls.ts`）—— 发布时必须先跑到位的 16 个迁移中的最后一个。
- **coturn**（`docs/COTURN_SETUP.md`）—— 装在同一台宿主或内网服务器上，用 apt/systemd 或 Windows 原生 exe 运行，compose 里没有它的服务定义、端口映射或卷。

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
- **`tini` 是 PID 1**，负责回收僵尸进程并把 `SIGTERM` 转发给 node。NestJS 应用本身没有 `enableShutdownHooks()`，所以 `docker stop` 走的是默认信号终止，没有优雅排空逻辑 —— 正在进行的通话与 WS 连接会直接断。
- **三个 ENV 是镜像内默认值**：`NODE_ENV=production` 决定 pino 默认级别 `info` 与默认 JSON 输出；`PORT=9091` 决定 `app.listen`；`UPLOAD_DIR=/app/uploads` 决定附件落盘与静态目录。
- 镜像内 `dist/` 同时包含编译后的 `database/migrations/*.js`（当前 **16 个**）与 `database/data-source.js`，所以**迁移可以直接在这个镜像里跑**，但**不能**用 compose 里带 `dotenv` 的 `npm run migration:run`（`typeorm-ts-node-commonjs` 是 devDependency，`npm prune --omit=dev` 之后已不存在）。生产用的是直连 CLI：`node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js`。迁移的完整顺序与验证留在 [迁移与表结构变更](migrations-and-schema.md)。

## compose 拓扑

[`docker-compose.yml`](../../docker-compose.yml) 的 project 名是 `burnmsg`，**只有两个服务**、两个命名卷、一个 bridge 网络：

```mermaid
flowchart TB
    Proxy["宿主反向代理（生产为 fenxin-frontend 容器）"] -->|"发布端口 9091:9091"| App
    subgraph Net["网络 burnmsg-net（bridge）"]
      direction TB
      App["服务 app / container_name burnmsg-app"]
      MySQL["服务 mysql / container_name burnmsg-mysql / mysql:8.0"]
      App -->|"DB_HOST=mysql DB_PORT=3306"| MySQL
      App -.->|"depends_on condition service_healthy"| MySQL
    end
    App --- VolA[("卷 app_uploads 挂到 /app/uploads")]
    MySQL --- VolM[("卷 mysql_data 挂到 /var/lib/mysql")]
    Proxy -->|"发布端口 DB_PORT 默认 3306"| MySQL
    Init[("宿主机目录 docker/mysql-init 只读挂载")] -.-> MySQL
```

图：compose 只有 `app` 与 `mysql` 两个服务、两个命名卷、单个 bridge 网络，`app` 依赖 `mysql` 健康检查通过才启动；coturn 不在其中。

逐个细节：

- **`mysql` 服务**：`mysql:8.0`，`--character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci --default-authentication-plugin=mysql_native_password`，`TZ: Asia/Shanghai`。`MYSQL_ROOT_PASSWORD` 取 `${DB_PASSWORD:-root}`、`MYSQL_DATABASE` 取 `${DB_DATABASE:-burnmsg}`。
- **缺失的 init SQL 目录**：compose 声明把 `./docker/mysql-init` 只读挂到 `/docker-entrypoint-initdb.d`，但**仓库里没有 `docker/` 目录**。compose 会给缺失的宿主路径自动创建一个 root 拥有的空目录，所以 `up` 不会失败，但「首次启动自动建表/建库」这一步实际不会发生 —— 表结构完全靠迁移。生产库名与用户（`yy` / `fenxin`，见 `AGENTS.md` 环境速查）也和镜像默认的 `burnmsg` / `root` 不同，说明生产并非直接用这份 compose 的默认值（`AGENTS.md` 还记生产 MySQL 是 `mysql:8.4`，与 compose 的 `8.0` 不一致）。
- **`mysql` 健康检查**用 `mysqladmin ping -u root -p${DB_PASSWORD:-root}`，10s 间隔、10 次重试、30s `start_period`；`app` 的 `depends_on` 写的是 `condition: service_healthy`，因此 DB 未就绪时 app 容器**不会被启动**（而不是启动后疯狂重连）。
- **`app` 服务**：`build.context: .`、`dockerfile: Dockerfile`、`restart: unless-stopped`、`container_name: burnmsg-app`。注意容器名与生产实际名（`fenxin-backend`）不同，`docs/DEPLOY_HANDOFF.md` 因此要求运维先用 `docker inspect` 的 compose label 反查真实服务名，再执行后续命令。
- **端口**：`"${PORT:-9091}:9091"` —— 宿主侧可改，容器内恒为 9091（与镜像 `EXPOSE`、健康检查 URL 硬编码一致）。MySQL 端口 `"${DB_PORT:-3306}:3306"` 同样映射到宿主，默认对公网暴露 3306，**生产应自行收敛或用防火墙屏蔽**。
- **卷**：只有 `mysql_data`（数据）与 `app_uploads`（附件），都是命名卷，`docker compose down -v` 会清空它们。`.dockerignore` 排除 `uploads` 是为了不让本地附件进镜像，运行时靠这个卷持久化。

### coturn 在 compose 之外

V7.0 的通话需要 TURN 才能穿过对称 NAT 与企业防火墙，但 **coturn 不是 compose 的一部分**：仓库里没有它的服务定义、镜像、端口映射或配置文件模板，部署方式只在 [`docs/COTURN_SETUP.md`](../../docs/COTURN_SETUP.md) 里（Ubuntu/Debian `apt install coturn` + systemd，或 Windows 上 MSYS2 编译 `turnserver.exe` 并用 NSSM 常驻）。这带来四条部署后果：

```mermaid
flowchart LR
    App["后端容器 app：只签发临时凭据"]
    Coturn["宿主 coturn：STUN 与 TURN 中继"]
    A["客户端 A"]
    B["客户端 B"]
    A -->|"HTTPS 与 WS 信令"| App
    B -->|"HTTPS 与 WS 信令"| App
    App -->|"username credential ttl"| A
    A -->|"UDP 3478 与 49160-49200 中继"| Coturn
    B -->|"UDP 3478 与 49160-49200 中继"| Coturn
```

图：后端只做凭据派生与信令转发，媒体与 STUN/TURN 流量走客户端到 coturn 的 UDP，不经过 app 容器。

- **app 容器不承载任何 TURN 流量**，所以装 coturn 不需要给 compose 加服务或端口；但宿主/云安全组要放通 `3478/udp`、`3478/tcp`，以及中继端口段（本地 `49160-49200`，公网建议 `49152-65535`），公网再加 `5349`。
- **`TURN_URLS` 里写的地址是发给客户端的**（手机/浏览器去连），因此必须是客户端可达的局域网/公网地址，不能写容器视角的 `127.0.0.1`；Windows 本机尤其要注意 `external-ip` 必须写局域网 IP。
- **`TURN_SECRET` 必须与 coturn 的 `static-auth-secret` 逐字一致**，否则客户端拿到的凭据在 coturn 侧直接 401。轮换时两边同时改，旧凭据最迟 `TURN_TTL_SECONDS` 后自然失效。算法与降级矩阵见 [TURN / STUN 与 coturn](../integrations/turn-stun-coturn.md)。
- **coturn 由 systemd/NSSM 管理，不随 `docker compose up -d` 更新**：它不会在发布时被重建，也不会因为发布失败而回滚。发布清单里要单独确认它在跑（`ss -ulnp | grep 3478` 或 `systemctl status coturn`）。

### compose 与 `.env.example` 的行为差异

这是部署时最容易踩的一类坑：同一份 `.env` 在「本地 `npm run start:dev`」与「compose 起容器」两条路径下效果不同，因为 compose 的 `environment:` 是一份**独立的默认值与校验层**，它不读 `.env.example`，只读 `.env` 或 shell 环境（整个文件没有 `env_file:`，也没有透传任意键的写法）。

| 变量 | `.env.example` 现状 | compose 里的取值 | 部署后果 |
|---|---|---|---|
| `DB_SYNC` | `false`（配了「生产与日常开发都必须为 false」的注释） | `${DB_SYNC:-false}` | 三处（代码、compose、模板）现已对齐为 `false`，从模板复制 `.env` 起步不会再误开 synchronize；只剩「有人手工改成 `true`」这一种触发方式 |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` / `DESTROY_RECEIPT_SECRET` | 前两个是 `change-me-*` **非空占位**；`DESTROY_RECEIPT_SECRET` **模板里没有** | 三个都是 `${VAR:?请在 .env 中设置 …}` | 缺任意一个，`docker compose up` **直接失败**；本地非 compose 启动则退回代码里的弱默认密钥并照常运行。注意两端陷阱：`cp .env.example .env` 会因为缺 `DESTROY_RECEIPT_SECRET` 而失败，同时 `change-me-*` 占位又能"骗过" `:?` 校验 —— 能起来不等于密钥安全 |
| `SWAGGER_ENABLED` | `true` | `${SWAGGER_ENABLED:-false}` | 本地默认开 `/api-docs`，容器默认关；`.env` 里留成 `true` 会把接口契约带进生产容器（虽然镜像里没有 `openapi.yaml`，回退的是自动生成版） |
| `CORS_ORIGINS` | 两个 `localhost` 端口 | `${CORS_ORIGINS:-}`（空） | 不显式设置时容器内 REST 跨域**全禁**；空值的判定逻辑见 [配置与环境变量](configuration.md) |
| `UPLOAD_DIR` | `./uploads` | 硬编码 `/app/uploads`（不可覆盖） | 容器里附件一定落在 `app_uploads` 卷上 |
| `DB_HOST` / `DB_PORT` / `DB_USERNAME` | `localhost` / `3306` / `root` | 硬编码 `mysql` / `3306` / `root` | 容器内连的是服务名 `mysql`，与本地 `.env` 无关 |
| `INITIAL_ADMIN_PHONE` / `INITIAL_ADMIN_PASSWORD` | `13800000000` / 空 | `${INITIAL_ADMIN_PHONE:-13800000000}` / `${INITIAL_ADMIN_PASSWORD:-}` | 留空则自动生成 14 位随机密码并打印一次到启动日志。账号创建逻辑见 [引导与管理员账号](bootstrap-and-admin.md) |
| `ACCESS_TOKEN_TTL` / `REFRESH_TOKEN_TTL` | `7200` / `2592000` | `${…:-7200}` / `${…:-2592000}` | 一致 |
| `JPUSH_*` | `false` + 空密钥 + 可选 `JPUSH_SMALL_ICON` / `JPUSH_ENDPOINT` | 只映射 5 项，`JPUSH_SMALL_ICON`、`JPUSH_ENDPOINT` **不传** | **旧容器里没有这些变量**是「改了 env 却不推」的常见原因 |
| **`STUN_URLS` / `TURN_URLS` / `TURN_SECRET` / `TURN_TTL_SECONDS`（V7.0 通话）** | 四项都有，除 `TURN_TTL_SECONDS=3600` 外默认空 | **compose 完全不传** | 按 compose 起容器时这四项一律取代码默认值 → `TURN_SECRET` 为空 → `GET /calls/turn-credentials` 恒返回 `turn_enabled=false`。**只改 `.env` 不会开启 TURN**，必须把这些行加进 `docker-compose.yml` 的 `app.environment` 再 `up -d` |
| `CALL_RING_TIMEOUT_SECONDS` / `CALL_MAX_HOURS` / `E2E_DEVICE_GONE_DAYS` | 有默认值（45 / 4 / 7） | **compose 完全不传** | 容器内按代码默认值运行 |
| `BURN_FALLBACK_TTL_HOURS`、`ACK_FALLBACK_DAYS`、`PURGE_ACK_THRESHOLD`、`BURN_MEDIA_*`、`AUTH_CACHE_TTL_MS`、`SESSION_POLICY`、`MAX_DEVICES_PER_USER`、`ONLINE_TTL_SECONDS`、`OSS_*`、`LOG_LEVEL`、`LOG_PRETTY` | 有默认值 | **compose 完全不传** | 容器内这些变量未设置，全部按代码默认值运行 |

最后一行是最需要警觉的：compose 的 `environment:` 是白名单，`.env` 里写了但没在 compose 映射的变量进不了容器；`docker exec <容器> printenv | sed 's/=.*/=***/'` 是核实「容器里到底有什么」的唯一可靠手段，`docs/DEPLOY_HANDOFF.md` 把它写进了前置确认步骤。

**必需 vs 可选的分界线**：compose 里只有三个 `:?` 变量是**必需**的（`JWT_SECRET`、`JWT_REFRESH_SECRET`、`DESTROY_RECEIPT_SECRET`）。通话相关变量全部是**可选**的 —— 缺 `TURN_SECRET`（或 `TURN_URLS` 为空）不会让容器起不来、不会让 `NestFactory` 报错、也不会在启动日志里留下任何一行：`TurnService.enabled()` 只是返回 `false`，`issue()` 走降级分支返回 `200 + turn_enabled=false + username/credential=null + ttl=0`，前端据此提示"当前网络可能无法建立通话"但仍尝试直连。**「通话能发信令但打不通」在没有监控的情况下不会有人告警**，这是 V7.0 发布后最容易被忽略的降级形态。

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

`Dockerfile` 的注释在此与实现矛盾：注释说「仅 TCP 探测端口（`/health` 也可，但 healthcheck 在 DB 不可用时会误报）」，实际执行的是 HTTP GET；不过结论仍然成立 —— 因为 `/health` 不查库，DB 挂了它照样返 200，「误报」方向是**假阴性**（服务健康但依赖已死）。运维据此应把「DB 连接是否健康」的判据放在**启动日志**（`ECONNREFUSED`、`Unknown column`）而不是探针状态上。同理，`/health` 永远不会告诉你 coturn 或 TURN 配置是否正常。

`GET /api/v1/health` 的访问日志被 pino 的 `autoLogging.ignore` 特意排除，探针不会刷日志；但它**仍经过 `ThrottlerGuard`**（全局每 IP 每分钟 300 次），探针间隔 30s 远低于阈值。**不要拿 `/calls/turn-credentials` 当监控探针**：它被单独限流到每分钟 6 次（`@Throttle({ default: { limit: 6, ttl: 60000 } })`），一分钟一次的探测虽不触发，但任何额外的人工调用都可能把真实客户端挤成 429。

端口与反代假设：

- 应用只监听 `PORT`（默认 9091），`app.listen` 不处理 TLS，也**没有** `trust proxy` 配置 —— 因此 `req.ip` 是全局限流的分区键时取到的是反代地址，多层反代后所有客户端会共享一个限流桶。
- 生产上 `9091` 由 `fenxin-frontend` 容器反向代理（`AGENTS.md` 环境速查），REST 与 WebSocket 都走同一个上游；socket.io 的 `path` 是 `/api/v1/socket.io`，反代必须转发 Upgrade 头并保持长连接。**通话信令复用同一条 WS**（`call:incoming` / `accepted` / `ice` / `ended` 都是服务端 → 客户端推送），所以反代把 WS 掐了，通话也就哑了。
- **单实例**：compose 里没有副本数、没有 Redis adapter、限流计数在进程内，通话振铃/超时清扫也用进程内 `sweeping` 布尔量防重入（源码注释明确写着"多实例场景需 Redis 锁，当前 WS 也是进程内，暂不引入"）。扩成两个副本会静默损坏实时推送、限流与通话超时语义，详见 [系统总览](../architecture/system-overview.md) 的「单实例假设」一节；部署时请把「不要横向扩容」当成硬约束。

## 日志输出模式

日志装配只有一处：`src/app.module.ts` 的 `LoggerModule.forRoot`，`main.ts` 用 `bufferLogs: true` + `app.useLogger(app.get(PinoNestLogger))` 让所有 `new Logger('X')` 都走 pino。输出形态由两个变量决定：

| 变量 | 生产默认 | 容器内实际值 |
|---|---|---|
| `LOG_LEVEL` | `NODE_ENV==='production' ? 'info' : 'debug'` | `info`（compose 未传 `LOG_LEVEL`） |
| `LOG_PRETTY` | `(process.env.LOG_PRETTY ?? String(NODE_ENV !== 'production')) === 'true'` | 未设置 → `'false'` → **JSON 行** |

因此生产容器默认输出**逐行 JSON**（含 `reqId`、status、latency），适合 `docker logs` 采集；`LOG_PRETTY=true` 才会切到 `pino-pretty` 彩色单行 —— 注意 `pino-pretty` 是 devDependency，镜像里 `npm prune --omit=dev` 之后**不存在**，所以在生产镜像上开 `LOG_PRETTY=true` 会在装配 transport 时失败。开发环境才适合开它。

另外几条与发布排障直接相关的日志行为：

- **请求 ID 透传**：优先用上游 `X-Request-Id` / `X-Correlation-Id` 并回写响应头，否则生成 UUID。反代若自带请求 ID，两端日志可以对齐。
- **应用日志正文刻意用纯 ASCII**：`PushService.onModuleInit` 打印 `push enabled: channel=… small_icon=… ttl=…s endpoint=…` 或 `push disabled (no push will be sent): JPUSH_ENABLED!=true / …`。源码注释说明原因是下游 docker / 面板 / ELK 只要有任意一环按 GBK 解码，中文就会变乱码。这条日志是判断「env 是否真的注入到运行中的进程」的第一手证据。
- **V7.0 新增的通话清扫只在有活可干时出声**：`CallService.sweepTimeouts()` 每分钟跑一次，但只在真扫到东西时打印 `call sweep: missed=… overlong=…`。因此「日志里没有这行」**不能**证明调度器没加载 —— 判定方式见下文发布步骤的观察项。

日志语法与级别细节见 [配置与环境变量](configuration.md)；请求链路对日志的影响见 [请求管线](../architecture/request-pipeline.md)。

## 发布流程：迁移先于镜像（V7.0 是 16 个迁移）

[`docs/DEPLOY_HANDOFF.md`](../../docs/DEPLOY_HANDOFF.md) 仍是唯一的发布交接单。它开篇那句 **"数据库有 16 个迁移从来没执行过，必须先跑迁移，再切新镜像"** 是整份文档的核心约束：新代码依赖新结构，缺了会直接 500（登录/消息报 `Unknown column`、搜索报 1191）；而迁移在旧容器仍在服务时执行是安全的，因为每个迁移都是幂等的。仓库里当前正好 **16 个迁移文件**，最后一个是 `1768300000000-AddCalls`（建 `calls` 表，只存信令与状态，不含媒体/密钥/明文）。

| 步 | 动作 | 验证点 |
|---|---|---|
| 0 | 反查 compose 服务名、记录当前 env 与镜像 ID、统计「上线即被焚毁」消息数 | 只读，出问题可对照回滚 |
| 1 | `mysqldump --single-transaction --no-tablespaces …` 备份 | 文件存在且非空 |
| 2 | 确认 `DB_SYNC=false` | 关掉 synchronize，避免与迁移抢改表并删掉迁移建的索引 |
| 3 | `git pull` + `docker compose build <服务名>` | 镜像内 `dist/database/migrations/*.js` **应为 16 个**（文档里仍写"期望 10"），且 `dist/database/data-source.js` 存在 |
| 4 | 用新镜像跑迁移：`docker compose run --rm <服务名> node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js` | 迁移日志逐条成功；**此时线上仍是旧容器** |
| 5 | 用 `information_schema` 数对象 | 见下方「步骤 5 要自己补的四个数字」 |
| 6 | `docker compose up -d <服务名>` | `curl /api/v1/health` 返回 200、日志出现 `Nest application successfully started`、无 `Unknown column` / `1191` / `ECONNREFUSED` |
| 7 | 观察 10 分钟 | 出现 `[Push] push enabled/disabled: …`、定时清扫任务在跑、无 5xx |

**交接单的数字没跟上 16 个迁移**，照抄会得到三类假警报：

- 步骤 3 的 `wc -l` 注释写"期望 10"，实际镜像里有 16 个 `*.js`。
- 步骤 5 与「验收标准」里的期望值仍是 V6 的四个数字：`typeorm_migrations = 10`、新表 `4`、`devices` 新列 `3`、FULLTEXT `1`。跑到 16 个迁移的库上应该分别是 **16 / 4 / 3 / 1**（后三个是 V6 对象的存量校验，不会因 V7 变化）。
- 第八节的「本次迁移清单」只列了前 10 个，缺 `AddSecretChatFields`、`AddDeviceKeys`、`DropUserKeys`、`AddTypeormMetadata`、`AddDeviceUaFields`、`AddCalls`。

`docs/MIGRATION_RUNBOOK.md` 也有同样的半更新状态：开篇写"共 16 个"，但第五节验证仍写"应有 10 条"；它的 Docker 示例用的容器名 `fenxin-server` 也与实际的 `fenxin-backend` 不符。

### 步骤 5 要自己补的四个数字

V7.0 的结构验证不能只抄 V6 的查询，至少补上这三项（缺任何一项都应停手，此时线上仍是旧版）：

```sql
-- ① 迁移记录应为 16
SELECT COUNT(*) FROM typeorm_migrations;
-- ② 通话信令表（AddCalls）
SELECT COUNT(*) FROM information_schema.tables
 WHERE table_schema = DATABASE() AND table_name = 'calls';
-- ③ 设备级密钥与 TypeORM 簿记表（V6.2 系列）
SELECT table_name FROM information_schema.tables
 WHERE table_schema = DATABASE() AND table_name IN ('device_keys','typeorm_metadata');
-- ④ 用户级旧密钥表应已消失（DropUserKeys）
SELECT COUNT(*) FROM information_schema.tables
 WHERE table_schema = DATABASE() AND table_name = 'user_keys';   -- 期望 0
```

第 ③ 项里的 `typeorm_metadata` 是 `AddTypeormMetadata` 补建的 TypeORM 簿记表，顺带修掉了一个真实故障：`conversations.e2e_pair_key` 是 STORED 生成列，误开 `DB_SYNC=true` 时 TypeORM 会在建表之前查询这张不存在的表，导致启动直接失败（`Table 'yy.typeorm_metadata' doesn't exist`，无限重试）。**补上它只是让误开不再崩溃，不改变"永远不要开 `DB_SYNC=true`"的结论** —— 同步模式仍会删掉迁移建的全文索引、`uk_e2e_pair` 与生成列。

值得记住的不变量（前两条在 V7.0 有变化）：

1. **迁移是幂等的**（每个都先查 `information_schema`），所以可以先跑迁移、后切镜像，也可以中断后重跑。执行顺序与验证细节见 [迁移与表结构变更](migrations-and-schema.md)。
2. **"只回滚镜像就够了"这条 V6 结论对 V7.0 不再成立**：本批迁移里有 `DropUserKeys`，它会 `DROP TABLE user_keys`，且 `down()` 只能重建空表结构。存量旧版加密消息因此**不再可解密**（前端统一显示「旧版加密消息，已无法解密」），旧的三个 `/keys` 接口也随之下线。详见下节。
3. **密钥类变量不要重新生成**：`JWT_SECRET` / `JWT_REFRESH_SECRET` 换掉等于强制全员登出，`DESTROY_RECEIPT_SECRET` 换掉会让已有销毁回执校验失败，`OSS_*` 换掉会让历史附件地址失效，`TURN_SECRET` 换掉会让已在通话中的客户端续连失败（旧凭据最迟 `ttl` 秒后失效，不需要吊销列表）。

### 交接单没覆盖的一半：通话与 coturn

`docs/DEPLOY_HANDOFF.md` 通篇没有一个字提到 TURN、coturn 或 `calls`，`docs/COTURN_SETUP.md` 也不涉及 compose。V7.0 的发布因此在交接单之外还要单独做三件事：

1. **在 `docker-compose.yml` 的 `app.environment` 里加 `STUN_URLS` / `TURN_URLS` / `TURN_SECRET` / `TURN_TTL_SECONDS`**（否则容器内 `turn_enabled` 恒为 `false`，见上文白名单一节），`up -d` 重建容器。
2. **确认 coturn 在跑，且 secret 一致**：宿主 `ss -ulnp | grep 3478`、`systemctl status coturn`；`static-auth-secret` 与 `TURN_SECRET` 必须逐字相同。
3. **验收 TURN**：`curl -H "Authorization: Bearer <token>" http://127.0.0.1:9091/api/v1/calls/turn-credentials` 应返回 `turn_enabled: true` 与非空 `username` / `credential`；返回 `false` 说明变量没进容器（先 `docker exec … printenv TURN_SECRET` 核实），而不是接口坏了。

## 回滚

三条路径（`docs/DEPLOY_HANDOFF.md` 第五节）：

| 场景 | 操作 |
|---|---|
| 新容器起不来 / 接口 500 | 切回上一版镜像：`docker compose up -d <服务名>`（用之前记录的镜像标签），或先 `docker tag <旧镜像ID> fenxin-backend:latest` 再 up |
| 数据异常 | 恢复 `mysqldump` 备份 |
| 迁移执行中断 | 修复原因后**重跑**迁移命令（已成功的不会重复执行） |

但 **V7.0 的回滚边界比 V6 窄**：`DropUserKeys.up()` 是真正的 `DROP TABLE user_keys`，且 `down()` 只重建空表、数据不可恢复（迁移注释里直接写着"不可回滚"）。所以：

- 切回 V6.1 镜像后，旧代码的 `/keys`（`POST /keys`、`GET /keys/:userId`、`POST /keys/query`）会指向一张不存在的表，密钥相关接口直接失败；同时旧版加密消息全部无法解密。
- 因此**本批发布实际是"只能向前"的**：要么整库恢复到迁移前的备份（会丢掉发布后新产生的消息），要么接受密钥相关能力只在新版本可用。交接单里"最坏情况只需回滚镜像，不必回滚数据库"那句话不再适用于 V7.0。
- 交接单明确禁止在线上用 `migration:revert` 批量回滚：`BurnV6SoftDelete.down()` 会删表删列，`DropUserKeys.down()` 只会留空表。
- **coturn 不在回滚范围里**：回滚后端镜像不改变宿主上的 coturn 与其 `static-auth-secret`，回滚后旧版本不读 `TURN_*`，coturn 继续跑着也没影响。

### 一次性的只读冒烟：`scripts/test-rehearsal.sh`

发布后的验收可以交给脚本，它只依赖 `curl` + `docker`（POSIX `sh`，不需要 jq/node/python），以退出码 0/1 表达结果：

```bash
BASE=http://127.0.0.1:9091/api/v1 PHONE='<测试账号>' PASS='<密码>' KW='<常用词>' \
MYSQL_CONTAINER=fenxin-mysql MYSQL_PASS='<密码>' DB=yy BACKEND_CONTAINER=fenxin-backend \
sh scripts/test-rehearsal.sh --no-write
```

它跑 9 组检查：健康、登录、`/auth/devices` 与 `/presence/me`（devices 新列）、会话与历史（含 `include_destroyed=1`）、搜索并扫日志里的「降级为 LIKE」（说明 FULLTEXT 索引缺失，`message.service.ts` 会降级 LIKE 而不是 500）、发普通/焚毁消息、按 id 已读与回执（要求含 `is_sender`）、已下线的 `readers` 必须返 404、最后是四组数据库结构计数与焚毁影响面。两个开关决定副作用：`--no-write` 跳过发消息（生产冒烟必须加），`--skip-db` 跳过需要 `docker exec` 的库检查。脚本对「`GET /health` 不通」和「登录失败」是**硬终止**（`exit 1`），其余失败继续跑完再汇总。

**两点必须提前告诉运维，否则会把"全部正常"误读成"有故障"：**

1. **迁移计数断言写死为 10**：脚本里是 `[ "${MIG:-0}" = "10" ]`，所以在正确跑到 16 个迁移的 V7 库上，第 8 组会打印 `✗ 迁移记录 期望 10，实际 16`。看到这一条**不要**去重跑迁移或删迁移记录；以 `SELECT COUNT(*) FROM typeorm_migrations` 的 16 与上面步骤 5 的四项校验为准。
2. **脚本完全没有覆盖通话**：没有 `calls` 表、`/calls/turn-credentials`、`turn_enabled` 的检查，也没有 `calls` 相关日志扫描。V7.0 的通话验收必须手工补（上文《交接单没覆盖的一半》第 3 条）。

`docs/TEST_REHEARSAL.md` 的更新程度与交接单类似：开篇写"16 个迁移"、第九节写"确认镜像里是 16 个迁移文件"，但第 0 节的期望值（`yy` 里 12 张表 / `typeorm_migrations` 10 条）、第 4 节的 `DB-1 … DB-5` 检查表、第 5 节的示例输出与第 6 节的失败对照表仍是 10 与 V6 对象。演练环境本身仍与生产同构：容器 `fenxin-mysql-test` / `fenxin-backend-test`、端口 `19091`、库 `yy`；它记录的两个判定方法也仍然有效 —— 迁移没跑（`messages` 接口报 `Unknown column`）与中文变成问号（用 `HEX(LEFT(content,3))` 区分「只是显示编码问题」和「数据真的被写成 `3F3F3F`」）。

## 部署时最容易忘的清单

- **`.env` 只对 compose 生效，且只对 `environment:` 里列出的变量生效。** 新增必需变量时，必须同时改 `.env.example`、`docker-compose.yml` 的 `app.environment`（参考 `JWT_SECRET` 用 `${VAR:?}` 让缺失变成立即失败），否则容器里根本没有这个变量。
- **`cp .env.example .env` 不足以 `docker compose up`**：模板里没有 `DESTROY_RECEIPT_SECRET`，而 compose 用 `:?` 强制它存在；反过来模板里的 `change-me-*` 占位又能通过校验 —— 记得手工换成 `openssl rand -base64 48` 的随机串。
- **V7.0 的四个 `TURN_*` / `STUN_URLS` 变量不在 compose 白名单里**：只改 `.env` 不会让容器开出 `turn_enabled=true`，必须改 `docker-compose.yml` 后重建容器。
- **缺 TURN 配置不会让启动失败，只会让通话降级**：接口返回 200 + `turn_enabled=false`，启动日志一个字都不提。要主动 `curl /calls/turn-credentials` 验收。
- **coturn 不随 compose 部署/重建/回滚**：它是宿主的 systemd 服务（或 Windows 服务），端口 3478 + 中继段要单独放行，`static-auth-secret` 必须与 `TURN_SECRET` 一致。
- **改了 env 必须重建容器**（`docker compose up -d` 会重建），`restart` 不会重新读取改过的 `.env`。推送开关没生效、Swagger 突然对外开放、TURN 开了却仍旧 `turn_enabled=false`，都是这一类。
- **`DB_SYNC` 在任何环境下都保持 `false`**；只有首次建库可以临时打开，建完立刻关掉。`main.ts` 会在启动时对 `DB_SYNC=true` 打一段显眼警告，但**不会退出**。
- **`/docker-entrypoint-initdb.d` 挂的是空目录**，首次启动不会自动建表；表结构由迁移负责。
- **不要横向扩容**（限流、鉴权缓存、socket.io 房间、定时任务、通话超时清扫都是进程内状态）。
- **镜像里没有 `src/`、`openapi.yaml` 与 devDependencies**：任何指望在容器里执行 `npm run migration:*` 或 `ts-node` 的操作都会失败，要用 `node node_modules/typeorm/cli.js -d dist/...`。

## 相关页面

- [配置与环境变量](configuration.md) — 每个变量的默认值、消费位置与危险开关
- [迁移与表结构变更](migrations-and-schema.md) — 16 个迁移文件、`data-source.js`、执行与验证顺序
- [TURN / STUN 与 coturn](../integrations/turn-stun-coturn.md) — 凭据算法、降级矩阵与 coturn 侧配置对照
- [引导与管理员账号](bootstrap-and-admin.md) — `SeedService` 首次启动创建 admin、随机密码打印一次
- [测试策略](../testing/test-strategy.md) — 单测与端到端覆盖边界
- [系统总览](../architecture/system-overview.md) — 启动顺序与单实例假设
