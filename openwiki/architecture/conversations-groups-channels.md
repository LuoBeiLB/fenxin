---
type: architecture
title: 会话、群聊与频道 — 会话列表查询模型与可见性过滤
description: 会话域的数据与查询模型：private/group/channel 三类会话的创建与成员模型、会话列表从 N+1 改为固定次数批量查询后的返回字段（unread_count、is_bound_device、peer_device_id、e2e_expires_at、e2e_other_device）与按设备可见性过滤语义，以及群主权限与双语义解散。
tags: [conversation, group, channel, membership, dissolution, authorization, broadcast, websocket, e2e]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-25T15:27:17.537Z
sources:
  - id: openwiki-source-da98711f041c9085ed5ed1c7
    resource: repo://docs/E2E_SECRET_CHAT.md
  - id: openwiki-source-2af3421ebc474ea55fea8a3b
    resource: repo://openapi.yaml
  - id: openwiki-source-ed9b407405655e68c13269bd
    resource: repo://src/database/migrations/1768200000000-AddSecretChatFields.ts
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
  - id: openwiki-source-13db5825060476e47f46223e
    resource: repo://src/modules/e2e/e2e.constants.ts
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
generated: { by: "openwiki/0.9.0", at: "2026-12-25T15:27:17.537Z" }
---

# 会话、群聊与频道 — 会话列表查询模型与可见性过滤

`conversations` 表用 `type` 区分三种会话：`private`、`group`、`channel`。本页覆盖会话域的数据与查询模型：三类会话如何创建、会话列表 `GET /conversations` 如何用固定次数的批量查询产出返回字段、以及私密会话（`e2e_mode=1`）按**设备**收窄可见性的确切语义；后半部分沿用群主权限、频道广播与「群主解散（焚毁）/ 管理员解散（留痕）」两条解散链路。设备配对协议本身见 [私密会话（Secret Chat）](../concepts/secret-chat-device-binding.md)，消息发送与焚毁计时见 [Workflow — 消息发送与焚毁](../workflows/message-send-and-burn.md)。

一个贯穿全页的设计取向：**会话域只做「谁能进、谁能写、谁能让它消失」三件事，其余（消息落库、回执、焚毁、WS 推送）全部复用 `message` 模块的同一条通道**。频道之所以能非常薄，就是因为它把收发完全交给 `MessageService.sendMessage`，自己只额外守一条「仅频道主可发」。

## 会话实体上与会话域相关的列

`Conversation` 实体中真正决定会话域行为的列：

| 列 | 作用 |
|---|---|
| `type` | `'private' \| 'group' \| 'channel'`，唯一权威的会话类别标识 |
| `owner_id` | 群主/频道主，私聊为 `null`；解散鉴权、转让乐观锁、广场 `is_owner` 都读它 |
| `member_count` | 成员数，成员表是它的真源（群侧重算、频道侧幂等增量） |
| `is_channel` | 历史兼容标记，**不要**用它实现新的频道逻辑 |
| `visibility` | `'public' \| 'private'`，仅 `type='channel'` 有意义 |
| `last_message_at` | 会话列表排序键 |
| `dissolved_at` / `dissolved_by` | 软解散标记与操作人；列表用 `dissolved_at IS NULL` 过滤 |
| `e2e_mode` / `e2e_state` / `user_a` / `user_b` / `e2e_device_a` / `e2e_device_b` | 私密会话的类别、状态与绑定设备（`e2e_state` 0=非私密 1=pending 2=active，终止动作是删行，没有 closed/rejected 状态） |

`e2e_state` 与 `e2e_mode` 上有复合索引 `idx_e2e_state`，正是为会话列表的设备可见性过滤准备的；`e2e_pair_key` 是数据库生成列（仅 pending/active 时取值），配合唯一索引 `uk_e2e_pair` 保证「同一对用户同时只能有一条进行中的私密会话」。实体注释特别提醒：`idx_e2e_state` 在类级别声明，不要在属性上重复声明，否则会与迁移 `1768200000000-AddSecretChatFields.ts` 里的复合索引不一致。

## 入口与模块边界

三个 NestJS 模块各自持有一个 controller/service 对，路由前缀挂在全局 `/api/v1` 下：

| 模块 | 路由前缀 | 职责 |
|---|---|---|
| `ConversationModule` | `/conversations` | 私聊创建去重、会话列表（含设备可见性过滤）、单会话读取 |
| `GroupModule` | `/groups` | 群创建、成员增删、群资料、群主转让、群主解散、管理员全量列表与强制解散 |
| `ChannelModule` | `/channels` | 频道创建（一人一个）、资料、广场发现、订阅/退订、频道主解散 |

三者共享 `Conversation` / `ConversationMember` 两个实体与 `EventsGateway` / `AuditService` 两个横切依赖。成员关系的唯一真源是 `conversation_members`，它的 `(conversation_id, user_id)` 上有唯一约束 `idx_conv_members_unique`，这就是所有「幂等加入」的实现基础——重复插入在数据库层被挡住，服务层只是先查一次以决定是否要改 `member_count`。

## 会话列表：固定次数的批量查询

`GET /api/v1/conversations` 由 `ConversationController.list` 转发给 `listMyConversations(user.userId, user.deviceId)`：**`deviceId` 来自鉴权上下文（`AuthPayload.deviceId`），不是查询参数**，它决定了私密会话能否出现在结果里。V7.2 把列表查询从「每个私聊各查 2 次（成员 + 用户）」重写为批量查询，查询次数与用户拥有的会话数量无关：

```mermaid
sequenceDiagram
    participant Client
    participant Controller as ConversationController
    participant Service as ConversationService
    participant DB as MySQL
    Client->>Controller: GET /conversations with device token
    Controller->>Service: listMyConversations userId deviceId
    Service->>DB: 1 ConversationMember rows of this user
    Service->>DB: 2 conversations not dissolved and e2e visible to this device
    Service->>DB: 3 MessageReceipt unread aggregation grouped by conversation
    Service->>DB: 4 peer members of private conversations in this result
    Service->>DB: 5 peer AppUser rows
    Service->>DB: 6 other-device active secret chats for these peers
    Service->>DB: 7 Device rows of those bindings
    Service-->>Controller: conversation fields plus computed fields
    Controller-->>Client: 200 conversation array
```
图：会话列表的批量查询步骤——7 次查询是上界，第 6/7 步只在带 `deviceId` 且本页有私聊对端时才发生。

逐步口径：

1. **成员关系**：`memberRepo.find({ user_id })`。没有任何 `conversation_members` 记录时立刻返回 `[]`，不再查库。
2. **会话行**：`createQueryBuilder('c')` + `whereInIds(convIds)` + `dissolved_at IS NULL` + 私密会话的设备可见性条件（见下一节），排序 `ORDER BY (last_message_at IS NULL) ASC, last_message_at DESC`——MySQL 没有 `NULLS LAST`，用 `IS NULL` 表达式把尚无消息的会话排到最后。结果为空同样短路返回 `[]`。
3. **未读数**：一次 `MessageReceipt` 聚合，`r.user_id = :userId AND r.is_read = false AND m.is_destroyed = false AND (m.destroy_at IS NULL OR m.destroy_at > now)`，按 `m.conversation_id` 分组。即排除已焚毁与已到期未扫的消息；未点开的焚毁消息、未查看的加密消息仍计未读（回执 `is_read` 只有点开后才置 1）。
4. **私聊对端成员**：`memberRepo.find({ conversation_id: In(privateIds), user_id: Not(userId) }, select: ['conversation_id','user_id'])`——只对本页 `type='private'` 的会话发一次查询，得到 `conversation_id → peer user_id`。
5. **对端用户资料**：把上一步的 `peerIds` 去重后 `userRepo.find({ id: In(peerIds) })`，映射成 `peerById`。
6. **其他设备上的进行中加密会话**：调用私有方法 `loadOtherDeviceSecretChats(userId, deviceId, peerIds)`，内部再发 1 次 `Conversation` 查询和 1 次 `Device` 查询（详见下文）。

最后 `conversations.map(...)` 逐行拼装运行时字段。注意实现**没有分页**：注释称「按页批量查询」，但查询上既没有 `take`/`skip`，`whereInIds(convIds)` 的 `IN` 列表长度就等于该用户的会话总数——会话量极大时这是后续分页改造的落点（测试替身的 `queryBuilder` 暴露了 `take`/`skip`，服务实际未调用）。

### 私密会话的 SQL 层可见性过滤

设备规则被下推到会话行查询里，而不是取回后在内存里筛：

```sql
(c.e2e_mode = 0
  OR (c.e2e_mode = 1 AND c.e2e_state = 1 AND :uid IN (c.user_a, c.user_b))
  OR (c.e2e_mode = 1 AND c.e2e_state = 2 AND :deviceId IN (c.e2e_device_a, c.e2e_device_b)))
```

语义与边界：

- **普通会话**（`e2e_mode=0`）：所有成员设备可见，仍受 `dissolved_at IS NULL` 与成员关系约束。
- **pending**（`e2e_state=1`）：只要当前用户是 `user_a`/`user_b`，其**全部设备**都可见——它作为「待接受请求」出现在每台设备的列表里，并带 `e2e_expires_at`。
- **active**（`e2e_state=2`）：仅 `e2e_device_a` / `e2e_device_b` 两台绑定设备可见，其余设备的列表里根本没有这一行。
- **缺少 `deviceId`** 时服务传入空串（`deviceId ?? ''`），任何设备列都不会等于它，因此 **active 私密会话一律不可见**，而 pending 与普通会话照常返回。这是「无设备上下文的调用看不到已激活加密会话」的兜底，而非漏洞。
- 没有 `rejected`/`closed`/`expired` 分支，因为终止动作是物理删除会话行，不会留下状态为其它值的行。
- 该条件与成员关系是**交集**：私密会话在创建时同样写入两条 `conversation_members` 记录，所以候选集先由 `conversation_members` 决定，再由设备规则收窄。

同一套规则在单会话读取口以代码形式重述（见下文「单会话读取」），两处必须一起改；`E2E_SECRET_CHAT.md` §6.1 把这段 SQL 与 `isVisibleToDevice` 判定函数并列为「单一出口」的两种落地形式。

### 列表返回对象

返回体是**实体全字段 + 运行时字段**（`...conv` 展开，所以 `e2e_mode`、`e2e_state`、`e2e_device_a/b`、`dissolved_at`、`last_message_at` 等列都在），运行时字段按下面的规则计算。字段级契约已与 `openapi.yaml` 的 `Conversation` schema 交叉核对：

| 字段 | 计算方式 | 语义与边界 |
|---|---|---|
| `unread_count` | `unreadMap.get(conv.id) ?? 0` | 未读且未焚毁的消息数；openapi 标注 nullable，实际恒为整数。其它接口返回的会话对象不含该字段 |
| `is_bound_device` | `e2e_mode === 1 && (e2e_device_a === deviceId \|\| e2e_device_b === deviceId)` | 当前请求设备是否该私密会话的绑定设备，active 时才有意义；pending 会话只有发起设备为 `true` |
| `peer_device_id` | `e2e_mode === 1 ? (e2e_device_a === deviceId ? e2e_device_b : e2e_device_a) : null` | 私密会话「另一侧」的绑定设备 ID。**与 openapi 描述有出入**：文档说「非绑定设备拿到的是 null」，实现是「与 `e2e_device_a` 相等则取 b，否则取 a」，因此在非绑定设备（含完全无关的设备）上返回的是 `e2e_device_a`；测试已把这一行为固定下来 |
| `e2e_expires_at` | `e2e_mode === 1 && e2e_state === PENDING` 时 `pendingExpiresAt(created_at)`，否则 `null` | 绝对过期时间（`created_at + 7 天`，常量 `PENDING_TTL_DAYS` 与 `pendingExpiresAt` 在 `e2e/e2e.constants.ts` 共享），前端据此显示「剩余 N 天」；不让前端自己算，避免「服务端 7 天、列表里算出 3 天」 |
| `e2e_other_device` | `peerId` 存在时 `otherDeviceByPeer.get(peerId) ?? null`，否则 `null` | 按**对端用户**聚合的角标对象，见下一节 |
| `other_user` | 只有解析到对端用户时才写入 `sanitizeUser(peerUser)` | 私聊对方的安全字段视图；群/频道行没有对端 `peerId`，因此不带该键 |

### `e2e_other_device`：角标，不是会话行

它回答的问题是「我与该对端之间，是否还存在一条绑在**我的其他设备**上的进行中加密会话」。之所以必须挂在「对端用户」维度而不是列出那条会话，是因为 active 私密会话对当前设备不可见，根本不会出现在本设备的列表里——角标只能落在「我和该对端」那条可见的会话行（通常是一条普通私聊）上。

```ts
export interface OtherDeviceSecretChat {
  conversation_id: string;
  device_id: string | null;   // 我这一侧的绑定设备（不是对端的设备）
  device_name: string | null; // 形如 "Edge 157 · Windows"
  device_type: string | null;
  online: boolean;
  last_seen_at: Date | null;
}
```

查询与聚合规则（`loadOtherDeviceSecretChats`）：

- **前置条件**：`deviceId` 缺失，或本页没有私聊对端（`peerIds` 为空）时直接返回空 Map，字段为 `null`——**没有设备上下文就算不出这个角标**。
- **筛选**：`e2e_mode = 1 AND e2e_state = ACTIVE`，且两端用户是「我 + 我的某个对端」（`user_a = :uid AND user_b IN (:...peerIds)` 或对称写法），并排除当前设备绑定的那条（`e2e_device_a <> :deviceId AND e2e_device_b <> :deviceId`）。
- **设备信息**：只对命中的会话批量查一次 `Device`，`device_id` 取「我这一侧」的绑定设备（我在 a 侧取 `e2e_device_a`，否则取 `e2e_device_b`），`online` 取 `is_online`，`last_seen_at` 取 `last_active_at ?? online_at`。
- **聚合键是 `peerId`**：`e2e_pair_key` 的唯一约束保证同一对用户同时最多一条 pending/active 会话，所以按对端写入 Map 不会相互覆盖；`result.set` 的语义仍是「后写覆盖先写」，若数据层放宽唯一性需重新审视这里。
- **语义边界（重要）**：这个对象**只用于列表角标与引导**（例如「你在旧手机上和他有加密聊天，去结束它」），**不包含任何会话内容，也不代表当前设备有权访问那条会话**。它只给出 `conversation_id` 供前端调用 `POST /conversations/{id}/e2e-close` 结束那条会话。
- 需要「我名下全部进行中私密会话」（不按设备过滤）时走 `GET /conversations/e2e-mine`：该接口按**用户**返回并附带绑定设备的在线态，与 `GET /conversations` 的按设备过滤是互补关系。

## 单会话读取：同一套可见性的第二处落地

`GET /conversations/:id` 走 `getConversation(conversationId, userId, deviceId)`，校验顺序是刻意安排的：

1. 先查 `conversation_members`：非成员直接 403 `Access denied to this conversation`。
2. 再查会话本体：不存在 404 ——**先校验身份再查存在性**，非成员无法用这个接口探测会话是否存在。
3. `e2e_mode === 1 && e2e_state === 2` 时要求 `deviceId` 命中 `e2e_device_a/b`，否则 403 `本设备无权访问该私密会话`。
4. 返回体同样带 `e2e_expires_at`（与列表用同一个 `pendingExpiresAt`，保证单会话与列表口径一致）。

与列表的两点差别值得记住：列表把设备规则**下推到 SQL**并在 `IN` 之后做短路，单会话是**取回后判断**；另外 `getConversation` **不检查 `dissolved_at`**（不像列表带 `dissolved_at IS NULL`），即已解散会话的元信息仍可读到，写入侧由 `sendMessage` 的解散检查拦截。

## 私聊：按「共同 private 会话」去重

`POST /conversations/private` 调用 `getOrCreatePrivateConversation`。它不去查「是否已有私聊」，而是：

1. 先校验对方账号存在且 `status === 'active'`，否则 404 —— 不允许与停用账号新建会话。
2. 分别取出双方的全部 `conversation_members` 记录，求 `conversation_id` 交集。
3. 在交集里用 `type: 'private'` **再过滤一次**。注释把这步的理由写得很直白：共同会话只认 `type='private'`，避免命中共同群。若不这样过滤，两个同处一个群的人点「发私信」会直接拿到那个群会话。
4. 都不命中才新建 `conversations`（`type='private'`，无 name/owner）+ 两条 `role='member'` 成员记录，并把 `member_count` 置 2。

代价是 O(成员会话数) 的内存集合运算而非单条 SQL，但在本项目的规模下这是可接受的，换来的是不受索引选择影响的确定性行为。

新私聊创建后会向双方 `emitToUsers(WS_EVENTS.CONVERSATION_UPDATED, ..., reason: 'created')`，无需客户端轮询。注意这条路径只建**普通**私聊（`e2e_mode` 保持默认 0）；设备配对的私密会话由 `E2eService.requestSecretChat` 单独创建，并同样写两条成员记录、受 `uk_e2e_pair` 约束。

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
- **他人移除**：`operatorRole !== 'admin'` 时走 `assertOwner`；`operatorRole === 'admin'` 时**完全跳过**做群主断言 —— 这就是「系统管理员在特定方法上旁路群检查」。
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

## 成员与角色模型

`ConversationMember.role` 的类型只有两个值：`'owner' | 'member'`。

```ts
export type MemberRole = 'owner'| 'member';
```

`GroupService` 在 `assertOwner` 上方用注释把这条约束写明：**群内只有 owner / member 两种角色（无群管理员概念）**，系统管理员的跨群权限由各方法单独判断，不走这个断言。因此任何引入「群管理员」层的改动都必须同时改这里、改 `assertOwner` 的语义、并重新审视每个 `operatorRole === 'admin'` 的旁路——否则会出现「群管理员被当成普通成员」或「系统管理员被误当作群主」的权限错判。

所有者身份在**两处**冗余存储：`Conversation.owner_id`（会话级，用于列表排序、广场展示、解散鉴权、转让乐观锁）和 `ConversationMember.role='owner'`（成员级，用于 `assertOwner` 与成员列表排序）。这两处必须始终一致，`transferOwnership` 之所以包事务就是为了这个。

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

所有对外的 owner 信息都过一层 `toOwnerInfo`，只挑 `id / display_name / avatar_url`，**不带手机号**。这与 `contact` 模块的取向一致（通讯录查询用 `SAFE_USER_FIELDS` 白名单 `select`，绝不返回 `password_hash`），只是各自用了不同的裁剪手段。会话列表里的 `other_user` 同理走 `sanitizeUser`。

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
图：三条解散入口与「解散即焚 / 软解散留痕」在消息处理上的分歧。

### 语义一：解散即焚（群主 / 频道主主动解散）

`dissolveGroupByOwner` 与 `dissolveChannel` 是同一套三步走：

1. 校验：会话存在、`type` 正确、`dissolved_at` 为空（否则 400「已被解散」）、`owner_id === operatorId`（否则 403）。
2. 在**一个事务**里同时做两件事：写 `dissolved_at` + `dissolved_by`，以及把该会话所有 `is_destroyed = false` 的消息 `destroy_at` 批量置为**解散时刻**。
3. 事务外取全体成员，`emitToUsers(CONVERSATION_UPDATED, ..., reason='dissolved')`，然后 `audit.log`（`dissolve_group_by_owner` / `dissolve_channel_by_owner`）。

第 2 步的 `destroy_at = dissolvedAt`（当前时间）是这条链路的关键技巧：它没有直接删消息，而是把消息**伪装成「刚刚到期」**，交给已有的焚毁机制处理。于是立刻产生两个效果：

- **立即不可见**：`listMessages` 默认带 `(destroy_at IS NULL OR destroy_at > now)` 过滤，`destroy_at` 是过去时间，消息当场查不出来；会话列表的 `unread_count` 聚合查询也带同样的条件，所以未读数会一并归零。
- **后续物理清除自动发生**：`BurnScheduler.markDestroyed` 每分钟的 R1 规则就是 `is_destroyed = 0 AND destroy_at <= now`，会把这些行标记成 `is_destroyed=1`（`destroy_reason='fallback_expired'`），再交由 `DestroyService` 走「前端确认 + ACK 兜底超时」的两阶段真删除，附件一并清理。

换句话说，**解散不需要自己的清理代码，它只是借用焚毁的到期通道**。这也解释了为什么 `BurnScheduler` 的 R1 注释里特意写了「含解散时批量写入的 destroy_at」。

`dissolveGroupsOnAccountDelete` 复用完全相同的焚毁语义，只是循环遍历该用户作为 owner 的活跃群，**每群一个独立事务、一条独立审计**（`dissolve_group_on_account_delete`），并 `catch` 掉单群失败以便其余群和账号注销主流程继续。返回值 `{ total, dissolved }` 被 `AccountService.softDeleteAccount` 写进 `delete_account` 审计的 detail 里。要留意：这条路径的查询带 `type: 'group'`，只处理**群组**，不处理该用户拥有的频道。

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
| 会话列表过滤 | `ConversationService.listMyConversations` | `dissolved_at IS NULL` + SQL 层 e2e 设备可见性 |
| 单会话可见性 | `ConversationService.getConversation` | 成员关系 → 存在性 → active 私密会话绑定设备 |
| 未读口径 | `ConversationService.listMyConversations` | `message_receipts.is_read=0` 且未焚毁/未到期 |
| 解散消息清理 | `BurnScheduler` R1 + `DestroyService` | 借用 `destroy_at` 到期通道 |
| 全局搜索范围 | `MessageService.searchGlobal` | `INNER JOIN conversation_members` 焊死权限；私密会话被排除在搜索之外 |
| 统计口径 | `StatsService` | 会话/群计数均带 `dissolved_at IS NULL`，已解散不计入 |
| 审计 | `AuditService.log` | 群主解散、管理员解散、级联解散、群主转让 |

## 不变量与失败模式

- **会话列表的查询次数与会话数无关**：新增列表字段时必须复用已有的批量查询（对端成员一次、对端用户一次、角标一次会话 + 一次设备），不要退回按会话循环查库。两个聚合型运行时字段（`unread_count`、`e2e_other_device`）都是「先批量聚合再按 id / peerId 取」。
- **设备可见性有多处实现，必须同步**：列表在 SQL 层，单会话在 `ConversationService.getConversation`，消息读写走 `MessageService.assertDeviceAccess`（`deviceId` 缺失时对私密会话 fail-closed），销毁相关流程走 `DestroyService.assertDeviceVisible`。改动判定规则（例如新增 `e2e_state`）必须同步这四处，并同步 `E2E_SECRET_CHAT.md` §6.1。
- **`active` 私密会话对非绑定设备完全不存在**：列表里没有行、单会话 403、缺少 `deviceId` 时更是全不可见。依赖「列表里有这条会话」的前提（例如在其中挂字段、统计条数）都必须先考虑设备维度。
- **`e2e_other_device` 不是会话内容、也不是访问凭据**：它只告知「我另一台设备上还有一条与该对端的进行中会话」，当前设备无权读取那条会话，只能引导用户去结束它。
- **`e2e_expires_at` 必须是非空绝对时间**：pending 行返回 `created_at + PENDING_TTL_DAYS`，缺失会让前端算不出「剩余 N 天」角标（测试专门回归了这一点）。
- **`owner_id` 与成员表 `role='owner'` 必须一致**：只有 `transferOwnership`（事务 + 乐观锁）和 `createGroup` / `createChannel`（同时写两处）会改动它们。
- **`member_count` 以成员表为准**：群侧靠重算，频道侧靠幂等增量。频道订阅的幂等判断必须在 increment 之前。
- **不能移除群主**，**群主不能退群**：前者是「任何角色都不能」，后者是「只能先转让或解散」。这两条共同保证「活跃群永远有一个 owner」。
- **解散不可撤销**：两条链路都会在 `dissolved_at` 非空时返回 400，没有恢复接口。
- **频道「一人一个」只对活跃频道生效**：`createChannel` 的存在性检查带 `dissolved_at: IsNull()`，解散后可以重建。已解散频道对 detail / 订阅 / 退订 / 修改一律按 404 处理（`getChannelOr404` 的 `IsNull` 过滤），而 `dissolveChannel` 自己用不带 `IsNull` 的查询，才能把「已解散」判成 400 而不是 404。
- **WS 推送失败不能影响写操作**：`transferOwnership` 显式 try/catch；其余方法依赖 `EventsGateway` 的非阻塞语义（详见 [Realtime events](realtime-events.md)）。
- **管理员旁路仅限于特定方法**：`getGroupMembers`、`removeMember`、`adminListGroups`、`dissolveGroup` 四处的 `admin` 判定是逐个写死的，没有统一的「管理员跳过一切群校验」封装。新增一个群操作时若期望管理员可用，必须自己加上这个判断。

## 测试锚点

- `test/modules/secret-chat/conversation-list.spec.ts` 固定会话列表的字段与批量查询契约：pending 行 `e2e_expires_at` 等于 `created_at + 7 天`；active 行 `e2e_expires_at` 为 `null` 且带 `is_bound_device` / `peer_device_id`；**非绑定设备上 `peer_device_id` 仍指向 `e2e_device_a`**；`e2e_other_device` 挂在对端所在行、无其他设备会话时为 `null`、群会话行为 `null`；以及「两个私聊只触发一次对端成员查询 + 一次用户查询、`userRepo.findOne` 不再被调用」的查询次数断言。它保护的是字段计算与调用次数，**真实 SQL 过滤（`e2e_state=2` 与设备匹配）不在替身覆盖范围内**，测试里也做了这句注释。
- `test/modules/group/group-leave.spec.ts` 用 jest 替身 repository 固定了 `removeMember` 的七种分支：成员自退成功（含 `member_count` 回写与被救者收到推送）、群主自退 403、非成员自退 404、普通成员移除他人 403、群主移除成员成功、**管理员移除任意群成员成功（operator 不在本群也放行）**、移除群主 403。第 6 条是管理员旁路的回归保护。
- `test/modules/channel/channel-dissolve.spec.ts` 固定了频道主解散：标记 `dissolved_at/dissolved_by`、批量 `destroy_at` 只执行一次、WS 推送全部订阅者且 `reason='dissolved'`、审计 action 为 `dissolve_channel_by_owner`；另外覆盖非频道主 403、频道不存在 404、重复解散 400、已解散频道 detail 404、解散后可重建、活跃频道仍挡「一人一个」。

这三份测试都是「不接 DB」的替身风格，因此它们保护的是**分支、字段计算与调用契约**，而不是 SQL 语义；`destroy_at` 批量更新、设备可见性 SQL 过滤、`INNER JOIN` 搜索隔离等行为仍需靠集成验证。

## 相关页面

- [持久化模型](persistence-model.md) — `conversations` / `conversation_members` 的表结构、索引与迁移
- [Realtime events](realtime-events.md) — `conversation:updated` 的推送语义与失败处理
- [私密会话（Secret Chat）](../concepts/secret-chat-device-binding.md) — 设备绑定与可见性模型
- [Workflow — 私密会话 E2E](../workflows/secret-chat-e2e.md) — 发起 / 接受 / 关闭全流程
- [Workflow — 消息发送与焚毁](../workflows/message-send-and-burn.md) — `sendMessage` 守卫与焚毁计时
