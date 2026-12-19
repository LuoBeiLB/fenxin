---
type: concept
title: 私密会话与设备绑定 — e2e 状态机与设备级可见性
description: 私密会话就是一条绑定了 devices.id 一对的 conversations 行，e2e_mode=1 加 e2e_state 决定谁能在会话列表、消息读写、销毁确认、全局搜索与通话里看见它；终止一律物理删除该行，因此没有 closed/rejected/expired 状态；会话列表还会按「对端用户」聚合出 V7.2 的 e2e_other_device 角标（我与该对端的进行中加密会话绑在我的另一台设备上），而任何删设备路径都必须在删行前 closeSecretChatsBoundTo，否则会话行变僵尸并对双方不可见、同对用户再撞 E2E_PAIR_EXISTS。
tags: [secret-chat, e2e, device-binding, conversation-visibility, call-authorization, physical-delete, device-keys, e2e-other-device]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-19T13:49:47.487Z
sources:
  - id: openwiki-source-cc0b101db5f3a323263f5adc
    resource: repo://docs/CALL_ENCRYPTION.md
  - id: openwiki-source-2af3421ebc474ea55fea8a3b
    resource: repo://openapi.yaml
  - id: openwiki-source-ed9b407405655e68c13269bd
    resource: repo://src/database/migrations/1768200000000-AddSecretChatFields.ts
  - id: openwiki-source-9f991ebb83807504634c9aa6
    resource: repo://src/entities/conversation.entity.ts
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-a7de1fad895495e358b88462
    resource: repo://src/modules/conversation/conversation.service.ts
  - id: openwiki-source-e9ca6282b4d9f03fc384da33
    resource: repo://src/modules/e2e/dto/response.ts
  - id: openwiki-source-13db5825060476e47f46223e
    resource: repo://src/modules/e2e/e2e.constants.ts
  - id: openwiki-source-ea10549cefe90ee13bd7f4bc
    resource: repo://src/modules/e2e/e2e.controller.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-b22936119c2d1b66a59a14b9
    resource: repo://src/modules/keys/keys.service.ts
  - id: openwiki-source-7cd0ae86db11d0b3c3dd8376
    resource: repo://src/modules/message/destroy.service.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-62d1e4c91f9ac93591b6e58c
    resource: repo://test/modules/call/call.service.spec.ts
  - id: openwiki-source-a3cd4796809f2b6b54a28510
    resource: repo://test/modules/secret-chat/conversation-list.spec.ts
  - id: openwiki-source-edf6bb1282a7491be8dce4cc
    resource: repo://test/modules/secret-chat/device-cleanup.spec.ts
  - id: openwiki-source-9650c0c37ad5cdcf1438bc12
    resource: repo://test/modules/secret-chat/e2e.service.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-19T13:49:47.487Z" }
---

# 私密会话与设备绑定 — e2e 状态机与设备级可见性

私密会话（Secret Chat）不是「加密的私聊」，而是**绑定到两台具体设备**的会话：一条私密会话 = 发起设备 `A1` ↔ 接受设备 `B2`。两端各自的其余设备与这条会话没有关系——会话列表查不到、消息读写被拒、销毁确认被拒、全局搜索不命中，也不能发起或接听这通电话。

绑定关系不是独立实体，而是 `conversations` 行上的几列：`e2e_mode` / `e2e_state` / `e2e_device_a` / `e2e_device_b`（字段定义见 [conversation.entity.ts](../../src/entities/conversation.entity.ts)，列由迁移 [1768200000000-AddSecretChatFields.ts](../../src/database/migrations/1768200000000-AddSecretChatFields.ts) 加入）。本页只讲**绑定与可见性语义**：谁看得见、谁读写得了、谁呼得通、关闭为什么等于删行、以及为了解开「换设备后旧会话关不掉」放宽了哪些权限。

生命周期与接口执行顺序、失败与并发语义在 [私密会话生命周期](../workflows/secret-chat-e2e.md)；通话的状态机、接口与限流在 [通话信令](../workflows/call-signaling.md)；通话的密钥边界在 [通话加密边界](./call-encryption-boundary.md)；设备维度的公钥在 [设备公钥服务](../clients/keys-service.md)。

## 绑定的数据形状

| 列 | 含义 |
|---|---|
| `e2e_mode` | `1` = 设备配对私密会话；`0` = 普通会话（全部成员的所有设备可见） |
| `e2e_state` | `1` = pending（待接受，双方**所有**设备可见，当作一条「请求」）；`2` = active（只有两台绑定设备可见）；`0` = 非私密 |
| `e2e_device_a` | 发起设备 `devices.id`，建行时即写入 |
| `e2e_device_b` | 接受设备 `devices.id`，**pending 时为 `NULL`**，接受那一刻写入当前设备 |
| `user_a` / `user_b` | 两名参与者，固定按 `user_id` 字典序存放（供唯一约束使用） |
| `e2e_pair_key` | STORED 生成列 `LEAST(user_a,user_b):GREATEST(...)`，**仅当** `e2e_mode=1 AND e2e_state IN (1,2)` 时取值，否则 `NULL` |

```mermaid
stateDiagram-v2
    [*] --> PENDING: A 设备发起 e2e-request
    PENDING --> ACTIVE: B 的某台设备 e2e-accept，绑定为 e2e_device_b
    PENDING --> [*]: 拒绝 / 撤回 / 7 天过期（三者都是删除行）
    ACTIVE --> [*]: 任一方关闭 / 绑定设备移除 / 僵尸清理 / 管理员强制（也都是删除行）
```

图注：状态只有 pending 与 active 两个，「结束」不是状态而是**行不存在**。

`e2e_pair_key` 上的唯一索引 `uk_e2e_pair` 是「同一对用户同一时间只允许一条进行中私密会话」的唯一实现方式：NULL 不参与唯一性，因此普通会话与已结束的会话不受约束。因为唯一性挂在**行**上而不是状态上，物理删除行就等于释放约束——「关闭后可立即重新发起」是索引语义的副产品，不是额外业务规则。另有 `idx_e2e_state (e2e_mode, e2e_state)`（列表过滤用）与 `idx_e2e_devices (e2e_device_a, e2e_device_b)`（按设备反查用）。

业务侧只在两处与这条约束交互：`requestSecretChat` 先用 `findActiveOrPending` 做一次友好预检并抛 409 `E2E_PAIR_EXISTS`；并发穿透预检时，`acceptSecretChat` 的 `UPDATE` 撞上 errno 1062 也翻译成同一个 409。这两处都是「让索引语义有个可读的错误」而非另立规则。

## 可见性：所有出口复用同一判定

「谁能看见这条会话」不是靠一个中间件拦住的，而是分散在若干必须保持同步的判定点。规则只有一条：`e2e_mode=1` 时，pending 对双方所有设备可见，active 只对 `e2e_device_a` / `e2e_device_b` 可见。任何一处漏改都会泄露「某人和某人有过私密会话」这条元数据。

| 出口 | 位置 | 行为 |
|---|---|---|
| 会话列表 | [conversation.service.ts](../../src/modules/conversation/conversation.service.ts) `listMyConversations` | SQL 三段 `OR`：`e2e_mode = 0` 放行 / pending 且 `:uid IN (user_a,user_b)` 放行 / active 且 `:deviceId IN (e2e_device_a, e2e_device_b)` 放行；另有按对端聚合的 `e2e_other_device` 角标，见下 |
| 单个会话 | 同上 `getConversation` | active 且当前 `deviceId` 不是绑定设备 → 403 |
| 消息读写 | [message.service.ts](../../src/modules/message/message.service.ts) `assertDeviceAccess` / `sendMessage` | pending → 403 `E2E_STATE_INVALID`；非绑定设备 → 403 `E2E_NOT_BOUND_DEVICE` |
| 销毁确认 | [destroy.service.ts](../../src/modules/message/destroy.service.ts) `assertDeviceVisible` | 同一条规则，且把「非绑定」与「非 active」合并判为一个 403 |
| 实时广播 | `message.service.ts` `emitConversationEvent` | 私密会话用 `emitToDevices([e2e_device_a, e2e_device_b])`，普通会话才回落 `emitToUsers` |
| 全局搜索 | `searchGlobal` | SQL 里 `NOT EXISTS (... c2.e2e_mode = 1)`：密文不可搜，命中本身也会泄露存在性 |
| 离线推送 | `sendMessage` | 私密会话**不推送**，因为推送按 alias=userId 分发，会到达该用户所有设备 |
| 设备公钥 | [keys.service.ts](../../src/modules/keys/keys.service.ts) `getPeerDeviceKey` | 以 `conversationId` 为入参由服务端反查对方绑定设备，调用方必须是绑定设备之一 |
| 通话 | [call.service.ts](../../src/modules/call/call.service.ts) | 见下一节，是这套判定在通话子系统里的延伸 |

几条容易踩的细节：

- **fail-closed 的 `deviceId` 入参**。所有判定都写成 `!!deviceId && (…)`，漏传参数不是「放行」而是拒绝。`deviceId` 只从 JWT 取（`AuthPayload.deviceId`），控制器用 `@CurrentUser()` 注入，请求体永远不能指定绑定设备；`listMyConversations` 里缺失时用 `deviceId ?? ''` 参与 SQL 比较，同样落到「看不见」。
- **pending 不等于 active**：pending 阶段双方任意设备能看到请求、能接受、能拒绝，但**不能读写消息、不能通话**（消息侧 403 `E2E_STATE_INVALID`，通话侧 409 `CALL_STATE_INVALID`）。
- **列表返回的辅助字段是判定结果的一部分**：`is_bound_device`、`peer_device_id` 与 pending 的 `e2e_expires_at` 让前端不必自己推断绑定关系；服务端把它们放在同一份响应里，正是为了避免客户端写出第二套规则。

### 列表角标 `e2e_other_device`（V7.2）：按「对端用户」聚合，挂在可见行上

`GET /conversations` 的每一行都可能带一个 `e2e_other_device`：**我和该行对端之间，是否还存在一条绑定在我另一台设备上的进行中加密会话**。它是本页可见性规则的一个直接推论，也是这套规则最容易放错位置的地方。

- **为什么不能挂在「那条加密会话」上**：active 会话只对两台绑定设备可见，在当前设备上根本不会出现在列表里（SQL 三段 `OR` 的 active 分支已把它滤掉），所以角标只能按对端用户聚合成 `Map<peerId, OtherDeviceSecretChat>`，再挂到用户**看得见**的那一行——通常是与同一对端的普通私聊，或那条 `pending` 请求行。没有对端的行（群 / 频道）恒为 `null`。
- **聚合口径**（`ConversationService.loadOtherDeviceSecretChats`）：`e2e_mode = 1 AND e2e_state = ACTIVE`，且会话双方是「我 + 本页某个对端」（`(user_a = :uid AND user_b IN peers) OR (user_b = :uid AND user_a IN peers)`），并排除当前设备绑定的那条（`e2e_device_a <> :deviceId AND e2e_device_b <> :deviceId`——active 会话两侧设备必然非空，这个不等条件语义才安全）。**只聚合 active**：`pending` 请求本身就出现在双方所有设备的列表里，不需要角标。由于 `uk_e2e_pair` 限制同对用户最多一条进行中会话，每个对端至多命中一条。
- **字段语义**：`OtherDeviceSecretChat`（与 [openapi.yaml](../../openapi.yaml) 中同一字段定义、[E2E_SECRET_CHAT.md §6.3.1](../../docs/E2E_SECRET_CHAT.md) 一致）六个字段如下。

| 字段 | 含义 |
|---|---|
| `conversation_id` | 那条加密会话的 id，可直接用于 `POST /conversations/{id}/e2e-close` |
| `device_id` | **我这一侧**的绑定设备 id（不是对端的设备）；我为 `user_a` 取 `e2e_device_a`，否则取 `e2e_device_b` |
| `device_name` / `device_type` | 该设备的名称与类型（web / android / ios） |
| `online` | `devices.is_online`，设备行缺失时回落 `false` |
| `last_seen_at` | `last_active_at ?? online_at ?? null` |

- **`null` 而非缺字段**：没有 `deviceId`（`loadOtherDeviceSecretChats` 直接返回空 Map）、本页没有私聊对端、或该行没有对端（群 / 频道）时，字段值是 `null`。前端永远可以按 `c.e2e_other_device` 的真假分支。
- **固定 +2 次查询**：一次会话查询 + 一次 `Device` 查询（用于补齐设备信息），与会话数无关；本页私聊对端的批量查询同样固定（[conversation-list.spec.ts](../../test/modules/secret-chat/conversation-list.spec.ts) 用 `memberRepo.find` 恰 2 次、`userRepo.find` 恰 1 次、`userRepo.findOne` 零次钉死这一点）。
- **一键结束是可用的**：撞到这条角标通常意味着用户换了设备，而 `closeSecretChat` 的 `user` / `logout` / `device_change` 档允许参与者的**任意设备**关闭，所以当前设备直接调 `e2e-close` 就能回收旧设备上的会话（见下文权限矩阵）。
- **它同时是僵尸会话的探针**：如果设备行已删而会话行还在，角标会给出 `device_id` 但 `device_name` / `last_seen_at` 全空、`online: false`——这是下一节那条删设备顺序不变式的可见症状。

## 通话子系统的设备级隔离（V7.0 / V7.1）

通话把上面这条规则原样搬到 `calls` 上：**会话行决定谁看得见这条会话，`calls` 行决定这一通电话在哪两台设备之间响**。`CallService.create` 的校验顺序是硬约束，换一下顺序就会给出错误的错误码。

```mermaid
flowchart TD
    A["POST /calls deviceId 取自 JWT"] --> B{"会话存在"}
    B -- 否 --> E1["404 CALL_NOT_FOUND"]
    B -- 是 --> C{"conversation_members 命中"}
    C -- 否 --> E2["403 CALL_NOT_MEMBER"]
    C -- 是 --> D{"assertCallableConversation"}
    D -- "dissolved_at 非空" --> E3["400 CALL_SESSION_CLOSED"]
    D -- "type 不是 private" --> E4["400 CALL_NOT_SUPPORTED"]
    D -- "e2e_mode=1 且 e2e_state 不是 2" --> E5["409 CALL_STATE_INVALID"]
    D -- 通过 --> F{"assertDeviceAllowed：私密会话且本设备是 a 或 b"}
    F -- 否 --> E6["403 CALL_NOT_BOUND_DEVICE"]
    F -- 是 --> G["pickCalleeDevice 选出被叫那一台"]
    G --> H{"被叫设备存在且 is_online=1"}
    H -- 否 --> E7["409 CALL_PEER_OFFLINE"]
    H -- 是 --> I{"assertNotBusy：双方与会话都无 ringing/active"}
    I -- 否 --> E8["409 CALL_BUSY"]
    I -- 是 --> J["落库 ringing，call:incoming 只推被叫那一台"]
```

图注：`CallService.create` 的断言顺序与各自产生的真实错误码。

| 顺序 | 断言 | 失败结果 | 说明 |
|---|---|---|---|
| 1 | 会话行存在 | 404 `CALL_NOT_FOUND` | 先取 `conversations` 行 |
| 2 | `assertMember` | 403 `CALL_NOT_MEMBER` | 按 `user_id` 查 `conversation_members`，**不看设备** |
| 3 | `assertCallableConversation` | 400 `CALL_SESSION_CLOSED` / 400 `CALL_NOT_SUPPORTED` / **409 `CALL_STATE_INVALID`** | 已解散 / 非 1:1 / 私密会话尚未 active |
| 4 | `assertDeviceAllowed` | 403 `CALL_NOT_BOUND_DEVICE` | 只对 `e2e_mode=1` 生效 |
| 5 | `pickCalleeDevice` | 409 `CALL_PEER_OFFLINE` / 400 `CALL_DEVICE_INVALID` | 见下 |
| 6 | `assertNotBusy` | 409 `CALL_BUSY` | 双方与整条会话都不允许有 `ringing` / `active` |

顺序造成的两个可见后果，改代码前必须知道：

- **「未建立」优先于「非绑定」**。第 3 步在第 4 步之前，所以一条 pending 私密会话在任何设备上发起通话都得到 409 `CALL_STATE_INVALID`（「私密会话尚未建立」），而不是 403。客户端据此把文案分成「等对方接受」与「你这台设备不是绑定的那台」两类。
- **`CALL_STATE_INVALID` 是 409 Conflict，不是 400**。同一错误码在状态机路径（`accept` / `ice` 对已结束通话）里也复用，见 [通话信令](../workflows/call-signaling.md)。

`assertDeviceAllowed` 是 `protected` 且目前只被 `create` 调用；接听侧不复用它，而是看 `calls` 行上已冻结的 `callee_device_id`（下一小节）。新增通话入口（群通话、转接、回拨）必须复用这两个方法，不要在别处重新 join `conversations` 判断绑定关系。

### 被叫恒为「不是主叫的那台」（V7.1）

私密会话只有两台设备，所以被叫没有选择的余地：

```mermaid
flowchart TD
    A["pickCalleeDevice conv, calleeUserId, callerDeviceId, toDeviceId"] --> B{"e2e_mode = 1"}
    B -- 是 --> C{"e2e_device_a 与 e2e_device_b 都非空"}
    C -- 否 --> E1["409 CALL_PEER_OFFLINE 对方尚未绑定设备"]
    C -- 是 --> D{"to_device_id 属于这对绑定设备"}
    D -- 是 --> F["被叫 = to_device_id"]
    D -- 否 --> G{"callerDeviceId 等于 e2e_device_a"}
    G -- 是 --> H["被叫 = e2e_device_b"]
    G -- 否 --> I["被叫 = e2e_device_a"]
    F --> J{"设备行按 id + user_id 命中且 is_online=1"}
    H --> J
    I --> J
    J -- 否 --> E2["409 CALL_PEER_OFFLINE 对方绑定设备已下线 或 对方设备当前不在线"]
    J -- 是 --> K["callee_device_id 冻结进 calls 行"]
    B -- 否 --> L{"显式 to_device_id"}
    L -- 是 --> M["按 id + user_id 校验归属与在线态"]
    M --> N["被叫 = 该设备"]
    L -- 否 --> O["取对端最近活跃的在线设备"]
```

图注：私密会话的选被叫分支必须知道**主叫设备**，否则反向呼叫会把自己当被叫。

V7.1 修的就是这条分支。早期实现固定取 `e2e_device_b` 当被叫：`device_a` 一方呼叫一切正常，而 `device_b` 一方呼叫时被叫会指向自己，紧接着按 `user_id = calleeUserId` 查不到（自己不是对端用户），于是误报 409 `CALL_PEER_OFFLINE`「对方绑定设备已下线」——症状看起来像网络问题，实际是选设备的逻辑错误。现在的判定规则是：

1. `to_device_id` 显式指定**且**它确实是这对绑定设备之一 → 用它；
2. 否则按 `callerDeviceId` 反推另一台（主叫是 a 就选 b，主叫是 b 就选 a）；
3. `e2e_device_a` / `e2e_device_b` 任一为空 → 409 `CALL_PEER_OFFLINE`「对方尚未绑定设备」；
4. 设备行必须同时命中 `id` 与 `user_id = calleeUserId`，再要求 `is_online = 1`，否则 409 `CALL_PEER_OFFLINE`。

规则 1 让客户端「指定对端设备」的期望在私密会话里也成立，但传入第三方设备 id 会被静默忽略并回落到规则 2——私密会话没有第三台设备可选。设计稿同一段推理见 [CALL_ENCRYPTION.md §6.1](../../docs/CALL_ENCRYPTION.md)。普通会话（`e2e_mode = 0`）走另外两条分支：显式 `to_device_id` 校验归属（否则 400 `CALL_DEVICE_INVALID`），或取对端最近活跃的在线设备（`last_active_at IS NULL` 排最后）——因此「哪台设备响铃」由心跳维护的活跃时间决定，见 [设备与在线状态](./devices-and-presence.md)。

### 接听侧：绑定关系被冻结在 `calls` 行上

`accept` / `reject` 不回查 `conversations`，只调 `assertCalleeDevice`：要求 `call.callee_user_id === userId` **且** `call.callee_device_id === deviceId`，否则 403 `CALL_NOT_BOUND_DEVICE`（文案「只能由被叫的那台设备接听/拒接」）；状态不是 `ringing` 则 409 `CALL_STATE_INVALID`。

这带来一条重要性质：**设备级隔离发生在建立通话的那一刻，之后以 `calls` 行为准**。由此推出一条与 `hardDelete` 的配合——私密会话被关闭时 `hardDelete` 会先 `endByConversation('session_closed')` 把 `ringing`/`active` 的行改掉，于是残留的接听请求自然落到 409，而不是「接起了一通已被删除的会话的通话」。

持续信令则是刻意的不对称：`ice` / `hangup` / `get` 只校验 `caller_user_id` / `callee_user_id` 参与者身份（`assertParticipant`，403 `CALL_NOT_MEMBER`），不重复做设备校验；`ice` 的转发目标由「调用者 `deviceId` 是否等于 `caller_device_id`」反推对端设备。这意味着设备隔离的强度依赖两件事：`call_id` 不可预测，以及「能拿到 `call_id` 的一定是走过 `create` / `accept` 的那两台设备」。给这条路加功能（例如同账号多端接听、通话转移）时必须重新设计这一点，而不是顺手改 `ice` 的目标推断。

投递通道同样是设备级的：`call:incoming` 只发 `[callee_device_id]`，`call:accepted` 只发 `[caller_device_id]`，`call:ice` 只发对端那一台，`call:ended` 才同时发双方设备（因为双方设备都在通话里）。所以私密会话的通话在 WS 面上天然满足设备隔离，**不要把 `call:*` 改成 `emitToUsers`**。

### 会话关闭、设备下线与通话的联动

两条服务端出口都会强制结束通话，且都不允许失败阻塞主流程：

- **会话关闭**：`hardDelete` 的第 ⓪ 步调 `callService.endByConversation(conversationId, 'session_closed')`，把 `active` 置 `ended`、`ringing` 置 `missed`，失败只 `logger.warn`；
- **设备下线**：`AuthService.removeDevice` 删除设备行后调 `callService.endByDevice(deviceId)`（reason `peer_offline`），同样 try/catch。

通话结束后会写一条 `type='call'` 的摘要消息（`语音通话 · 01:23` / `未接听` / `已拒接`），由主叫设备身份经 `MessageService.sendMessage` 落库。摘要是服务端生成的系统消息、不含任何用户内容，因此 `sendMessage` 里有两处检查显式放行 `type === 'call'`：私密会话「必须加密」的检查写成 `conv.e2e_mode === 1 && !isEncrypted && params.type !== 'call'`，非文本消息要求 `file_url` 的检查写成 `params.type !== 'text' && params.type !== 'call'`。任何一处丢掉这个例外，摘要都写不进去，而 `writeRecord` 只 `warn`、异常被吞——症状是「通话记录莫名其妙没有」，不是报错。摘要随私密会话关闭一起被 `hardDelete` 删掉。代价要明确知道：**私密会话里会出现一条明文通话记录**，它只含时长与状态；改动这两处判断前先读 [持久化模型](../architecture/persistence-model.md)。

## 关闭 = 物理删除（这是隐私属性，不是性能优化）

`hardDelete` 在 [e2e.service.ts](../../src/modules/e2e/e2e.service.ts) 里按固定顺序清空七类对象：

```mermaid
flowchart TD
    A["⓪ endByConversation 结束其上进行中的通话"] --> B["读取 messages 取出 file_url / file_original_url"]
    B --> C["逐条 OSS deleteByUrl"]
    C --> D["事务开始"]
    D --> E["删 message_receipts"]
    E --> F["删 message_tombstones"]
    F --> G["删 messages"]
    G --> H["删会话级 burn_settings"]
    H --> I["删 conversation_members"]
    I --> J["删 conversations 行"]
    J --> K["事务提交"]
    K --> L["按需 emitToDevices：request_gone 或 closed"]
```

图注：`hardDelete` 的删除顺序；每一步的顺序都有原因，不是风格问题。

- **附件必须在删行之前删**，因为 OSS 对象地址只存在于消息行上，行一删就永远拿不到 URL，对象变成无法回收的垃圾。附件删除在事务外进行（`OssService.deleteByUrl` 内部已 try-catch）。
- **回执要用消息 id 列表删，且必须在删消息之前**，否则子查询无结果。
- **通话必须在删行之前结束**，否则通话会继续响在一通已被删除的会话上，双方也收不到 `call:ended`（`calls` 行本身是留存表，不会被删）。
- **通知必须在事务提交后发**：pending 撤回推 `e2e:request_gone`（reason `cancelled` / `expired`），active 关闭推 `e2e:closed`（带 `trigger`）。
- **不写 `audit_logs`、不写 `destroy_reason`**。`hardDelete` 收到 `trigger` 后只 `void trigger`，连落库都不用。审计表同样能反推出「某天有人开过私密会话」，本方案刻意放弃这份可观测性。

**但「零痕迹」只对业务表成立，对进程日志不成立**，这一点必须如实写清：`requestSecretChat` / `acceptSecretChat` / `closeSecretChat` / `closeAll` / 僵尸清理失败 / 结束通话失败都会打印带 `conversation` id 的日志（例如 `secret chat closed conversation=<uuid> messages=<n>`），`closeGoneDeviceChats` 还会打印成功条数。也就是说数据库里查不到这条会话，日志里仍能看到某个 uuid 被关闭。要真正收敛这层残留，得改日志策略（只打计数、不打 id），而不是继续在业务表上加删除语句。

由此推出一条对使用者很重要的语义：**关闭是幂等的，第二次调用连事务都不会开**。`closeSecretChat` 先 `loadConversation`，拿不到行就直接返回 `deleted: true, deleted_messages: 0`；双方同时关闭时一方成功、一方幂等成功，都不报错。

同时也必须如实说明边界：业务表可以做到零残留，但 MySQL binlog、数据库备份、InnoDB 物理块、Nginx 访问日志、客户端本地缓存都不在服务端控制之内。这类「物理世界残留」只能靠运维策略（缩短 binlog 保留期、备份加密、日志脱敏）处理，文档里明确禁止承诺「绝对无痕」。

## 跨设备治理：解开死锁的三条出口

按设备可见天然带来一个死锁：用户换了新设备后，旧设备上的会话**新设备看不见**、**重新发起被唯一约束 409 挡住**、而旧设备可能已经丢失或重装，永远给不出「关闭」这个动作。解法是给出三条服务端兜底的出口，并把关闭权限从「只有绑定设备」放宽到「参与者即可」：

| 出口 | 入口 | trigger | 实现 |
|---|---|---|---|
| 退出登录 | `POST /auth/logout` | `logout` | [auth.service.ts](../../src/modules/auth/auth.service.ts) 先 `closeSecretChatsBoundTo(deviceId, 'logout')` 再 `removeDevice`，返回 `closed_secret_chats` 计数 |
| 新设备批量结束 | `POST /conversations/e2e-close-all` | `logout` / `device_change` / `user` | `closeAll()`，支持 `only_other_devices` 只清旧设备 |
| 僵尸清理 | `@Cron('0 * * * *')` `closeGoneDeviceChats()` | `device_gone` | 绑定设备行已不存在，或最后活跃时间超过 `E2E_DEVICE_GONE_DAYS`（默认 7 天） |

放宽权限的论证写在代码注释里：**关闭 ≠ 读取**。关闭只做物理删除 + 通知对方，不泄露任何密文；而旧设备可能已经丢失，不给用户出口才是真正的死锁。于是 `closeSecretChat` 的权限矩阵是：

| trigger | 允许的操作者 |
|---|---|
| `user` / `logout` / `device_change` | 会话参与者（`user_a` 或 `user_b`）的**任意设备** |
| `device_removed` / `device_gone` | 参与者**或**绑定设备（服务端按设备维度清理） |
| `admin` | 不限（管理员强制 / pending 过期清理） |

非参与者调用仍然是 403 `E2E_NOT_BOUND_DEVICE`。`device_gone` 分支传进来的 `deviceId` 就是 `e2e_device_a`，「参与者或绑定设备」这一档因此同时兜住了「设备行已删但会话还在」的情形（见下一节）。

配套的「让用户看得见自己的旧会话」能力由 `GET /conversations/e2e-mine` 提供（`listMine`）：它**不按当前设备过滤**，而是列出该用户名下全部 `e2e_mode=1 AND e2e_state IN (1,2)` 的会话（`limit 200`、按 `created_at` 倒序），再按 `bound_device=all|this|other` 二次筛选（`other` 的判据是 `bound_device_id` 非空且 `!is_bound_device`，因此含已丢失设备）。每条返回 `state` / `peer_user_id` / `peer_name` / `bound_device_id` / `bound_device_name` / `bound_device_online` / `bound_device_last_seen_at` / `is_bound_device` / `peer_device_id` / `created_at` / pending 的 `expires_at`，以及服务端时间戳 `as_of`（前端算「几天前」必须用它，不能信本机时钟）。源码里还多返回一个 `device_browser`（浏览器名，非浏览器为 `null`，定义在 `SecretChatMineView`），[openapi.yaml](../../openapi.yaml) 的 `e2e-mine` 响应 schema 尚未列出该字段——以源码为准。同一份数据复用在三处：登录响应里的 `e2e_on_other_devices`（查询失败返回 `[]`，绝不阻塞登录）、锁面板、以及退出登录前的二次确认。

409 撞车也带上了同样的信息：`requestSecretChat` 在 `E2E_PAIR_EXISTS` 响应体里给出 `conversation_id` / `e2e_state` / `bound_user_id` / `bound_device_id` / `bound_device_name` / `bound_device_online` / `bound_device_last_seen_at`，让前端能提示「你已在【电脑A】有一条与该用户的加密聊天」。

```mermaid
sequenceDiagram
    participant Client as 新设备
    participant Auth as AuthService
    participant E2E as E2eService
    participant Peers as 对方绑定设备
    Client->>Auth: POST /auth/login
    Auth->>E2E: listMine(boundDevice=other)
    E2E-->>Auth: 绑在其它设备的会话列表
    Auth-->>Client: 登录响应 + e2e_on_other_devices
    Client->>E2E: POST /conversations/e2e-close-all only_other_devices=true
    E2E->>E2E: closeAll 逐条 hardDelete，单条失败只记 warn
    E2E->>Peers: e2e:closed trigger=device_change
    E2E-->>Client: closed / conversation_ids / deleted_messages
```

图注：换设备后的兜底路径——登录时告知，新设备上批量结束。

## 删设备的不变式：会话行不能比设备行活得久

这是本页最需要背下来的一条约束：**任何删除 `devices` 行的路径，都必须在删行之前调 `closeSecretChatsBoundTo(deviceId, …)` 回收它绑定的 `pending` / `active` 会话**。理由不是洁癖，而是三条后果同时发生：

1. **会话对双方都不可见**：active 行的可见性依赖 `deviceId IN (e2e_device_a, e2e_device_b)`，而那个 `deviceId` 已经没有任何设备能提供——发起方、接受方的其余设备全部看不见这条会话（`listMyConversations` 的 active 分支不命中、`getConversation` / `assertDeviceAccess` 一律 403）。`pending` 行虽然仍按 `user_a/user_b` 出现在双方所有设备上，但被邀请方即使接受，`e2e_device_a` 侧的设备已不存在，会话注定无法真正启用。
2. **同一对用户被永久锁死**：`e2e_pair_key` 与 `uk_e2e_pair` 只看会话行，不 join `devices`。行还在 → `requestSecretChat` 的 `findActiveOrPending` 预检必然命中 → 再发起只会得到 409 `E2E_PAIR_EXISTS`，而用户又看不到那条会话、关不掉它。
3. **角标与列表出现残缺条目**：`e2e_other_device` 会给出 `device_name: null` / `online: false` / `last_seen_at: null` 的僵尸信息，`listMine` 亦然（`bound_device_*` 全空）。

各条删设备路径的现状：

| 路径 | 顺序 | 备注 |
|---|---|---|
| `POST /auth/logout`（`AuthService.logout`） | 先 `closeSecretChatsBoundTo(deviceId, 'logout')`，再 `removeDevice` | 返回 `closed_secret_chats` 计数；`removeDevice` 内的第二次回收已是空操作 |
| 管理端强制下线（`AdminMessageService.forceOfflineDevice`） | 先 `closeSecretChatsBoundTo(deviceRecordId, 'device_removed')`，再 `Device.delete` | [device-cleanup.spec.ts](../../test/modules/secret-chat/device-cleanup.spec.ts) 用 `invocationCallOrder` 断言这个先后 |
| 账号停用 / 注销（`AccountService.closeSecretChatsOfUser`） | 先 `Device.find` 列出全部设备，逐台 `closeSecretChatsBoundTo(id, 'device_removed')`，再按 `user_id` 批量删行 | 单台失败只 `warn`，继续处理其余设备；启用账号不回收、不删设备 |
| 单设备下线（`AuthService.removeDevice`） | **唯一「先删行、随后按 `deviceId` 回收」的路径** | 仍能命中，因为 `closeSecretChatsBoundTo` 直接拿 `conversations.e2e_device_a/b` 做字符串匹配、不 join `devices` 表；代价是两步之间崩溃会留下僵尸行，兜底只剩 `closeGoneDeviceChats`（且它先按 `created_at < now - E2E_DEVICE_GONE_DAYS` 预筛，刚建立的会话要等满窗口才被捞到） |

`closeSecretChat` 的 `device_removed` / `device_gone` 档把「参与者**或**绑定设备」都放行，正是为这类「设备行已经没了、只有 deviceId 字符串还在」的清理路径留的口子；`closeGoneDeviceChats` 传进来的 `deviceId` 就是 `e2e_device_a`，同理。设备吊销、在线态与各条下线路径的完整对照表见 [设备与在线状态](./devices-and-presence.md)，认证侧的链路见 [认证与设备会话](../workflows/auth-and-device-sessions.md)。

## 设备公钥：设备维度的加密身份

私密会话之所以能用「设备」做配对锚点，前提是密钥也按设备存。旧的 `user_keys`（一用户一行、后登录覆盖）已整张表删除，改为 `device_keys`，唯一键 `(user_id, device_id)`。实现集中在 [keys.service.ts](../../src/modules/keys/keys.service.ts)，细节见 [设备公钥服务](../clients/keys-service.md)。

对本页只需记住三条与绑定强耦合的规则：

1. **取对方公钥的路径参数是 `conversationId`，不是对方的 `userId`/`deviceId`**。服务端按会话的绑定关系反查对方设备（`getPeerDeviceKey`）：`e2e_mode !== 1` 直接 400，`e2e_state !== 2`（pending）返回 404「私密会话尚未建立」，然后调用方必须是绑定设备之一，否则 403。这样客户端不需要知道对方设备 ID，URL 里也不会暴露。
2. **公钥编码在服务端归一化**。`normalizePubkey` 去掉尾部 `=`，按 43 位无填充存储；否则同一把钥匙的 padding 差异会被前端 TOFU 逻辑误判为「密钥轮换」，弹出「对方安全密钥已变更」告警。这条归一化**不能**搬到通信号令上：通话的 `eph_pub` 参与 `call_key` 的 salt 拼字符串，必须原样透传，见 [通话加密边界](./call-encryption-boundary.md)。
3. **设备下线即密钥失效**。`AuthService.removeDevice` 先删设备行，然后在 `try/catch` 里依次调 `closeSecretChatsBoundTo(deviceId, 'device_removed')` 与 `deleteDeviceKeyByDeviceId(deviceId)`（中间还先调 `endByDevice` 结束该设备参与的通话），清理失败不阻塞设备下线主流程。这条链路的意义是：删除设备行同时终止了它的私密会话与加密身份，即使客户端还留着本地私钥也无法再解密新消息。这条路径是「先删行、随后按 deviceId 回收」的特例，代价与其它路径的对照见上一节；设备吊销本身的语义见 [设备与在线状态](./devices-and-presence.md)。

## 绑定相关的错误契约

| 场景 | 响应 |
|---|---|
| `accept` / `reject` 传入不存在的 id | **404 `E2E_SESSION_GONE`**（不是 500，也不是幂等成功） |
| `close` 传入不存在的 id | **200 幂等成功**（`deleted: true`, `deleted_messages: 0`） |
| 状态不是 pending 时调 accept/reject | 409 `E2E_STATE_INVALID` |
| pending 已超 7 天，此时 accept | 先删行，再抛 410 `E2E_EXPIRED` |
| 发起方调 reject | 400（应改用 `e2e-close` 撤回） |
| 已有 pending/active 时再发起 | 409 `E2E_PAIR_EXISTS`（带绑定设备信息） |
| 并发引起的唯一键冲突（errno 1062） | 409 `E2E_PAIR_EXISTS` |
| 非参与者调 accept/reject | 403 `E2E_NOT_MEMBER` |
| 非参与者关闭 / 非绑定设备读写 | 403 `E2E_NOT_BOUND_DEVICE` |
| 非参与者读写消息 | 403（来自 `assertMember`，无结构化 code） |
| pending 会话里读写消息 | 403 `E2E_STATE_INVALID` |
| pending 会话里发起通话 | 409 `CALL_STATE_INVALID` |
| 非绑定设备发起通话 | 403 `CALL_NOT_BOUND_DEVICE` |
| 非被叫设备接听 / 拒接 | 403 `CALL_NOT_BOUND_DEVICE` |

两个内部方法的差异是刻意保留的：`requireConversation`（抛 404）给 accept/reject 用，`loadConversation`（返回 `null`）给 close 用，历史 bug 是「accept 传错 id 返回 500」。完整的状态迁移与接口清单见 [私密会话生命周期](../workflows/secret-chat-e2e.md)。

## 定时任务与配置

| 任务 | 调度 | 作用 |
|---|---|---|
| `expirePendingRequests` | `@Cron('*/10 * * * *')` | pending 超过 `PENDING_TTL_DAYS`（7 天）→ 以 `admin` trigger 删行，单轮 `limit(200)` |
| `closeGoneDeviceChats` | `@Cron('0 * * * *')` | 绑定设备消失或超过 `E2E_DEVICE_GONE_DAYS` 未活跃 → 以 `device_gone` 删行，单轮 `limit(200)`，逐条 `try/catch` + `warn` |
| `sweepTimeouts`（通话侧） | `@Cron('* * * * *')` | 振铃超时 / 超长通话兜底，见 [通话信令](../workflows/call-signaling.md) |

两个清理任务的失败语义不同，别记成一样：`closeGoneDeviceChats` 是逐条 `try/catch`，单条失败只 `warn` 不中断整批；`expirePendingRequests` **没有**逐条捕获，循环里直接 `await closeSecretChat(...)`，一条抛错就会中断本轮剩余条目（下一轮还会再捞到，因为行还在）。`closeGoneDeviceChats` 的 SQL 预筛条件是 `created_at < now - days`（保守地先排除新建会话），再在内存里按 `last_active_at ?? online_at ?? created_at` 逐台判定——因此一个刚创建、但绑定设备记录已被删除的会话要等到超过天数阈值才会被这一步捞出，期间的兜底是设备下线联动与用户主动关闭。

配置项：

| 环境变量 | 默认 | 说明 |
|---|---|---|
| `E2E_DEVICE_GONE_DAYS` | `7` | 绑定设备多久未活跃后自动结束会话；非法值回落到 7 |
| `PENDING_TTL_DAYS`（常量，非 env） | `7` | pending 有效期，见 `e2e.constants.ts` |
| `ONLINE_TTL_SECONDS` | `150` | 在线判定 TTL，与 `PresenceScheduler` 共用；它同时决定「哪台设备响铃」 |

`E2E_STATE` / `PENDING_TTL_DAYS` / `pendingExpiresAt()` 被抽到编译期常量文件 [e2e.constants.ts](../../src/modules/e2e/e2e.constants.ts) 里，就是为了让 conversation / message / e2e 三个模块说同一句话，避免「服务端 7 天、列表里算出 3 天」这种不一致。

## 扩展与修改时必须守住的约束

- **新增任何「按用户列会话/取消息」的查询，都必须先过可见性判定**。规则只有一条但出口很多（会话级 SQL 过滤、消息级 guard、销毁确认、搜索、推送、通话），任何绕过它的新查询都是元数据泄露。
- **通话入口必须复用 `assertDeviceAllowed` + `pickCalleeDevice`**：前者负责「是不是这两台设备」，后者负责「谁该响铃」。不要自己 `join conversations` 判绑定，也不要在私密会话分支里写死 `e2e_device_b`（这正是 V7.1 修的 bug）。
- **不要为了「历史可查」而引入 `closed` / `rejected` / `expired` 状态**，也不要给 `conversations` 加 `e2e_closed_at` / `close_reason`。一旦有终态行，关闭就不再等于删行，唯一约束不会释放，「重新发起」与「零残留」两个承诺同时失效。
- **新增广播路径时必须走 `emitConversationEvent`（消息）或 `emitToDevices`（通话）**，不要直接 `emitToUsers`；同理，新增消息旁路（导出、搜索、管理端）要显式排除 `e2e_mode=1`。
- **不要把 `ice` / `hangup` 当成设备级隔离的实现**：它们只校验参与者身份，设备隔离发生在 `create` / `accept`。要支持同账号多端接听之类的能力，必须先重新设计这一段。
- **私密会话的「必须加密」检查里那个 `type !== 'call'` 例外不要单独删掉**：删掉只会让通话摘要静默丢失（`writeRecord` 吞异常），而不是变安全；要改就同时给出摘要的替代通道。
- **新增终止触发方需要同时更新两处**：`SecretChatTrigger` 联合类型与 `closeSecretChat` 里的权限矩阵；`POST /conversations/e2e-close-all` 的 `reason` 另有 DTO 白名单（`user` / `logout` / `device_change`），服务端内部的 `device_removed` / `device_gone` / `admin` 不允许客户端显式传入。
- **要真正减少痕迹，改日志而不是加删除语句**：当前 `secret chat closed conversation=<uuid>` 一类日志仍保留会话 id。
- **新增任何删除设备行的路径，都必须在 `delete` 之前调 `closeSecretChatsBoundTo`**（并像现有路径那样各自 `try/catch`，失败只告警不阻塞删行）；不要指望 `closeGoneDeviceChats` 兜底，它的 `created_at` 预筛意味着僵尸会话可能存活一整个 `E2E_DEVICE_GONE_DAYS` 窗口。
- **`loadOtherDeviceSecretChats` 只能聚合 `active`**：把 `pending` 也塞进角标只会与列表里本就可见的 pending 行重复，并且会把「请求」误报成「绑在别处的进行中会话」；反过来，也不要为了「让当前设备看得见」而放弃 `e2e_device_a <> :deviceId AND e2e_device_b <> :deviceId` 这个排除条件，否则角标会重叠在自己的会话上。

## 相关测试

`test/modules/secret-chat/` 与 `test/modules/call/` 下的 spec 覆盖了本页的大部分命题，且都用替身 repository 而非真实数据库：

- [e2e.service.spec.ts](../../test/modules/secret-chat/e2e.service.spec.ts) — 发起（自聊 400 / 无共同会话 403 / 409 带绑定设备信息）、接受（410 且删行、404 而非 500）、拒绝、关闭（幂等成功、非参与者 403、**非绑定设备也能关闭**、删除顺序含 OSS 先删、pending 撤回推 `request_gone` 而非 `closed`）、设备下线联动、`listMine` 的 `bound_device` 三档、批量结束的 `onlyOtherDevices`、僵尸清理（设备记录缺失 / 8 天未上线 / 最近活跃不动）。
- [logout.spec.ts](../../test/modules/secret-chat/logout.spec.ts) — 先结束会话再删设备、无会话时 `closed=0`、关闭抛错不阻塞退出、`deviceId` 为空时不做任何操作。
- [conversation-list.spec.ts](../../test/modules/secret-chat/conversation-list.spec.ts) — pending 返回 `e2e_expires_at`（恰为 `created_at + PENDING_TTL_DAYS`），active 返回 `null` 但带 `is_bound_device` / `peer_device_id`，非绑定设备视角的取值；以及 V7.2 的 `e2e_other_device`——命中时挂在**对端所在的普通私聊行**上且六个字段取值完整、无其他设备会话时为 `null`、群会话行为 `null`，并用 `memberRepo.find` 恰 2 次 / `userRepo.find` 恰 1 次 / `userRepo.findOne` 零次把「私聊对端批量查询」钉死。注意它只校验返回值计算，SQL 层的设备可见性过滤仍需集成验证。
- [device-cleanup.spec.ts](../../test/modules/secret-chat/device-cleanup.spec.ts) — 删设备的三条管理路径（管理员强制下线、停用账号、注销账号）都用 `invocationCallOrder` 断言「先回收会话、后删设备行」，停用按全部设备逐一回收、启用账号不回收。
- [call.service.spec.ts](../../test/modules/call/call.service.spec.ts) — 通话侧的绑定矩阵：非成员 403、群聊 400、**pending 私密会话 409**、非绑定设备 403 `CALL_NOT_BOUND_DEVICE`、非被叫设备接听 403；以及 V7.1 的反向呼叫四例（`device_a` 呼叫 → 被叫 `device_b`、`device_b` 呼叫 → 被叫 `device_a`、显式 `to_device_id` 生效、非绑定 `to_device_id` 回落），加「缺 `e2e_device_b` → 409 对方尚未绑定设备」「对端绑定设备离线 → 409 对方设备当前不在线」。

加密与解密流程本身（密钥交换、TOFU 比对、客户端加解密、`call_key` 派生）不在本页范围内，见 [通话加密边界](./call-encryption-boundary.md) 与 [设备公钥服务](../clients/keys-service.md)。
