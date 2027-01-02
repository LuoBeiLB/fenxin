---
type: architecture
title: 会话、群组与频道 — 会话列表查询计划、群主权限、双语义解散与广播模型
description: 除私密会话之外的会话域：私聊去重、会话列表的固定查询数计划（V7.2 批量对端查询、单条未读聚合、MySQL 可移植排序、e2e_other_device 角标与设备维度字段）、群组成员与「群主唯一」管理模型、系统管理员跨群旁路、群主转让与主动退群、频道广播与订阅生命周期，以及「群主解散（消息焚毁）」与「管理员强制解散（留痕保留）」两条解散语义。
tags: [conversation, group, channel, membership, dissolution, authorization, broadcast, websocket, conversation-list, query-plan]
verified:
  - by: openwiki/0.9.0
    at: 2027-01-02T15:02:25.881Z
sources:
  - id: openwiki-source-290ed920686aef447d5abcbe
    resource: repo://src/entities/conversation-member.entity.ts
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-f4a38213b3460b2ad7478fd9
    resource: repo://src/modules/channel/channel.controller.ts
  - id: openwiki-source-50a19673c80ffac2353e2f26
    resource: repo://src/modules/channel/channel.service.ts
  - id: openwiki-source-7d6bc696b1eec3d4d5d4fae3
    resource: repo://src/modules/conversation/conversation.controller.ts
  - id: openwiki-source-a7de1fad895495e358b88462
    resource: repo://src/modules/conversation/conversation.service.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-d4549db389c3da50e90c2802
    resource: repo://src/modules/group/group.controller.ts
  - id: openwiki-source-bb4012f260543f261bd37552
    resource: repo://src/modules/group/group.service.ts
  - id: openwiki-source-287e86deb9630ba278195d56
    resource: repo://src/modules/message/burn.scheduler.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-683318c5d2c295d34ed6e5d6
    resource: repo://test/modules/channel/channel-dissolve.spec.ts
  - id: openwiki-source-3eb1d51ff160d344e0a0c837
    resource: repo://test/modules/group/group-leave.spec.ts
  - id: openwiki-source-a3cd4796809f2b6b54a28510
    resource: repo://test/modules/secret-chat/conversation-list.spec.ts
generated: { by: "openwiki/0.9.0", at: "2027-01-02T15:02:25.881Z" }
---

# 会话、群组与频道 — 会话列表查询计划、群主权限、双语义解散与广播模型

`conversations` 表用 `type` 区分三种会话：`private`、`group`、`channel`。本页只覆盖私聊、群组、频道三者的成员模型、权限模型、会话列表读路径与解散语义；设备配对的私密会话（`e2e_mode=1`）见 [私密会话（Secret Chat）](../concepts/secret-chat-device-binding.md)，消息发送与焚毁计时见 [Workflow — 消息发送与焚毁](../workflows/message-send-and-burn.md)。

`ConversationService` 里只有两条路径：`getOrCreatePrivateConversation`（写：新建或复用一条私聊）与 `listMyConversations`（读：会话列表）。前者是私聊去重规则的唯一实现，后者是整个会话域最重的读取路径，也是 V7.2 重写的对象。

一个贯穿全页的设计取向：**会话域只做「谁能进、谁能写、谁能让它消失」三件事，其余（消息落库、回执、焚毁、WS 推送）全部复用 `message` 模块的同一条通道**。频道之所以能非常薄，就是因为它把收发完全交给 `MessageService.sendMessage`，自己只额外守一条「仅频道主可发」。

## 入口与模块边界

三个 NestJS 模块各自持有一个 controller/service 对，路由前缀挂在全局 `/api/v1` 下：

| 模块 | 路由前缀 | 职责 |
|---|---|---|
| `ConversationModule` | `/conversations` | 私聊创建去重、会话列表、单会话读取 |
| `GroupModule` | `/groups` | 群创建、成员增删、群资料、群主转让、群主解散、管理员全量列表与强制解散 |
| `ChannelModule` | `/channels` | 频道创建（一人一个）、资料、广场发现、订阅/退订、频道主解散 |

三者共享 `Conversation` / `ConversationMember` 两个实体与 `EventsGateway` / `AuditService` 两个横切依赖。成员关系的唯一真源是 `conversation_members`，它的 `(conversation_id, user_id)` 上有唯一约束 `idx_conv_members_unique`，这就是所有「幂等加入」的实现基础——重复插入在数据库层被挡住，服务层只是先查一次以决定是否要改 `member_count`。

## 成员与角色模型

`ConversationMember.role` 的类型只有两个值：`'owner' | 'member'`。

```ts
export type MemberRole = 'owner'| 'member';
```

`GroupService` 在 `assertOwner` 上方用注释把这条约束写明：**群内只有 owner / member 两种角色（无群管理员概念）**，系统管理员的跨群权限由各方法单独判断，不走这个断言。因此任何引入「群管理员」层的改动都必须同时改这里、改 `assertOwner` 的语义、并重新审视每个 `operatorRole === 'admin'` 的旁路——否则会出现「群管理员被当成普通成员」或「系统管理员被误当作群主」的权限错判。

所有者身份在**两处**冗余存储：`Conversation.owner_id`（会话级，用于列表排序、广场展示、解散鉴权、转让乐观锁）和 `ConversationMember.role='owner'`（成员级，用于 `assertOwner` 与成员列表排序）。这两处必须始终一致，`transferOwnership` 之所以包事务就是为了这个。

## 私聊：按「共同 private 会话」去重

`POST /conversations/private`（幂等创建）调用 `getOrCreatePrivateConversation`。它不去查「是否已有私聊」，而是：

1. 先校验对方账号存在且 `status === 'active'`，否则 404 —— 不允许与停用账号新建会话。
2. 分别取出双方的全部 `conversation_members` 记录，求 `conversation_id` 交集。
3. 在交集里用 `type: 'private'` **再过滤一次**。注释把这步的理由写得很直白：共同会话只认 `type='private'`，避免命中共同群。若不这样过滤，两个同处一个群的人点「发私信」会直接拿到那个群会话。
4. 都不命中才新建 `conversations`（`type='private'`，无 name/owner）+ 两条 `role='member'` 成员记录，并把 `member_count` 置 2。

代价是 O(成员会话数) 的内存集合运算而非单条 SQL，但在本项目的规模下这是可接受的，换来的是不受索引选择影响的确定性行为。

新私聊创建后会向双方 `emitToUsers(WS_EVENTS.CONVERSATION_UPDATED, ..., reason: 'created')`，无需客户端轮询。

两处需要记住的边界：

- **去重不排除 `e2e_mode=1` 的私密会话**：过滤条件只有 `type: 'private'`，而设备配对的私密会话复用同一张 `conversations` 表、同样是 `type='private'`（见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)）。因此 `In(commonIds)` 命中的可能是一条加密会话，且 `findOne` 没有排序，多条命中时返回哪一条不确定；而调用的这台设备可能根本无权访问被返回的那条会话。
- **创建路径没有事务**：`save` 会话行 → `save` 两条成员记录 → `update(member_count = 2)` 是三条独立写入（e2e 模块建会话时包了事务并内联 `member_count: 2`）。中途失败会留下「有会话行无成员」或 `member_count` 为 0 的残缺行，而 `listMyConversations` 以成员关系为入口，这类行不会出现在任何人的列表里。

## 会话列表：V7.2 的固定查询数计划

`GET /conversations` → `ConversationService.listMyConversations(userId, deviceId)`。V7.2 重写只改了一件事：把查询次数从「每个私聊 2 次（成员 + 用户）」的 N+1 压成**与会话数量无关的固定条数**，同时补齐私密会话的设备维度字段。这个不变量比任何具体数字都重要——任何「为每个私聊再查一次」的改动都会立刻把它破坏掉。

### 查询计划与短路点

单次请求最多发出 7 条 SQL，且后一条都消费前一条的结果集，结果集为空时直接短路：

| # | 结果集 | 说明 |
|---|---|---|
| 1 | 我的成员关系 | 按 `user_id` 取 `conversation_members`；为空直接返回 `[]`，连会话行都不查 |
| 2 | 会话行 | `whereInIds` + `dissolved_at IS NULL` + 私密会话设备可见性三段 `OR` |
| 3 | 未读数聚合 | `message_receipts` join `messages`，一次 `GROUP BY conversation_id` |
| 4 | 本页私聊的对端成员 | 仅当结果里存在 `type='private'` 的行时发出 |
| 5 | 对端用户资料 | 同上，按去重后的对端 id 批量 `IN` |
| 6 | 我其他设备上的进行中私密会话 | 仅当带了 `deviceId` 且存在对端时发出 |
| 7 | 第 6 条会话绑定的设备 | 仅当第 6 条有结果时发出 |

```mermaid
sequenceDiagram
    participant C as 客户端
    participant S as ConversationService
    participant DB as MySQL
    C->>S: GET /conversations
    S->>DB: 1 我的成员关系
    S->>DB: 2 会话行 + 设备可见性过滤
    S->>DB: 3 未读数一次聚合
    S->>DB: 4 私聊对端成员 批量
    S->>DB: 5 对端用户资料 批量
    S->>DB: 6 我其他设备上的进行中私密会话
    S->>DB: 7 这些会话绑定的设备
    S-->>C: 会话行 + unread_count + 设备维度字段
```

一次会话列表请求的固定查询计划：条数与会话数量无关，中间任一结果集为空即短路返回。

两个实现细节值得记住：

- **未读聚合天然被限制在可见集合内**：第 3 条是拿第 2 条的结果做 `IN (:...ids)`。若有人调换顺序（先全量聚合再按可见性过滤），不可见私密会话的未读数就会泄露出去。
- **注释里的「按页批量查询」是设计意图而非现状**：取成员关系与会话行都没有 `take/skip`，先取该用户全部成员关系、再取全部可见会话。要做分页只需在第 2 条上开窗口，第 4~7 条已经是「按本页私聊 / 本页对端」的批量形态，不会退化回 N+1。

### 排序：MySQL 没有 NULLS LAST

```ts
.orderBy('c.last_message_at IS NULL', 'ASC')
.addOrderBy('c.last_message_at', 'DESC')
```

用布尔表达式当第一排序键：`last_message_at IS NULL` 得 0（有消息）排前、1（无消息）排最后，第二键再按时间倒序。这等价于 `NULLS LAST`，但不依赖方言支持。**改动这里时不要改回列排序**：`.orderBy('c.last_message_at', 'DESC')` 会把从没发过消息的新会话顶到列表最上面，而加 `'NULLS LAST'` 字符串在 MySQL 上直接语法错误。

### 未读聚合口径（V6.1）

一条聚合查询，四个条件同时成立才计入：`r.user_id = 我`、`r.is_read = 0`、`m.is_destroyed = 0`、`(m.destroy_at IS NULL OR m.destroy_at > now)`，最后按 `m.conversation_id` 分组计数。推论有两条：

- 已焚毁（`is_destroyed = 1`）的消息、以及解散时被批量写了 `destroy_at` 的消息都不计入未读——它们从未被点开过，会一直是「未读」。
- 未点开的焚毁消息与未查看的加密消息**仍然算未读**：回执的 `is_read` 只有在用户真正点开后才置 1，所以「阅后即焚」不会让未读数凭空减少。

没有对应回执行的会话取默认值 0（`unreadMap.get(conv.id) ?? 0`）。

### 私聊对端：一次成员查询 + 一次资料查询

第 4 条 `conversation_id IN (本页私聊) AND user_id != 我` 一次取回全部对端成员，第 5 条用去重后的 `user_id` 一次查 `AppUser`，两段结果各自落成 Map 后按 `conversation_id` 回填，拼出 `other_user`。这里有两个约定：

- `other_user` 只在对端用户确实存在时才写入（条件展开，而不是塞 `undefined`），群/频道行没有对端，键直接不出现。
- 对端资料统一过 `sanitizeUser`，沿用实体的 `SAFE_USER_FIELDS` 白名单——与频道侧自己写的 `toOwnerInfo` 不同，但目的一致：手机号、`password_hash` 这类字段绝不出网。

### 设备维度字段

| 字段 | 计算 | null 的情形 |
|---|---|---|
| `is_bound_device` | `e2e_mode = 1` 且 `deviceId` 等于 `e2e_device_a` 或 `e2e_device_b` | 非私密会话恒为 `false`（不是 null） |
| `peer_device_id` | `e2e_mode = 1` 时取「不是我这一侧」的那个设备；我在 a 侧给 b，否则给 a | 非私密会话 |
| `e2e_expires_at` | `e2e_mode = 1` 且 pending 时 `pendingExpiresAt(created_at)`（= 创建时间 + 7 天） | active 会话与普通会话 |

`e2e_expires_at` 必须是绝对时间而不是 null（B2 的回归点）：前端要据此显示「剩余 N 天」与右上角角标，TTL 本身来自 `e2e.constants.ts` 的 `PENDING_TTL_DAYS`，与消息模块共用，避免出现「服务端 7 天、列表里算出 3 天」。`getConversation` 对单个会话也补同一个字段，防止列表与详情两套口径。

设备可见性本身在 SQL 里：`e2e_mode = 0` 放行 / pending 且 `:uid IN (user_a, user_b)` 放行 / active 且 `:deviceId IN (e2e_device_a, e2e_device_b)` 放行。无设备上下文时以 `deviceId ?? ''` 参与比较，因此不带设备上下文的请求看不到任何 active 私密会话。字段语义与状态机见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md) 与 [私密会话端到端流程](../workflows/secret-chat-e2e.md)。

### `e2e_other_device`：按对端聚合的跨设备角标（V7.2）

这个字段回答「我和这个对端之间，是否存在一条绑在**我的其他设备**上的进行中加密会话」。它不能从会话行本身推断：active 私密会话只对绑定设备可见，那条行在当前设备上压根不在结果集里，所以角标只能挂在「对端用户」维度、落在用户能看到的那一行上。

`loadOtherDeviceSecretChats` 用第 6、7 条查询完成：一次取回「我与本页全部对端之间的 `e2e_state = ACTIVE` 私密会话」，并排除当前设备绑定的那一条（`e2e_device_a <> :deviceId AND e2e_device_b <> :deviceId`），再用去重后的设备 id 一次查 `Device` 补齐展示信息。返回的对象形状：

```jsonc
{
  "conversation_id": "...",          // 那条加密会话，可直接用于结束它
  "device_id": "dev-old",            // 我这一侧的绑定设备（不是对端的设备）
  "device_name": "Edge 157 · Windows",
  "device_type": "web",
  "online": false,
  "last_seen_at": "2026-11-16T08:00:00.000Z"  // last_active_at ?? online_at ?? null
}
```

约束与坑：

- **它是角标，不是会话**：不含任何消息内容，也不代表当前设备有权访问那条会话；前端只用它渲染「该用户在你其他设备上有加密聊天」并引导用户去结束。
- **只有私聊行才可能带它**：对端 id 来自 `type='private'` 行的对端成员，群/频道行没有 `peerId`，该字段恒为 `null`。若用户与该对端之间没有一条当前设备可见的私聊行，角标就无处可挂。
- **同一对端有多条时后写覆盖先写**：结果按 `peerId` 存进 Map，而第 6 条查询没有 `ORDER BY`。要保证「挑最近的一条」必须显式补排序与取舍规则。
- **无 `deviceId` 时整段短路**：所有行的该字段都是 `null`，所以它必须 nullable，不能缺省成对象。

## 群组：群主独裁的成员管理

### 创建

`createGroup` 一次写入 `conversations`（含 `is_channel` 字段的兼容标记）与全部成员记录，owner 在成员列表里被强制去重并授予 `role='owner'`，最后用 `member_count = allMemberIds.length` 回写。注意 `member_count` 在这里是**算出来的**，不是自增的。

`is_channel` 这个布尔列是历史遗留：`type='channel'` 才是新频道模型的正式标识，`is_channel` 只为旧数据/前端保留（迁移 `1767800000000-BurnV6SoftDelete.ts` 明确写下「仍被前端使用，本次不删」）。**不要用 `is_channel` 实现新的频道逻辑**，`sendMessage`、`listDiscover` 等全部只认 `type`。

### 群成员才可见

`getGroupMembers` 的鉴权顺序值得记住：非 `admin` 的请求者必须先有本群的 `ConversationMember` 记录，否则 403；`admin` 直接跳过成员校验（用于管理后台）。结果集会**过滤掉** `status !== 'active'` 或 `deleted_at` 非空的账号，但**成员关系记录保留**——账号恢复启用后会自动重新出现在列表里。这是「停用≠退群」的设计选择。

### 群主专属操作

`addMembers` 与 `updateGroupInfo` 都先过 `assertOwner`，失败抛 `Only group owner can <action>`。群资料变更后向全体成员推 `conversation:updated(reason='info')`。

`addMembers` 用「已有成员 ID 集合 + 差集」计算新增者，然后 `member_count = existingIds.size + newMemberIds.length`。这里有一个必须知道的口径问题：如果历史数据里 `existingIds.size` 与 `conversations.member_count` 已经漂移，加入成员会以成员表为准覆盖，而不是在旧值上累加。`removeMember` 更彻底，直接用 `memberRepo.count()` 重新数出剩余人数再回写。**成员表是 `member_count` 的真源，其它路径（含频道的 increment/decrement）都是在维护它。**

### `removeMember`：三种身份、四种拒绝

这个方法是整个群里权限分支最多的一个：

```ts
const selfLeave = targetUserId === operatorId;
if (selfLeave) {
  // 主动退群：仅校验自己是本群成员；群主不能退群（需先转让群主或解散群组）
} else if (operatorRole !== 'admin') {
  await this.assertOwner(conversationId, operatorId, 'remove members');
}
```

- **主动退群（target == operator）**：不要求群主权限，只要求「自己确实是成员」（否则 404），并且自己的角色不是 `owner`（否则 403，提示先转让或解散）。
- **他人移除**：`operatorRole !== 'admin'` 时走 `assertOwner`；`operatorRole === 'admin'` 时**完全跳过**做群主断言 —— 这就是指令里提到的「系统管理员在特定方法上旁路群检查」。
- **任何人**都不能移除群主：无论走到哪个分支，最后都会命中 `targetMembership?.role === 'owner'` 的 403 拒绝。这意味着管理员的跨群权力也有上界——可以踢掉任何普通成员，但不能踢掉群主（因为群主的存续主体是群本身）。

推送对象是 `[targetUserId, ...remainingIds]`：被移出的人与剩余成员都收到 `reason='members'`，前者刷新后会话消失，后者刷新人数。

### 群主转让

`transferOwnership` 是这个模块里唯一使用**乐观锁**的地方，因为存在两个 owner 并发转让（A→B 与 A→C）破坏审计的风险：

```ts
const ownerUpdate = await em.getRepository(Conversation).update(
  { id: conversationId, owner_id: currentOwnerId },
  { owner_id: newOwnerId },
);
if (ownerUpdate.affected === 0) {
  throw new ConflictException('群主已被他人变更，请刷新后重试');
}
```

事务内三步：改 `Conversation.owner_id`、把老群主降为 `'member'`（不踢出群）、把新群主升为 `'owner'`。后两步任一 `affected === 0` 都主动 `throw` 让事务回滚，避免留下「owner_id 已改但成员角色未改」的错位数据。

事务提交后的 WS 推送被单独 `try/catch` 包住：数据已经改成功，推送失败只能记 `Logger.warn`，绝不能变成接口 500。

注意注释与实现的一处出入：注释说「原 owner 降为 admin」，而代码实际写的是 `role: 'member'`，且 `MemberRole` 类型里根本没有 `'admin'`。以代码为准。

### 管理员视角的群列表

`GET /groups/admin/all`（`@Roles('admin')`）默认只返回 `dissolved_at IS NULL` 的群，`include_dissolved=true` 时把已解散的也带上（回收站/审计视图）。它一次 `IN` 查询补上群主姓名与手机号，返回里额外带 `is_dissolved: !!g.dissolved_at`。

## 频道：纯广播 + 自主订阅

频道的设计意图在 `ChannelService` 的文件头注释里写得很完整，可以逐条对应到代码：

- `type='channel'`，不受 `is_channel` 旧数据影响。
- **订阅自主**：广场发现 → `subscribe` 加入 / `unsubscribe` 退出，不需要频道主拉人。
- **纯广播**：仅频道主能发消息，订阅者只读。
- **消息收发、历史、WS 推送全部复用现有 conversation 通道**。
- **全局搜索天然支持**：`searchGlobal` 走 `INNER JOIN conversation_members`，未订阅者搜不到。

最后一条不是巧合，而是权限在 SQL 层被「焊死」：`searchGlobal` 的查询里直接 `innerJoin(ConversationMember, 'cm', 'cm.conversation_id = m.conversation_id AND cm.user_id = :uid')`。因此频道服务不需要任何搜索相关代码，退订即失去搜索可见性。

### 为什么 `sendMessage` 要拒绝非订阅者（非频道主）的发帖

拦截点不在 `ChannelService`，而在 `MessageService.sendMessage` 里：

```ts
// 个人频道为纯广播（v5.8.6）：仅频道主（owner）可以发布内容，订阅者只读
if (conv.type === 'channel' && membership.role !== 'owner') {
  throw new ForbiddenException('频道为广播模式，仅频道主可以发布内容');
}
```

把它放在这里而不是在 controller 或 channel 模块里，有三个后果值得记住：

1. **单一收口**：client 无法绕过。所有发消息入口（包括未来新增的入口）都经过 `sendMessage`，只要它们不复制粘贴发送逻辑。任何「另起一条发送路径」的重构都会悄悄丢掉这条约束。
2. **判定依赖 `assertMember` 已返回的 `membership`**：这行代码上方已有 `await this.assertMember(...)`，未订阅者更早就被 403 挡掉（`Access denied to this conversation`），所以这里的 `membership.role !== 'owner'` 实际只会命中「已订阅的普通订阅者」。也就是说，频道对外呈现的是两条不同错误：非成员 403、订阅者 403（文案不同）。
3. **与解散检查相邻**：同一段代码里 `conv.dissolved_at` 的检查在前，频道解散后即使 owner 也发不出消息。

频道的写入侧因此只有「频道主一人」，而读取侧是「全体订阅者 + 池内可见的元信息」，这就是纯广播模型的全部内容。

### `member_count` 的维护

频道没有任何「批量重算」路径，全靠增量：

- `createChannel`：直接 `member_count: 1`（把 owner 写进实体），随后插入 owner 成员记录。
- `subscribe`：先查是否已存在成员记录，**存在即直接返回成功**（幂等，不加计数）；不存在才插入 `role='member'` 并 `convRepo.increment({ id }, 'member_count', 1)`。
- `unsubscribe`：同样幂等（无记录直接返回）；有记录才 `remove` + `decrement('member_count', 1)`。频道主调用会被 400 拒绝（`频道主不能退订自己的频道`），以免出现「owner 不是成员」的状态。

这份计数承载两个可观察行为：`listDiscover` 的排序（`ORDER BY member_count DESC, created_at DESC`，即「热门优先」）和广场卡片展示。幂等分支必须放在 increment/decrement **之前**，否则重复调订阅接口会把计数刷高——这也是唯一需要改动这里时最容易踩的坑。

`channel` 的成员记录与 `group` 完全同构（同一个 `conversation_members` 表、同样的 `owner`/`member` 两值），因此 `getMemberUserIds` 这类「取全体成员推 WS」的辅助方法在 channel 与 group 里是逐字重复的。

### 可见性与广场

`Conversation.visibility` 是 `'public' | 'private'`，默认 `public`，只有 `type='channel'` 时有意义。`listDiscover` 的 WHERE 是 `type='channel' AND visibility='public' AND dissolved_at IS NULL`，再补上「我是否已订阅」（`is_subscribed`）与 `is_owner`。私密频道**不进广场**，且 `subscribe` 会直接 403（`私密频道暂不支持自主订阅`）——按实体注释，私密频道留待邀请链接订阅，P0 未实现。

`getChannelDetail` 反而不检查 `visibility`：任何人只要知道 ID 就能看到频道的元信息（名称、描述、头像、订阅数、owner 的安全字段）。真正的门在消息接口：`GET /messages/:conversationId` 会对非成员 403。

所有对外的 owner 信息都过一层 `toOwnerInfo`，只挑 `id / display_name / avatar_url`，**不带手机号**。这与 `contact` 模块的取向一致（通讯录查询用 `SAFE_USER_FIELDS` 白名单 `select`，绝不返回 `password_hash`），只是各自用了不同的裁剪手段。

频道资料变更时推 `reason='updated'` 给**全体成员**；订阅与退订只推给**操作者本人**（`reason='subscribed' / 'unsubscribed'`），因为其他订阅者的视野没有任何变化。

## 双语义解散

`conversations` 上只有一组解散字段：`dissolved_at` 与 `dissolved_by`。但代码里有**两条语义不同的解散链路**，区别在于「消息是否被焚」。

```mermaid
flowchart TD
    A["解散请求"] --> B{"路由入口"}
    B -->|"DELETE /groups/:id 或 /channels/:id"| C["群主/频道主解散"]
    B -->|"DELETE /groups/admin/:id"| D["管理员强制解散"]
    B -->|"DELETE /accounts/:id 软删账号"| E["级联解散该用户为群主的全部群"]

    C --> C1["校验 dissolved_at 为空"]
    C1 --> C2{"conv.owner_id == operatorId"}
    C2 -->|"否"| C3["403 仅群主可解散"]
    C2 -->|"是"| T1

    D --> D1["校验 dissolved_at 为空"]
    D1 --> T2

    E --> E1["逐群独立事务 + 独立审计"]
    E1 --> T1

    subgraph T1["事务：解散即焚"]
        F1["conversations 写 dissolved_at + dissolved_by"]
        F2["UPDATE messages SET destroy_at = 解散时刻 WHERE is_destroyed = 0"]
        F1 --> F2
    end

    subgraph T2["无事务：软解散留痕"]
        G1["conversations 仅写 dissolved_at"]
    end

    T1 --> H1["WS conversation:updated reason=dissolved 给全体成员"]
    T2 --> H1
    H1 --> I["audit.log 记录操作人与成员数"]
    I --> J["下一分钟 BurnScheduler 阶段① 把到期消息标记 is_destroyed"]
    J --> K["DestroyService 阶段② 物理删除消息行与磁盘附件"]
```

此图区分了三条解散入口，以及「解散即焚」与「软解散留痕」在消息处理上的分歧。

### 语义一：解散即焚（群主 / 频道主主动解散）

`dissolveGroupByOwner` 与 `dissolveChannel` 是同一套三步走：

1. 校验：会话存在、`type` 正确、`dissolved_at` 为空（否则 400「已被解散」）、`owner_id === operatorId`（否则 403）。
2. 在**一个事务**里同时做两件事：写 `dissolved_at` + `dissolved_by`，以及把该会话所有 `is_destroyed = false` 的消息 `destroy_at` 批量置为**解散时刻**。
3. 事务外取全体成员，`emitToUsers(CONVERSATION_UPDATED, ..., reason='dissolved')`，然后 `audit.log`（`dissolve_group_by_owner` / `dissolve_channel_by_owner`）。

第 2 步的 `destroy_at = dissolvedAt`（当前时间）是这条链路的关键技巧：它没有直接删消息，而是把消息**伪装成「刚刚到期」**，交给已有的焚毁机制处理。于是立刻产生两个效果：

- **立即不可见**：`listMessages` 默认带 `(destroy_at IS NULL OR destroy_at > now)` 过滤，`destroy_at` 是过去时间，消息当场查不出来；`unread_count` 的聚合查询同样带这个条件。
- **后续物理清除自动发生**：`BurnScheduler.markDestroyed` 每分钟的 R1 规则就是 `is_destroyed = 0 AND destroy_at <= now`，会把这些行标记成 `is_destroyed=1`（`destroy_reason='fallback_expired'`），再交由 `DestroyService` 走「前端确认 + ACK 兜底超时」的两阶段真删除，附件一并清理。

换句话说，**解散不需要自己的清理代码，它只是借用焚毁的到期通道**。这也解释了为什么 `BurnScheduler` 的 R1 注释里特意写了「含解散时批量写入的 destroy_at」。

`dissolveGroupsOnAccountDelete` 复用完全相同的焚毁语义，只是循环遍历该用户作为 owner 的活跃群，**每群一个独立事务、一条独立审计**（`dissolve_group_on_account_delete`），并 `catch` 掉单群失败以便其余群和账号注销主流程继续。返回值 `{ total, dissolved }` 被 `AccountService.softDeleteAccount` 写进 `delete_account` 审计的 detail 里。要留意：这条路径只处理**群组**，不处理该用户拥有的频道。

两条链路都遵守「解散记录本身保留」：`conversations` 行不会被删，`dissolved_at` 是软标记。`listMyConversations` 用 `c.dissolved_at IS NULL` 把已解散会话从列表中剔除，但数据仍在，供审计与 `include_dissolved=true` 的管理端视图使用。实体注释写「软解散标记（仅群聊）」，实际频道也复用同一列。

### 语义二：管理员强制解散（软解散，留痕）

`dissolveGroup` 由 `DELETE /groups/admin/:id` 触发（`@Roles('admin')`），逻辑刻意更短：

- 只写 `dissolved_at`（**不写 `dissolved_by`**，也不碰消息）。
- 同样推 `reason='dissolved'`。
- 审计 action 为 `dissolve_group`，带 `ip`，detail 里记录成员数。

于是两组解散的**唯一实质差异**是「消息有没有被排上焚烧」。管理员版的后果是：成员无法再发消息（`sendMessage` 只见 `dissolved_at` 就 403）、会话从列表消失，但消息行、回执与附件**全部原样留在库里**，管理后台的消息检索/焚毁记录页仍可查到——这正是「审计留痕」的含义。若误把管理员版改成也批量写 `destroy_at`，等于让管理员的一次点击销毁证据；若把群主版改成不写 `destroy_at`，群主「解散即焚」的产品承诺就失效了，且因为会话已从列表消失，用户会以为消息没了而其实还在库里。

管理员路径没有事务，因为只有一条 UPDATE；群主路径必须事务，否则「会话已标记解散但消息未排焚」或反之都会留下不一致状态。

管理员不能解散**频道**：`dissolveGroup` 的 `where` 带 `type: 'group'`，且 `channel` 模块没有 admin 路由。按 `docs/ENGINEERING_ADMIN.md` 的能力清单，管理后台的群组能力目前只有「列表 + 强制解散」。

## 跨模块关系速查

| 关注点 | 实现位置 | 对会话域的影响 |
|---|---|---|
| 成员存在性 | `MessageService.assertMember` | 所有消息读写的第一道门，非成员 403 |
| 频道发帖 | `MessageService.sendMessage` | `type='channel'` 且 `role !== 'owner'` → 403 |
| 解散后写入 | `MessageService.sendMessage` | `conv.dissolved_at` → 403「群组已解散」 |
| 会话列表过滤 | `ConversationService.listMyConversations` | `dissolved_at IS NULL` + e2e 设备可见性，固定查询数（不随会话数增长） |
| 会话列表排序 | `ConversationService.listMyConversations` | `last_message_at IS NULL` 表达式模拟 NULLS LAST（MySQL 无该语法） |
| 未读口径 | `ConversationService.listMyConversations` | 单条聚合；排除已焚毁与已到期，限定在可见会话 id 内 |
| 跨设备加密角标 | `ConversationService.loadOtherDeviceSecretChats` | 按对端聚合 `e2e_other_device`，与本设备可见的私密会话行无关 |
| 解散消息清理 | `BurnScheduler` R1 + `DestroyService` | 借用 `destroy_at` 到期通道 |
| 全局搜索范围 | `MessageService.searchGlobal` | `INNER JOIN conversation_members` 焊死权限 |
| 统计口径 | `StatsService` | 会话/群计数均带 `dissolved_at IS NULL`，已解散不计入 |
| 审计 | `AuditService.log` | 群主解散、管理员解散、级联解散、群主转让 |

## 不变量与失败模式

- **`owner_id` 与成员表 `role='owner'` 必须一致**：只有 `transferOwnership`（事务 + 乐观锁）和 `createGroup` / `createChannel`（同时写两处）会改动它们。
- **`member_count` 以成员表为准**：群侧靠重算，频道侧靠幂等增量。频道订阅的幂等判断必须在 increment 之前。
- **不能移除群主**，**群主不能退群**：前者是「任何角色都不能」，后者是「只能先转让或解散」。这两条共同保证「活跃群永远有一个 owner」。
- **解散不可撤销**：两条链路都会在 `dissolved_at` 非空时返回 400，没有恢复接口。
- **频道「一人一个」只对活跃频道生效**：`createChannel` 的存在性检查带 `dissolved_at: IsNull()`，解散后可以重建。已解散频道对 detail / 订阅 / 退订 / 修改一律按 404 处理（`getChannelOr404` 的 `IsNull` 过滤），而 `dissolveChannel` 自己用不带 `IsNull` 的查询，才能把「已解散」判成 400 而不是 404。
- **WS 推送失败不能影响写操作**：`transferOwnership` 显式 try/catch；其余方法依赖 `EventsGateway` 的非阻塞语义（详见 [Realtime events](realtime-events.md)）。
- **管理员旁路仅限于特定方法**：`getGroupMembers`、`removeMember`、`adminListGroups`、`dissolveGroup` 四处的 `admin` 判定是逐个写死的，没有统一的「管理员跳过一切群校验」封装。新增一个群操作时若期望管理员可用，必须自己加上这个判断。
- **会话列表的查询数恒定**：`listMyConversations` 的最多 7 条 SQL 与会话数量无关；任何「为每个私聊再查一次」的改动都把 N+1 带回来了，而返回体形状不会变，属于肉眼查不出的性能回归。`test/modules/secret-chat/conversation-list.spec.ts` 对 `memberRepo.find` / `userRepo.find` 的调用次数断言就是它的回归保护。
- **未读聚合必须限定在可见会话集合内**：第 3 条以第 2 条的结果做 `IN`，顺序颠倒会把不可见私密会话的未读数带出去。
- **排序键必须写成表达式**：`.orderBy('c.last_message_at IS NULL', 'ASC')` 是 MySQL 可移植的 NULLS LAST 替代；改回普通列排序会把无消息会话顶到列表最前。
- **`e2e_other_device` 是同对端单值**：按 `peerId` 写入 Map，后写覆盖先写且查询无排序，同一对端存在多条「其他设备上的进行中会话」时返回哪条不确定。

## 测试锚点

- `test/modules/group/group-leave.spec.ts` 用 jest 替身 repository 固定了 `removeMember` 的七种分支：成员自退成功（含 `member_count` 回写与被救者收到推送）、群主自退 403、非成员自退 404、普通成员移除他人 403、群主移除成员成功、**管理员移除任意群成员成功（operator 不在本群也放行）**、移除群主 403。第 6 条是管理员旁路的回归保护。
- `test/modules/channel/channel-dissolve.spec.ts` 固定了频道主解散：标记 `dissolved_at/dissolved_by`、批量 `destroy_at` 只执行一次、WS 推送全部订阅者且 `reason='dissolved'`、审计 action 为 `dissolve_channel_by_owner`；另外覆盖非频道主 403、频道不存在 404、重复解散 400、已解散频道 detail 404、解散后可重建、活跃频道仍挡「一人一个」。
- `test/modules/secret-chat/conversation-list.spec.ts` 固定会话列表的返回字段契约：pending 行的 `e2e_expires_at` 恰为 `created_at + PENDING_TTL_DAYS`、active 行为 `null` 但带 `is_bound_device` / `peer_device_id`（非绑定设备视角下 `peer_device_id` 指向发起端）、`e2e_other_device` 的对象形状与其 `null` 分支（群会话行恒为 `null`），以及「两个私聊也只查一次对端成员、一次用户资料」（`memberRepo.find` 全局两次、`userRepo.find` 一次、`userRepo.findOne` 从未调用）。

这三份测试都是「不接 DB」的替身风格，因此它们保护的是**分支与调用契约**，而不是 SQL 语义；`destroy_at` 批量更新、`INNER JOIN` 搜索隔离、私密会话的设备可见性过滤等行为仍需靠集成验证。
