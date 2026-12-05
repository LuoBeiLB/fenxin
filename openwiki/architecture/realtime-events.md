---
type: architecture
title: 实时事件 — 房间模型、事件目录与设备级推送语义
description: 焚信服务端唯一的 WebSocket 出口：socket.io 握手鉴权、user/device 双房间的选择规则（私密会话与通话为何只走 device 房间）、25 个服务端→客户端事件的目录与目标设备，以及「推送失败只记日志、绝不污染 REST」的隔离不变量。
tags: [websocket, socket.io, realtime, events, presence, webrtc, architecture]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-05T16:47:42.423Z
sources:
  - id: openwiki-source-55228d6185a66e44a273144a
    resource: repo://docs/TOFU_FRONTEND.md
  - id: openwiki-source-61e4a7ebebd58424d9453a8a
    resource: repo://docs/websocket-events.md
  - id: openwiki-source-8f7fe5967c33ec70065500a4
    resource: repo://src/app.module.ts
  - id: openwiki-source-8702013a1a0b1ec8366508d7
    resource: repo://src/common/guards/jwt-auth.guard.ts
  - id: openwiki-source-176fe1b4af39b0ef45634913
    resource: repo://src/database/migrations/1767900000000-AddDevicePresence.ts
  - id: openwiki-source-d596c5ad4748aa6dce1d1cc5
    resource: repo://src/database/migrations/1768200002000-DropUserKeys.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-f0c61a5db4b027b4b39f78b1
    resource: repo://src/modules/announcement/announcement.service.ts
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
  - id: openwiki-source-4afaea5a4d511c8241974098
    resource: repo://src/modules/call/call.module.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-7885c0f92afb58f2ba92d465
    resource: repo://src/modules/call/dto/index.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-bfd70ba958cc4ad8a6a63901
    resource: repo://src/modules/events/events.gateway.ts
  - id: openwiki-source-7ff5d9478b5324c4034755da
    resource: repo://src/modules/events/events.module.ts
  - id: openwiki-source-eceed436240c2c225f21f376
    resource: repo://src/modules/events/events.types.ts
  - id: openwiki-source-bb4012f260543f261bd37552
    resource: repo://src/modules/group/group.service.ts
  - id: openwiki-source-b22936119c2d1b66a59a14b9
    resource: repo://src/modules/keys/keys.service.ts
  - id: openwiki-source-287e86deb9630ba278195d56
    resource: repo://src/modules/message/burn.scheduler.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-62d1e4c91f9ac93591b6e58c
    resource: repo://test/modules/call/call.service.spec.ts
  - id: openwiki-source-126b7e8baa05ea43e33b667a
    resource: repo://test/modules/events/events.gateway.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-05T16:47:42.423Z" }
---

# 实时事件 — 房间模型、事件目录与设备级推送语义

服务端只有**一个** WebSocket 网关：[`EventsGateway`](../../src/modules/events/events.gateway.ts)，基于 `@nestjs/websockets` + socket.io v4。它注册为 `@Global()` 模块 [`EventsModule`](../../src/modules/events/events.module.ts)，因此消息、会话、群组、频道、认证、E2E、公告、App 版本等模块都能直接注入它发送事件，无需各自 `import`。[`CallModule`](../../src/modules/call/call.module.ts) 是同一模式的又一例：它只 `import` 了 `MessageModule`（用于落通话记录消息），网关由全局 `EventsModule` 提供。

网关的设计边界写在类注释里并且代码严格遵循它：**只做「服务端 → 客户端」单向推送**。客户端不提交任何业务事件；所有写操作仍然走 REST（享受校验管道、限流、审计）。这条规则意味着网关里没有 `@SubscribeMessage` 处理器——整个仓库只有 [`@WebSocketGateway`](../../src/modules/events/events.gateway.ts#L28-L46) 一处装饰器，没有任何消息订阅。REST 侧的鉴权与写入路径见 [请求管线](./request-pipeline.md)。

语音/视频通话是这条边界最彻底的例子：发起、接听、拒接、ICE、挂断**全部是 HTTP**（`POST /api/v1/calls…`，设备 ID 一律取自 JWT），WS 只负责把对端的信令推给本端——即「HTTP 进、WS 出」。因此加通话功能后网关的形态没有变化：仍然是零订阅、零入站消息，只是多了一组设备定向的出站事件（见[通话领域（call）](#通话领域call)）。

## 连线参数与 CORS

| 项 | 取值 |
| --- | --- |
| 协议 | socket.io v4 |
| `path` | `/api/v1/socket.io`（与 REST 全局前缀对齐，不与任何 REST 路由冲突） |
| `namespace` | `/` |
| `serveClient` | `false`（不对外提供 socket.io 客户端 bundle） |
| `cors.credentials` | `true` |

CORS 的 `origin` 回调刻意与 `main.ts` 的 REST 白名单同语义：没有 `Origin` 头（原生 App / React Native 握手）直接放行；否则按 `CORS_ORIGINS` 逗号列表匹配，包含 `*` 即通配，未命中则 `callback(null, false)` 拒绝——注意这里是「不抛错但不允许」，而不是全局拒绝。

## 握手鉴权：与 JWT 守卫同语义，但不共享缓存

连接建立时 `handleConnection` 执行三步校验，链路与 REST 的 [`JwtAuthGuard`](../../src/common/guards/jwt-auth.guard.ts) 一致：

1. **取 token**：`extractToken` 先读 handshake `auth.token`，回退到 `Authorization: Bearer <token>` 头；两者都没有直接抛错。
2. **验签**：`TokenService.verifyAccessToken()`（`JWT_SECRET`，默认 TTL 2h）。
3. **查库**：并行查 `AppUser` 与 `Device`；账号必须存在、`status === 'active'` 且未软删除，设备行必须仍属于该用户。

任一步失败 → 记一条 `WS handshake rejected` 警告并 `client.disconnect(true)`。

差异点值得特别注意：

- **网关不走 `AuthCacheService`**，每次握手都是至少两次 SQL。因此停用账号 / 下线设备对 WS 的「吊销」语义是**连接级的**：已经建立的 socket 不会因为设备记录被删而主动断开（除了 `device:removed` 这类业务事件让客户端自行跳登录页），真正的拦截发生在下一次重连握手。
- **网关不检查 `force_change_pwd`**。强制改密拦截是 `JwtAuthGuard` 里的 REST 专属逻辑（白名单路由 + `FORCE_CHANGE_PASSWORD` 错误码），WS 侧没有等价实现。
- 由于 token 默认 2h 过期，前端刷新 token 后必须 `disconnect()` 再用新 token `connect()`；旧 token 握手会持续失败。

握手失败与成功都只影响这条连接：`handleConnection` 内部 try/catch 吞掉异常，不会冒泡到 socket.io 服务器。

## 房间模型：`user:` 与 `device:`

房间名由 [`events.types.ts`](../../src/modules/events/events.types.ts#L374-L381) 里的两个纯函数生成：

```ts
export function userRoom(userId: string): string     { return `user:${userId}`; }
export function deviceRoom(deviceId: string): string { return `device:${deviceId}`; }
```

鉴权通过后 socket **同时加入两个房间**（`user:{userId}` 与 `device:{deviceId}`），并把 `userId` / `deviceId` 挂到 `client.data` 供断开时使用。两个房间对应两种投递语义：

| 方法 | 目标房间 | 语义 |
| --- | --- | --- |
| `emitToUsers(event, userIds, payload)` | `user:{userId}` | 命中该用户**全部在线设备** |
| `emitToDevices(event, deviceIds, payload)` | `device:{deviceId}` | **精确命中指定设备** |

`emitToDevices` 最早是为「必须只推给某一台设备」的场景引入的：`session:conflict`（`single` 模式下的 `kicked_by_new_login`）与设备数超限淘汰的 `device:removed`。这两条如果走用户房间，就会把「你被踢了」推给刚刚登录的那台新设备。此后设备级语义一路扩展：私密会话事件（`e2e_mode = 1`）只能走设备房间，否则该用户的其它未绑定设备会收到「存在一条私密消息」的元数据；通话信令则是**全部** 5 个 `call:*` 事件都走设备房间（含普通会话，理由见下文）。

注意 `emitToDevices` 接收的是 `devices.id`（设备记录主键），不是设备指纹字段 `device_id`——`handleConnection` 加入房间时用的也是 JWT 里的 `payload.deviceId`，即记录主键。

### 房间选择规则（速记）

| 事件场景 | 目标房间 | 依据 |
| --- | --- | --- |
| 私密会话（`e2e_mode = 1`）的会话级事件 | `device:` — `[e2e_device_a, e2e_device_b]` | 未绑定设备不得看到「存在一条私密消息」的元数据 |
| 通话的 5 个 `call:*`（**普通会话也一样**） | `device:` — `calls.caller_device_id` / `callee_device_id` | 状态机与鉴权都是设备粒度，且 `call_key` 只有被选中设备能解 |
| `e2e:accepted` / `e2e:rejected` / `e2e:request_gone` / `e2e:closed` | `device:` | 同上，且 `request_gone` 要逐台清掉 pending |
| `session:conflict`（踢人 / 提醒）、超限淘汰的 `device:removed` | `device:` | 不能让新登录设备收到「你被踢了」 |
| 其余全部（消息、回执、会话刷新、公告、版本、`device:added`、`device:online`/`offline`、自助或管理端下线的 `device:removed`、`e2e:requested`） | `user:` | 需要多端同步，或本来就该让该用户所有设备都知道 |

### 私密会话降级：`emitConversationEvent` 的覆盖边界

业务侧「按会话动态选房间」的统一入口是 `MessageService.emitConversationEvent`（[`message.service.ts`](../../src/modules/message/message.service.ts#L142-L171)）：先查 `conversations.e2e_mode`，`e2e_mode === 1` 且能取到绑定设备时改投 `emitToDevices([e2e_device_a, e2e_device_b], ...)`，否则回落 `emitToUsers(memberIds, ...)`。

关键点是**它只覆盖走这个入口的事件**：

| 事件 | 是否经 `emitConversationEvent` | 私密会话时的实际落点 |
| --- | --- | --- |
| `message:new` | 是 | `device:` 房间 ✓ |
| `conversation:updated`（随发消息、新建会话、群/频道变更） | 是（发消息路径） | `device:` 房间 ✓ |
| `receipt:read` | 是 | `device:` 房间 ✓ |
| `message:edited` / `message:recalled` / `message:consumed` | **否**，直接 `emitToUsers(memberIds, …)` | `user:` 房间（该用户全部在线设备） |
| `message:destroyed` | **否**（`BurnScheduler` 与管理端手动焚毁都直接按会话成员 `emitToUsers`） | `user:` 房间 |

也就是说，私密会话的消息**内容**与主要的会话刷新都不会泄漏给未绑定设备（`message:new` 只进设备房间），但「某条消息被编辑/撤回/消费/标记焚毁」这类元数据目前仍会推到同账号的全部在线设备。改这条路径时必须同时决定：要么让这几个事件也走 `emitConversationEvent`（一致性更好），要么明确接受这层元数据泄漏。相关契约见 [私密会话端到端加密](../workflows/secret-chat-e2e.md) 与 [私密会话设备绑定](../concepts/secret-chat-device-binding.md)。

## socket 生命周期

```mermaid
stateDiagram-v2
    [*] --> Handshake: 客户端 connect 带 auth.token
    Handshake --> Rejected: 验签失败 / 账号非 active / 设备不存在
    Handshake --> Joined: 校验通过
    Rejected --> [*]: disconnect(true)
    Joined --> Joined: 加入 user 房间
    Joined --> Ready: 加入 device 房间
    Ready --> Ready: socket_count +1 且置 is_online
    Ready --> Ready: 广播 device:online
    Ready --> Disconnected: 连接断开
    Disconnected --> Ready: 仍有其它连接 affected = 0
    Disconnected --> Offline: socket_count 归 0 且 is_online = 1
    Offline --> Offline: 广播 device:offline
    Offline --> [*]
```

连接与断开时的数据库副作用是这个网关**唯一**的持久化写入（其余都是纯推送）：

**连接**（`handleConnection` 成功后，`await` 串行执行）：

1. `deviceRepo.increment({ id }, 'socket_count', 1)` — 同一设备多标签页会累加到 >1；
2. 置 `is_online = true`、`online_at = now`、`last_active_at = now`；
3. `emitToUsers(DEVICE_ONLINE, [userId], { device_id, online_at })` — 推给该用户全部在线设备（含刚连上的这一台，客户端按 `device_id` 自行忽略）。

**断开**（`handleDisconnect`，两条 UPDATE 刻意分开执行，避免 MySQL `SET` 子句左到右求值造成的计数歧义）：

1. `socket_count = GREATEST(socket_count - 1, 0)` 并刷新 `last_active_at`；
2. 仅当 `socket_count = 0 AND is_online = 1` 成立时才 `is_online = false, offline_at = now`，并在 `affected > 0` 时广播 `device:offline`。

第二条 UPDATE 是 V6.2 的关键修正：离线推送只发给 `is_online = 0` 的用户，如果等到 `PresenceScheduler` 每分钟、且 `last_active_at` 超过 `ONLINE_TTL_SECONDS`（默认 150s）才判离线，App 切后台断连后最长约 210 秒内业务消息完全不推（表现为「控制台有、业务消息没有」）。`socket_count` 守卫保证多标签页场景下最后一根连接断开才置离线。

两条 UPDATE 都没有 `await`，各自在 `.catch` 里 `logger.warn`；握手未完成的连接（`client.data.deviceId` 空）直接 `return`，不碰数据库。

`PresenceScheduler` 仍作为**兜底**保留：每分钟扫一次 `is_online = 1 AND socket_count <= 0 AND (last_active_at IS NULL OR last_active_at < cutoff)`，最多 500 台，按用户分组后**逐台**补发 `device:offline`（推 `user:` 房间），覆盖「断连事件丢失导致 `socket_count` 残留」的情况。设备在线/离线状态的其它读路径（管理端总览、批量查在线状态）见 [设备与在线状态](../concepts/devices-and-presence.md)。

## 事件目录（按领域分组）

事件名常量 `WS_EVENTS` 共 **25 个键**，payload 接口与 `WsEventPayloadMap` 类型映射都在 [`events.types.ts`](../../src/modules/events/events.types.ts)。

关于「哪个是权威」要分清：

- [`src/modules/events/events.types.ts`](../../src/modules/events/events.types.ts) 是**机器可读真源**：常量、payload 接口、`WsEventPayloadMap` 三者同处一文件，`emitToUsers` / `emitToDevices` 的泛型 `<E extends WsServerEvent>` 用映射表约束第三个参数，所以**新增或改名字段必须三处同步，否则编译期报错**。
- [`docs/websocket-events.md`](../../docs/websocket-events.md) 是**人读文档**，用于给客户端讲 payload 形状，不参与编译；它已经出现局部漂移（例如「房间」一行仍只写 `user:{userId}`、「所有事件 payload 均携带 `conversation_id`」、`key:changed` 由 `uploadIdentityKey` 触发、`device:added`/`device:offline` 的触发描述）。**以代码与 `events.types.ts` 为准**，改契约时顺手修文档。
- 前端镜像在 `fenxin-app/src/services/ws.ts` 的 `WS_EVENTS`，文件头要求两侧同步、勿单独改动一侧。

### 消息领域（message）

| 事件 | 触发点 | 目标 | payload |
| --- | --- | --- | --- |
| `message:new` | `MessageService.sendMessage()` | 会话级（私密→`device:`） | `WsMessagePayload`（完整 `Message` 实体） |
| `message:edited` | `editMessage()`（48 小时内、非焚毁） | `user:` | `WsMessagePayload` |
| `message:recalled` | `recallMessage()` | `user:` | `{ conversation_id, message_id, recalled_at }` |
| `message:consumed` | `consumeMessage()`（音视频焚毁消息播完/放弃） | `user:` | `{ conversation_id, message_id, user_id, consumed_at }` |
| `message:destroyed` | `BurnScheduler.markBatch()` / 管理端 `manualDestroy()` | `user:` | `{ conversation_id, message_ids[], reason, destroyed_at }` |

发消息会**同时**投递 `message:new` 与 `conversation:updated(reason: 'message')`，两者都走 `emitConversationEvent`，所以私密会话会自动降级到设备房间。焚毁消息（`burn_ttl_seconds` 非空）推送前必须经 `maskBurnMessage()` 马赛克化——`content / file_url / file_name / file_size / file_original_url / cipher_*` 全部置 null 并加 `is_blurred: true`，否则客户端可以直接从 WS 推送体里拿到明文，马赛克形同虚设。这条规则是发送路径的一部分，详见 [消息发送与焚毁](../workflows/message-send-and-burn.md)。

`message:destroyed` 只表示「已标记焚毁（两阶段销毁的阶段①）」，此时消息行与附件仍在、只是对用户不可见；物理删除由前端 `destroy-ack` 确认或 `ACK_FALLBACK_DAYS` 超期兜底执行。`BurnScheduler` 按会话分组后再广播，payload 里的 `message_ids` 通常 1~500 条，`reason` 取值 `fallback_expired | all_read | owner_dissolve | admin_dissolve | manual`。

### 回执领域（receipt）

| 事件 | 触发点 | 目标 | payload |
| --- | --- | --- | --- |
| `receipt:read` | `MessageService.markAsRead()` / 按条上报的 `markMessagesRead()` | 会话级（私密→`device:`） | `{ conversation_id, user_id, last_read_message_id, read_at }` |

只有在确实把回执从「未读」翻成「已读」（SQL `affectedRows > 0`）时才广播，避免用户每次打开聊天页都向其它成员发一次噪音事件。`last_read_message_id` 取「本次标记范围内」的最后一条（有上界时不是会话最后一条）。

### 会话领域（conversation）

| 事件 | 触发点 | 目标 | payload |
| --- | --- | --- | --- |
| `conversation:updated` | 新消息、会话创建、群成员变动、群资料变更、群解散、群主转让、频道资料/订阅变化 | 发消息路径为会话级（私密→`device:`）；群/频道/会话创建路径直接 `emitToUsers` | `{ conversation_id, reason, new_owner_id? }` |

这是一个**信号型**事件：payload 不携带会话实体，前端收到后重新拉取 `GET /api/v1/conversations`（建议 500ms 防抖）。`reason` 的完整枚举是 `message | created | members | info | dissolved | owner_changed | updated | subscribed | unsubscribed`，前端对未识别的 reason 按默认刷新即可。`GroupService.removeMember` 会把**被移出的用户**也放进接收列表，让他的会话列表能移除该会话。

### 设备与登录领域（device / session）

| 事件 | 目标房间 | 触发点 |
| --- | --- | --- |
| `device:added` | `user:`（该用户全部在线设备，含新设备自身） | `AuthService.login()` **真正新建**设备记录后，且该账号设备总数 > 1 |
| `device:removed` | `user:`（自助下线 `removeDevice`、`logout`、管理端 `forceOfflineDevice`）；`device:`（`MAX_DEVICES_PER_USER` 逐台淘汰） | 见下 |
| `session:conflict` | `device:` | `applySessionPolicy()`：`notify` 一次推给其它全部设备；`single` 逐台推给被踢设备 |
| `device:online` | `user:` | 网关 `handleConnection` |
| `device:offline` | `user:` | 网关 `handleDisconnect`（socket_count 归 0）与 `PresenceScheduler` 兜底 |

**`device:added` 的边界**：只有走到 `deviceRepo.save(deviceRepo.create(...))`（即 `(user_id, device_id)` 查不到、真的新建设备行）才算；随后用 `deviceRepo.count({ user_id })` 判断是否 > 1，只有「第 2 台及以后」才推。同一 `device_id` 重复登录走复用分支，刷新 UA/名称与在线态，**不推** `device:added`。payload 是 `{ device_id, device_name, device_type, logged_in_at, ip? }`，`ip` 来自登录请求（可能缺失）。

#### `session:conflict` 的两种 reason、目标设备与 payload

`SESSION_POLICY` 三态（非法值按 `notify`）在 `applySessionPolicy(userId, current, ip)` 里生效，调用点在 `login()` 中**设备落库之后、签发 token 之前**——先踢旧设备再发 token，避免「新设备登录失败导致两边都掉线」。计算时先取该账号全部设备（`order: last_active_at DESC`）并过滤掉当前设备，得到 `others`：

| 分支 | 目标设备集合 | 推送方式 | payload |
| --- | --- | --- | --- |
| `allow` | 无 | 不推 | — |
| `notify`（默认） | `others`（该账号除当前设备外的**全部**设备） | **一次** `emitToDevices(SESSION_CONFLICT, others.map(d => d.id), …)` | `{ reason: 'new_device_login', new_device: { id, name, ip, at }, at }` |
| `single` | 每台被踢设备单独一条 | **逐台** `emitToDevices(SESSION_CONFLICT, [d.id], …)`，循环体顺序为 `closeSecretChatsOf(d.id)` → `deviceRepo.delete` → `authCache.invalidate(userId, d.id)` → 推送 | `{ reason: 'kicked_by_new_login', new_device: { id, name, ip, at }, at }` |

要点：

- `notify` **不推给新登录的这台**（`others` 已排除当前设备），所以客户端不需要再按 `device_id` 过滤；`single` 推送时被踢设备的记录已被删，其 JWT 守卫下次请求即 401，客户端收到阻断式弹窗后应直接跳登录页。
- `new_device` 里的 `id` 是**设备记录主键**（`devices.id`），不是 `device_id` 指纹字段；`ip` 可能为 `null`；`at` 与 payload 顶层的 `at` 是同一时间戳。
- 两种分支都写审计：`single` → `session_kicked_by_new_login`（带 `kicked=N`）；`notify` 不写审计。
- `single` 且 `others.length > 0` 时函数在踢完人后 **提前 `return`**，因此不会走到下面的设备上限检查（此时也只剩当前这一台）。

#### 设备上限淘汰

`MAX_DEVICES_PER_USER`（默认 5，`<= 0` 表示不限制）在 `allow` / `notify` 路径上执行：`others.length + 1 > max` 时取 `others.slice(max - 1)`（`others` 已按 `last_active_at DESC`，所以被切出来的是**最久未活跃**的那几台），逐台 `closeSecretChatsOf(d.id)` → `deviceRepo.delete` → `authCache.invalidate(userId, d.id)` → `emitToDevices(DEVICE_REMOVED, [d.id], { device_id: d.id })`，最后写审计 `device_limit_exceeded`（`max=… evicted=…`）。

#### 设备删除类事件与企业清理的耦合

**所有**删除设备记录的路径都会先回收该设备绑定的私密会话（`E2eService.closeSecretChatsBoundTo(deviceId, 'device_removed')` / `'logout'`），因为会话只对绑定设备可见：设备行一删，会话就变成「谁也看不见、又阻断新会话」的僵尸记录。这导致客户端观察到的顺序是：

```mermaid
sequenceDiagram
    participant Caller as 调用方
    participant E2E as E2eService
    participant GW as EventsGateway
    participant Peer as 对端绑定设备
    participant User as 该用户各设备
    Caller->>E2E: closeSecretChatsBoundTo(deviceId, 'device_removed')
    E2E->>GW: emitToDevices e2e:closed 或 e2e:request_gone
    GW-->>Peer: device 房间
    GW-->>User: device 房间（被删设备若仍连着也能收到）
    Caller->>GW: emitToUsers device:removed（或逐台 device 房间）
    GW-->>User: user 房间（或 device 房间）
```

即**先收到私密会话关闭类事件（`e2e:closed`，pending 阶段则是 `e2e:request_gone`），再收到 `device:removed`**（`single` 踢人路径则是先 `e2e:closed`、再 `session:conflict`）。三条路径的细节差异以源码为准：

| 路径 | 顺序 |
| --- | --- |
| `AuthService.removeDevice()`（自助下线 / `logout` 走它） | 先 `Device.delete` → `CallService.endByDevice()`（对方收 `call:ended(peer_offline)`）→ `closeSecretChatsBoundTo`（推 `e2e:closed` / `e2e:request_gone`）+ `deleteDeviceKeyByDeviceId` → `authCache.invalidate` → `emitToUsers(DEVICE_REMOVED, [userId])` |
| `AdminMessageService.forceOfflineDevice()` | 先 `closeSecretChatsBoundTo`（注释明说「删设备前先回收」）→ `Device.delete` → `emitToUsers(DEVICE_REMOVED, [device.user_id])` → 审计 |
| `applySessionPolicy()` 的 `single` 与超限淘汰 | 逐台 `closeSecretChatsOf` → `Device.delete` → `invalidate` → `emitToDevices`（`session:conflict` / `device:removed`） |

两个运维含义：

- 自助/管理端下线用 `user:` 房间发 `device:removed`，**包括被删设备自己**——它的 socket 仍在上一次握手建立的 `user:` 房间里，因此能立即跳登录页；而踢人/淘汰必须用 `device:` 房间，否则新登录设备会收到「你被踢了」。
- 管理端强制下线**不会**调用 `CallService.endByDevice()`（只有 `removeDevice` 会），它参与的进行中通话要等 `sweepTimeouts()` 的 `CALL_MAX_HOURS` 兜底，见 [通话信令](../workflows/call-signaling.md)。

### 密钥领域（key）

`key:changed`（payload 仅 `{ user_id, updated_at }`）是 TOFU 支撑事件：某用户轮换 identity 公钥后，通知其共同会话用户重新比对本地钉住的公钥。payload **故意不带公钥本体**，保证所有公钥都走「客户端自己拉取 + 比对」这一条路径。

> **当前实现状态**：`WS_EVENTS.KEY_CHANGED` 在 `src/` 内**没有任何发射点**（全仓库只有 `events.types.ts` 的常量定义）。它原先由用户级 `keys.service.uploadIdentityKey()` 触发，而设备配对私密会话把密钥模型改成 `(user_id, device_id)` 粒度的 `device_keys`（`user_keys` 表已在迁移 `DropUserKeys` 中删除），`uploadDeviceKey()` 的轮换分支只记日志、不发事件。因此常量、payload 类型与 `WsEventPayloadMap` 条目仍在，但事件实际不再产生——改动密钥模块时不要误以为它还在工作。E2E 侧的现行契约见 [私密会话端到端加密](../workflows/secret-chat-e2e.md)。

### App 更新与公告领域（app / announcement）

| 事件 | 目标 | 触发点 |
| --- | --- | --- |
| `app:update` | `user:`（全部 `status = 'active'` 且未软删的账号） | `AppVersionService.broadcastUpdate()`：发布新版本、恢复发布、已发布版本切强更；仅改 `notes` 不广播 |
| `announcement:new` | `user:`（`resolveTargetUserIds()` 解析出的目标用户集合，按 `all` / `department`） | `AnnouncementService.createAnnouncement()`，仅 `priority = 'urgent'` 时推送 |

`app:update` 的 payload 带 `platform`、整数 `version_code`、`version_name`、相对路径 `apk_url`、`file_size`、`force`、`notes`、`published_at`。客户端必须按 `platform` 过滤并用整型 `version_code` 比较（`"5.10" < "5.9"` 的字符串比较是错的）。这两个事件与单个会话无关，因此**不带 `conversation_id`**。

### 私密会话领域（e2e）

5 个 `e2e:*` 事件里，**4 个只走 `device:` 房间**；唯一例外是 `e2e:requested`——它推给目标用户的 `user:` 房间（该用户全部设备，任何一台都可以接受，谁接受谁成为绑定设备）。

| 事件 | 目标设备 | 触发点 |
| --- | --- | --- |
| `e2e:requested` | `user:` 房间：目标用户的全部设备 | `requestSecretChat()` |
| `e2e:accepted` | `device:` 房间：`[e2e_device_a, e2e_device_b]`（含接受方当前设备） | `acceptSecretChat()` 绑定当前设备后 |
| `e2e:rejected` | `device:` 房间：发起方设备 `e2e_device_a` | `rejectSecretChat()`（直接物理删除，不留 rejected 状态） |
| `e2e:request_gone` | `device:` 房间：接受/拒绝方**其它**设备（`otherDeviceIds(userId, deviceId)`） | 已接受 / 已拒绝 / 已过期 / 已撤回，让其它设备把 pending 从列表移除 |
| `e2e:closed` | `device:` 房间：两台绑定设备 | `closeSecretChat()`，服务端已物理删除 |

`e2e:closed` 的 `trigger` 枚举是 `user | device_removed | admin | logout | device_change | device_gone`（后三者为解开「换设备后死锁」而加）。`closeSecretChat` 会按 `wasPending` 分流：pending 撤回发 `request_gone`（`trigger === 'admin'` 时用 `reason: 'expired'`，否则 `'cancelled'`；pending 过期清理任务正是以 `admin` 触发），active 关闭发 `closed`。权限上 `user` / `logout` / `device_change` 允许同用户任意设备操作，`device_removed` / `device_gone` 允许参与者或绑定设备，`admin` 不限。细节见 [私密会话端到端加密](../workflows/secret-chat-e2e.md) 与 [私密会话设备绑定](../concepts/secret-chat-device-binding.md)。

### 通话领域（call）

5 个 `call:*` 事件常量在 [`WS_EVENTS`](../../src/modules/events/events.types.ts#L52-L62) 末尾，payload 接口在 [`WsCallIncomingPayload` 起的 V7.0 段落](../../src/modules/events/events.types.ts#L289-L343)，映射表条目同批加入 `WsEventPayloadMap`。payload 里的 `payload` 字段是客户端用 `call_key` 加密后的 SDP / ICE blob，**服务端只落库与透传、从不解析**；`fp_mac` 是发送方对自身 DTLS 指纹的 HMAC，由**对端**校验（服务端没有私钥，伪造不出来）。

#### HTTP 进、WS 出

| REST 入口 | 服务端行为 | 下发的 WS 事件 |
| --- | --- | --- |
| `POST /api/v1/calls` | 校验会话/成员/私密会话绑定设备，选出**被叫的那一台设备**，落 `ringing` | `call:incoming` → 被叫设备 |
| `POST /:id/accept` | 只有被叫那一台设备可调（`assertCalleeDevice`），`ringing → active` | `call:accepted` → 主叫设备 |
| `POST /:id/reject` | `ringing → rejected`（`decline` / `busy`） | `call:rejected` → 主叫设备 |
| `POST /:id/ice` | 状态必须仍为 `ringing` / `active` | `call:ice` → 对端设备 |
| `POST /:id/hangup` | 振铃中挂断记 `missed`，已接通记 `ended` | `call:ended` → 双方设备 |

客户端**从不**通过 WS 发送信令：SDP/ICE 一律 `POST` 上来（还带各自的 `Throttle` 限流），再由网关下发给对端。这正是「网关没有 `@SubscribeMessage` 处理器」这条不变量在通话功能上的延续——加通话没有把网关变成双向通道。

#### 事件与目标设备

| 事件 | payload 类型 | 目标设备（`emitToDevices`） | 发射点 |
| --- | --- | --- | --- |
| `call:incoming` | `WsCallIncomingPayload` | `[callee_device_id]`（被叫那一台） | `create()`，服务端选定被叫设备之后 |
| `call:accepted` | `WsCallAcceptedPayload` | `[caller_device_id]`（主叫那一台） | `accept()` |
| `call:rejected` | `WsCallRejectedPayload` | `[caller_device_id]` | `reject()` 与 `markRejected()`（含 sweep 超时的 `expireRinging()`） |
| `call:ice` | `WsCallIcePayload` | 对端那一台（主叫↔被叫互推） | `ice()` |
| `call:ended` | `WsCallEndedPayload` | `[caller_device_id, callee_device_id]`（双方） | `finish()`：`hangup()` / `endByDevice()` / `endByConversation()` / sweep 超时 |

payload 形状（客户端契约，字段名即 type 中的字段）：

```ts
// call:incoming
{ call_id, conversation_id, kind: 'audio' | 'video',
  from_user: { id, display_name }, eph_pub, fp_mac, payload, created_at }
// call:accepted
{ call_id, eph_pub, fp_mac, payload, at }
// call:rejected
{ call_id, reason: 'decline' | 'busy' | 'timeout', at }
// call:ice
{ call_id, from_device_id, payload, at }
// call:ended
{ call_id, reason: 'hangup' | 'reject' | 'timeout' | 'peer_offline' | 'session_closed',
  duration_seconds: number | null, at }
```

几条容易踩的契约细节：

- **只有 `call:incoming` 带 `conversation_id`**。其余 4 个事件只带 `call_id`，客户端必须按 `call_id` 路由到本地通话状态（与 `message:*` / `conversation:*` 事件「payload 必带 `conversation_id`、按会话派发」的惯例相反）。
- `duration_seconds` 仅在 `accepted_at` 存在时有值（`Math.round(now - accepted_at)`），未接通为 `null`。
- **事件名不等于状态名**：振铃阶段主叫挂断（取消）落 `missed` 状态但发的是 `call:ended(reason: 'hangup')`；振铃超时落 `missed` 但发的是 `call:rejected(reason: 'timeout')`；对端设备下线发 `call:ended(reason: 'peer_offline')`，私密会话被关闭发 `call:ended(reason: 'session_closed')`。
- payload 体积受 DTO 约束：信令 `payload` 上限 64KB（`CALL_PAYLOAD_MAX_BYTES`，按 base64 字符数换算）、单次 ICE 上限 8KB，所以 WS 推送体不会超过这两个上界。
- `WsCallIncomingPayload` 的类型注释写着「绑定设备（私密会话）或全部在线设备（普通会话）」，但 `create()` 实际只投 `[calleeDevice.id]` **一台**；以代码为准（[`docs/websocket-events.md`](../../docs/websocket-events.md) 的「只推被叫设备」也是同一口径），不要照注释实现多端振铃。

#### 为什么通话事件即使「普通会话」也不走 `emitToUsers`

这是本页最值得记住的一条差异：**`call:*` 的 5 个事件全部经 `emitToDevices`，收件人是 `calls` 行上的 `caller_device_id` / `callee_device_id`，普通会话与私密会话一视同仁**；`emitConversationEvent` 那种「默认 user 房间、必要时降级设备房间」的入口不适用于通话（通话事件也确实不带 `conversation_id` 供会话级派发）。原因是通话本身就是**设备对设备**的：

1. **状态机与鉴权都是设备粒度**：`calls` 行直接存 `caller_device_id` / `callee_device_id`，`accept`/`reject` 要求「只能由被叫的那台设备」操作（`assertCalleeDevice`），`hangup`/`ice` 在两台设备之间转发，私密会话还要求设备属于 `e2e_device_a`/`e2e_device_b`。
2. **被叫设备在建单时就已经选定**：`pickCalleeDevice` 在私密会话里取「不是主叫那一台的另一台绑定设备」，普通会话里取显式 `to_device_id` 或对端最近活跃的**在线**设备（`is_online = 1`）。既然只打算叫一台，推给用户房间就等于把这个选择作废。
3. **推给用户房间会多端同时振铃且大多解不开**：多设备账号下 `user:` 房间命中全部在线设备，点开接听的那台之外，其它设备会停在来电界面；而且 `call_key` 由设备身份密钥 + 临时密钥派生，只有被选中的那台设备能解开 SDP/ICE，其它设备收到的是无法处理的 blob。
4. **私密会话不泄露元数据**：`user:` 房间会让未绑定设备看到「存在一通加密通话」，与会话事件的处理口径一致。

运维上要记住的副作用：`device:` 房间只有该设备**当前有活 socket** 时才有人，`emitToDevices` 没有队列、没有重试、也没有推送（`PushService`）兜底。所以 `create()` 直接用 `CALL_PEER_OFFLINE` 拒绝不在线的被叫设备（而不是建单后等它上线）；主叫侧如果在 `call:accepted` / `call:ended` 前后掉线，就真的收不到那条事件，只能靠 `GET /api/v1/calls/:id`（「重连 / 多标签对齐用」）重新对齐状态。

#### 与通话生命周期相连的其它触发点

- `AuthService.removeDevice()` 在删除设备行后调用 `CallService.endByDevice(deviceId)`：该设备参与的进行中通话立刻结束，并向对方推 `call:ended(reason: 'peer_offline')`。`logout()` 也走 `removeDevice()`。
- `E2eService.hardDelete()` 开头调用 `CallService.endByConversation(conversationId, 'session_closed')`：私密会话（含 pending 请求）被物理删除时，其上的通话以 `call:ended(reason: 'session_closed')` 收场。
- `CallService.sweepTimeouts()` 每分钟跑一次（单进程用 `sweeping` 标志防重入）：`ringing` 超过 `CALL_RING_TIMEOUT_SECONDS`（默认 45s）→ `call:rejected(timeout)`；`active` 超过 `CALL_MAX_HOURS`（默认 4h）→ `call:ended(timeout)`，兜底防僵尸通话。
- `finish()` / `markRejected()` 结束后会调 `writeRecord()`，通过 `MessageService.sendMessage({ type: 'call', content: '语音通话 · 1:05' / '语音通话 · 未接听' / '视频通话 · 已拒接' })` 落一条**摘要**消息（不含任何通话内容）。于是通话还会顺带触发 `message:new` 与 `conversation:updated(reason: 'message')`——这两个走的是会话级的 `emitConversationEvent`（普通会话 → `user:` 房间，私密会话 → 设备房间）。记录写失败只 `warn`，不影响信令。

```mermaid
sequenceDiagram
    participant A as 主叫设备
    participant REST as CallController
    participant SVC as CallService
    participant GW as EventsGateway
    participant B as 被叫设备
    A->>REST: POST /api/v1/calls
    REST->>SVC: create
    SVC->>GW: emitToDevices call:incoming 到 callee_device_id
    GW-->>B: device 房间推送
    B->>REST: POST /api/v1/calls/:id/accept
    REST->>SVC: accept
    SVC->>GW: emitToDevices call:accepted 到 caller_device_id
    GW-->>A: device 房间推送
    A->>REST: POST /api/v1/calls/:id/ice
    REST->>SVC: ice
    SVC->>GW: emitToDevices call:ice 到对端设备
    GW-->>B: 转发加密候选
    A->>REST: POST /api/v1/calls/:id/hangup
    REST->>SVC: hangup
    SVC->>GW: emitToDevices call:ended 到双方设备
    GW-->>A: 通话结束
    GW-->>B: 通话结束
```

通话信令是 HTTP 进、WS 出：客户端 → 服务端只走 REST，服务端 → 客户端只经 `device:` 房间下发 5 个 `call:*` 事件。

## 不变量：推送失败只记日志，绝不污染 REST

`emitToUsers` 与 `emitToDevices` 的核心契约写在各自的 try/catch 里，并被业务侧多处注释反复强调：

```ts
try {
  if (!userIds || userIds.length === 0 || !this.server) return;
  this.server.to(userIds.map(userRoom)).emit(event, payload);
} catch (err: any) {
  this.logger.error(`emit ${event} failed: ${err?.message}`);
}
```

由此得到几条可依赖的性质：

- **返回类型是 `void`**，不是 Promise——调用方无法 `await` 也无法捕获推送失败，业务事务不会因为广播失败而回滚。全仓库的发射点因此都是**裸调用**（`this.events.emitToUsers(...)`），既没有 `await` 也没有 `.catch`，靠网关内部的 try/catch 兜底。
- **空目标与未初始化 server 都是静默 no-op**（`!this.server` 判断），所以单测里没有装配 socket.io 服务器也不会炸。通话的 `call:*` 事件同样落在这条规则里：目标设备恰巧离线只是「没人收到」，不会让 `POST /api/v1/calls/:id/...` 变成 5xx。
- **`server.to(rooms)` 是多房间广播**，传入 N 个用户即命中 N 个用户房间的并集，不会给同一个人重复投递（`device:` 房间同理，N 台设备一次投递）。
- 唯一的「异步发射」是 `MessageService.emitConversationEvent()`：它需要先查 `conversations.e2e_mode` 才能选房间，所以是 `async`，调用方统一写成 `void this.emitConversationEvent(...)`（fire and forget）——它内部再调用同步的 `emitToUsers` / `emitToDevices`。注意这些调用点**没有挂 `.catch`**：查询失败不会冒泡进 REST，但会以未处理的 Promise rejection 形式出现，需要排查日志时留意。
- 其它与推送耦合的清理动作同样「失败只告警」：`AuthService.closeSecretChatsOf()`（`logger.warn`）、`removeDevice()` 里的 `endByDevice` / 私密会话清理（`console.warn`）、`AdminMessageService.forceOfflineDevice()` 的私密会话清理（`logger.warn`）、`CallService.writeRecord()`（写记录失败不影响信令）。

改动这条规则的风险最高：如果哪天把 `emit` 改成传入校验失败会抛错的实现，或把 `void` 当成 `await` 的 Promise 来处理，REST 主链路的可用性就会与实时层耦合。

## 运行与配置

| 环境变量 | 作用 | 默认 |
| --- | --- | --- |
| `CORS_ORIGINS` | 浏览器跨域白名单（逗号分隔，`*` 通配；空值 = 拒绝所有带 Origin 的浏览器） | 空 |
| `JWT_SECRET` / `ACCESS_TOKEN_TTL` | 握手验签与 token 有效期（秒） | 内置占位密钥 / `7200` |
| `SESSION_POLICY` | `allow` / `notify` / `single`，非法值按 `notify` | `notify` |
| `MAX_DEVICES_PER_USER` | 单账号设备上限，超限按 `last_active_at` 淘汰最久未用；`<= 0` 不限制 | `5` |
| `ONLINE_TTL_SECONDS` | 心跳兜底离线阈值（秒），网关与 `PresenceScheduler`、`AuthService.heartbeat` 三方共用 | `150` |

通话侧还有两个只影响 `call:*` 事件时机的开关（网关本身不读它们）：`CALL_RING_TIMEOUT_SECONDS`（默认 45）决定多久后补发 `call:rejected(timeout)`，`CALL_MAX_HOURS`（默认 4）决定何时补发 `call:ended(timeout)`。

部署注意：socket.io 的粘性会话问题不在本仓库解决——`socket_count` 是**数据库计数**，多实例部署时每个实例的 `handleConnection`/`handleDisconnect` 都会加减同一行，因此计数仍准确，但 `server.to()` 只覆盖当前实例上的连接。多实例需要 socket.io Redis adapter 才能跨实例投递（`docs/ONLINE_PRESENCE.md` 已把「Redis 共享态」列为后续项）。这对 `call:*` 尤其致命：主叫与被叫若落在不同实例，`call:incoming` 根本到不了对端——通话上线前必须先解决跨实例投递。

## 测试覆盖

[`test/modules/events/events.gateway.spec.ts`](../../test/modules/events/events.gateway.spec.ts) 只覆盖 `handleDisconnect` 的离线收敛语义，用手写的 query-builder stub 捕获两次 UPDATE：

1. `socket_count` 归 0（`affected: 1`）→ 第一条 UPDATE 的 `set.socket_count()` 含 `GREATEST`，第二条带 `socket_count = 0` 与 `is_online = 1` 双重守卫，并广播 `device:offline` 且 payload 含 `device_id`；
2. 多标签页未全断（`affected: 0`）→ **不广播**；
3. 未完成握手（无 `deviceId`）→ **完全不碰数据库**。

`handleConnection` 的握手分支（验签失败、账号停用、设备不存在）与 `emitToUsers` / `emitToDevices` 的 try/catch 目前没有专门测试；相邻的 `message:destroyed` 广播契约由 [`burn.scheduler.spec.ts`](../../src/modules/message/burn.scheduler.spec.ts) 断言（按会话分组、空批次不广播、只标记不物理删除）。

设备与登录领域的投递矩阵（`session:conflict` 的两种 reason、超限淘汰的 `device:removed`、`device:added` 只在新建时推）没有端到端测试，改动 `applySessionPolicy` 时建议补：最直接的断言是「`notify` 只有一次 `emitToDevices` 且 target 不含当前设备」与「`single` 对被踢设备逐台推送」。

通话事件的**设备定向**由 [`test/modules/call/call.service.spec.ts`](../../test/modules/call/call.service.spec.ts) 用替身 `EventsGateway`（只实现 `emitToDevices`，把 `{ event, targets, payload }` 收进数组）断言，等价于把本页的投递矩阵钉进测试：

- `call:incoming` 的 `targets` 恰为 `[callee_device_id]`，私密会话里 device_a 方呼叫 → `[DEV_B]`、device_b 方反向呼叫 → `[DEV_A]`（V7.1 修复的正是反向呼叫被误判 `CALL_PEER_OFFLINE`）；payload 的 `payload`（加密 SDP）原样透传，服务端不解密；
- `call:accepted` → `[caller_device_id]`；`call:rejected` 覆盖 `decline` / `busy` / `timeout`（超时那条经 `expireRinging()`）；
- `call:ended` → `[caller_device_id, callee_device_id]` 双方，`reason` 覆盖 `peer_offline`（`endByDevice`）与 `session_closed`（`endByConversation`），`duration_seconds` 由 `accepted_at` 推出；
- 同时断言「通话记录消息」：`type: 'call'` 且文案为 `语音通话 · 1:05` / `语音通话 · 未接听` / `视频通话 · 已拒接`，已结束再挂断则幂等、不重复写记录。

事件名与 payload 类型之间的编译期约束没有单测，靠 `WsEventPayloadMap` 的类型检查守——这也是新增事件时最容易漏的一环。

## 延伸阅读

- 客户端如何接、如何断、如何重连（含 `call:*` 的客户端处理建议）： [WebSocket 客户端集成](../integrations/websocket-clients.md)
- 通话信令的状态机、被叫设备选择与加密边界： [通话信令](../workflows/call-signaling.md)、[通话加密边界](../concepts/call-encryption-boundary.md)
- 私密会话的设备绑定与事件语义： [私密会话端到端加密](../workflows/secret-chat-e2e.md)、[私密会话设备绑定](../concepts/secret-chat-device-binding.md)
- 登录、设备与 `SESSION_POLICY` 的完整流程： [认证与设备会话](../workflows/auth-and-device-sessions.md)
- 日志与事件之外的 REST 鉴权细节： [请求管线](./request-pipeline.md)
- 设备在线状态的数据模型与读接口： [设备与在线状态](../concepts/devices-and-presence.md)
