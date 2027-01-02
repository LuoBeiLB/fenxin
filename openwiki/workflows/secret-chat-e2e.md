---
type: workflow
title: 私密会话生命周期 — 发起 / 接受 / 关闭 / 清理
description: 设备配对私密会话从 e2e-request 建 pending 行、广播到目标用户全部设备，到接受端绑定 e2e_device_b 变 active，再到六种 trigger 触发的物理删除（删除前第 ⓪ 步先把会话上进行中的通话以 session_closed 收尾）；含强制加密发送、设备公钥获取、六条删除设备记录路径的即时回收与会话策略踢人/淘汰、管理端强制下线、账号停用/注销，与每小时 closeGoneDeviceChats（E2E_DEVICE_GONE_DAYS）兜底的分工，以及会话列表上 e2e_other_device 跨设备发现字段的取值与刷新边界。
tags: [secret-chat, e2e, workflow, lifecycle, ws-events, hard-delete, cron-cleanup, device-binding, device-cleanup]
verified:
  - by: openwiki/0.9.0
    at: 2027-01-02T15:02:25.881Z
sources:
  - id: openwiki-source-ed9b407405655e68c13269bd
    resource: repo://src/database/migrations/1768200000000-AddSecretChatFields.ts
  - id: openwiki-source-9f991ebb83807504634c9aa6
    resource: repo://src/entities/conversation.entity.ts
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-acd473c84f08cfc0d3ad8e46
    resource: repo://src/modules/auth/auth.controller.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-e00680ea691cefc47e6be250
    resource: repo://src/modules/call/call.constants.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-a7de1fad895495e358b88462
    resource: repo://src/modules/conversation/conversation.service.ts
  - id: openwiki-source-8a8d0279d9dc030d66e611ec
    resource: repo://src/modules/e2e/dto/close-all.dto.ts
  - id: openwiki-source-e9ca6282b4d9f03fc384da33
    resource: repo://src/modules/e2e/dto/response.ts
  - id: openwiki-source-13db5825060476e47f46223e
    resource: repo://src/modules/e2e/e2e.constants.ts
  - id: openwiki-source-ea10549cefe90ee13bd7f4bc
    resource: repo://src/modules/e2e/e2e.controller.ts
  - id: openwiki-source-170311a9acbfa2bd5c3b2b23
    resource: repo://src/modules/e2e/e2e.module.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-eceed436240c2c225f21f376
    resource: repo://src/modules/events/events.types.ts
  - id: openwiki-source-32cb9e035201ed7213720657
    resource: repo://src/modules/keys/keys.controller.ts
  - id: openwiki-source-b22936119c2d1b66a59a14b9
    resource: repo://src/modules/keys/keys.service.ts
  - id: openwiki-source-7cd0ae86db11d0b3c3dd8376
    resource: repo://src/modules/message/destroy.service.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-a3cd4796809f2b6b54a28510
    resource: repo://test/modules/secret-chat/conversation-list.spec.ts
  - id: openwiki-source-edf6bb1282a7491be8dce4cc
    resource: repo://test/modules/secret-chat/device-cleanup.spec.ts
  - id: openwiki-source-9650c0c37ad5cdcf1438bc12
    resource: repo://test/modules/secret-chat/e2e.service.spec.ts
  - id: openwiki-source-943ccaa36af05df4df72b28c
    resource: repo://test/modules/secret-chat/logout.spec.ts
generated: { by: "openwiki/0.9.0", at: "2027-01-02T15:02:25.881Z" }
---

# 私密会话生命周期 — 发起 / 接受 / 关闭 / 清理

本页按时间轴讲一条私密会话（Secret Chat）从产生到消失的完整过程：谁在哪个接口发起、哪条 WebSocket 事件推给哪个 room、状态在哪一步被写进 `conversations` 行、消息发送时必须满足什么条件、六种关闭触发方分别由谁来触发，以及关闭时第 ⓪ 步先把会话上进行中的通话以 `session_closed` 收尾。清理侧除了用户主动关闭与定时任务，还有**六条会删除 `devices` 记录的路径**（设备下线、单点登录踢人、设备数超限淘汰、管理端强制下线、账号停用、账号注销）——它们都必须先回收会话；`closeGoneDeviceChats` 那支每小时 cron 只是兜底，不是主力。发现侧则多了一条反向通道：会话列表上的 `e2e_other_device` 让一台「按可见性规则看不见这条会话」的设备仍能知道它的存在并结束它。

状态模型、字段语义与可见性规则的设计论证在 [私密会话 — 设备配对、可见性与关闭即物理删除](../concepts/secret-chat-device-binding.md) 与 [会话、群组与频道](../architecture/conversations-groups-channels.md) 里，本页聚焦**执行顺序**与**失败/并发语义**。

代码集中在 [e2e.service.ts](../../src/modules/e2e/e2e.service.ts)（状态机与清理）、[e2e.controller.ts](../../src/modules/e2e/e2e.controller.ts)（HTTP 入口）、[e2e.constants.ts](../../src/modules/e2e/e2e.constants.ts)（共享常量），外围耦合点分布在 [conversation.service.ts](../../src/modules/conversation/conversation.service.ts)、[message.service.ts](../../src/modules/message/message.service.ts)、[keys.service.ts](../../src/modules/keys/keys.service.ts)、[auth.service.ts](../../src/modules/auth/auth.service.ts)、[admin-message.service.ts](../../src/modules/admin/admin-message.service.ts)、[account.service.ts](../../src/modules/account/account.service.ts) 与 [call.service.ts](../../src/modules/call/call.service.ts)。最后一个是 V7.0 新增的：`E2eService` 的构造函数现在是 `(dataSource, events, oss, callService)` 四个**位置参数**，`E2eModule` 为此 `imports: [CallModule]`，因为物理删除前要先结束会话上进行中的通话；而 `AuthModule` / `AdminModule` / `AccountModule` 都 `imports: [E2eModule]`，因为它们要调 `closeSecretChatsBoundTo`。

## 一条会话的数据形状

私密会话就是 `conversations` 表里的一行，不是独立实体。相关列在 [conversation.entity.ts](../../src/entities/conversation.entity.ts)，由迁移 [1768200000000-AddSecretChatFields.ts](../../src/database/migrations/1768200000000-AddSecretChatFields.ts) 加入：

| 列 | 含义 |
|---|---|
| `e2e_mode` | `1` = 私密会话；`0` = 普通会话（全部成员设备可见） |
| `e2e_state` | `1` = pending（双方所有设备可见）；`2` = active（仅两台绑定设备可见） |
| `user_a` / `user_b` | 两名参与者，**固定按 `user_id` 字典序**存放 |
| `e2e_device_a` | 发起设备 `devices.id`，创建时即写入 |
| `e2e_device_b` | 接受设备 `devices.id`，**pending 时为 `NULL`** |
| `e2e_pair_key` | STORED 生成列 `LEAST(user_a,user_b):GREATEST(...)`，仅当 `e2e_mode=1 AND e2e_state IN (1,2)` 时非空 |

`e2e_pair_key` 上的唯一索引 `uk_e2e_pair` 是「同一对用户同一时间只允许一条进行中私密会话」的唯一实现方式。因为唯一性挂在**行**上而非状态上，物理删除行就等于释放约束——「关闭后可立即重新发起」是索引语义的副产品，不需要额外业务逻辑。反面同样成立：只要行还在而绑定设备已被删，这条会话谁也看不见，却仍会用 `409 E2E_PAIR_EXISTS` 挡住重新发起——这正是下文中「删除设备前必须先回收会话」的全部理由。

## 阶段一：发起 → pending 广播 → 接受 → active

```mermaid
sequenceDiagram
    participant A as 发起设备 A
    participant API as E2eController
    participant E2E as E2eService
    participant DB as conversations 表
    participant WS as EventsGateway
    participant Bd as 目标用户全部设备
    participant B as 接受设备 B
    A->>API: POST /conversations/e2e-request target_user_id
    API->>E2E: requestSecretChat(userId, deviceId, target)
    E2E->>E2E: 自身 400 / assertPeerRelation 403 / findActiveOrPending 409
    E2E->>DB: 事务写 e2e_mode=1 state=1 user_a user_b device_a（device_b=null）+ 两条成员
    E2E->>WS: emitToUsers e2e:requested 目标用户 userId
    WS-->>Bd: 目标用户全部设备收到请求
    E2E-->>A: conversation_id / e2e_state=1 / expires_at
    Bd->>API: POST /conversations/:id/e2e-accept（任一设备）
    API->>E2E: acceptSecretChat(id, userId, deviceId)
    E2E->>DB: UPDATE e2e_state=2, e2e_device_b=deviceId
    E2E->>WS: emitToDevices e2e:accepted [device_a, device_b]
    E2E->>WS: emitToDevices e2e:request_gone 接受者的其余设备
    E2E-->>B: bound_device_id / peer_device_id / e2e_state=2
```

### 发起：`POST /conversations/e2e-request`

`device_id` 永远取自 JWT 里的 `AuthPayload.deviceId`，请求体只有 `target_user_id`（UUID 校验）。服务端按顺序做四道检查，任何一道都可能改变前端该走哪条路径：

1. **无设备上下文 → 400**（`!deviceId`），提示重新登录。
2. **对自己发起 → 400**。
3. **无共同会话 → 403**。`assertPeerRelation` 用 `conversation_members` 自联表判断两人是否至少共享一个会话；这条规则保证私密会话不会成为「陌生人骚扰通道」。同一段逻辑在 `KeysService` 里也有一份（被 `AuthService` 用于登录响应），改动时需两处同步。
4. **已有 pending/active → 409 `E2E_PAIR_EXISTS`**。响应体不只报冲突，还带上原会话的定位信息，让前端能说清「你已在【电脑A】有一条与 B 的加密聊天（该设备已 3 天未上线）」：`conversation_id`、`e2e_state`、`bound_user_id`、`bound_device_id`、`bound_device_name`、`bound_device_online`、`bound_device_last_seen_at`。其中「我的绑定设备」按我在会话里是 `user_a` 还是 `user_b` 决定取 `e2e_device_a` 还是 `e2e_device_b`——这正是 pending 阶段接受方拿到 `null` 的原因。

通过检查后，写入在一个事务里完成：先 `save` 会话行（`type='private'`、`member_count=2`、`e2e_state=1`、`e2e_device_a=deviceId`、`e2e_device_b=null`），再写两条 `conversation_members`。事务提交后才广播：

```ts
this.events.emitToUsers(WS_EVENTS.E2E_REQUESTED, [targetUserId], {
  conversation_id: convId,
  from_user: { id: userId, display_name: null },
  expires_at: expiresAt.toISOString(),
  at: new Date().toISOString(),
});
```

注意这里用的是 **`emitToUsers`（user room）**——这是私密会话唯一一次故意扇出到目标用户全部设备的事件，因为 pending 的语义就是「任意一台设备都可以接受」。`expires_at` 在发起响应与广播里都出现，值等于 `created_at + PENDING_TTL_DAYS`，与列表接口用的 `pendingExpiresAt()` 是同一个函数，避免「服务端 7 天、前端算出 3 天」。

### 接受：`POST /conversations/:id/e2e-accept`

按顺序执行：

1. `requireConversation(id)`——**不存在时抛 404 `E2E_SESSION_GONE` 而不是 500**（历史缺陷），前端据此把这条请求从列表里静默移除。
2. `assertParticipant` → 非成员 403 `E2E_NOT_MEMBER`。
3. `e2e_state !== PENDING` → 409 `E2E_STATE_INVALID`（「该请求已被处理」）。
4. `isExpired()`（`created_at` 超过 7 天）→ 先 `hardDelete(..., 'admin', { pendingOnly: true })` 删行，再抛 **410 `E2E_EXPIRED`**。删行与报错的顺序是刻意的：让前端知道这条请求不会自己消失。
5. `UPDATE e2e_state=2, e2e_device_b=deviceId`。catch 里判断 `errno === 1062`（MySQL 唯一键冲突）映射为 409 `E2E_PAIR_EXISTS`，其余原样抛出。

成功后推两条事件：

- `e2e:accepted` → `emitToDevices([e2e_device_a, deviceId])`，payload 含 `peer_device_id`（对发起方而言是对端设备，对接受方而言同样是发起设备）。
- `e2e:request_gone`（`reason: 'accepted'`）→ 接受者的**其余设备**（`otherDeviceIds(userId, deviceId)`），让它们把已处理的 pending 从列表去掉。

### 拒绝：`POST /conversations/:id/e2e-reject`

被邀请方的任意设备可拒，但**发起设备不能拒绝**（`conv.e2e_device_a === deviceId` → 400，提示改用撤回接口），因为拒绝与撤回的语义不同：撤回是对自己的请求收回，拒绝是对别人的请求否定。拒绝直接 `hardDelete(..., 'user', { pendingOnly: true })`，不保留 `rejected` 状态；随后推 `e2e:rejected` 给发起设备、`e2e:request_gone`（`reason: 'rejected'`）给拒绝者的其余设备。返回值是 `SecretChatMutationResult`（`deleted: true` + `deleted_messages`）。

### active 之后：设备维度的强制加密发送链路

`e2e_state=2` 的会话进入「只能这两台设备收发」的状态，这条约束在发送路径上有两处硬校验，都在 [message.service.ts](../../src/modules/message/message.service.ts) 的 `sendMessage` 里：

1. **设备闸门**：`e2e_state !== 2` → 403 `E2E_STATE_INVALID`；`deviceId` 不在 `{e2e_device_a, e2e_device_b}` 内 → 403 `E2E_NOT_BOUND_DEVICE`。判定写成 `!!params.deviceId && (...)`，**缺参即拒绝（fail-closed）**。
2. **强制加密**：三个字段 `sender_ephemeral_pubkey` / `cipher_nonce` / `cipher_text` 必须**同时存在或同时缺省**（半加密 → 400）；私密会话里若三者缺省则 400 `E2E_ENCRYPTION_REQUIRED`。唯一的豁免是 `type='call'`——那是 `CallService.writeRecord` 自己写的通话摘要（`语音通话 · 01:23` / `未接听` / `已拒接`），只含时长与状态，服务端必须能明文写入；它在设备闸门之后判定，所以仍然要求发送设备是绑定设备。加密消息落库时 `content` 被强制占位为 `[加密消息]`，即使调用方传了明文也不入库。

发送后的广播走 `emitConversationEvent`：它先查 `e2e_mode`，私密会话用 `emitToDevices([a, b])`，普通会话才回落 `emitToUsers(memberIds)`。读路径同样有闸门：`assertDeviceAccess` 在 `listMessages`、`markAsRead`、`recallMessage` 之前执行（`destroy.service.ts` 的 `assertDeviceVisible` 是同一规则的第三个副本）。

关于加密协议本身需要说清边界：**本仓库只负责存取公钥与密文**。X25519 密钥协商、HKDF 派生、AES-256-GCM 加解密全部在客户端完成，服务端代码里没有任何一条加解密实现（[docs/E2E_ENCRYPTION.md](../../docs/E2E_ENCRYPTION.md) 已标注为 V6.2 废弃文档，仅作历史设计参考；现行协议见 [docs/E2E_SECRET_CHAT.md](../../docs/E2E_SECRET_CHAT.md)）。服务端能看到的是：会话存在性、两台绑定设备 ID、消息条数、时间戳与密文长度——这些元数据不会因为关闭而被「取消」，只能靠关闭后的物理删除把落库的部分清掉。

### 对端公钥：`GET /keys/device/:conversationId`

客户端准备加密前需要对方设备的身份公钥。接口路径参数是 **`conversationId` 而不是对方的 `userId`/`deviceId`**，服务端从会话行反查对方设备（[keys.controller.ts](../../src/modules/keys/keys.controller.ts) → `KeysService.getPeerDeviceKey`）：

- 会话不存在 → 404；`e2e_mode !== 1` → 400「不是端到端加密会话」；`e2e_state !== 2` → 404「私密会话尚未建立」（pending 阶段根本没有对方设备）。
- 调用者必须是绑定设备之一，否则 403。
- 对方设备尚未上传公钥 → 404「无法加密发送」。

上传端 `POST /keys/device` 把 `device_id` 也从 JWT 取，并对公钥做 `normalizePubkey`（去掉 base64 尾部 `=`），否则同一把钥匙的 padding 差异会被客户端 TOFU 判成「密钥轮换」。密钥服务全貌见 [设备级密钥服务](../clients/keys-service.md)。

## 阶段二：关闭 = 物理删除

所有终止动作都走同一个私有方法 `hardDelete`，顺序是硬约束而非风格问题：**七步删表之前还有一步 ⓪ 的通话收尾**。

```mermaid
flowchart TD
    Z["⓪ endByConversation(conversationId, session_closed)，包在 try/catch 里"] --> A["① 按 conversation_id 读出 messages 的 file_url / file_original_url"]
    A --> B["逐条 OSS deleteByUrl（事务外）"]
    B --> C["开启事务"]
    C --> D["② 删 message_receipts（用消息 id 列表）"]
    D --> E["③ 删 message_tombstones"]
    E --> F["④ 删 messages"]
    F --> G["⑤ 删会话级 burn_settings（scope_type = conversation）"]
    G --> H["⑥ 删 conversation_members"]
    H --> I["⑦ 删 conversations 行（释放 uk_e2e_pair）"]
    I --> J["事务提交"]
    J --> K["提交后才 emitToDevices 通知"]
```

图：`hardDelete` 的完整删除顺序——第 ⓪ 步结束通话发生在任何表行被删之前，通知发生在事务提交之后。

- **⓪ 先结束通话，且失败不中断删除**：`hardDelete` 第一件事是 `await this.callService.endByConversation(conversationId, 'session_closed')`，整段包在 `try/catch` 里，异常只 `logger.warn`（`end calls failed conversation=...`），随后照常删附件与表行。反向顺序的代价是：会话行已经不存在、对端却还停在 `ringing`/`active`，客户端会守着一个永远等不到信令的会话。而通话行不含媒体与明文，留一条 `ended` 记录远好于留一条删不掉的密文消息——所以这里刻意**不**让通话清理失败阻塞删除。`endByConversation` 只处理 `ringing`/`active` 的行，无进行中通话时是空操作，幂等关闭路径也安全。
- **⓪ 必须排在消息 SELECT 之前**：`CallService.finish()` 结束通话时会经 `writeRecord` 往这个会话写一条通话摘要（`messageService.sendMessage({ type: 'call', deviceId: caller_device_id })`）。如果 ⓪ 放在 ① 的 `messages` 查询之后，这条刚写入的摘要就不会出现在待删 id 列表里，成为整个流程唯一的业务表残留。`call-signaling.md` 里「私密会话关闭时通话记录不会留存」的结论，正是这个顺序的自然结果，而不是额外写了一段清理代码。
- **`calls` 行本身从不被删**：`endByConversation` 只把 `active` 置 `ended`、`ringing` 置 `missed`，并写 `end_reason='session_closed'`、`ended_at`，然后推 `call:ended` 与写摘要，全程没有 `DELETE`。因此「关闭即零残留」在 `messages` / `message_receipts` / `message_tombstones` / `burn_settings` / `conversation_members` / `conversations` 上成立，在 `calls` 表上不成立——它是审计性留存，见 [持久化模型](../architecture/persistence-model.md)。
- **附件必须先删**：OSS 对象地址只存在于消息行上，行删了就永远拿不到 URL。附件删除在事务**之外**，OSS 失败不回滚数据库（宁可留下孤儿对象，也不能卡住删除链路）。
- **回执用消息 id 列表删**，且必须在删消息之前，否则子查询为空。
- **通知必须在事务提交之后**，否则回滚时已经把「会话已结束」推给了对方。
- 不写 `audit_logs`、不写 `destroy_reason`、不打带会话/用户 ID 的日志——审计表同样能反推出「某天有人开过私密会话」。
- 关闭**幂等**：`closeSecretChat` 先 `loadConversation`（返回 `null` 而非抛错），拿不到行就直接返回 `deleted: true, deleted_messages: 0`，连事务都不开——注意此时 ⓪ 也不会跑。
- `hardDelete` 的 `trigger` 与 `pendingOnly` 参数都只是语义标记（末尾 `void trigger; void opts;`）：硬删除对 pending 与 active 一视同仁，真正的分流发生在 `closeSecretChat` 广播事件之前。

从状态角度看，这条生命周期只有一个中间态和一个「不存在」的终点：

```mermaid
stateDiagram-v2
    [*] --> Pending: e2e-request 建行
    Pending --> Active: e2e-accept 绑定 e2e_device_b
    Pending --> Deleted: e2e-reject / 撤回 / admin 过期 / 设备清理
    Active --> Deleted: e2e-close / logout / device_change / device_removed / device_gone
    Deleted --> [*]: 物理删除，不保留终态列
```

图：`e2e_state` 只在 1（pending）与 2（active）之间取值；每条终止边都先经过 `hardDelete` 的 ⓪ 步结束通话，终点是「行不存在」而不是某个终态值。

### 六种 trigger 与各自的触发方

`SecretChatTrigger` 联合类型定义在 [e2e.service.ts](../../src/modules/e2e/e2e.service.ts) 顶部，每一种都对应一个明确的调用方：

| trigger | 谁触发 | 入口 / 调度 | 覆盖范围 | 关闭事件 |
|---|---|---|---|---|
| `user` | 用户在任意设备主动关闭；也是被邀请方 `reject` 时的内部标签 | `POST /conversations/:id/e2e-close`（硬编码 `'user'`）、`rejectSecretChat` | 单个会话 | active → `e2e:closed`；pending → `e2e:request_gone(reason: 'cancelled')` |
| `logout` | 服务端退出登录兜底 | `POST /auth/logout` → `AuthService.logout` → `closeSecretChatsBoundTo(deviceId, 'logout')` | 该**设备**绑定的全部会话 | `e2e:closed` |
| `device_change` | 新设备登录后清理旧设备会话（前端显式传） | `POST /conversations/e2e-close-all` 的 `reason` 白名单之一 → `closeAll` | 我名下全部（可 `only_other_devices`） | `e2e:closed` |
| `device_removed` | `devices` 记录被删除的六条路径（见下节） | `POST /auth/devices/:deviceId/offline` → `AuthService.removeDevice`；`applySessionPolicy` 的 `single` 踢人与超限淘汰；`AdminMessageService.forceOfflineDevice`；`AccountService.toggleAccountStatus('disabled')` / `softDeleteAccount` —— 全部经 `closeSecretChatsBoundTo(deviceId, 'device_removed')` | 该**设备**绑定的全部会话（账号级路径按设备逐台扫） | `e2e:closed`（pending 行则是 `e2e:request_gone(reason: 'cancelled')`） |
| `device_gone` | 僵尸会话扫描（**兜底**，非主力） | `@Cron('0 * * * *')` `closeGoneDeviceChats()` | 创建时间早于 `E2E_DEVICE_GONE_DAYS` 且绑定设备已消失或久未活跃 | `e2e:closed` |
| `admin` | pending 过期清理；也用于 accept 时发现已过期的即时删行 | `@Cron('*/10 * * * *')` `expirePendingRequests()`、`acceptSecretChat` 的过期分支 | 超期 pending | `e2e:request_gone(reason: 'expired')` |

客户端只能通过 DTO 白名单显式传 `user` / `logout` / `device_change`（[close-all.dto.ts](../../src/modules/e2e/dto/close-all.dto.ts) 的 `@IsIn`）；`device_removed` / `device_gone` / `admin` 是服务端内部标签，不接受外部指定。

**扩展清理路径时没有新增 trigger 值**：会话策略踢人、超限淘汰、管理端强制下线、账号停用/注销全部复用 `device_removed`。原因是语义确实相同（一台设备记录没了，它绑定的会话随之作废），客户端对 `e2e:closed` 的 `trigger` 分支因此不需要跟着长；新增的是**调用方**，不是状态机。

六种 trigger 无一例外都汇到同一个 `hardDelete`，因此**协议上不存在「删行但不结束通话」的入口**：`rejectSecretChat`（trigger 记为 `user`）与 `acceptSecretChat` 的过期分支（trigger 记为 `admin`）同样会先跑 ⓪ 再删行。

### 关闭的权限矩阵

`closeSecretChat` 的授权按 trigger 分档，非 `admin` 时逐档判定：

| trigger 分类 | 允许的操作者 |
|---|---|
| `user` / `logout` / `device_change`（selfService） | 会话参与者（`user_a` 或 `user_b`）的**任意设备** |
| `device_removed` / `device_gone`（serverCleanup） | 参与者**或**绑定设备（服务端按设备维度清理） |
| `admin` | 跳过全部检查 |
| 其他（未来新增而未更新的 trigger） | 仅绑定设备 |

不满足则 403 `E2E_NOT_BOUND_DEVICE`。把 selfService 放宽到「参与者任意设备」是为了解开换设备死锁：关闭只做物理删除 + 通知，不泄露任何密文，而旧设备可能已经丢失。另外 `e2e_mode !== 1` 直接 400「不是私密会话」，避免误用关闭接口删掉普通会话。

serverCleanup 分支同时允许「参与者或绑定设备」，正是 `closeSecretChatsBoundTo` 能在设备记录**已删或未删**两种情况下都成功的原因：它传的 `userId` 是会话上的 `user_a`（参与者），`deviceId` 是被删的那台设备，两者任一命中即可通过。

### 关闭时的通知分流

关闭前先记下 `wasPending` 与 `notifyDevices = [e2e_device_a, e2e_device_b].filter(Boolean)`，**删除完成后**按状态分流：

- `wasPending` → `e2e:request_gone`，`reason` 为 `'expired'`（trigger 是 `admin`，即过期清理）或 `'cancelled'`（其余，即撤回）。
- `wasActive` → `e2e:closed`，payload 带 `trigger`，让客户端区分「对方主动结束」与「对方设备被踢」。

这两条事件都必须让两台绑定设备都收到，否则一侧的本地缓存不会清理——本地明文缓存（客户端 `bm_e2e_pt` 之类）的清除**完全依赖**这条 WS 事件，服务端删库并不会通知到没连线的设备。反过来说，**未绑定的设备永远收不到这两条事件**（见下文 `e2e_other_device` 的刷新边界）。

## 阶段三：清理通道与并发语义

所有清理通道按触发时机排序如下（前七条都是**即时**回收，与请求同步发生；后两条是定时兜底）：

| 通道 | 时机 | 批量上限 | 单条失败处理 |
|---|---|---|---|
| 退出登录 | 用户点退出 | 该设备全部绑定会话 | `AuthService.logout` 用 `try/catch` 包住，失败不阻塞退出，`closed_secret_chats` 记 0 |
| 设备下线 | `POST /auth/devices/:deviceId/offline`（`logout` 内部也会走到） | 该设备全部绑定会话 | `removeDevice` 里 `try/catch`，失败只 `console.warn`，不影响删设备与审计 |
| 单点登录踢人 | 新设备登录且 `SESSION_POLICY=single` | 被踢的**每台**设备的全部会话 | `closeSecretChatsOf` 逐台 `try/catch` + `logger.warn`，继续删该台设备行 |
| 设备数超限淘汰 | 新设备登录且超出 `MAX_DEVICES_PER_USER` | 被淘汰的每台设备的全部会话 | 同上 |
| 管理端强制下线 | `AdminMessageService.forceOfflineDevice` | 该设备全部绑定会话 | `try/catch` + `logger.warn`，随后仍删设备行 |
| 账号停用 | `AccountService.toggleAccountStatus(..., 'disabled')` | 该用户每台设备 × 其全部绑定会话 | `closeSecretChatsOfUser` 逐台 `try/catch` + `logger.warn`，随后仍删该用户全部设备行 |
| 账号注销 | `AccountService.softDeleteAccount` | 同上 | 同上 |
| pending 过期 | 每 10 分钟 | `limit(200)` | 未捕获，任务抛错由调度器记录 |
| 僵尸扫描（兜底） | 每小时 | `limit(200)` | 逐条 `try/catch` + `logger.warn`，不影响其余 |

表的最后一列有两种截然不同的粒度，别把它们混为一谈：`closeSecretChatsBoundTo`（logout、设备下线、策略踢人、强制下线、账号级回收共用）的循环里**没有**逐条 `try/catch`，任一条抛错会中断剩余会话；调用方那一层的 `try/catch` 只保证「设备照删、主流程不失败」，不保证「其余会话都关掉了」。`logout` 因此在抛错时把 `closed_secret_chats` 归 0，尽管前几条已经删掉且已广播。只有 `closeAll` 和 `closeGoneDeviceChats` 是逐条 catch。`expirePendingRequests` 同样没有逐条保护：任务中途抛错时，剩余超期行要等下一个 10 分钟窗口。

### 六条删除设备记录的路径

因为「行还在而绑定设备已被删」会同时造成两个后果（会话谁也看不见；同对用户重新发起撞 `409 E2E_PAIR_EXISTS`），**每一处 `DELETE FROM devices` 之前或之后都必须立刻回收该设备绑定的私密会话**。当前仓库里删 `devices` 行的地方恰好六处，全部调 `closeSecretChatsBoundTo(deviceId, 'device_removed')`：

| # | 路径 | 入口 | 回收与删行的顺序 | 备注 |
|---|---|---|---|---|
| 1 | 设备下线 | `POST /auth/devices/:deviceId/offline` → `AuthService.removeDevice` | **先删行，再回收** | 同一个 `try` 块里还调 `keysService.deleteDeviceKeyByDeviceId(deviceId)`；回收抛错会连带跳过公钥删除 |
| 2 | 单点登录踢人 | `AuthService.applySessionPolicy`，`SESSION_POLICY=single` | **先回收，再删行** | 同时 `authCache.invalidate` + 推 `session:conflict(reason: 'kicked_by_new_login')` |
| 3 | 设备数超限淘汰 | `AuthService.applySessionPolicy`，`MAX_DEVICES_PER_USER` | **先回收，再删行** | 按 `last_active_at DESC` 淘汰最久未用；推 `device:removed` |
| 4 | 管理端强制下线 | `AdminMessageService.forceOfflineDevice` | **先回收，再删行** | 设备不存在时 404；删后推 `device:removed` 并写审计 `admin_force_offline_device` |
| 5 | 账号停用 | `AccountService.toggleAccountStatus(..., 'disabled')` | **先按设备逐台回收，再删该用户全部设备行** | 只有 `disabled` 分支回收；改回 `active` 什么都不做 |
| 6 | 账号注销 | `AccountService.softDeleteAccount` | **先按设备逐台回收，再删该用户全部设备行** | 之后才级联解散其群主的群 |

三条必须记住的差异：

- **除了 `removeDevice`，其余五条都不删 `device_keys`、也不调 `callService.endByDevice`**。所以这几条路径上只保证「私密会话内的通话被记成 `session_closed`」（由 ⓪ 完成），普通/群会话里的通话仍要等对方挂断或扫描；设备公钥行同样残留。设备治理的完整口径见 [认证与设备会话](auth-and-device-sessions.md) 与 [设备与在线状态](../concepts/devices-and-presence.md)。
- **顺序两条路都有，且测试锁定其中一类**：`removeDevice` 先删 `devices` 行再回收（因为 `closeSecretChatsBoundTo` 只按会话行查绑定设备，不读 `devices` 表，所以照样能命中）；而策略踢人/淘汰、强制下线、账号停用/注销都是「先回收再删行」，`device-cleanup.spec.ts` 用 `invocationCallOrder` 钉死这个顺序。两种顺序的**结果**都在 `hardDelete` 里统一，区别只在「回收失败时设备行删不删」——所有调用方都吞掉异常，所以实际上都会删。
- **同一个东西被回收两次是无害的**：`logout` 先按 `logout` 收一遍再调 `removeDevice`（第二遍按 `device_removed` 收，查不到行即返回 0）；账号停用/注销是逐台设备调，同一对端在两台设备上各有一条会话时两条都会被关掉。

### 退出登录（`logout`）

```mermaid
sequenceDiagram
    participant C as 客户端
    participant AuthC as AuthController
    participant AuthS as AuthService
    participant E2E as E2eService
    participant DB as conversations / messages
    participant Peer as 对方绑定设备
    C->>AuthC: POST /auth/logout
    AuthC->>AuthS: logout(userId, deviceId)
    alt deviceId 为空
        AuthS-->>AuthC: closed_secret_chats=0
    else 有设备上下文
        AuthS->>E2E: closeSecretChatsBoundTo(deviceId, 'logout')
        E2E->>DB: 查该设备绑定的 e2e 会话 → 逐条 closeSecretChat + hardDelete
        E2E->>Peer: e2e:closed trigger=logout
        E2E-->>AuthS: 已关闭数量
        AuthS->>AuthS: removeDevice（删设备行 → endByDevice 结束该设备的通话 → 再跑一次 device_removed 清理 + 删设备公钥 → 失效鉴权缓存）
        AuthS->>AuthS: audit.log(action='logout')
        AuthS-->>C: closed_secret_chats
    end
```

三个容易忽略的细节：

- `logout` 内部删设备记录**调用的就是 `removeDevice`**，所以 `device_removed` 分支的清理会再跑一遍。第二次调用时相关会话行已经不存在，`closeSecretChatsBoundTo` 查不到行，返回 0——**重复清理是无害的**，不需要额外去重逻辑。
- 会话清理在 `try/catch` 里：`closeSecretChatsBoundTo` 抛错时 `closed` 保持 0，但**设备记录仍然删除、审计仍然写入**（`logout.spec.ts` 明确守这一条）。理由是「退出登录」是用户意图，不能被治理任务阻塞。
- **通话的收尾顺序与 `removeDevice` 相反**：`logout` 先 `closeSecretChatsBoundTo(deviceId, 'logout')`（内部 `hardDelete` → ⓪）再 `removeDevice`，所以该设备在**私密会话里**的通话被记成 `end_reason='session_closed'`，随后 `removeDevice` 里的 `endByDevice` 只能覆盖其余会话里的通话（记 `peer_offline`）。而 `POST /auth/devices/:deviceId/offline` 直接走 `removeDevice`：`endByDevice` 先跑，私密会话里的通话此时已不是 live 状态，因此那一侧恒为 `peer_offline`。完整推演见 [认证与设备会话](auth-and-device-sessions.md)。

### pending 过期（`admin`）

`expirePendingRequests` 每 10 分钟扫一次 `e2e_mode=1 AND e2e_state=1 AND created_at < now - 7d`，`limit(200)`，逐条 `closeSecretChat(id, user_a ?? '', '', 'admin')`。注意传入的 `deviceId` 是空串——因为 `admin` trigger 跳过权限判定，不需要真实设备上下文。

同一条规则在 `acceptSecretChat` 里还有一份即时判定：如果定时任务还没跑到但请求已经超期，接受动作本身会先删行再抛 410，避免用户接受一条「技术上已过期」的请求。

### 僵尸会话扫描（`device_gone`）：只是兜底

`closeGoneDeviceChats` 每小时跑一次，分两步：

1. **SQL 预筛**：`e2e_mode=1 AND e2e_state IN (1,2) AND created_at < now - E2E_DEVICE_GONE_DAYS`，`limit(200)`，按 `created_at ASC`。
2. **内存判定**：批量查出所有涉及的 `devices` 行，对每台绑定设备判「已消失」（`devMap` 里没有）或「最后活跃时间早于 cutoff」（取 `last_active_at ?? online_at ?? created_at`）。**任一台**命中即 `closeSecretChat(..., 'device_gone')`。

`E2E_DEVICE_GONE_DAYS` 来自环境变量，`parseInt` 后非有限值或 ≤0 一律回落 7。

**它与上面六条即时路径的分工必须分清**：

- 即时路径处理的是「我们知道这台设备正在被删」，在删行请求的处理过程中同步完成，覆盖所有正常路径；它们各自失败时只 `logger.warn`，此时设备行**已经/仍然**被删除，于是留下一批「绑定设备已不存在」的孤儿会话行。
- cron 处理的是「这台设备已经不在或长期没人用了，但可能没人来收尾」：既兜住上一条的失败残留，也覆盖「设备行一直在、只是超过 `E2E_DEVICE_GONE_DAYS` 没再活跃」这种没有任何删除事件的情况。
- **但兜底有天花板级的延迟**：SQL 预筛条件用的是会话的 `created_at < now - days`，不是「设备消失多久」。所以一条刚创建几小时、绑定设备已被删的孤儿行，要等它自己被创建满 `E2E_DEVICE_GONE_DAYS` 天（默认 7 天）之后，再等到下一个整点才会被扫到——期间它会持续用 `409 E2E_PAIR_EXISTS` 挡住同对用户的重新发起。指望 cron 补漏是错的，即时回收是唯一可靠时机。

### 批量结束（`POST /conversations/e2e-close-all`）

`closeAll` 先 `listMine(userId, { deviceId, boundDevice: onlyOtherDevices ? 'other' : 'all' })` 拿到会话 ID 列表，再逐条 `closeSecretChat`。**单条失败只 `logger.warn`，不阻塞其余**（典型原因是对方同时关闭导致行已消失，但幂等分支其实不会抛错）；失败项不出现在返回的 `conversation_ids` 里，因此 `closed` 一定等于 `conversation_ids.length`，`deleted_messages` 是成功项的累加。

### `listMine`：让用户看得见自己的旧会话

`GET /conversations/e2e-mine?bound_device=all|this|other` 是上述多条通道共同的数据源，它**不按当前设备过滤**，而是列出该用户名下全部 `e2e_mode=1 AND e2e_state IN (1,2)`（`limit(200)`，按 `created_at DESC`），然后在内存里按 `bound_device` 二次筛选：

- `this`：`bound_device_id === deviceId`；
- `other`：`bound_device_id` 非空但 `!is_bound_device`（含已丢失的旧设备）；
- `all`：不过滤。

每条记录里的 `bound_device_*` 是**我在会话上绑定的那台设备**（我为 `user_a` 取 `e2e_device_a`，为 `user_b` 取 `e2e_device_b`），并附带 `device_browser`（绑定设备的浏览器名，无则 `null`，供客户端在设备名缺失时拼展示文案）与 `as_of`（服务端当前时间，前端算「几天前」必须用它，不能信本机时钟）。pending 行还会返回 `expires_at`。

同一份数据被复用在四处：登录响应里的 `e2e_on_other_devices`（`boundDevice: 'other'`，查询失败 `.catch(() => [])` 返回空数组，**绝不阻塞登录**）、退出登录前的「将结束 N 个加密聊天」提示、新设备登录提示、锁面板的「其他设备的加密聊天」。

### 会话列表上的跨设备发现：`e2e_other_device`

`listMine` 是「主动去问」，`GET /conversations` 上的 `e2e_other_device`（V7.2）是「顺手被告知」。它解决的问题是：**active 会话只对绑定设备可见，所以那条会话本身根本不在本设备的列表里**；于是角标只能挂在「我和该对端」的那一行上（通常就是普通私聊行）。

字段由 [conversation.service.ts](../../src/modules/conversation/conversation.service.ts) 的 `loadOtherDeviceSecretChats(userId, deviceId, peerIds)` 一次批量算出，形状是 `OtherDeviceSecretChat`：

```jsonc
{
  "conversation_id": "c-secret",     // 那条加密会话，可直接 POST /conversations/{id}/e2e-close
  "device_id": "dev-old",            // 我这一侧的绑定设备（不是对端的设备）
  "device_name": "Edge 157 · Windows",
  "device_type": "web",
  "online": false,
  "last_seen_at": "2026-11-16T08:00:00.000Z"
}
```

取值与边界：

- **反向查询**：`e2e_mode=1 AND e2e_state=2`（**只管 active**，pending 请求本来就在列表里）、参与者是我与该页对端、且 `e2e_device_a <> deviceId AND e2e_device_b <> deviceId`（当前设备绑定的那条不算「其他设备」）。没有 `deviceId` 或本页没有私聊对端时直接返回空 Map。
- **`device_id` 是我这一侧的绑定设备**（我在 `user_a` 侧取 `e2e_device_a`，否则取 `e2e_device_b`）；`online` 取该设备行的 `is_online`，`last_seen_at` 取 `last_active_at ?? online_at ?? null`。找不到设备行（已被删）时 `device_name` / `last_seen_at` 为 `null`、`online` 为 `false`，`conversation_id` 仍在——这正是「旧设备已丢失/被删，去把会话结束掉」的场景。
- **挂在会话行上的写法是** `e2e_other_device: peerId ? (otherDeviceByPeer.get(peerId) ?? null) : null`：按**对端用户**聚合，群会话行没有对端 `peerId` 因此恒为 `null`；没有其他设备上的会话也是 `null`。
- **同一对端只出一个值**：结果用 `Map.set(peerId, ...)` 写入而查询无排序，同一对端在我多台旧设备上各有一条 active 会话时，返回哪一条不确定。
- **它不构成可见性例外**：只回传一条 `conversation_id` 与我方旧设备的展示信息，不含任何消息内容，也不能绕过 `getConversation` / `assertDeviceAccess` 的绑定设备校验。
- **能直接结束，靠的是 `user` trigger 的 selfService 放宽**：本设备不是绑定设备，本无权访问那条会话；但 `POST /conversations/{id}/e2e-close` 走 `trigger='user'`，只要调用者是参与者（任意设备）即通过。发现字段与权限放宽是配套的——少了任一半，旧设备上的会话就只能靠 `listMine` + `e2e-close-all` 或策略踢人收尾。
- **刷新边界**：在别的设备上结束这条会话，本机**收不到任何 WS 事件**——`e2e:closed` 只投给两台**绑定**设备，而角标偏偏出现在一台没有绑定的设备上。所以角标只能靠下一次 `GET /conversations` 收敛，客户端不能用 WS 事件去维护它。
- **查询成本固定**：本页私聊对端改成批量查询（一次成员查询 + 一次用户资料查询），再加角标那两次（会话行 + 设备行），查询次数与会话数无关，不再退回逐条 `findOne`。

## 为什么私密会话被排除在推送与全局搜索之外

这两条不是省事，而是同一个不变量的两个推论：**不能让未绑定的设备知道「存在一条加密消息」**。

**离线推送被跳过。** `sendMessage` 里只有 `conv.e2e_mode !== 1` 才调用 `push.notifyNewMessage`。当前的极光推送按 `alias = userId` 分发，一条通知会同时落到该用户所有设备上——包括没有绑定的那台。只要推送发出去了，「某人与某人之间今天有加密消息往来」这个元数据就已经泄露，前面在会话列表 SQL 和消息守卫上做的设备级隔离全部作废。代价是私密会话在对方离线时没有提醒，只能等对方上线后靠 WS 或列表刷新发现。

**全局搜索排除私密会话。** `searchGlobal` 在查询构造里追加：

```sql
NOT EXISTS (SELECT 1 FROM conversations c2
            WHERE c2.id = m.conversation_id AND c2.e2e_mode = 1)
```

两个理由缺一不可：① 密文本身不可搜（服务端没有明文，`MATCH ... AGAINST` 只能命中占位符 `[加密消息]`）；② 更重要的是**命中即泄露**——如果"搜某个词返回 0 条还是返回一条来自私密会话的占位"能被区分，搜索就成了存在性探测信道。同样的道理让 `m.is_encrypted = false` 与 `burn_ttl_seconds IS NULL` 一起出现在过滤链上。

需要与 `e2e_other_device` 区分开的是：那个字段泄露的是「**我自己的**另一台设备上还有一条会话」，属于本人跨设备治理所需的最小信息，并且只回传我自己那一侧的设备信息；它不是把「别人的设备」或消息内容暴露给本设备。

## 相关测试

`test/modules/secret-chat/` 下四个 spec 用替身 repository（不连数据库）验证服务层分支与删除顺序：

- [e2e.service.spec.ts](../../test/modules/secret-chat/e2e.service.spec.ts) — 发起（自聊 400、无共同会话 403、`E2E_PAIR_EXISTS` 带 `conversation_id` / `bound_device_name` / `bound_device_online` / `bound_device_last_seen_at`、成功建两条成员行并 `emitToUsers` 到目标用户）；接受（不存在 404 `E2E_SESSION_GONE`、非成员 403、非 pending 409、过期 410 且删行、成功写 `e2e_device_b` 并推 `[DEV_A, DEV_B]`）；拒绝（发起方 400、删行后推 `e2e:rejected` 给发起设备）；关闭（不存在时**不开事务**即幂等成功、非绑定设备也能关自己的会话、非参与者 403、OSS 先删且回执/墓碑/消息/成员/会话五类全删、pending 撤回推 `request_gone(reason: 'cancelled')`）；`closeSecretChatsBoundTo` 关掉设备绑定的两条会话；`expirePendingRequests` 删超期行；`listMine` 的 `all` / `this` / `other` 三种过滤与 pending 的 `expires_at`；`closeAll` 的 `onlyOtherDevices`；僵尸清理的「设备记录缺失」「8 天未上线」「最近活跃不动」三个分支。构造方式是**位置参数** `new E2eService(dataSource, events, oss, callStub)`，`callStub.endByConversation` 固定返回 0——替身 `dataSource` 不模拟 `calls` 表，因此 ⓪ 的通话收尾在本 spec 里只被「调通了」而没有断言。
- [logout.spec.ts](../../test/modules/secret-chat/logout.spec.ts) — 先 `closeSecretChatsBoundTo('dev-1', 'logout')` 再删设备行、返回 `closed_secret_chats`、无会话时 `closed=0`、关闭抛错不阻塞退出、`deviceId` 为空时不做任何操作。
- [device-cleanup.spec.ts](../../test/modules/secret-chat/device-cleanup.spec.ts) — 三条**管理侧**删设备路径必须回收会话：管理端强制下线（`closeSecretChatsBoundTo('dev-1', 'device_removed')` 且 `invocationCallOrder` 上先于 `Device.delete`）、停用账号（按该用户全部设备逐一回收，随后 `delete({ user_id })`）、注销账号（先回收再删设备）、以及「启用账号（`status='active'`）不回收、不删设备」这条反向断言。
- [conversation-list.spec.ts](../../test/modules/secret-chat/conversation-list.spec.ts) — pending 行的 `e2e_expires_at` 恰好等于 `created_at + PENDING_TTL_DAYS`；active 行为 `null`，但带 `is_bound_device` / `peer_device_id`（非绑定设备视角下 `peer_device_id` 指向发起端）；V7.2 部分锁定 `e2e_other_device` 的**完整对象形状**（含 `last_seen_at` 来自设备行 `last_active_at`）与两类 `null` 分支（无其他设备会话、群会话行），以及私聊对端批量查询（两个会话也只查一次成员、一次用户，`userRepo.findOne` 从未被调用）。

会话策略那两条路径（`single` 踢人、`MAX_DEVICES_PER_USER` 超限淘汰）的回收断言在 [session-policy.spec.ts](../../test/modules/auth/session-policy.spec.ts)：被踢/被淘汰的每台设备都调用一次 `closeSecretChatsBoundTo(deviceId, 'device_removed')`。

⓪ 那一步真正被断言的地方在 [call.service.spec.ts](../../test/modules/call/call.service.spec.ts)：`endByConversation(CONV, 'session_closed')` 结束会话上的通话并推 `call:ended`。测试侧有一个坑：因为 ⓪ 整段在 `try/catch` 里，**漏传第 4 个位置参数**（`callService`）造成的 `TypeError` 会被吞成一条 `logger.warn`，旧用例全绿。给 `E2eService` 增加构造依赖只能靠代码审查发现，不能指望测试失败。

## 改动这条链路时的检查点

- **新增 trigger 要同时改三处**：`SecretChatTrigger` 联合类型、`closeSecretChat` 的权限矩阵分支、以及调用方（如果客户端可显式传入，还要加 `close-all.dto.ts` 白名单）。纯粹的「设备记录被删，会话作废」场景**不要**新造 trigger，复用 `device_removed`。
- **新增任何删除 `devices` 行的代码，必须配一次 `closeSecretChatsBoundTo(deviceId, 'device_removed')`**，并让对应模块 `imports: [E2eModule]`；调用处用 `try/catch` 保证不阻塞主流程，但要清楚「回收失败 + 设备已删」留下的孤儿行只能等 `closeGoneDeviceChats`，而它要等会话创建满 `E2E_DEVICE_GONE_DAYS` 才会捞出——延迟以天计，不是以小时计。
- **不要新增 `device_keys` 之外的第二套「删设备时顺手做的事」清单**：目前 `removeDevice` 做了 `endByDevice` + 删设备公钥，其余五条路径都没做；每加一项能力，先决定它到底属于「删设备」还是「设备下线」。
- **不要为「历史可查」引入 `closed` / `rejected` / `expired` 状态**，也不要加 `e2e_closed_at` / `close_reason` 列：一旦有终态行，`uk_e2e_pair` 不再释放，「可立即重新发起」与「零残留」两个承诺同时失效。
- **新增「按用户列会话 / 取消息」的查询必须复刻可见性判定**（列表 SQL 三段 `OR`、`assertDeviceAccess` / `assertDeviceVisible`、`emitConversationEvent` 的 room 分流、推送与搜索的排除），任何一条绕过都是元数据泄露。除 `e2e:requested` 之外，私密会话的事件一律走 device room。
- **给列表加字段前先问「这是不是把隐藏会话的内容搬到了可见行上」**：`e2e_other_device` 只带 `conversation_id` 与我方旧设备的展示信息，是这条红线的上界；不要把它扩成消息摘要、多条列表或对端设备信息，也不要指望用 WS 事件维护它（未绑定设备收不到 `e2e:closed`）。
- **`hardDelete` 的顺序不要调换**：⓪ 结束通话 → OSS → 回执 → 墓碑 → 消息 → 焚毁设置 → 成员 → 会话行；通知永远在事务提交之后。
- **⓪ 排在 ① 之前是语义性的，不是风格问题**：把通话收尾挪到消息查询之后，`CallService` 在 `finish()` 里写下的通话摘要就会漏删（成为唯一业务表残留）；反过来把 ⓪ 改成「失败即抛出」，一次通话仓储异常就会让一批密文消息永远删不掉。
- **新增构造依赖要按位置追加在末尾**，并同步更新 `E2eModule.imports` 与 `e2e.service.spec.ts` 的 `new E2eService(dataSource, events, oss, callStub)`。由于 ⓪ 的 `try/catch` 会吞掉 `TypeError`，漏改不会让测试变红。

仍然必须如实告知的边界：`conversations` / `messages` / `message_receipts` / `message_tombstones` / `burn_settings` / `conversation_members` 能做到零残留，但 `calls` 表不会——通话行只被置为终态，`conversation_id`、两端设备与时间戳都留在库里。除此之外 MySQL binlog、数据库备份、InnoDB 物理块、Nginx 访问日志、对方设备本地缓存也都不在服务端控制之下，只能靠运维策略（缩短 binlog 保留期、备份加密、日志脱敏）处理。
