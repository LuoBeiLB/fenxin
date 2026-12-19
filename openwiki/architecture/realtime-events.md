---
type: architecture
title: 实时事件网关 — socket.io 房间模型与事件契约
description: 焚信服务端唯一的 WebSocket 出口：握手鉴权复用 JWT 语义、user/device 双房间模型、按领域分组的服务端→客户端事件目录（含 5 个 call:* 通话信令事件及其设备定向规则），以及「推送失败绝不影响 REST」的隔离规则。
tags: [websocket, socket.io, realtime, events, presence, webrtc, architecture]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-19T13:49:47.487Z
sources:
  - id: openwiki-source-55228d6185a66e44a273144a
    resource: repo://docs/TOFU_FRONTEND.md
  - id: openwiki-source-8f7fe5967c33ec70065500a4
    resource: repo://src/app.module.ts
  - id: openwiki-source-8702013a1a0b1ec8366508d7
    resource: repo://src/common/guards/jwt-auth.guard.ts
  - id: openwiki-source-176fe1b4af39b0ef45634913
    resource: repo://src/database/migrations/1767900000000-AddDevicePresence.ts
  - id: openwiki-source-d596c5ad4748aa6dce1d1cc5
    resource: repo://src/database/migrations/1768200002000-DropUserKeys.ts
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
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
  - id: openwiki-source-6f406b7369f6be0a972a45ea
    resource: repo://test/modules/auth/session-policy.spec.ts
  - id: openwiki-source-62d1e4c91f9ac93591b6e58c
    resource: repo://test/modules/call/call.service.spec.ts
  - id: openwiki-source-126b7e8baa05ea43e33b667a
    resource: repo://test/modules/events/events.gateway.spec.ts
  - id: openwiki-source-edf6bb1282a7491be8dce4cc
    resource: repo://test/modules/secret-chat/device-cleanup.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-19T13:49:47.487Z" }
---

# 实时事件网关 — socket.io 房间模型与事件契约

服务端只有**一个** WebSocket 网关：[`EventsGateway`](../../src/modules/events/events.gateway.ts)，基于 `@nestjs/websockets` + socket.io v4。它注册为 `@Global()` 模块 [`EventsModule`](../../src/modules/events/events.module.ts)，因此消息、会话、群组、频道、认证、E2E、公告、App 版本等模块都能直接注入它发送事件，无需各自 `import`。V7.0 新增的 [`CallModule`](../../src/modules/call/call.module.ts) 是同一模式的又一例：它只 `import` 了 `MessageModule`（用于落通话记录消息），网关由全局 `EventsModule` 提供。

网关的设计边界写在类注释里并且代码严格遵循它：**只做「服务端 → 客户端」单向推送**。客户端不提交任何业务事件；所有写操作仍然走 REST（享受校验管道、限流、审计）。这条规则意味着网关里没有 `@SubscribeMessage` 处理器——整个仓库只有 [`@WebSocketGateway`](../../src/modules/events/events.gateway.ts#L28-L52) 一处装饰器，没有任何消息订阅。REST 侧的鉴权与写入路径见 [请求管线](./request-pipeline.md)。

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
export function userRoom(userId: string): string   { return `user:${userId}`; }
export function deviceRoom(deviceId: string): string { return `device:${deviceId}`; }
```

鉴权通过后 socket **同时加入两个房间**（`user:{userId}` 与 `device:{deviceId}`），并把 `userId` / `deviceId` 挂到 `client.data` 供断开时使用。两个房间对应两种投递语义：

| 方法 | 目标房间 | 语义 | 典型用途 |
| --- | --- | --- | --- |
| `emitToUsers(event, userIds, payload)` | `user:{userId}` | 命中该用户**全部在线设备** | 消息、回执、会话刷新、公告、版本发布、`e2e:requested` |
| `emitToDevices(event, deviceIds, payload)` | `device:{deviceId}` | **精确命中单台设备** | 登录冲突踢人 / 提醒、设备数超限淘汰、私密会话全部事件、**全部 5 个 `call:*` 通话事件** |

`emitToDevices` 最早是为「必须只推给某一台设备」的场景引入的：`session:conflict`（`single` 模式下的 `kicked_by_new_login`）与 `device:removed`（`MAX_DEVICES_PER_USER` 淘汰）如果走用户房间，就会把「你被踢了」推给刚刚登录的那台新设备。此后设备级语义一路扩展：私密会话（`e2e_mode = 1`）的全部事件只能走设备房间，否则该用户的其它未绑定设备会收到「存在一条私密消息」的元数据；V7.0 的通话信令则是**全部**事件都走设备房间（含普通会话，理由见下文）。

注意 `emitToDevices` 接收的是 `devices.id`（设备记录主键），不是设备指纹字段 `device_id`——`handleConnection` 加入房间时用的也是 JWT 里的 `payload.deviceId`，即记录主键。

业务侧还可以**按会话动态选择房间**：`MessageService.emitConversationEvent` 先查 `conversations.e2e_mode`，私密会话改投 `emitToDevices([e2e_device_a, e2e_device_b], ...)`，普通会话走 `emitToUsers(memberIds, ...)`。这是「一条业务事件默认推给用户、必要时降级到设备」的统一入口——但它是**消息/会话类**事件的入口，通话信令不走这条路（见下）。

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
3. `emitToUsers(DEVICE_ONLINE, [userId], { device_id, online_at })` — 通知同账号的其它设备。

**断开**（`handleDisconnect`，两条 UPDATE 刻意分开执行，避免 MySQL `SET` 子句左到右求值造成的计数歧义）：

1. `socket_count = GREATEST(socket_count - 1, 0)` 并刷新 `last_active_at`；
2. 仅当 `socket_count = 0 AND is_online = 1` 成立时才 `is_online = false, offline_at = now`，并在 `affected > 0` 时广播 `device:offline`。

第二条 UPDATE 是 V6.2 的关键修正：离线推送只发给 `is_online = 0` 的用户，如果等到 `PresenceScheduler` 每分钟、且 `last_active_at` 超过 `ONLINE_TTL_SECONDS`（默认 150s）才判离线，App 切后台断连后最长约 210 秒内业务消息完全不推（表现为「控制台有、业务消息没有」）。`socket_count` 守卫保证多标签页场景下最后一根连接断开才置离线。

两条 UPDATE 都没有 `await`，各自在 `.catch` 里 `logger.warn`；握手未完成的连接（`client.data.deviceId` 空）直接 `return`，不碰数据库。

`PresenceScheduler` 仍作为**兜底**保留：每分钟扫一次 `is_online = 1 AND socket_count <= 0 AND (last_active_at IS NULL OR last_active_at < cutoff)`，最多 500 台，按用户分组后逐台补发 `device:offline`，覆盖「断连事件丢失导致 `socket_count` 残留」的情况。设备在线/离线状态的其它读路径（管理端总览、批量查在线状态）见 [设备与在线状态](../concepts/devices-and-presence.md)。

## 事件目录（按领域分组）

事件名常量 `WS_EVENTS`（25 个键）、payload 接口与 `WsEventPayloadMap` 类型映射都在 [`events.types.ts`](../../src/modules/events/events.types.ts)；文件头明确要求与前端 `fenxin-app/src/services/ws.ts` 的 `WS_EVENTS` 保持同步，**勿单独改动一侧**。

`emitToUsers` / `emitToDevices` 都是泛型 `<E extends WsServerEvent>`，第三个参数的类型由 `WsEventPayloadMap[E]` 推出，所以加事件必须同时补常量、payload 接口和映射表，否则编译期即报错。

### 消息领域（message）

| 事件 | 触发点 | payload |
| --- | --- | --- |
| `message:new` | `MessageService.sendMessage()` | `WsMessagePayload`（完整 `Message` 实体） |
| `message:edited` | `editMessage()`（48 小时内、非焚毁） | `WsMessagePayload` |
| `message:recalled` | `recallMessage()` | `{ conversation_id, message_id, recalled_at }` |
| `message:consumed` | `consumeMessage()`（音视频焚毁消息播完/放弃） | `{ conversation_id, message_id, user_id, consumed_at }` |
| `message:destroyed` | `BurnScheduler.markBatch()` / 管理端 `manualDestroy()` | `{ conversation_id, message_ids[], reason, destroyed_at }` |

发消息会**同时**投递 `message:new` 与 `conversation:updated(reason: 'message')`，两者都走 `emitConversationEvent`，所以私密会话会自动降级到设备房间。焚毁消息（`burn_ttl_seconds` 非空）推送前必须经 `maskBurnMessage()` 马赛克化——`content / file_url / file_name / file_size / file_original_url / cipher_*` 全部置 null 并加 `is_blurred: true`，否则客户端可以直接从 WS 推送体里拿到明文，马赛克形同虚设。这条规则是发送路径的一部分，详见 [消息发送与焚毁](../workflows/message-send-and-burn.md)。

`message:destroyed` 只表示「已标记焚毁（两阶段销毁的阶段①）」，此时消息行与附件仍在、只是对用户不可见；物理删除由前端 `destroy-ack` 确认或 `ACK_FALLBACK_DAYS` 超期兜底执行。`BurnScheduler` 按会话分组后再广播，payload 里的 `message_ids` 通常 1~500 条，`reason` 取值 `fallback_expired | all_read | owner_dissolve | admin_dissolve | manual`。

### 回执领域（receipt）

| 事件 | 触发点 | payload |
| --- | --- | --- |
| `receipt:read` | `MessageService.markAsRead()` / 按条上报的 `markMessagesRead()` | `{ conversation_id, user_id, last_read_message_id, read_at }` |

只有在确实把回执从「未读」翻成「已读」（SQL `affectedRows > 0`）时才广播，避免用户每次打开聊天页都向其它成员发一次噪音事件。`last_read_message_id` 取「本次标记范围内」的最后一条（有上界时不是会话最后一条）。

### 会话领域（conversation）

| 事件 | 触发点 | payload |
| --- | --- | --- |
| `conversation:updated` | 新消息、会话创建、群成员变动、群资料变更、群解散、群主转让、频道资料/订阅变化 | `{ conversation_id, reason, new_owner_id? }` |

这是一个**信号型**事件：payload 不携带会话实体，前端收到后重新拉取 `GET /api/v1/conversations`（建议 500ms 防抖）。`reason` 的完整枚举是 `message | created | members | info | dissolved | owner_changed | updated | subscribed | unsubscribed`，前端对未识别的 reason 按默认刷新即可。`removeMember` 会把**被移出的用户**也放进接收列表，让他的会话列表能移除该会话。

### 设备与登录领域（device / session）

| 事件 | 目标 | 触发点（按发射顺序） |
| --- | --- | --- |
| `device:added` | `user:` | `AuthService.login()` **真正新建**第 2 台及以后设备记录时（复用已有设备行不推，首台设备也不推） |
| `session:conflict` | `device:` | `applySessionPolicy()`：`notify` → `new_device_login`，一次广播给其它设备；`single` → `kicked_by_new_login`，逐台推给被踢设备 |
| `device:removed` | `device:`（`MAX_DEVICES_PER_USER` 淘汰）/ `user:`（自助 `removeDevice`、管理端 `forceOfflineDevice`） | 见下方四条删除路径对照 |
| `device:online` | `user:` | 网关 `handleConnection` |
| `device:offline` | `user:` | 网关 `handleDisconnect`（socket_count 归 0）与 `PresenceScheduler` 兜底 |

#### `applySessionPolicy()` 的三条分支与「先回收、再删行」顺序

`SESSION_POLICY` 三态（非法值按 `notify`）在 `login()` 里位于**设备落库之后、签发 token 之前**：

- `allow`：什么都不推、不删。
- `notify`（默认）：向 `others`（同账号除新设备外的全部设备）的**设备房间**批量推一条 `session:conflict(reason: 'new_device_login', new_device, at)`，不删任何设备、不动鉴权缓存。
- `single`：`others`（按 `last_active_at DESC`）逐台循环执行「`closeSecretChatsOf(d.id)` → `deviceRepo.delete({ id: d.id })` → `authCache.invalidate(userId, d.id)` → `emitToDevices(SESSION_CONFLICT, [d.id], { reason: 'kicked_by_new_login', new_device, at })`」，循环后写审计 `session_kicked_by_new_login` 并 `return`（因此 `single` 分支不会走到下面的设备数上限逻辑——踢完只剩 1 台，上限自然满足）。
- 设备数上限（`MAX_DEVICES_PER_USER`，`<= 0` 不限制）：`others` 已按 `last_active_at DESC`，`others.slice(max - 1)` 即最久未用的超出部分，对它们执行与 `single` 相同的四步循环，只是最后一步换发 `emitToDevices(DEVICE_REMOVED, [d.id], { device_id: d.id })`，循环后写审计 `device_limit_exceeded`。`allow` 与 `notify` 都会走到这一步。

两层顺序契约：

1. **踢人发生在设备落库之后、签发 token 之前**，避免新设备登录失败导致两边都掉线。
2. **循环内先 `closeSecretChatsBoundTo` 回收私密会话、再 `delete` 设备行**。`closeSecretChatsOf` 是对 `e2eService.closeSecretChatsBoundTo(d.id, 'device_removed')` 的薄包装（失败只 `warn`，不阻塞删行与踢人）；后者对该设备绑定的每条 pending/active 私密会话调 `closeSecretChat()`：物理删行后向 `[e2e_device_a, e2e_device_b]` 两个 `device:` 房间发 `e2e:closed(trigger: 'device_removed')`（pending 撤回则发 `e2e:request_gone(reason: 'cancelled')`）。

这对事件可见性的影响是：

- 被踢/被淘汰设备在**同一次循环里先收到 `e2e:closed`（或 `e2e:request_gone`）、后收到 `session:conflict` / `device:removed`**；对端绑定设备也在同一时刻收到 `e2e:closed`（其绑定关系随会话行删除一起失效，不需要等对方设备下线）。
- 房间归属不依赖 `devices` 行——网关只在握手时查库（见上文「握手鉴权」），因此行删掉后该设备当前那条 socket 仍在 `device:{id}` 房间里，两条事件都收得到。顺序的意义在于客户端可以先清掉本地加密会话与密钥状态，再被 `session:conflict` / `device:removed` 送去登录页；顺序若反过来，跳登录之后是否还消费 `e2e:closed` 就没有保证。
- 若反过来先删行再回收，这些会话行会变成「任何设备都看不见、却仍以 `E2E_PAIR_EXISTS` 阻断同一对用户重新发起」的僵尸记录。这类残留还有兜底：`E2eService.closeGoneDeviceChats()` 每小时跑一次，绑定设备在 `devices` 表已不存在、或最后活跃超过 `E2E_DEVICE_GONE_DAYS`（默认 7 天）的会话以 `device_gone` 关闭。

```mermaid
sequenceDiagram
    participant Auth as AuthService.login
    participant Policy as applySessionPolicy
    participant E2E as E2eService
    participant DB as devices 表
    participant GW as EventsGateway
    participant Old as 被踢设备
    participant Peer as 对端绑定设备
    Auth->>Policy: 设备落库之后 签发 token 之前
    loop others 中每一台被踢或被淘汰的设备
        Policy->>E2E: closeSecretChatsBoundTo d.id device_removed
        E2E->>E2E: closeSecretChat 物理删除会话行
        E2E->>GW: emitToDevices e2e:closed 或 e2e:request_gone
        GW-->>Old: device 房间收到会话关闭
        GW-->>Peer: device 房间收到会话关闭
        Policy->>DB: delete 设备行
        Policy->>Policy: authCache.invalidate userId d.id
        Policy->>GW: emitToDevices session:conflict 或 device:removed
        GW-->>Old: device 房间收到踢下线通知
    end
```

图：`single` 踢人与设备数超限淘汰的循环内，私密会话回收在删行与踢人通知之前完成，因此被踢设备先收到 `e2e:closed`、后收到 `session:conflict` / `device:removed`。

#### 四条删除设备路径的顺序对照

| 路径 | 服务端顺序 | 注销事件与目标房间 |
| --- | --- | --- |
| `applySessionPolicy` 的 `single` 踢人 | 回收会话 → 删行 → 失效缓存 → 发射 | `session:conflict(kicked_by_new_login)` → `device:{d.id}`（不发 `device:removed`） |
| `applySessionPolicy` 的上限淘汰 | 回收会话 → 删行 → 失效缓存 → 发射 | `device:removed` → `device:{d.id}` |
| `AuthService.removeDevice()`（自助下线，`logout()` 也走它） | 删行 → `CallService.endByDevice()`（对端收到 `call:ended(peer_offline)`）→ 回收会话 + 删设备公钥 → 失效缓存 → 发射 | `device:removed` → `user:{userId}`（被下线设备自己也在用户房间里，照样收到） |
| 管理端 `AdminMessageService.forceOfflineDevice()` | 回收会话（失败只 `warn`）→ 删行 → 发射 → 审计 `admin_force_offline_device` | `device:removed` → `user:{device.user_id}` |

两处与循环内顺序不同的细节：`removeDevice()` 是先删行再回收会话（自助下线不在踢人循环里，且 `device:` 房间的投递不依赖设备行存在），回收失败同样只 `warn`；`logout()` 先以 `trigger: 'logout'` 回收并返回 `closed_secret_chats`，再调用 `removeDevice()`（第二次回收查不到行，幂等），因此对端看到的是 `e2e:closed(trigger: 'logout')` 而不是 `device_removed`。

另一个可见性缺口：停用/注销账号（`AccountService.closeSecretChatsOfUser`）会按设备逐一回收私密会话再批量删行，但该服务未注入网关，**不发射任何 `device:removed`**；这类账号已建立的 socket 只在下次握手或下一次 REST 校验时被拒，客户端不会收到主动通知。

### 密钥领域（key）

`key:changed`（payload 仅 `{ user_id, updated_at }`）是 TOFU 支撑事件：某用户轮换 identity 公钥后，通知其共同会话用户重新比对本地钉住的公钥。payload **故意不带公钥本体**，保证所有公钥都走「客户端自己拉取 + 比对」这一条路径。

> **当前实现状态**：`WS_EVENTS.KEY_CHANGED` 在 `src/` 内**没有任何发射点**。它原先由用户级 `keys.service.uploadIdentityKey()` 触发，而 V6.2 设备配对私密会话把密钥模型改成 `(user_id, device_id)` 粒度的 `device_keys`（`user_keys` 表已在迁移 `DropUserKeys` 中删除），`uploadDeviceKey()` 的轮换分支只记日志、不发事件；[`docs/TOFU_FRONTEND.md`](../../docs/TOFU_FRONTEND.md) 顶部也已标注该文档连同 `POST /keys` 系列接口一并废弃。因此常量、payload 类型与 `WsEventPayloadMap` 条目仍在，但事件实际不再产生——改动密钥模块时不要误以为它还在工作。E2E 侧的现行契约见 [私密会话端到端加密](../workflows/secret-chat-e2e.md)。

### App 更新与公告领域（app / announcement）

| 事件 | 目标 | 触发点 |
| --- | --- | --- |
| `app:update` | `user:`（全部 `status = 'active'` 且未软删的账号） | `AppVersionService.broadcastUpdate()`：发布新版本、恢复发布、已发布版本切强更；仅改 `notes` 不广播 |
| `announcement:new` | `user:`（目标用户集合） | `AnnouncementService.createAnnouncement()`，仅 `priority = 'urgent'` 时推送 |

`app:update` 的 payload 带 `platform`、整数 `version_code`、`version_name`、相对路径 `apk_url`、`file_size`、`force`、`notes`、`published_at`。客户端必须按 `platform` 过滤并用整型 `version_code` 比较（`"5.10" < "5.9"` 的字符串比较是错的）。这两个事件与单个会话无关，因此**不带 `conversation_id`**。

### 私密会话领域（e2e）

5 个 `e2e:*` 事件里，**4 个只走 `device:` 房间**；唯一例外是 `e2e:requested`——它推给目标用户的 `user:` 房间（该用户全部设备，任何一台都可以接受，谁接受谁成为绑定设备）。

| 事件 | 目标设备 | 触发点 |
| --- | --- | --- |
| `e2e:requested` | `user:` 房间：目标用户的全部设备（任何一台都可接受） | `requestSecretChat()` |
| `e2e:accepted` | `device:` 房间：`[e2e_device_a, e2e_device_b]` | `acceptSecretChat()` 绑定当前设备后 |
| `e2e:rejected` | `device:` 房间：发起方设备 `e2e_device_a` | `rejectSecretChat()`（直接物理删除，不留 rejected 状态） |
| `e2e:request_gone` | `device:` 房间：该用户的**其它**设备 | 已接受 / 已拒绝 / 已过期 / 已撤回，让其它设备把 pending 从列表移除 |
| `e2e:closed` | `device:` 房间：两台绑定设备 | `closeSecretChat()`，服务端已物理删除 |

`e2e:closed` 的 `trigger` 枚举已扩展到 `user | device_removed | admin | logout | device_change | device_gone`（V6.2.1 新增后三者，用于解开「换设备后死锁」）。`closeSecretChat` 会按 `wasPending` 分流：pending 撤回发 `request_gone`（`trigger === 'admin'` 时用 `reason: 'expired'`，否则 `'cancelled'`；pending 过期清理任务正是以 `admin` 触发），active 关闭发 `closed`。细节见 [私密会话端到端加密](../workflows/secret-chat-e2e.md)。

### 通话领域（call）

V7.0 的 5 个 `call:*` 事件常量在 [`WS_EVENTS`](../../src/modules/events/events.types.ts#L53-L63) 末尾，payload 接口在 [`WsCallIncomingPayload` 起的 V7.0 段落](../../src/modules/events/events.types.ts#L288-L343)，映射表条目同批加入 `WsEventPayloadMap`。payload 里的 `payload` 字段是客户端用 `call_key` 加密后的 SDP / ICE blob，**服务端只落库与透传、从不解析**；`fp_mac` 是发送方对自身 DTLS 指纹的 HMAC，由**对端**校验（服务端没有私钥，伪造不出来）。

#### HTTP 进、WS 出

| REST 入口 | 服务端行为 | 下发的 WS 事件 |
| --- | --- | --- |
| `POST /api/v1/calls` | 校验会话/成员/私密会话绑定设备，选出**被叫的那一台设备**，落 `ringing` | `call:incoming` → 被叫设备 |
| `POST /:id/accept` | 只有被叫那一台设备可调，`ringing → active` | `call:accepted` → 主叫设备 |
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

- **返回类型是 `void`**，不是 Promise——调用方无法 `await` 也无法捕获推送失败，业务事务不会因为广播失败而回滚。
- **空目标与未初始化 server 都是静默 no-op**（`!this.server` 判断），所以单测里没有装配 socket.io 服务器也不会炸。通话的 `call:*` 事件同样落在这条规则里：目标设备恰巧离线只是「没人收到」，不会让 `POST /api/v1/calls/:id/...` 变成 5xx。
- **`server.to(rooms)` 是多房间广播**，传入 N 个用户即命中 N 个用户房间的并集，不会给同一个人重复投递。
- 业务侧常用「fire and forget」：`MessageService` 用 `void this.emitConversationEvent(...)`，推送与离线推送（`PushService`）都在主流程之外，并各自 `.catch` 落日志。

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

设备会话策略与删除顺序由另外两处单测锁定：[`test/modules/auth/session-policy.spec.ts`](../../test/modules/auth/session-policy.spec.ts) 用替身 `EventsGateway` 断言 `notify`（只推其它设备、不删行）、`single`（删行 + 失效缓存 + `kicked_by_new_login`）、`allow`（不推冲突事件）三态与 `MAX_DEVICES_PER_USER` 淘汰（淘汰最久未活跃设备并写 `device_limit_exceeded` 审计），同时断言 `closeSecretChatsBoundTo(d.id, 'device_removed')` 对每台被删设备都调用；[`test/modules/secret-chat/device-cleanup.spec.ts`](../../test/modules/secret-chat/device-cleanup.spec.ts) 用 `invocationCallOrder` 断言管理端强制下线与注销账号「先回收会话、后删设备行」，以及停用账号按全部设备逐一回收。

通话事件的**设备定向**由 [`test/modules/call/call.service.spec.ts`](../../test/modules/call/call.service.spec.ts) 用替身 `EventsGateway`（只实现 `emitToDevices`，把 `{ event, targets, payload }` 收进数组）断言，等价于把本页的投递矩阵钉进测试：

- `call:incoming` 的 `targets` 恰为 `[callee_device_id]`，私密会话里 device_a 方呼叫 → `[DEV_B]`、device_b 方反向呼叫 → `[DEV_A]`（V7.1 修复的正是反向呼叫被误判 `CALL_PEER_OFFLINE`）；payload 的 `payload`（加密 SDP）原样透传，服务端不解密；
- `call:accepted` → `[caller_device_id]`；`call:rejected` 覆盖 `decline` / `busy` / `timeout`（超时那条经 `expireRinging()`）；
- `call:ended` → `[caller_device_id, callee_device_id]` 双方，`reason` 覆盖 `peer_offline`（`endByDevice`）与 `session_closed`（`endByConversation`），`duration_seconds` 由 `accepted_at` 推出；
- 同时断言「通话记录消息」：`type: 'call'` 且文案为 `语音通话 · 1:05` / `语音通话 · 未接听` / `视频通话 · 已拒接`，已结束再挂断则幂等、不重复写记录。

事件名与 payload 类型之间的编译期约束没有单测，靠 `WsEventPayloadMap` 的类型检查守。

## 延伸阅读

- 客户端如何接、如何断、如何重连（含 `call:*` 的客户端处理建议）： [WebSocket 客户端集成](../integrations/websocket-clients.md)
- 通话信令的状态机、被叫设备选择与加密边界： [通话信令](../workflows/call-signaling.md)、[通话加密边界](../concepts/call-encryption-boundary.md)
- 私密会话的设备绑定与事件语义： [私密会话端到端加密](../workflows/secret-chat-e2e.md)
- 日志与事件之外的 REST 鉴权细节： [请求管线](./request-pipeline.md)
- 设备在线状态的数据模型与读接口： [设备与在线状态](../concepts/devices-and-presence.md)
