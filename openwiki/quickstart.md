---
type: overview
title: Quickstart — 焚信 BurnMsg 后端代码 Wiki 导览
description: 焚信（BurnMsg）NestJS 后端 wiki 的入口页：本服务是什么、四条不可违反的仓库红线（核心链路不可断、不做向后兼容、schema 只走幂等迁移、DB_SYNC=false），以及按任务类型（改消息、加接口、动表结构、调 WS、查推送、改设备删除 / 踢人、做 V7 通话）分流的阅读地图。
tags: [quickstart, orientation, invariants, navigation, nestjs, burnmsg, calls, device-deletion, secret-chat]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-12T01:08:11.422Z
sources:
  - id: openwiki-source-5f5b95b3d6a215fa02ceb945
    resource: repo://.env.example
  - id: openwiki-source-8037e2358a2c4f9b2c722a11
    resource: repo://AGENTS.md
  - id: openwiki-source-b79fbbd921df689b4bbdc82f
    resource: repo://docker-compose.yml
  - id: openwiki-source-da98711f041c9085ed5ed1c7
    resource: repo://docs/E2E_SECRET_CHAT.md
  - id: openwiki-source-61e4a7ebebd58424d9453a8a
    resource: repo://docs/websocket-events.md
  - id: openwiki-source-827e7e3d0b1e5569b0a4c3da
    resource: repo://jest.config.js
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
  - id: openwiki-source-edf6bb1282a7491be8dce4cc
    resource: repo://test/modules/secret-chat/device-cleanup.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-12T01:08:11.422Z" }
---

# Quickstart — 焚信 BurnMsg 后端代码 Wiki 导览

`fenxin-server` 是焚信（BurnMsg）企业内部加密通讯应用的**后端单体**：NestJS 10 + TypeORM 0.3 + MySQL 8 + socket.io v4，一个进程承载 REST（`/api/v1`）、WebSocket 推送、进程内定时任务（`@Cron`）与管理后台接口。仓库里没有前端代码，也没有微服务、消息队列或 Redis —— 「跨模块协作」只有三种形态：TypeScript `import`、NestJS 依赖注入、数据库行。这个事实决定了本仓库几乎全部的运维假设（定时任务在进程内、鉴权缓存是 `Map`、限流计数按进程算、socket.io 没有跨实例适配器），细节见 [系统概览](architecture/system-overview.md)。

V7.0 加入的 1:1 语音/视频通话也没有改变这个形态：媒体流走 WebRTC，本服务只做**信令**（HTTP 进、WS 出）与 ICE 凭据签发，中继端 coturn 是仓库之外的外部依赖（`docker-compose.yml` 里只有 `mysql` 与 `app`）。

本页只做两件事：把**红线**讲清楚，然后给一张**按任务分流**的地图。

## 四条红线

这四条不是风格建议，而是仓库里被反复写进 `AGENTS.md`、迁移文件与代码注释的约束。违反其中任何一条，改动的性质就从「功能变更」变成「事故候选」。

### ① 核心链路永远不能断

```
登录 → 设备注册 → 会话列表 → 发消息 → 收消息（WS）→ 已读 → 拉历史 → 退出登录
```

这是 `AGENTS.md` 里**唯一**被明确标为红线的东西。它同时解释了为什么这个仓库敢做出下面那些激进的取舍：聊天记录不是核心资产（阅后即焚本身就是「不保留」的语义），所以**删数据可以，删到用户登不上不行**。任何重构、拆表、删列的方案在评审时都要先回答「这条链路里哪一步会受影响」。通话不是这条链路上的必经步骤，但它在设备下线、退出登录、私密会话关闭时都会被强制拆掉（见下文通话分流），所以改动这些入口时仍然要回头看通话侧影响。

### ② 不做向后兼容

前后端同团队、同版本发版，因此允许直接改请求/响应结构、直接删接口、直接删表与字段、不写「新旧两套逻辑并存」的 `if (oldClient)` 分支、不为历史数据写保号脚本。推论：在源码或文档里看到「待兼容」「双写」「旧客户端」之类的说法，默认已过期，不要去实现它。

### ③ 任何 schema 变更都必须是一份幂等迁移

建表、加列、删列、改类型、加索引、删索引、删表 —— **全部**写进 `src/database/migrations/<13 位时间戳>-<PascalName>.ts`，用 `information_schema` 探测做到可重复执行，实现 `down()`，已合入的迁移不可回改。不允许「上线前手工执行 SQL」，也不允许只改实体不写迁移。注意 `docs/migration-*.sql` 里的历史 SQL 是规则生效前的遗留物，**不是**可照抄的现行流程。

### ④ `DB_SYNC=false`

同步模式会与迁移抢改表，并实测删掉迁移创建的索引（含 `messages` 全文索引）与生成列 `conversations.e2e_pair_key`。首次建库可以临时打开，建完立刻关掉；`main.ts` 在检测到 `DB_SYNC=true` 时会打印显眼警告但**不退出**，所以启动成功不代表配置正确 —— 这一层没有自动保护。

> 证据优先级：源码 > 测试 > `AGENTS.md` 规则 > `openapi.yaml` > `docs/` 设计文档 > 本 wiki。`docs/` 是权威的设计记录（协议、迁移 runbook、部署交接、通话加密封装都写在那里），但它随时落后于源码；两者冲突时，**以源码与测试为准**。完整的过期声明清单与判别方法见 [知识分层与可靠度](testing/knowledge-map.md)。

```mermaid
flowchart TD
    A["想改的东西"] --> B{"会碰表结构吗"}
    B -->|"会"| M["写幂等迁移，DB_SYNC 保持 false — operations/migrations-and-schema.md"]
    B -->|"不会"| C{"落在哪条链上"}
    C -->|"登录 / 设备 / 会话 / 消息"| D["核心链路必过自测 — workflows/"]
    C -->|"删设备 / 踢人 / 强制下线"| H["五条以上路径的共有不变量 — workflows/device-deletion-cascade.md"]
    C -->|"通话 / 信令 / 媒体"| K["calls 子系统 — 见下文通话分流"]
    C -->|"配置 / 部署"| F["见 operations/"]
    C -->|"对外契约 / WS 事件"| G["同步 openapi.yaml 与 docs/websocket-events.md"]
```

图：从「想改什么」到该读哪一页的判定路径。

红线判定顺序：先看是否动表结构，再看是否落在核心链路上；通话改动两条都要过一遍。另外补一条横向规则：**只要改动会让 `devices` 行消失，无论入口看起来在 auth、account 还是 admin，都先读 [设备删除级联](workflows/device-deletion-cascade.md)** —— 那条路上有五条以上的入口，而只有一条不变量是它们共有的。

## 按任务分流

### 「我要改消息相关功能」

消息是仓库里最重的域：`MessageService` 一个类同时负责写入校验、回执扇出、WS 广播、离线推送、分页视图、搜索与已读水位线，`MessageController` 把 10 余个端点全部交给它。

- [消息发送与焚毁计时](workflows/message-send-and-burn.md) — `POST /messages` 的完整闸门（成员 / 设备绑定 / 加密三态 / 频道广播 / 提及过滤）、回执扇出、广播体为什么会是马赛克、路由声明顺序陷阱，以及 `type='call'` 这两个例外。
- [焚毁语义](concepts/burn-semantics.md) — 为什么是「点开才焚」、`destroy_at` 怎么算、ttl 的解析优先级。
- [两阶段销毁生命周期](workflows/burn-destruction-lifecycle.md) — 定时器标记 → WS 通知 → 客户端确认 → `DestroyService.purge` 唯一真删入口。改删除逻辑前必须先读这一页：仓库里不允许出现第二条物理删除路径。
- [持久化模型](architecture/persistence-model.md) — 墓碑、回执、确认记录的数据形态与支撑它们的索引。

### 「我要加一个接口」

先读 [请求管线](architecture/request-pipeline.md)：鉴权、限流、`ValidationPipe`、响应封套与异常封套全部注册在 `AppModule` 的全局提供者里，控制器里看不到它们，因此**改这一层等于同时改全部接口的行为**。

三个必须知道的坑：`@Public()` 会跳过账号与设备校验（除登录/刷新/版本/健康检查外别用）；错误响应体的 `code` 恒为 HTTP 状态数字，业务错误码字符串不出现在响应里 —— 客户端只能按状态码分支；静态路由必须声明在参数路由之前，否则会被 `:id` 吞掉（`GET /calls/turn-credentials` 必须写在 `GET /calls/:id` 之前，就是这个规则的现成例子）。

同时按 `AGENTS.md` 要求同步 `openapi.yaml`（接口契约）与 `docs/websocket-events.md`（若牵动事件）。

### 「我要动数据库 / 加表加列」

- [数据库迁移](operations/migrations-and-schema.md) — 命名与时间戳约定、`information_schema` 幂等模板、CLI DataSource 与运行时 DataSource 的分工（**应用进程永远不会自己跑迁移**）、生产执行/回滚/验证命令、`DB_SYNC` 事故的自愈方式。
- [持久化模型](architecture/persistence-model.md) — 实体的字段与关系、每条索引服务哪个查询路径。

要点：运行时 `TypeOrmModule` 里没有 `migrations` 数组，所以「重启服务自动补表」不可能发生；生产跑迁移用的是编译产物 `dist/database/data-source.js`，不是 `src/`；历史上误开 `DB_SYNC` 导致索引与生成列丢失后，靠「删 `typeorm_migrations` 记录再 `migration:run`」自愈。

### 「我要调试 WebSocket 推送」

- [实时事件网关](architecture/realtime-events.md) — 握手鉴权与 `JwtAuthGuard` 同语义但不共享缓存、`user:{id}` 与 `device:{id}` 双房间模型、事件目录、以及**网关只做服务端→客户端单向推送**（没有 `@SubscribeMessage`，所有写操作走 REST）。
- [客户端集成契约](integrations/websocket-clients.md) — 客户端怎么连（`path`、`auth.token`）、要消费哪些事件、马赛克与墓碑该怎么渲染。

最常见的误判：只按 `user:` 房间做客户端，会漏掉私密会话的事件 —— 那些事件被降级为只推 `device:` 房间。V7 的五个 `call:*` 事件全部按 `device:` 房间精准投递（对端那台设备），这是设计而非例外。

### 「我怀疑推送 / 在线状态不对」

- [离线推送 — 极光](integrations/push-jpush.md) — 启用条件、别名脱敏必须与客户端一致、基于 `is_online` 的仅离线投递、内容脱敏、以及「推送失败绝不影响 REST」的非阻塞契约。
- [设备与在线状态](concepts/devices-and-presence.md) — `socket_count` 与心跳双轨维护 `is_online`、定时清扫、删除设备如何吊销 token 与私密会话。

在线状态是推送触发的直接上游：`is_online` 判错 = 该推到的人没推、不该推的人收到推。V7 起它还多了一个消费方 —— 被叫设备选择直接读 `is_online`，离线即 `CALL_PEER_OFFLINE`。改这块时按「心跳 → 清扫任务 → 推送判定 / 通话选设备」的顺序顺着查。

### 「我要改设备删除 / 踢人 / 强制下线」

先读 [设备删除级联 —— 五条入口与共有不变量](workflows/device-deletion-cascade.md)。那一页把八种用户可见动作（本人下线其它设备、退出登录、单点登录踢人、设备数淘汰、管理端强制下线、停用账号、注销账号、僵尸扫描）收成一条跨系统工作流：除最后一种，其余七种最终都落到少数几处 `DELETE FROM devices` 调用点 —— `removeDevice`（本人下线与退出登录共用）、`applySessionPolicy` 的踢人与淘汰两条分支、管理端 `forceOfflineDevice`、账号停用与注销两处同构实现；第八种 `E2eService.closeGoneDeviceChats` **不删设备行**，只关会话，是同一条收敛链上的每小时自动兜底。

那页覆盖的**五条以上删设备路径共享同一条不变量**，也是改这里唯一不能破的规则：**删设备行之前必须先 `closeSecretChatsBoundTo(deviceId, 'device_removed')`**，把该设备绑定的私密会话物理关闭。理由是私密会话按绑定设备过滤可见性 —— 设备行一删，会话在客户端就永远不可见；可只要行还在，同一对用户又再也发不起新的私密会话（409 `E2E_PAIR_EXISTS`）。两者叠起来就是一条谁也看不见、又阻断新会话的僵尸行。`AuthService.closeSecretChatsOf` 的注释把这个结论直接写成了规则：「所有删除设备的地方都必须调用这里」。

```mermaid
flowchart LR
    T1["本人下线 POST /auth/devices/:id/offline"] --> R1["AuthService.removeDevice"]
    T2["退出登录 POST /auth/logout"] --> R2["logout：先以 trigger=logout 关会话，再调 removeDevice"]
    T3["单点登录踢人 / 设备数淘汰"] --> R3["AuthService.applySessionPolicy 两条分支"]
    T4["管理端强制下线 POST /admin/devices/:id/offline"] --> R4["AdminMessageService.forceOfflineDevice"]
    T5["停用账号 / 注销账号"] --> R5["AccountService 逐台关会话后按 user_id 批量删行"]
    R1 --> INV["共有不变量：删行前先 closeSecretChatsBoundTo"]
    R2 --> INV
    R3 --> INV
    R4 --> INV
    R5 --> INV
    T6["device_gone 每小时扫描（不删设备行）"] --> INV
```

图：八种触发方式如何收敛到「先关会话再删行」这一条不变量。

除这条不变量之外的差异只能逐条对照那页的「入口 × 副作用矩阵」，因为各入口**并不等价**：只有 `removeDevice` 会 `endByDevice` 结束该设备参与的通话、也只有它会 `deleteDeviceKeyByDeviceId` 删设备公钥；管理端强制下线是唯一不失效鉴权缓存的一格（`AUTH_CACHE_TTL_MS` 默认 30s 窗口内，被删设备的旧 token 仍能通过守卫）。顺序本身被测试钉住：`test/modules/secret-chat/device-cleanup.spec.ts` 用 `mock.invocationCallOrder` 断言「先关会话再删行」，改这块必须跑串行 Jest（口径见 [测试策略](testing/test-strategy.md)）。

相邻页面：业务语义（谁在什么场景触发、前端看到什么）看 [认证与设备会话生命周期](workflows/auth-and-device-sessions.md) 与 [设备与在线状态](concepts/devices-and-presence.md)；「删行即吊销」的机制在 [请求管线](architecture/request-pipeline.md)（`JwtAuthGuard` 每请求校验 `devices` 行存在）；`device:removed` / `session:conflict` 的房间语义在 [实时事件](architecture/realtime-events.md)；管理端动作的运维口径在 [首次启动与管理端能力](operations/bootstrap-and-admin.md)。

### 「我在做端到端加密 / 私密会话」

- [私密会话与设备绑定](concepts/secret-chat-device-binding.md) — `e2e_mode` / `e2e_state` 状态机、pending 与 active 的可见性、为什么没有 closed 状态，以及私密会话里只有两台绑定设备能呼叫/接听。
- [私密会话生命周期](workflows/secret-chat-e2e.md) — request / accept / close 全时序，以及六种 `trigger`（`user` / `device_removed` / `admin` / `logout` / `device_change` / `device_gone`）的清理通道（物理删除前会先以 `session_closed` 结束其上进行中的通话）。
- [设备公钥服务](clients/keys-service.md) — `(user_id, device_id)` 公钥行、base64 padding 归一的用途、对端公钥查询被绑定在同一私密会话内；这里下发的 identity 公钥同时是客户端派生 `call_key` 的输入。

V7.2 起会话列表还多了一个「我别的设备上还有加密聊天」的唯一出口：`GET /conversations` 的每一项都可能带 `e2e_other_device`（`conversation_id` / `device_id` / `device_name` / `device_type` / `online` / `last_seen_at`，没有则 `null`）。它挂在**「对端用户」维度**上，而不是那条对本设备不可见的 active 会话上 —— active 会话只对 `e2e_device_a` / `e2e_device_b` 可见，压根不会出现在当前设备的列表里，所以角标只能落在「我和该对端」那一行；前端据此提示，并用 `e2e_other_device.conversation_id` 调 `POST /conversations/{id}/e2e-close` 一键收口。绑定与可见性的推导见 [私密会话与设备绑定](concepts/secret-chat-device-binding.md)，列表读模型（固定次数的批量查询、三态可见性过滤，以及同排的 `is_bound_device` / `peer_device_id` / `e2e_expires_at`）见 [会话、群组与频道](architecture/conversations-groups-channels.md)。

### 「我要做语音/视频通话、信令或 TURN」

V7.0 的通话不是一个独立的传输系统，而是「HTTP 进、WS 出、媒体不过服务端」的信令层 —— 它复用现有鉴权、限流、响应封套与事件网关，只是把目标从「会话全体成员」换成「某一台设备」。

- **客户端 → 服务端走 REST**：`POST /calls`（发起）、`POST /calls/:id/accept|reject|ice|hangup`、`GET /calls/:id`、`GET /calls/turn-credentials`。设备 ID 一律取自 JWT，不从 body 取；每条路由有独立的 `@Throttle`（发起 10/min、接听/拒接/挂断 30/min、ICE 200/min、凭据 6/min）。
- **服务端 → 客户端走 WS**：`call:incoming` / `call:accepted` / `call:rejected` / `call:ice` / `call:ended`，全部经 `emitToDevices` 精准投递到目标设备房间。
- **服务端零密钥**：SDP / ICE 是客户端用 `call_key` 加密后的 blob，服务端只存储与转发、不解析；`call_key` 由客户端派生，服务端连 `fp_mac` 都无法伪造或校验。

相关页面：

- [通话信令与通话记录工作流](workflows/call-signaling.md) — 端到端主线：`ringing → active → ended/rejected/missed` 状态机与 409 守卫（`CALL_BUSY` / `CALL_STATE_INVALID` / `CALL_PEER_OFFLINE`）、五道准入闸门（成员 / 仅 1:1 / 私密会话已建立 / 绑定设备 / 双方空闲）、被叫设备选择（含 V7.1 反向呼叫修复）、每分钟 `sweepTimeouts` 兜底、以及跨模块强制拆线（设备下线/退出登录 `endByDevice`、私密会话关闭 `endByConversation`）。
- [通话加密边界](concepts/call-encryption-boundary.md) — `call_key` 的客户端派生、`fp_mac` 只存转不校验、密钥与 TURN 凭据永不落日志/响应/库的安全不变量。**改通话相关代码前先读这一页**：越界即成事故。
- [TURN/STUN 与 coturn](integrations/turn-stun-coturn.md) — ICE 凭据签发（`STUN_URLS` / `TURN_URLS` / `TURN_SECRET` / `TURN_TTL_SECONDS`）、与 coturn `use-auth-secret` 的对齐方式、未配 TURN 时降级为 `200 + turn_enabled=false` 而不是 503，以及「禁止使用第三方公共 STUN」的元数据泄露理由。
- [客户端集成契约](integrations/websocket-clients.md) — 五个事件的 payload 与客户端处理顺序（先校验 `fp_mac` 再 `setRemoteDescription`、乱序 ICE 先缓存、`ended` 释放轨道）。
- [配置与环境变量](operations/configuration.md) — 通话相关变量的默认值与消费位置；`docker-compose.yml` 的 `app` 服务目前没有透传这些变量，生产要在部署侧补。

必须先知道的一条：**通话记录就是一条普通消息**。`CallService.writeRecord` 走的是 `MessageService.sendMessage({ type: 'call', … })`，所以记录继承消息的全部下游 —— 回执扇出、`message:new` 广播（私密会话仍只推绑定设备）、离线推送与分页视图；但它不传 `burn_ttl_seconds`，因此 `destroy_at` 为 `null`、不走焚毁倒计时，只随会话焚毁/解散或私密会话物理删除而消失。改记录文案、回执、广播或焚毁行为时，[消息发送与焚毁计时](workflows/message-send-and-burn.md) 与 [焚毁语义](concepts/burn-semantics.md) 同样适用。

### 「我要管理账号 / 群组 / 会话」

- [会话、群组与频道](architecture/conversations-groups-channels.md) — 单聊去重、群只有 owner/member 两种角色（系统管理员可跨群操作）、频道仅群主可发布、**群主解散（即焚）与管理员强制解散（留痕）两套语义**，以及 V7.2 会话列表读模型（固定次数的批量查询、`is_bound_device` / `peer_device_id` / `e2e_expires_at` / `e2e_other_device`）。
- [首次启动与管理端能力](operations/bootstrap-and-admin.md) — 初始管理员 seed 与强制改密、账号开通/导入/停用/软删除级联、公告与反馈、只读的保留策略展示、审计日志。

### 「我要部署 / 改配置」

- [配置与环境变量](operations/configuration.md) — 按子系统编目的全部变量、默认值、消费位置，以及 `DB_SYNC`、`SWAGGER_ENABLED`、`CORS_ORIGINS`、`AUTH_CACHE_TTL_MS` 这几个危险开关的真实爆炸半径。
- [部署与发布](operations/deployment.md) — Docker 构建、compose 服务、健康检查、卷与日志形态、发布交接清单，以及 coturn 作为外部依赖的部署前提。

配置面只有进程环境变量一个来源：没有配置中心、没有运行期配置表，改配置必须重启进程。同理，通话的 ICE 配置（`STUN_URLS` / `TURN_URLS` / `TURN_SECRET`）改完也要重启才生效 —— `TurnService` 每次签发时直接读 `process.env`，没有缓存层。

### 「我要写测试 / 判断文档是否可信」

- [测试策略](testing/test-strategy.md) — 只有一层 Jest + ts-jest 单元测试，全部不连 MySQL，靠替身 repository 撑分支；覆盖率盲区（登录锁定、refresh、心跳、`JwtAuthGuard` 本身）在哪里；必须 `--runInBand` 串行执行。
- [知识分层与可靠度](testing/knowledge-map.md) — 源码 / 测试 / `AGENTS.md` / `openapi.yaml` / `docs/` 的优先级，以及一批已核实的「文档与源码不一致」实例（含通话文档里的过时默认值）。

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

启动后：REST 基址 `http://<host>:9091/api/v1`，Swagger 在 `/api-docs`（需 `SWAGGER_ENABLED=true`），健康检查 `GET /api/v1/health`。首次启动若库中没有任何 admin，`SeedService` 会按 `INITIAL_ADMIN_PHONE` 创建初始管理员并把密码打印到启动日志（仅一次），该账号 `force_change_pwd=true`，只能访问改密白名单内的路由。

只跑通话相关测试：

```bash
node node_modules/jest/bin/jest.js --ci --runInBand test/modules/call
```

## 读这一页之后

- 想先建立整体心智模型 → [系统概览](architecture/system-overview.md)
- 想直接跑一遍真实链路 → [认证与设备会话](workflows/auth-and-device-sessions.md) 起点，再到 [消息发送与焚毁计时](workflows/message-send-and-burn.md)
- 要改删设备 / 踢人 / 强制下线 → [设备删除级联](workflows/device-deletion-cascade.md)，先记住「先关私密会话再删行」这一条
- 要接通话 → [通话信令与通话记录](workflows/call-signaling.md)，动手前先读 [通话加密边界](concepts/call-encryption-boundary.md)
- 准备动表 → [数据库迁移](operations/migrations-and-schema.md)，不要从实体文件开始
- 不确定某份文档能不能信 → [知识分层与可靠度](testing/knowledge-map.md)
