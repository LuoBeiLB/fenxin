---
type: workflow
title: 私密会话（Secret Chat）端到端生命周期
description: 设备配对私密会话的完整时序：e2e-request 建 pending 行并广播到目标用户全部设备、接受端绑定 e2e_device_b 转 active、六种 trigger 触发的物理删除——删除前第 ⓪ 步先以 session_closed 收尾进行中的通话，随后删附件/回执/墓碑/消息/焚毁设置/成员/会话行并通知对方设备；device_removed 由所有删设备路径统一经 closeSecretChatsBoundTo 承担，会话列表的 e2e_other_device 角标是「其他设备上还有进行中会话」的唯一出口。
tags: [secret-chat, e2e, workflow, lifecycle, ws-events, hard-delete, cron-cleanup, device-binding]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-12T01:08:11.422Z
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
generated: { by: "openwiki/0.9.0", at: "2026-12-12T01:08:11.422Z" }
---

# 私密会话（Secret Chat）端到端生命周期

本页按时间轴讲一条私密会话从产生到消失的完整过程：谁在哪个接口发起、哪条事件推给哪个 room、状态在哪一步写进 `conversations` 行、active 之后发送要满足什么条件、六种关闭 trigger 分别由谁触发，以及关闭时第 ⓪ 步如何先把会话上进行中的通话以 `session_closed` 收尾、再物理删除整条会话并通知对方设备。

状态字段与可见性的**设计论证**在 [私密会话 — 设备配对与可见性](../concepts/secret-chat-device-binding.md)，会话列表的查询结构与角标推导在 [会话、群组与频道](../architecture/conversations-groups-channels.md)，删设备时的完整级联与顺序差异在 [设备删除级联](device-deletion-cascade.md)，通话侧的状态机在 [通话信令](call-signaling.md)。本页只讲**执行顺序**与**失败/并发语义**，不重复上述专题。

代码集中在 [e2e.service.ts](../../src/modules/e2e/e2e.service.ts)（状态机与清理）、[e2e.controller.ts](../../src/modules/e2e/e2e.controller.ts)（HTTP 入口）、[e2e.constants.ts](../../src/modules/e2e/e2e.constants.ts)（共享常量），外围耦合点分布在 [conversation.service.ts](../../src/modules/conversation/conversation.service.ts)、[message.service.ts](../../src/modules/message/message.service.ts)、[keys.service.ts](../../src/modules/keys/keys.service.ts)、[auth.service.ts](../../src/modules/auth/auth.service.ts) 与 [call.service.ts](../../src/modules/call/call.service.ts)。最后一个耦合点是 V7.0 新增的：`E2eService` 的构造函数是 `(dataSource, events, oss, callService)` 四个**位置参数**，`E2eModule` 为此 `imports: [CallModule]`——因为物理删除前必须结束会话上进行中的通话。

## 一条会话的数据形状

私密会话就是 `conversations` 表里的一行，不是独立实体。相关列在 [conversation.entity.ts](../../src/entities/conversation.entity.ts)，由迁移 [1768200000000-AddSecretChatFields.ts](../../src/database/migrations/1768200000000-AddSecretChatFields.ts) 加入：

| 列 | 含义 |
|---|---|
| `e2e_mode` | `1` = 私密会话；`0` = 普通会话 |
| `e2e_state` | `1` = pending（双方所有设备可见）；`2` = active（仅两台绑定设备可见） |
| `user_a` / `user_b` | 两名参与者，**固定按 `user_id` 字典序**存放 |
| `e2e_device_a` | 发起设备 `devices.id`，创建时即写入 |
| `e2e_device_b` | 接受设备 `devices.id`，**pending 时为 `NULL`** |
| `e2e_pair_key` | STORED 生成列 `LEAST(user_a,user_b):GREATEST(...)`，仅当 `e2e_mode=1 AND e2e_state IN (1,2)` 时非空 |

`e2e_pair_key` 上的唯一索引 `uk_e2e_pair` 是「同一对用户同一时间只允许一条进行中私密会话」的唯一实现方式。因为唯一性挂在**行**上而非状态上，物理删除行就等于释放约束——「关闭后可立即重新发起」是索引语义的副产品，不需要额外业务逻辑。

## 阶段一：发起 → pending 广播 → 接受 → active

```mermaid
sequenceDiagram
    autonumber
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

图：发起与接受的完整时序——唯一一次扇出到「目标用户全部设备」的事件是 `e2e:requested`，此后所有私密会话事件一律走 device room。

### 发起：`POST /conversations/e2e-request`

`device_id` 永远取自 JWT 里的 `AuthPayload.deviceId`，请求体只有 `target_user_id`（UUID 校验）。服务端按顺序做四道检查，任何一道都可能改变前端该走哪条路径：

1. **无设备上下文 → 400**（`!deviceId`），提示重新登录。
2. **对自己发起 → 400**。
3. **无共同会话 → 403**。`assertPeerRelation` 用 `conversation_members` 自联表判断两人是否至少共享一个会话；这条规则保证私密会话不会成为「陌生人骚扰通道」。同一段逻辑在 `KeysService` 里也有一份（被 `AuthService` 用于登录响应），改动时需两处同步。
4. **已有 pending/active → 409 `E2E_PAIR_EXISTS`**。响应体不只报冲突，还带上原会话的定位信息：`conversation_id`、`e2e_state`、`bound_user_id`、`bound_device_id`、`bound_device_name`、`bound_device_online`、`bound_device_last_seen_at`。其中「我的绑定设备」按我在会话里是 `user_a` 还是 `user_b` 决定取 `e2e_device_a` 还是 `e2e_device_b`——这正是 pending 阶段接受方拿到 `null` 的原因。

通过检查后，写入在一个事务里完成：先 `save` 会话行（`type='private'`、`member_count=2`、`e2e_state=1`、`e2e_device_a=deviceId`、`e2e_device_b=null`），再写两条 `conversation_members`。事务提交后才广播：

```ts
this.events.emitToUsers(WS_EVENTS.E2E_REQUESTED, [targetUserId], {
  conversation_id: convId,
  from_user: { id: userId, display_name: null },
  expires_at: expiresAt.toISOString(),
  at: new Date().toISOString(),
});
```

注意这里用的是 **`emitToUsers`（user room）**——这是私密会话唯一一次故意扇出到目标用户全部设备的事件，因为 pending 的语义就是「任意一台设备都可以接受」。`expires_at` 在发起响应与广播里都出现，值等于 `created_at + PENDING_TTL_DAYS`，与列表接口用的 `pendingExpiresAt()` 是同一个函数。

### 接受：`POST /conversations/:id/e2e-accept`

按顺序执行：

1. `requireConversation(id)`——**不存在时抛 404 `E2E_SESSION_GONE` 而不是 500**，前端据此把这条请求从列表里静默移除。
2. `assertParticipant` → 非成员 403 `E2E_NOT_MEMBER`。
3. `e2e_state !== PENDING` → 409 `E2E_STATE_INVALID`（「该请求已被处理」）。
4. `isExpired()`（`created_at` 超过 7 天）→ 先 `hardDelete(..., 'admin', { pendingOnly: true })` 删行，再抛 **410 `E2E_EXPIRED`**。删行与报错的顺序是刻意的：让前端知道这条请求不会自己消失。
5. `UPDATE e2e_state=2, e2e_device_b=deviceId`。catch 里判断 `errno === 1062`（MySQL 唯一键冲突）映射为 409 `E2E_PAIR_EXISTS`，其余原样抛出。

成功后推两条事件：`e2e:accepted` → `emitToDevices([e2e_device_a, deviceId])`（payload 含 `peer_device_id`）；`e2e:request_gone`（`reason: 'accepted'`）→ 接受者的**其余设备**（`otherDeviceIds(userId, deviceId)`），让它们把已处理的 pending 从列表去掉。

### 拒绝：`POST /conversations/:id/e2e-reject`

被邀请方的任意设备可拒，但**发起设备不能拒绝**（`conv.e2e_device_a === deviceId` → 400，提示改用撤回接口）：撤回是对自己的请求收回，拒绝是对别人的请求否定。拒绝直接 `hardDelete(..., 'user', { pendingOnly: true })`，不保留 `rejected` 状态；随后推 `e2e:rejected` 给发起设备、`e2e:request_gone`（`reason: 'rejected'`）给拒绝者的其余设备。返回值是 `SecretChatMutationResult`（`deleted: true` + `deleted_messages`）。

### active 之后：设备维度的强制加密发送

`e2e_state=2` 的会话进入「只能这两台设备收发」的状态，这条约束在发送路径上有两处硬校验，都在 [message.service.ts](../../src/modules/message/message.service.ts) 的 `sendMessage` 里：

1. **设备闸门**：`e2e_state !== 2` → 403 `E2E_STATE_INVALID`；`deviceId` 不在 `{e2e_device_a, e2e_device_b}` 内 → 403 `E2E_NOT_BOUND_DEVICE`。判定写成 `!!params.deviceId && (...)`，**缺参即拒绝（fail-closed）**。
2. **强制加密**：`sender_ephemeral_pubkey` / `cipher_nonce` / `cipher_text` 三个字段必须**同时存在或同时缺省**（半加密 → 400）；私密会话里若三者缺省则 400 `E2E_ENCRYPTION_REQUIRED`。唯一豁免是 `type='call'`——那是 `CallService.writeRecord` 自己写的通话摘要（`语音通话 · 01:23` / `未接听` / `已拒接`），只含时长与状态，服务端必须能明文写入；它在设备闸门之后判定，所以仍要求发送设备是绑定设备。加密消息落库时 `content` 被强制占位为 `[加密消息]`。

发送后的广播走 `emitConversationEvent`：先查 `e2e_mode`，私密会话用 `emitToDevices([a, b])`，普通会话才回落 `emitToUsers(memberIds)`。读路径同样有闸门：`assertDeviceAccess` 在 `listMessages`、`markAsRead`、`recallMessage` 之前执行（`destroy.service.ts` 的 `assertDeviceVisible` 是同一规则的第三个副本）。

关于加密协议本身需要说清边界：**本仓库只负责存取公钥与密文**，X25519 密钥协商、HKDF 派生、AES-256-GCM 加解密全部在客户端完成。服务端能看到的是会话存在性、两台绑定设备 ID、消息条数、时间戳与密文长度——这些元数据只能靠关闭后的物理删除把落库的部分清掉。

### 对端公钥：`GET /keys/device/:conversationId`

客户端准备加密前需要对方设备的身份公钥。路径参数是 **`conversationId` 而不是对方的 `userId`/`deviceId`**，服务端从会话行反查对方设备（[keys.controller.ts](../../src/modules/keys/keys.controller.ts) → `KeysService.getPeerDeviceKey`）：会话不存在 → 404；`e2e_mode !== 1` → 400；`e2e_state !== 2` → 404「私密会话尚未建立」（pending 阶段根本没有对方设备）；调用者必须是绑定设备之一，否则 403；对方未上传公钥 → 404。上传端 `POST /keys/device` 的 `device_id` 也从 JWT 取，并对公钥做 `normalizePubkey`（去掉 base64 尾部 `=`），否则同一把钥匙的 padding 差异会被客户端 TOFU 判成「密钥轮换」。密钥服务全貌见 [设备级密钥服务](../clients/keys-service.md)。

## 谁能看见这条会话：列表过滤、过期时间与一个角标

私密会话的可见性判定有多个消费点（会话列表 SQL、会话详情、消息读写、销毁确认、事件广播、推送与全局搜索），**查询构造与字段推导的细节不在此重复**，见 [会话、群组与频道](../architecture/conversations-groups-channels.md) 与 [设备配对与可见性](../concepts/secret-chat-device-binding.md)。与生命周期直接相关的只有三条：

- **列表只列「本设备有权访问」的会话**：pending 行对双方所有设备可见（作为请求），active 行只在 `e2e_device_a` / `e2e_device_b` 命中当前设备时出现；会话详情对 active 行做同样的绑定判定，不满足直接 403。
- **过期时间只由服务端算**：pending 行在列表与详情里都返回 `e2e_expires_at = pendingExpiresAt(created_at)`（即 `created_at + PENDING_TTL_DAYS`，默认 7 天），active 行固定为 `null`；常量与函数只在 [e2e.constants.ts](../../src/modules/e2e/e2e.constants.ts) 一处定义，因此不存在「服务端 7 天、前端算出 3 天」。
- **`e2e_other_device` 是「其他设备上还有进行中会话」的唯一出口**：active 行被 SQL 过滤掉，列表里没有任何别的字段能表达这件事，所以角标挂在**对端用户**维度上（一次批量查询、排除当前设备、按 `peerId` 聚合），并带上 `conversation_id` / `device_id` / `device_name` / `device_type` / `online` / `last_seen_at`。前端点「结束」时用这个 `conversation_id` 调 `POST /conversations/{id}/e2e-close`——它能成立，正是靠下节「参与者任意设备可关闭」的权限放宽；一旦权限收紧回去，角标就变成一个点不动的按钮。

## 阶段二：关闭 = 物理删除

所有终止动作都走同一个私有方法 `hardDelete`，顺序是硬约束而非风格问题：**删任何表行之前，先有一步 ⓪ 的通话收尾**。

### 第 ⓪ 步：先以 `session_closed` 结束会话上进行中的通话

`hardDelete` 的第一件事是：

```ts
// ⓪ V7.0：会话关闭时先结束其上进行中的通话（幂等，无通话时为空操作）
try {
  await this.callService.endByConversation(conversationId, 'session_closed');
} catch (err: any) {
  this.logger.warn(`end calls failed conversation=${conversationId} err=${err?.message || err}`);
}
```

三点必须记住：

- **失败不阻塞删除**：整段包在 `try/catch` 里，异常只记一条 `logger.warn`，随后照常删附件与表行。反向选择的代价是「会话行已经不存在、对端却还停在 `ringing`/`active`」——客户端会守着一个永远等不到信令的会话；而通话行不含媒体与明文，留一条 `ended` 记录远好于留一条删不掉的密文消息。
- **⓪ 必须排在消息 SELECT 之前**：`CallService.finish()` 结束通话时会经 `writeRecord` 往这个会话写一条通话摘要（`sendMessage({ type: 'call', deviceId: caller_device_id })`）。如果把 ⓪ 挪到 ① 之后，这条刚写入的摘要就不在待删 id 列表里，成为整条流程唯一的业务表残留——[call-signaling.md](call-signaling.md) 里「私密会话关闭时通话记录不会留存」的结论正是这个顺序的自然结果，而不是额外写了一段清理代码。
- **`calls` 行本身从不被删**：`endByConversation` 只查 `ringing`/`active` 的行，把 `active` 置 `ended`、`ringing` 置 `missed`，写 `end_reason='session_closed'` 与 `ended_at`，然后推 `call:ended` 并写摘要，全程没有 `DELETE`。无进行中通话时是空操作，所以幂等关闭路径（会话行已不存在）也安全——注意那种情况下 ⓪ 根本不会跑，因为 `closeSecretChat` 在拿到 `null` 时就返回了。

### 随后：附件 → 表行 → 通知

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
    J --> K["提交后 emitToDevices 通知两台绑定设备"]
```

图：`hardDelete` 的完整删除顺序——第 ⓪ 步结束通话发生在任何表行被删之前，通知发生在事务提交之后。

- **附件必须先删**：OSS 对象地址只存在于消息行上，行删了就永远拿不到 URL。附件删除在事务**之外**，OSS 失败不回滚数据库（宁可留下孤儿对象，也不能卡住删除链路）。
- **回执用消息 id 列表删**，且必须在删消息之前，否则子查询为空。
- **通知必须在事务提交之后**，否则回滚时已经把「会话已结束」推给了对方。通知目标固定是删除前记下的 `[e2e_device_a, e2e_device_b].filter(Boolean)`，走 `emitToDevices`（device room）；本地明文缓存（客户端 `bm_e2e_pt` 之类）的清除完全依赖这条事件，服务端删库不会通知到没连线的设备。
- **不写 `audit_logs`、不写 `destroy_reason`、不打带会话/用户 ID 的日志**——审计表同样能反推出「某天有人开过私密会话」。
- **关闭幂等**：`closeSecretChat` 先 `loadConversation`（返回 `null` 而非抛错），拿不到行就直接返回 `deleted: true, deleted_messages: 0`，连事务都不开。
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

## 六种 trigger 与触发调用方

`SecretChatTrigger` 联合类型定义在 [e2e.service.ts](../../src/modules/e2e/e2e.service.ts) 顶部。六种 trigger 无一例外都汇到同一个 `hardDelete`，因此**协议上不存在「删行但不结束通话」的入口**：

| trigger | 触发调用方 | 入口 / 调度 | 覆盖范围 | 关闭事件 |
|---|---|---|---|---|
| `user` | 用户在任意设备主动关闭；被邀请方 `reject` 也复用这一标签 | `POST /conversations/:id/e2e-close`（硬编码 `'user'`）、`rejectSecretChat` | 单个会话 | active → `e2e:closed`；pending → `e2e:request_gone(reason: 'cancelled')` |
| `device_removed` | **所有删设备路径**统一调用 `closeSecretChatsBoundTo(deviceId, 'device_removed')`：`AuthService.removeDevice`、`AuthService.logout`（经 `removeDevice` 再跑一次）、`AuthService.applySessionPolicy` 的 `single` 踢人与设备上限淘汰两处（经私有封装 `closeSecretChatsOf`）、`AdminMessageService.forceOfflineDevice`、`AccountService.closeSecretChatsOfUser`（停用 / 注销账号时逐台设备） | `POST /auth/devices/:deviceId/offline`、`POST /auth/logout`、登录流程内的会话策略、`POST /admin/devices/:deviceId/offline`、`POST /accounts/:id/toggle-status`、`DELETE /accounts/:id` | 该**设备**绑定的全部会话 | `e2e:closed`（pending 行则是 `e2e:request_gone(reason: 'cancelled')`） |
| `logout` | 服务端退出登录兜底 | `POST /auth/logout` → `AuthService.logout` → `closeSecretChatsBoundTo(deviceId, 'logout')` | 该**设备**绑定的全部会话 | `e2e:closed` |
| `device_change` | 新设备登录后清理旧设备会话（前端显式传） | `POST /conversations/e2e-close-all` 的 `reason` 白名单之一 → `closeAll` | 我名下全部（可 `only_other_devices`） | `e2e:closed` |
| `device_gone` | 僵尸会话扫描 | `@Cron('0 * * * *')` `closeGoneDeviceChats()` | 绑定设备记录消失或超期未活跃的 pending/active 行 | `e2e:closed` |
| `admin` | pending 过期清理；`acceptSecretChat` 发现已过期时的即时删行 | `@Cron('*/10 * * * *')` `expirePendingRequests()`、`acceptSecretChat` 的过期分支 | 超期 pending | `e2e:request_gone(reason: 'expired')` |

三条补充：

- 客户端只能通过 DTO 白名单显式传 `user` / `logout` / `device_change`（[close-all.dto.ts](../../src/modules/e2e/dto/close-all.dto.ts) 的 `@IsIn`）；`device_removed` / `device_gone` / `admin` 是服务端内部标签。
- `admin` 虽在类型注释里写作「管理员强制 / pending 过期清理」，但仓库里**没有**走这一档的管理端入口：管理端强制下线设备走的是 `device_removed`，`admin` 只出现在上面两个代码内调用点。
- 五条删设备路径的**顺序并不统一**：`AuthService.removeDevice` 先删 `devices` 行再回收会话，其余四条（`applySessionPolicy` 两条分支、`AdminMessageService.forceOfflineDevice`、`AccountService` 的停用/注销）都是先回收会话再删行；[device-cleanup.spec.ts](../../test/modules/secret-chat/device-cleanup.spec.ts) 用 `mock.invocationCallOrder` 钉住后者的「先关会话再删行」。逐入口推演见 [设备删除级联](device-deletion-cascade.md)。

### 一条设备清理通道的完整时序

```mermaid
sequenceDiagram
    autonumber
    participant Caller as 删设备的调用方
    participant E2E as E2eService
    participant DB as conversations 等表
    participant Call as CallService
    participant OSS as OssService
    participant WS as EventsGateway
    participant Peer as 两台绑定设备
    Caller->>E2E: closeSecretChatsBoundTo(deviceId, device_removed)
    E2E->>DB: 查 e2e_device_a 或 e2e_device_b 命中的 pending/active 行
    loop 每条命中会话
        E2E->>E2E: closeSecretChat 授权（参与者或绑定设备）
        E2E->>Call: ⓪ endByConversation(id, session_closed) 失败只 warn
        E2E->>DB: ① 取消息行上的 file_url / file_original_url
        E2E->>OSS: 逐条 deleteByUrl（事务外）
        E2E->>DB: ②③④⑤⑥⑦ 回执、墓碑、消息、焚毁设置、成员、会话行（一个事务）
        E2E->>WS: e2e:closed trigger=device_removed，或 pending 的 request_gone
        WS-->>Peer: 发往两台绑定设备的 device room
    end
```

图：`device_removed` 通道——调用方可以是五条删设备路径中的任意一条，收敛点都是 `closeSecretChatsBoundTo`，每条会话都完整走一遍 ⓪ → ① → ②–⑦ → 通知。

### 关闭的权限矩阵

`closeSecretChat` 的授权按 trigger 分档，非 `admin` 时逐档判定：

| trigger 分类 | 允许的操作者 |
|---|---|
| `user` / `logout` / `device_change`（selfService） | 会话参与者（`user_a` 或 `user_b`）的**任意设备** |
| `device_removed` / `device_gone`（serverCleanup） | 参与者**或**绑定设备（服务端按设备维度清理） |
| `admin` | 跳过全部检查 |
| 其他（未来新增而未更新的 trigger） | 仅绑定设备 |

不满足则 403 `E2E_NOT_BOUND_DEVICE`。把 selfService 放宽到「参与者任意设备」是为了解开换设备死锁：关闭只做物理删除 + 通知，不泄露任何密文，而旧设备可能已经丢失。另外 `e2e_mode !== 1` 直接 400「不是私密会话」，避免误用关闭接口删掉普通会话。

### 关闭时的通知分流

关闭前先记下 `wasPending` 与 `notifyDevices`，**删除完成后**按状态分流：

- `wasPending` → `e2e:request_gone`，`reason` 为 `'expired'`（trigger 是 `admin`）或 `'cancelled'`（其余，即撤回 / 设备清理）。
- `wasActive` → `e2e:closed`，payload 带 `trigger`，让客户端区分「对方主动结束」「对方设备被踢」「换设备清理」与「僵尸清理」。

## 阶段三：清理通道与并发语义

五条清理通道按触发时机排序如下：

| 通道 | 时机 | 范围 / 批量上限 | 单条失败处理 |
|---|---|---|---|
| 退出登录 | 用户点退出 | 该设备全部绑定会话 | `AuthService.logout` 用 `try/catch` 包住，失败不阻塞退出，`closed_secret_chats` 记 0 |
| 删设备（五条入口） | 下线 / 被踢 / 策略淘汰 / 管理端强制 / 停用 / 注销 | 该设备全部绑定会话（停用与注销逐台设备） | 各调用方各自 `try/catch` + 告警，失败不阻塞删设备与审计 |
| pending 过期 | 每 10 分钟（`@Cron('*/10 * * * *')`） | `limit(200)` | 无逐条保护，中途抛错时剩余超期行留到下一个窗口 |
| 僵尸扫描 | 每小时整点（`@Cron('0 * * * *')`） | `limit(200)`，按 `created_at ASC` | 逐条 `try/catch` + `logger.warn`，不影响其余 |
| 批量结束 | 用户 / 前端显式调用 | 我名下全部（可只限其它设备） | 逐条 `try/catch` + `logger.warn`，失败项不进 `conversation_ids` |

最后一列有两种截然不同的粒度，别混为一谈：`closeSecretChatsBoundTo`（设备清理通道共用）的循环里**没有**逐条 `try/catch`，任一条抛错会中断剩余会话，再由调用方那个 `try/catch` 把整批计为失败——`closed_secret_chats` 归 0，尽管前几条已经删掉且已广播。只有 `closeAll` 和 `closeGoneDeviceChats` 是逐条 catch。

### 退出登录（`logout`）

```mermaid
sequenceDiagram
    autonumber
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
        AuthS->>E2E: closeSecretChatsBoundTo(deviceId, logout)
        E2E->>DB: 查该设备绑定的 e2e 会话 → 逐条 closeSecretChat
        E2E->>E2E: hardDelete 第 ⓪ 步 → endByConversation(session_closed)
        E2E->>DB: 删附件与全部表行
        E2E->>Peer: e2e:closed trigger=logout
        E2E-->>AuthS: 已关闭数量
        AuthS->>AuthS: removeDevice（删设备行 → endByDevice → 再跑一次 device_removed 清理 + 删设备公钥 → 失效鉴权缓存）
        AuthS->>AuthS: audit.log(action='logout')
        AuthS-->>C: closed_secret_chats
    end
```

三个容易忽略的细节：

- `logout` 内部删设备记录**调用的就是 `removeDevice`**，所以 `device_removed` 分支的清理会再跑一遍。第二次调用时相关会话行已经不存在，`closeSecretChatsBoundTo` 查不到行，返回 0——**重复清理是无害的**，不需要额外去重逻辑。
- 会话清理在 `try/catch` 里：`closeSecretChatsBoundTo` 抛错时 `closed` 保持 0，但**设备记录仍然删除、审计仍然写入**（[logout.spec.ts](../../test/modules/secret-chat/logout.spec.ts) 明确守这一条）。理由是「退出登录」是用户意图，不能被治理任务阻塞。
- **通话的收尾顺序与 `removeDevice` 相反**：`logout` 先 `closeSecretChatsBoundTo(deviceId, 'logout')`（内部 `hardDelete` → ⓪，记 `session_closed`）再 `removeDevice`，后者里的 `endByDevice` 只能覆盖其余会话里的通话（记 `peer_offline`）。而 `POST /auth/devices/:deviceId/offline` 直接走 `removeDevice`：`endByDevice` 先跑，私密会话里的通话此时已不是 live 状态，因此那一侧恒为 `peer_offline`。完整推演见 [认证与设备会话](auth-and-device-sessions.md)。

### pending 过期（`admin`，`@Cron('*/10 * * * *')`）

`expirePendingRequests` 每 10 分钟扫一次 `e2e_mode=1 AND e2e_state=1 AND created_at < now - 7d`，`limit(200)`，逐条 `closeSecretChat(id, user_a ?? '', '', 'admin')`。注意传入的 `deviceId` 是空串——`admin` trigger 跳过权限判定，不需要真实设备上下文。

同一条「7 天」规则在 `acceptSecretChat` 里还有一份即时判定：如果定时任务还没跑到但请求已经超期，接受动作本身会先 `hardDelete` 删行再抛 410，避免用户接受一条「技术上已过期」的请求。

### 僵尸会话扫描（`device_gone`，`@Cron('0 * * * *')`）

`closeGoneDeviceChats` 每小时整点跑一次，分两步：

1. **SQL 预筛**：`e2e_mode=1 AND e2e_state IN (1,2) AND created_at < now - E2E_DEVICE_GONE_DAYS`，`limit(200)`，按 `created_at ASC`。先按创建时间粗筛是保守做法；代价是「刚创建但绑定设备记录已被删除」的会话不会在这一步立刻被捞出，期间的兜底是设备下线联动与用户主动关闭。
2. **内存判定**：批量查出所有涉及的 `devices` 行（`devMap`），对每台绑定设备判「已消失」或「最后活跃时间早于 cutoff」（取 `last_active_at ?? online_at ?? created_at`）。**任一台**命中即 `closeSecretChat(id, user_a, e2e_device_a, 'device_gone')`；pending 行只有 `e2e_device_a` 一台参与判定。

`E2E_DEVICE_GONE_DAYS` 从环境变量读取（`deviceGoneDays()`），`parseInt` 后非有限值或 ≤0 一律回落 7。

### 两条定时通道的时序

```mermaid
sequenceDiagram
    autonumber
    participant Sched as 调度器
    participant E2E as E2eService
    participant DB as conversations / devices
    participant Call as CallService
    participant Peer as 两台绑定设备
    Sched->>E2E: expirePendingRequests 每 10 分钟
    E2E->>DB: 选 state=1 且 created_at 早于 now-7d，limit 200
    loop 每条超期 pending
        E2E->>E2E: closeSecretChat(id, user_a, 空串, admin)
        E2E->>Call: ⓪ endByConversation(id, session_closed)
        E2E->>DB: 删附件与全部表行
        E2E->>Peer: e2e:request_gone reason=expired
    end
    Sched->>E2E: closeGoneDeviceChats 每小时整点
    E2E->>DB: 选 state IN (1,2) 且 created_at 早于 now-E2E_DEVICE_GONE_DAYS，limit 200
    E2E->>DB: 批量读涉及的 devices 行
    loop 每条命中僵尸判定的会话
        E2E->>E2E: closeSecretChat(id, user_a, device_a, device_gone)
        E2E->>Call: ⓪ endByConversation(id, session_closed)
        E2E->>DB: 删附件与全部表行
        E2E->>Peer: e2e:closed trigger=device_gone
    end
```

图：两条定时通道都以「逐条走完整的 `closeSecretChat` → ⓪ → 物理删除 → 通知」收尾，差别只在筛选条件、trigger 标签与失败粒度。

### 批量结束（`POST /conversations/e2e-close-all`）

`closeAll` 先 `listMine(userId, { deviceId, boundDevice: onlyOtherDevices ? 'other' : 'all' })` 拿到会话 ID 列表，再逐条 `closeSecretChat`。**单条失败只 `logger.warn`，不阻塞其余**；失败项不出现在返回的 `conversation_ids` 里，因此 `closed` 一定等于 `conversation_ids.length`，`deleted_messages` 是成功项的累加。

### `listMine`：让用户看得见自己的旧会话

`GET /conversations/e2e-mine?bound_device=all|this|other` 是上述多条通道共同的数据源，它**不按当前设备过滤**，而是列出该用户名下全部 `e2e_mode=1 AND e2e_state IN (1,2)`（`limit(200)`，按 `created_at DESC`），然后在内存里按 `bound_device` 二次筛选：

- `this`：`bound_device_id === deviceId`；
- `other`：`bound_device_id` 非空但 `!is_bound_device`（含已丢失的旧设备）；
- `all`：不过滤。

每条记录里的 `bound_device_*` 是**我在会话上绑定的那台设备**（我为 `user_a` 取 `e2e_device_a`，为 `user_b` 取 `e2e_device_b`），并附带 `device_browser`（无则 `null`）与 `as_of`（服务端当前时间，前端算「几天前」必须用它）；pending 行还会返回 `expires_at`。

这份数据被复用在四处：登录响应里的 `e2e_on_other_devices`（`boundDevice: 'other'`，查询失败 `.catch(() => [])` 返回空数组，**绝不阻塞登录**）、退出登录前的「将结束 N 个加密聊天」提示、新设备登录提示、锁面板的「其他设备的加密聊天」。它与会话列表里的 `e2e_other_device` 角标是两条独立出口：前者只在 `e2e-mine` 里返回一条条会话，后者挂在 `GET /conversations` 的**对端行**上。

## 为什么私密会话被排除在推送与全局搜索之外

这两条不是省事，而是同一个不变量的两个推论：**不能让未绑定的设备知道「存在一条加密消息」**。

**离线推送被跳过。** `sendMessage` 里只有 `conv.e2e_mode !== 1` 才调用 `push.notifyNewMessage`。当前的极光推送按 `alias = userId` 分发，一条通知会同时落到该用户所有设备上——包括没有绑定的那台。只要推送发出去了，「某人与某人之间今天有加密消息往来」这个元数据就已经泄露，前面在会话列表 SQL 和消息守卫上做的设备级隔离全部作废。

**全局搜索排除私密会话。** `searchGlobal` 在查询构造里追加 `NOT EXISTS (SELECT 1 FROM conversations c2 WHERE c2.id = m.conversation_id AND c2.e2e_mode = 1)`。两个理由缺一不可：① 密文本身不可搜（服务端没有明文，`MATCH ... AGAINST` 只能命中占位符 `[加密消息]`）；② 更重要的是**命中即泄露**——如果「搜某个词返回 0 条还是返回一条来自私密会话的占位」能被区分，搜索就成了存在性探测信道。

## 相关测试

`test/modules/secret-chat/` 下四个 spec 用替身 repository（不连数据库）验证服务层分支、字段计算与删除顺序：

- [e2e.service.spec.ts](../../test/modules/secret-chat/e2e.service.spec.ts) — 发起（自聊 400、无共同会话 403、`E2E_PAIR_EXISTS` 带 `conversation_id` 与绑定设备信息、成功建两条成员行并 `emitToUsers` 到目标用户）；接受（不存在 404 `E2E_SESSION_GONE`、非成员 403、非 pending 409、过期 410 且删行、成功推 `[DEV_A, DEV_B]`）；拒绝（发起方 400、删行后推 `e2e:rejected`）；关闭（不存在时**不开事务**即幂等成功、非绑定设备也能关自己的会话、非参与者 403、OSS 先删且回执/墓碑/消息/成员/会话五类全删、pending 撤回推 `request_gone(reason: 'cancelled')`）；`closeSecretChatsBoundTo` 关掉设备绑定的两条会话；`expirePendingRequests` 删超期行；`listMine` 的 `all` / `this` / `other` 三种过滤与 pending 的 `expires_at`；`closeAll` 的 `onlyOtherDevices`；僵尸清理的「设备记录缺失」「8 天未上线」「最近活跃不动」三个分支。构造方式是**位置参数** `new E2eService(dataSource, events, oss, callStub)`，`callStub.endByConversation` 固定返回 0——替身 `dataSource` 不模拟 `calls` 表，因此 ⓪ 在本 spec 里只被「调通了」而没有断言。
- [logout.spec.ts](../../test/modules/secret-chat/logout.spec.ts) — 先 `closeSecretChatsBoundTo('dev-1', 'logout')` 再删设备行、返回 `closed_secret_chats`、无会话时 `closed=0`、关闭抛错不阻塞退出（仍删行、仍写审计）、`deviceId` 为空时不做任何操作。
- [device-cleanup.spec.ts](../../test/modules/secret-chat/device-cleanup.spec.ts) — 锁「删设备前先回收会话」：管理员强制下线与注销账号用 `mock.invocationCallOrder` 断言关闭调用早于 `delete`；停用账号断言按该用户全部设备逐台 `closeSecretChatsBoundTo('dev-N', 'device_removed')` 后按 `user_id` 批量删；启用账号断言两者都不发生。
- [conversation-list.spec.ts](../../test/modules/secret-chat/conversation-list.spec.ts) — pending 行的 `e2e_expires_at` 恰好等于 `created_at + PENDING_TTL_DAYS`（并断言差值等于该常量对应的毫秒数），active 行为 `null` 但带 `is_bound_device` / `peer_device_id`；`e2e_other_device` 命中时挂在对端行上并带 `conversation_id` / 设备名 / 在线态 / `last_seen_at`，没有时为 `null`，群会话恒 `null`；私聊对端改为批量查询（两个会话只查一次成员、一次用户）。用例自己注明：真实的可见性过滤在 SQL 里，替身只校验字段计算。

⓪ 那一步真正被断言的地方在 [call.service.spec.ts](../../test/modules/call/call.service.spec.ts)：`endByConversation(CONV, 'session_closed')` 结束会话上的通话并推 `call:ended`。测试侧有一个坑：因为 ⓪ 整段在 `try/catch` 里，**漏传第 4 个位置参数**（`callService`）造成的 `TypeError` 会被吞成一条 `logger.warn`，旧用例全绿。给 `E2eService` 增加构造依赖只能靠代码审查发现，不能指望测试失败。

## 改动这条链路时的检查点

- **新增 trigger 要同时改三处**：`SecretChatTrigger` 联合类型、`closeSecretChat` 的权限矩阵分支、以及调用方（如果客户端可显式传入，还要加 `close-all.dto.ts` 白名单）。
- **不要为「历史可查」引入 `closed` / `rejected` / `expired` 状态**，也不要加 `e2e_closed_at` / `close_reason` 列：一旦有终态行，`uk_e2e_pair` 不再释放，「可立即重新发起」与「零残留」两个承诺同时失效。
- **任何新增的删设备路径都必须调用 `closeSecretChatsBoundTo(deviceId, 'device_removed')`**（照现有写法走 `AuthService.closeSecretChatsOf` 或直接调用），失败只告警不阻塞主流程。漏掉这一步不会立刻报错：会话行还在，但没有任何设备能看见它，同一对用户从此被 409 `E2E_PAIR_EXISTS` 永久挡住，直到 `device_gone` 扫描把它捞走。
- **`e2e_other_device` 角标不能删、也不能改挂到会话行上**：active 行对非绑定设备不可见，它是「对端在我其他设备上还有进行中会话」的唯一出口，也是新设备结束旧会话的入口。它与「参与者任意设备可关闭」的权限放宽是一对，任何一侧收紧都会让角标变成点不动的按钮。
- **新增「按用户列会话 / 取消息」的查询必须复刻可见性判定**（列表 SQL、`assertDeviceAccess` / `assertDeviceVisible`、`emitConversationEvent` 的 room 分流、推送与搜索的排除）；除 `e2e:requested` 之外，私密会话的事件一律走 device room。查询构造与字段口径见 [会话、群组与频道](../architecture/conversations-groups-channels.md)。
- **`hardDelete` 的顺序不要调换**：⓪ 结束通话 → OSS → 回执 → 墓碑 → 消息 → 焚毁设置 → 成员 → 会话行；通知永远在事务提交之后。
- **⓪ 排在 ① 之前是语义性的，不是风格问题**：挪到消息查询之后，`CallService.finish()` 写下的通话摘要就会漏删；反过来把 ⓪ 改成「失败即抛出」，一次通话仓储异常就会让一批密文消息永远删不掉。
- **两条定时任务的 `@Cron` 表达式要与本页一致**：pending 过期是 `*/10 * * * *`（每 10 分钟），僵尸扫描是 `0 * * * *`（每小时整点）。改调度时同步改这里的表格与图示，否则运维按文档排查会找错任务。
- **新增构造依赖要按位置追加在末尾**，并同步更新 `E2eModule.imports` 与 `e2e.service.spec.ts` 的 `new E2eService(dataSource, events, oss, callStub)`。由于 ⓪ 的 `try/catch` 会吞掉 `TypeError`，漏改不会让测试变红。

仍然必须如实告知的边界：`conversations` / `messages` / `message_receipts` / `message_tombstones` / `burn_settings` / `conversation_members` 能做到零残留，但 `calls` 表不会——通话行只被置为终态，`conversation_id`、两端设备与时间戳都留在库里。除此之外 MySQL binlog、数据库备份、InnoDB 物理块、Nginx 访问日志、对方设备本地缓存也都不在服务端控制之下，只能靠运维策略（缩短 binlog 保留期、备份加密、日志脱敏）处理。
