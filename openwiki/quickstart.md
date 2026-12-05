---
type: overview
title: Quickstart — 焚信 BurnMsg 后端代码 Wiki 导览
description: 焚信（BurnMsg）NestJS 后端 wiki 的入口页：本服务形态与规模速查、四条仓库红线加两条推论（删设备必须回收私密会话、接口字段变更必须同步 openapi.yaml），以及按任务类型分流的阅读地图。
tags: [quickstart, orientation, invariants, navigation, nestjs, burnmsg, device-binding, calls]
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
  - id: openwiki-source-5c7cad476481fbc17c8a6cf5
    resource: repo://docs/migration-20260908-media-duration.sql
  - id: openwiki-source-61e4a7ebebd58424d9453a8a
    resource: repo://docs/websocket-events.md
  - id: openwiki-source-827e7e3d0b1e5569b0a4c3da
    resource: repo://jest.config.js
  - id: openwiki-source-2af3421ebc474ea55fea8a3b
    resource: repo://openapi.yaml
  - id: openwiki-source-5b54a58d1b51cd490b0e7162
    resource: repo://package.json
  - id: openwiki-source-23775c3de52f3ab95a13cb8b
    resource: repo://README.md
  - id: openwiki-source-8337eb990207567f23dbcad5
    resource: repo://scripts/test-rehearsal.sh
  - id: openwiki-source-cf53749fe0782cec4dd67049
    resource: repo://src/app.controller.ts
  - id: openwiki-source-8f7fe5967c33ec70065500a4
    resource: repo://src/app.module.ts
  - id: openwiki-source-ff9c6c05ccf26c7f5f7a899c
    resource: repo://src/common/filters/http-exception.filter.ts
  - id: openwiki-source-8702013a1a0b1ec8366508d7
    resource: repo://src/common/guards/jwt-auth.guard.ts
  - id: openwiki-source-297f7331187d24afb2b16eba
    resource: repo://src/database/data-source.ts
  - id: openwiki-source-26df33a71582f67dbb661f25
    resource: repo://src/database/migrations/1767800000000-BurnV6SoftDelete.ts
  - id: openwiki-source-0b835da2a1363844e36bb071
    resource: repo://src/database/migrations/1768300000000-AddCalls.ts
  - id: openwiki-source-dfce0906732bec6aeb0eece9
    resource: repo://src/database/seed.service.ts
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-e00680ea691cefc47e6be250
    resource: repo://src/modules/call/call.constants.ts
  - id: openwiki-source-e4cde3030979011109e061e9
    resource: repo://src/modules/call/call.controller.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-c34a6d1fbba74a443ee6112f
    resource: repo://src/modules/call/turn.service.ts
  - id: openwiki-source-a7de1fad895495e358b88462
    resource: repo://src/modules/conversation/conversation.service.ts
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
  - id: openwiki-source-9cf9d00fd090429c1467fac9
    resource: repo://test/jest.setup.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-05T16:47:42.423Z" }
---

# Quickstart — 焚信 BurnMsg 后端代码 Wiki 导览

`fenxin-server` 是焚信（BurnMsg）企业内部加密通讯应用的**后端单体**：NestJS 10 + TypeORM 0.3 + MySQL 8 + socket.io v4，一个进程承载 REST（`/api/v1`）、WebSocket 推送、进程内定时任务（`@Cron`）与管理后台接口。仓库里没有前端代码，也没有微服务、消息队列或 Redis —— 「跨模块协作」只有三种形态：TypeScript `import`、NestJS 依赖注入、数据库行。这个事实决定了本仓库几乎全部的运维假设（定时任务在进程内、鉴权缓存是 `Map`、限流计数按进程算、socket.io 没有跨实例适配器），细节见 [系统概览](architecture/system-overview.md)。

V7.0 加入的 1:1 语音/视频通话也没有改变这个形态：媒体流走 WebRTC，本服务只做**信令**（HTTP 进、WS 出）与 ICE 凭据签发，中继端 coturn 是仓库之外的外部依赖（`docker-compose.yml` 里只有 `mysql` 与 `app`）。

本页只做两件事：把**红线**讲清楚，然后给一张**按任务分流**的地图。各域的实现细节一律在链接过去的页面里，本页不重复正文。

## 规模速查（现读现数）

| 面 | 当前实际数值 | 备注 |
|---|---|---|
| 迁移 | `src/database/migrations` 下 16 个，最新为 `1768300000000-AddCalls.ts` | `npm run migration:show` 应全 `[X]` |
| 设计文档 | `docs/` 27 篇 Markdown + 9 个历史 `*.sql` | 历史 SQL 是规则生效前的遗留物，不是现行流程 |
| 接口契约 | [openapi.yaml](../openapi.yaml)：OpenAPI 3.0.3、`info.version: 3.0.0`、108 个操作、22 个 tag 分组 | `SWAGGER_ENABLED=true` 时 Swagger 优先加载它 |

`README.md` 里的「47 个接口 / 13 分组」和 `src/main.ts` 里的「34 个接口」注释都是过期数字，别拿来做规划依据；接口面以 `openapi.yaml` 现读为准，代码面以控制器为准。

## 四条红线

`AGENTS.md` 只把其中一条写成「唯一红线」，另外三条以「铁律 / 必须」的措辞写死。它们不是风格建议：违反任何一条，改动的性质就从「功能变更」变成「事故候选」。

### ① 核心链路永远不能断

```
登录 → 设备注册 → 会话列表 → 发消息 → 收消息（WS）→ 已读 → 拉历史 → 退出登录
```

这是 `AGENTS.md` 里**唯一**被明确标为红线的东西（「删数据可以，删到用户登不上不行」）。它同时解释了本仓库为什么敢做下面那些激进的取舍：聊天记录不是核心资产（阅后即焚本身就是「不保留」的语义）。任何重构、拆表、删列的方案在评审时都要先回答「这条链路里哪一步会受影响」。通话不在这条链路上，但设备下线、退出登录、私密会话关闭时它都会被强制拆掉，所以动这些入口时要回头看通话侧影响。

### ② 不做向后兼容

前后端同团队、同版本发版，因此允许直接改请求/响应结构、直接删接口、直接删表与字段、不写「新旧两套逻辑并存」的 `if (oldClient)` 分支、不为历史数据写保号脚本。推论：在源码或文档里看到「待兼容」「双写」「旧客户端」之类的说法，默认已过期，不要去实现它。

### ③ 任何 schema 变更都必须是一份幂等迁移

建表、加列、删列、改类型、加索引、删索引、删表 —— **全部**写进 `src/database/migrations/<13 位时间戳>-<PascalName>.ts`，用 `information_schema` 探测做到可重复执行，实现 `down()`，已合入的迁移不可回改。不允许「上线前手工执行 SQL」，也不允许只改实体不写迁移。注意 `docs/migration-*.sql` 里的历史 SQL 是规则生效前的遗留物，**不是**可照抄的现行流程。

### ④ `DB_SYNC=false`

同步模式会与迁移抢改表，并实测删掉迁移创建的索引（含 `messages` 全文索引）与生成列 `conversations.e2e_pair_key`。首次建库可以临时打开，建完立刻关掉；`main.ts` 在检测到 `DB_SYNC=true` 时会打印显眼警告但**不退出**，所以启动成功不代表配置正确 —— 这一层没有自动保护。

### 推论 A：删设备必须同时回收这条设备绑定的私密会话

红线③④之外的第一个硬联动。私密会话 `active` 之后**只对两台绑定设备可见**，而设备行一旦删除，这条会话就永久不可见 —— 但只要行还在，「同一对用户只允许一条进行中私密会话」的名额就被占着，双方再发起会直接撞 `E2E_PAIR_EXISTS`，形成谁也看不见、谁也删不掉的僵尸会话。所以**删设备记录与回收私密会话必须成对出现**，现存所有删设备入口都遵守这条：

| 入口 | 位置 | 连带动作 |
|---|---|---|
| 用户下线设备 / 退出登录 | `AuthService.removeDevice`（`logout` 也走它） | 关闭绑定会话 → 删设备公钥 → 结束该设备进行中的通话 → 失效缓存 → WS `device:removed` |
| `SESSION_POLICY=single` 踢旧设备 | `AuthService.applySessionPolicy` | 先回收再删行，然后精准推 `session:conflict` |
| `MAX_DEVICES_PER_USER` 淘汰 | 同上 | 先回收再删行，推 `device:removed` |
| 管理端强制下线 | `AdminMessageService.forceOfflineDevice` | 先回收再删行 → WS → 审计 |
| 账号停用 / 注销 | `AccountService.toggleAccountStatus` / `softDeleteAccount` | 按 `user_id` 批量删设备前先逐台回收 |

推论：新增任何「删 `devices` 行」的代码路径，都必须自己补上这一步；漏掉不会立刻报错，而是在几天后表现为「发起私密会话总是 409」。

同一组清理是**尽力而为**的：每一处都用 `try/catch` 只 `warn` 不抛，刻意不阻塞登录、下线、停用、注销的主流程。别把它改成「清理失败则整体失败」。

### 推论 B：接口字段变更必须同步 `openapi.yaml`

`AGENTS.md` 把它写成 PR 检查项（改接口契约 → 更新 `openapi.yaml`；改 WS 事件 → 更新 `docs/websocket-events.md`）。在红线②（不做向后兼容、字段可以随时改）之下，这份契约文件是**唯一**能让客户端提前对齐的东西：`SWAGGER_ENABLED=true` 时 Swagger 优先加载根目录的 [openapi.yaml](../openapi.yaml)，只有文件缺失才回退成装饰器自动生成。也就是说漏同步的字段不会报错，只会让 `/api-docs` 变成一份看似权威的假契约。

> 证据优先级：源码 > 测试 > `AGENTS.md` 规则 > `openapi.yaml` > `docs/` 设计文档 > 本 wiki。`docs/` 是权威的设计记录（协议、迁移 runbook、部署交接、通话加密封装都写在那里），但它随时落后于源码；两者冲突时，**以源码与测试为准**。完整的过期声明清单与判别方法见 [知识分层与可靠度](testing/knowledge-map.md)。

```mermaid
flowchart TD
    A["想改的东西"] --> B{"会碰表结构吗"}
    B -->|"会"| M["写幂等迁移，DB_SYNC 保持 false — operations/migrations-and-schema.md"]
    B -->|"不会"| C{"会删 devices 行吗"}
    C -->|"会"| D["先回收私密会话再删行 — concepts/devices-and-presence.md"]
    C -->|"不会"| E{"落在哪条链上"}
    E -->|"登录 / 会话 / 消息"| F["核心链路必过自测 — workflows/auth-and-device-sessions.md"]
    E -->|"会话列表或返回字段"| G["architecture/conversations-groups-channels.md 加同步 openapi.yaml"]
    E -->|"通话 / 信令 / TURN"| H["workflows/call-signaling.md"]
    E -->|"WS 事件"| I["architecture/realtime-events.md 加同步 docs/websocket-events.md"]
    E -->|"配置 / 部署"| J["operations/configuration.md"]
```

红线判定顺序：先看是否动表结构，再看是否删设备记录，最后看是否落在核心链路上；通话与私密会话的改动往往要连着过好几条。

## 按任务分流

### 「我要改消息 / 焚毁」

消息是仓库里最重的域：`MessageService` 一个类同时负责写入校验、回执扇出、WS 广播、离线推送、分页视图、搜索与已读水位线，`MessageController` 把十余个端点全部交给它。

- [消息发送与焚毁计时](workflows/message-send-and-burn.md) — `POST /messages` 的完整闸门（成员 / 设备绑定 / 加密三态 / 频道广播 / 提及过滤）、回执扇出、广播体为什么会是马赛克、路由声明顺序陷阱，以及 `type='call'` 这两个例外。
- [焚毁语义](concepts/burn-semantics.md) — 为什么是「点开才焚」、`destroy_at` 怎么算、ttl 的解析优先级。
- [两阶段销毁生命周期](workflows/burn-destruction-lifecycle.md) — 定时器标记 → WS 通知 → 客户端确认 → `DestroyService.purge` 唯一真删入口。改删除逻辑前必须先读这一页：管理端的 `manualDestroy` 也只做标记不删行，仓库里不允许出现第二条物理删除路径。
- [持久化模型](architecture/persistence-model.md) — 墓碑、回执、确认记录的数据形态与支撑它们的索引。

### 「我要改会话列表或它的返回字段」

唯一出口是 `ConversationService.listMine`：它按设备过滤（`pending` 对双方所有设备可见 / `active` 只对两台绑定设备可见），并在返回体上算出 `unread_count`、`is_bound_device`、`peer_device_id`、`e2e_expires_at`、`e2e_other_device`（「对端在我的**其他**设备上还有进行中加密会话」的角标）与 `other_user`。

- [会话、群组与频道](architecture/conversations-groups-channels.md) — 私聊/群/频道共用 `conversations` 的创建去重、成员角色、两套解散语义，以及列表的固定查询数结构（会话 + 成员 + 用户 + 未读聚合 + 设备，与会话数无关）。想「加一个字段」时先确认它会不会破坏这个查询数不变量。
- 改返回字段 = 改契约：按推论 B 同步 [openapi.yaml](../openapi.yaml)（会话分组），否则 `/api-docs` 会落后于实现。

### 「我要加一个接口 / 改接口契约」

先读 [请求管线](architecture/request-pipeline.md)：鉴权、限流、`ValidationPipe`、响应封套与异常封套全部注册在 `AppModule` 的全局提供者里，控制器里看不到它们，因此**改这一层等于同时改全部接口的行为**。

三个必须知道的坑：`@Public()` 会跳过账号与设备校验（除登录/刷新/版本/健康检查外别用）；错误响应体的 `code` 恒为 HTTP 状态数字，业务错误码字符串（如 `E2E_PAIR_EXISTS`）不出现在响应里 —— 客户端只能按状态码分支；静态路由必须声明在参数路由之前，否则会被 `:id` 吞掉（`GET /calls/turn-credentials` 必须写在 `GET /calls/:id` 之前，就是这个规则的现成例子）。

落笔后按推论 B 同步 [openapi.yaml](../openapi.yaml)（对应 tag 分组 + `info.version`），牵动事件则同步 [docs/websocket-events.md](../docs/websocket-events.md)。

### 「我要动数据库 / 加表加列」

- [数据库迁移](operations/migrations-and-schema.md) — 命名与时间戳约定、`information_schema` 幂等模板、CLI DataSource 与运行时 DataSource 的分工（**应用进程永远不会自己跑迁移**）、生产执行/回滚/验证命令、`DB_SYNC` 事故的自愈方式。
- [持久化模型](architecture/persistence-model.md) — 实体的字段与关系、每条索引服务哪个查询路径。

要点：运行时 `TypeOrmModule` 里没有 `migrations` 数组，所以「重启服务自动补表」不可能发生；生产跑迁移用的是编译产物 `dist/database/data-source.js`，不是 `src/`；历史上误开 `DB_SYNC` 导致索引与生成列丢失后，靠「删 `typeorm_migrations` 记录再 `migration:run`」自愈。

### 「我要调试 WebSocket 推送」

- [实时事件网关](architecture/realtime-events.md) — 握手鉴权与 `JwtAuthGuard` 同语义但不共享缓存、`user:{id}` 与 `device:{id}` 双房间模型、完整事件目录、以及**网关只做服务端→客户端单向推送**（没有 `@SubscribeMessage`，所有写操作走 REST）。
- [客户端集成契约](integrations/websocket-clients.md) — 客户端怎么连（`path: /api/v1/socket.io`、`auth.token`）、要消费哪些事件、马赛克与墓碑该怎么渲染。

最常见的误判：只按 `user:` 房间做客户端，会漏掉私密会话的事件 —— 那些事件被降级为只推 `device:` 房间。V7 的五个 `call:*` 事件全部按 `device:` 房间精准投递（对端那台设备），这是设计而非例外。

### 「我怀疑推送 / 在线状态不对」

- [离线推送 — 极光](integrations/push-jpush.md) — 启用条件、别名脱敏必须与客户端一致、基于 `is_online` 的仅离线投递、内容脱敏，以及「推送失败绝不影响 REST」的非阻塞契约。
- [设备与在线态](concepts/devices-and-presence.md) — `socket_count` 与心跳双轨维护 `is_online`、定时清扫、删除设备如何吊销 token 与私密会话。

在线状态是推送触发的直接上游：`is_online` 判错 = 该推到的人没推、不该推的人收到推。V7 起它还多了一个消费方 —— 被叫设备选择直接读 `is_online`，离线即 `CALL_PEER_OFFLINE`。改这块时按「心跳 → 清扫任务 → 推送判定 / 通话选设备」的顺序顺着查。

### 「我要改设备生命周期 / 加删设备入口」

- [设备与在线态](concepts/devices-and-presence.md) — `devices` 记录同时是「令牌有效性」与「私密会话可见性」的双重载体；这一页列出全部删设备入口与每个入口必须同步执行的清理动作。
- [私密会话与设备绑定](concepts/secret-chat-device-binding.md) — 「设备消失即回收会话」不变量、`device_removed` / `logout` / `device_gone` / `admin` 等触发原因词汇表，以及回收失败时的失败语义。

动手前把推论 A 当检查单：删行之前先 `closeSecretChatsBoundTo`，再删设备公钥、结束该设备进行中的通话，最后才 `delete` 并发出事件。五条现存入口已在 [设备与在线态](concepts/devices-and-presence.md) 里逐条对齐，新增入口照抄最接近的那一条。

### 「我要改登录 / 会话策略 / 设备上限」

- [认证与设备会话](workflows/auth-and-device-sessions.md) — 登录四阶段（查账号 → 校验密码 → 登记/复用设备 → 策略处理 → 签发 token）、`SESSION_POLICY=allow|notify|single` 的实际副作用、`MAX_DEVICES_PER_USER` 的淘汰顺序（`last_active_at` 最旧优先），以及四种终止路径（下线设备 / 退出登录 / 被新登录踢掉 / 账号停用注销）的兜底清理与顺序约束。

关键约束：策略处理发生在**设备落库之后、签发 token 之前**，这样 `single` 模式先踢旧设备再发 token，不会出现「新设备登录失败导致两边都掉线」；被踢与淘汰的每一步都要先回收私密会话（推论 A）。

### 「我在做端到端加密 / 私密会话」

- [私密会话与设备绑定](concepts/secret-chat-device-binding.md) — `e2e_mode` / `e2e_state` 状态机、pending 与 active 的可见性、为什么没有 closed 状态，以及私密会话里只有两台绑定设备能呼叫/接听。
- [私密会话生命周期](workflows/secret-chat-e2e.md) — request / accept / close 全时序，以及 logout、删设备、pending 过期、僵尸清扫四条清理触发（物理删除前会先强制结束其上进行中的通话）。
- [设备公钥服务](clients/keys-service.md) — `(user_id, device_id)` 公钥行、base64 padding 归一的用途、对端公钥查询被绑定在同一私密会话内；这里下发的 identity 公钥同时是客户端派生 `call_key` 的输入。

### 「我要管理账号 / 群组 / 会话 / 强制下线」

- [会话、群组与频道](architecture/conversations-groups-channels.md) — 单聊去重、群只有 owner/member 两种角色（系统管理员可跨群操作）、频道仅群主可发布、以及**群主解散（即焚）与管理员强制解散（留痕）两套语义**。
- [初始化与管理后台](operations/bootstrap-and-admin.md) — 初始管理员 seed 与强制改密、账号开通/导入/停用/软删除的实际副作用（停用与注销都会先回收私密会话、再批量删设备以吊销全部 token）、管理端强制下线设备的完整链路（回收会话 → 删行 → WS → 审计）、公告与反馈、只读的保留策略展示、审计日志。

管理端的三个「删/停」类操作（强制下线、停用、注销）都不只是改一个字段：它们都会让已签发 token 立即失效，并且都必须先处理私密会话（推论 A）。改这几个入口时，审计动作名与实际副作用要一起核对。

### 「我要做语音/视频通话、信令或 TURN」

V7.0 的通话不是一个独立的传输系统，而是「HTTP 进、WS 出、媒体不过服务端」的信令层 —— 它复用现有鉴权、限流、响应封套与事件网关，只是把目标从「会话全体成员」换成「某一台设备」。

- **客户端 → 服务端走 REST**：`POST /calls`（发起）、`POST /calls/:id/accept|reject|ice|hangup`、`GET /calls/:id`、`GET /calls/turn-credentials`。设备 ID 一律取自 JWT，不从 body 取；每条路由有独立的 `@Throttle`（发起 10/min、接听/拒接/挂断 30/min、ICE 200/min、凭据 6/min）。
- **服务端 → 客户端走 WS**：`call:incoming` / `call:accepted` / `call:rejected` / `call:ice` / `call:ended`，全部经 `emitToDevices` 精准投递到目标设备房间。
- **服务端零密钥**：SDP / ICE 是客户端用 `call_key` 加密后的 blob，服务端只存储与转发、不解析；`call_key` 由客户端派生，服务端连 `fp_mac` 都无法伪造或校验。

相关页面：

- [通话信令与通话记录工作流](workflows/call-signaling.md) — 端到端主线：`ringing → active → ended/rejected/missed` 状态机与 409 守卫（`CALL_BUSY` / `CALL_STATE_INVALID` / `CALL_PEER_OFFLINE`）、五道准入闸门（成员 / 仅 1:1 / 私密会话已建立 / 绑定设备 / 双方空闲）、被叫设备选择（含 V7.1 反向呼叫修复）、每分钟 `sweepTimeouts` 兜底，以及跨模块强制拆线（设备下线/退出登录 `endByDevice`、私密会话关闭 `endByConversation`）。
- [通话加密边界](concepts/call-encryption-boundary.md) — `call_key` 的客户端派生、`fp_mac` 只存转不校验、密钥与 TURN 凭据永不落日志/响应/库的安全不变量。**改通话相关代码前先读这一页**：越界即成事故。
- [TURN/STUN 与 coturn](integrations/turn-stun-coturn.md) — ICE 凭据签发（`STUN_URLS` / `TURN_URLS` / `TURN_SECRET` / `TURN_TTL_SECONDS`）、与 coturn `use-auth-secret` 的对齐方式、未配 TURN 时降级为 `200 + turn_enabled=false` 而不是 503，以及「禁止使用第三方公共 STUN」的元数据泄露理由。
- [客户端集成契约](integrations/websocket-clients.md) — 五个事件的 payload 与客户端处理顺序（先校验 `fp_mac` 再 `setRemoteDescription`、乱序 ICE 先缓存、`ended` 释放轨道）。
- [配置与环境变量](operations/configuration.md) — 通话相关变量的默认值与消费位置；`docker-compose.yml` 的 `app` 服务目前没有透传这些变量，生产要在部署侧补。

必须先知道的一条：**通话记录就是一条普通消息**。`CallService.writeRecord` 走的是 `MessageService.sendMessage({ type: 'call', … })`，所以记录继承消息的全部下游 —— 回执扇出、`message:new` 广播（私密会话仍只推绑定设备）、离线推送与分页视图；但它不传 `burn_ttl_seconds`，因此 `destroy_at` 为 `null`、不走焚毁倒计时，只随会话焚毁/解散或私密会话物理删除而消失。改记录文案、回执、广播或焚毁行为时，[消息发送与焚毁计时](workflows/message-send-and-burn.md) 与 [焚毁语义](concepts/burn-semantics.md) 同样适用。

### 「我要部署 / 改配置」

- [配置与环境变量](operations/configuration.md) — 按子系统编目的全部变量、默认值、消费位置，以及 `DB_SYNC`、`SWAGGER_ENABLED`、`CORS_ORIGINS`、`AUTH_CACHE_TTL_MS` 这几个危险开关的真实爆炸半径。
- [部署与发布](operations/deployment.md) — Docker 构建、compose 服务、健康检查、卷与日志形态、发布交接清单，以及 coturn 作为外部依赖的部署前提。
- [上传与存储](integrations/upload-and-storage.md) — 本地 `uploads/` 与 OSS 的切换、静态访问前缀与附件清理，改动会牵动焚毁删除附件的那一环。

配置面只有进程环境变量一个来源：没有配置中心、没有运行期配置表，改配置必须重启进程。同理，通话的 ICE 配置（`STUN_URLS` / `TURN_URLS` / `TURN_SECRET`）改完也要重启才生效 —— `TurnService` 每次签发时直接读 `process.env`，没有缓存层。

### 「我要写测试 / 判断文档是否可信」

- [测试策略](testing/test-strategy.md) — 只有一层 Jest + ts-jest 单元测试，全部不连 MySQL，靠替身 repository 撑分支；覆盖率盲区（登录锁定、refresh、心跳、`JwtAuthGuard` 本身）在哪里；必须 `--runInBand` 串行执行。
- [知识分层与可靠度](testing/knowledge-map.md) — 源码 / 测试 / `AGENTS.md` / `openapi.yaml` / `docs/` 的优先级，以及一批已核实的「文档与源码不一致」实例（含通话文档里的过时默认值、`README.md` 里过期的接口数与分组数）。

## 上手命令

```bash
cp .env.example .env        # 必须设置两个不同的 JWT 密钥
npm ci                      # 包管理器是 npm，仓库只有 package-lock.json
npm run build && npm run start:prod   # 开发用 npm run start:dev

# 迁移（需要 DB_SYNC=false）
npm run migration:run && npm run migration:show    # 全 [X] 后再 revert + run 各一次

# 测试与类型检查（测试必须串行）
node node_modules/jest/bin/jest.js --ci --runInBand --coverage=false
node node_modules/typescript/bin/tsc --noEmit
```

启动后：REST 基址 `http://<host>:9091/api/v1`，Swagger 在 `/api-docs`（需 `SWAGGER_ENABLED=true`，代码默认 `false`），健康检查 `GET /api/v1/health`。首次启动若库中没有任何 admin，`SeedService` 会按 `INITIAL_ADMIN_PHONE` 创建初始管理员并把密码打印到启动日志（仅一次），该账号 `force_change_pwd=true`，只能访问改密白名单内的路由。

只跑通话相关测试：

```bash
node node_modules/jest/bin/jest.js --ci --runInBand test/modules/call
```

发布演练可一次跑完接口冒烟与库内核对（只依赖 curl + docker）：

```bash
./scripts/test-rehearsal.sh              # 健康 / 登录 / 会话 / 历史 / 发消息 / 回执 + 迁移记录与索引核对
./scripts/test-rehearsal.sh --no-write   # 只读，不发消息
```

## 读这一页之后

- 想先建立整体心智模型 → [系统概览](architecture/system-overview.md)
- 想直接跑一遍真实链路 → [认证与设备会话](workflows/auth-and-device-sessions.md) 起点，再到 [消息发送与焚毁计时](workflows/message-send-and-burn.md)
- 要接通话 → [通话信令与通话记录](workflows/call-signaling.md)，动手前先读 [通话加密边界](concepts/call-encryption-boundary.md)
- 要动设备或私密会话 → [设备与在线态](concepts/devices-and-presence.md) + [私密会话与设备绑定](concepts/secret-chat-device-binding.md)
- 准备动表 → [数据库迁移](operations/migrations-and-schema.md)，不要从实体文件开始
- 不确定某份文档能不能信 → [知识分层与可靠度](testing/knowledge-map.md)
