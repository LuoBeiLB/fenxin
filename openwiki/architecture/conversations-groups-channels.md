---
type: architecture
title: 会话、群组与频道 — 会话模型、角色与解散语义
description: 会话域的整体模型：私聊按「共同 private 会话」去重、会话列表的设备可见性与 V7.2 固定次数批量查询（含 e2e_other_device 角标）、群主唯一管理模型与管理员跨群旁路、频道纯广播与订阅生命周期、「群主解散（消息焚毁）」与「管理员强制解散（留痕保留）」两条解散语义，以及账号停用/注销时的私密会话回收与群组级联解散。
tags: [conversation, group, channel, membership, dissolution, authorization, broadcast, websocket, secret-chat, query-optimization]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-19T13:49:47.487Z
sources:
  - id: openwiki-source-da98711f041c9085ed5ed1c7
    resource: repo://docs/E2E_SECRET_CHAT.md
  - id: openwiki-source-2af3421ebc474ea55fea8a3b
    resource: repo://openapi.yaml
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
generated: { by: "openwiki/0.9.0", at: "2026-12-19T13:49:47.487Z" }
---

# 会话、群组与频道 — 会话模型、角色与解散语义

`conversations` 表用 `type` 区分三种会话：`private`、`group`、`channel`。本页覆盖私聊、群组、频道三者的成员模型、权限模型与解散语义，外加会话列表这一读侧聚合口（设备可见性过滤、批量查询与角标字段）；设备配对的私密会话（`e2e_mode=1`）自身的生命周期见 [私密会话（Secret Chat）](../concepts/secret-chat-device-binding.md) 与 [Workflow — 私密会话 E2E](../workflows/secret-chat-e2e.md)，消息发送与焚毁计时见 [Workflow — 消息发送与焚毁](../workflows/message-send-and-burn.md)。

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

`GET/POST /conversations/private` 调用 `getOrCreatePrivateConversation`。它不去查「是否已有私聊」，而是：

1. 先校验对方账号存在且 `status === 'active'`，否则 404 —— 不允许与停用账号新建会话。
2. 分别取出双方的全部 `conversation_members` 记录，求 `conversation_id` 交集。
3. 在交集里用 `type: 'private'` **再过滤一次**。注释把这步的理由写得很直白：共同会话只认 `type='private'`，避免命中共同群。若不这样过滤，两个同处一个群的人点「发私信」会直接拿到那个群会话。
4. 都不命中才新建 `conversations`（`type='private'`，无 name/owner）+ 两条 `role='member'` 成员记录，并把 `member_count` 置 2。

代价是 O(成员会话数) 的内存集合运算而非单条 SQL，但在本项目的规模下这是可接受的，换来的是不受索引选择影响的确定性行为。

新私聊创建后会向双方 `emitToUsers(WS_EVENTS.CONVERSATION_UPDATED, ..., reason: 'created')`，无需客户端轮询。命中已有私聊时直接返回那一行，不推送。

一个细节：命中阶段用的是 `convRepo.findOne({ where: { id: In(commonIds), type: 'private' } })`，所以若共同私聊不止一条（历史脏数据），返回哪一条由数据库决定——正常路径下同一对用户只会有一条 `type='private'` 会话。

## 会话列表：设备可见性 + 固定次数的批量查询（V7.2）

`GET /conversations` 由 `ConversationController.list` 把 `user.userId` 与 `user.deviceId` 一起交给 `ConversationService.listMyConversations`。它是整个会话域的**唯一读侧聚合口**：列表行、未读数、私聊对端、密聊角标都在这一次调用里拼装。

### 会话行的 where 子句

会话行查询是列表正确性的核心，两条过滤条件必须同时成立：

```ts
.andWhere('c.dissolved_at IS NULL')   // 已解散的群/频道不进列表（数据保留供审计）
.andWhere(
  `(c.e2e_mode = 0
    OR (c.e2e_mode = 1 AND c.e2e_state = 1 AND :uid IN (c.user_a, c.user_b))
    OR (c.e2e_mode = 1 AND c.e2e_state = 2 AND :deviceId IN (c.e2e_device_a, c.e2e_device_b)))`,
  { uid: userId, deviceId: deviceId ?? '' },
)
```

三段 OR 就是 `docs/E2E_SECRET_CHAT.md` §6.1 的可见性判定 `isVisibleToDevice` 的 SQL 形式，语义是：普通会话对成员可见、`pending`（`e2e_state=1`）对**双方所有设备**可见（当作「请求」）、`active`（`e2e_state=2`）仅对**两台绑定设备**可见。注意 `deviceId ?? ''` 的兜底：没有设备上下文的请求（例如极端缺省的调用）不会匹配任何 `active` 行，只会看到普通会话与 `pending` 请求，而不是看到全部——这是「宁可少看见」的安全默认值。`getConversation` 对单条会话有等价守卫，不可见时抛 403 `本设备无权访问该私密会话`。

排序用 `orderBy('c.last_message_at IS NULL', 'ASC')` + `addOrderBy('c.last_message_at', 'DESC')`，因为 MySQL 不支持 `NULLS LAST`：先用布尔表达式把无消息会话排到后面，再按时间倒序。

### 「查询次数与会话数无关」

V7.2 重写了列表实现，把「每个私聊各查 2 次（成员 + 用户资料）」的 N+1 换成了按页批量的 5 步：

1. `memberRepo.find({ where: { user_id } })`——我的全部成员关系，得到 `convIds`；一条都没有则直接返回 `[]`。
2. **会话行**：上面那段 `whereInIds(convIds)` + `dissolved_at IS NULL` + 三段 e2e 可见性的 `getMany()`。
3. **未读聚合**：`MessageReceipt` 上 `innerJoin(Message)`，条件为 `r.is_read = false`、`m.is_destroyed = false`、`(m.destroy_at IS NULL OR m.destroy_at > now)`、`m.conversation_id IN (:...ids)`，`groupBy(m.conversation_id)` 一次拿回全部计数。口径是不含已焚毁与已到期未扫的消息，而「未点开的焚毁消息 / 未查看的加密消息」仍算未读。
4. **私聊对端（两步，各一次）**：先 `memberRepo.find({ where: { conversation_id: In(privateIds), user_id: Not(userId) }, select: ['conversation_id', 'user_id'] })`，再用去重后的 `peerIds` 做一次 `userRepo.find({ where: { id: In(peerIds) } })`。`Not(userId)` 是这里的关键——它让「对端」完全由查询算出，不需要逐会话判断谁是对方；非私聊会话不进入这一步（`privateIds` 为空则两次查询都不发）。
5. **其他设备上的加密会话**：`loadOtherDeviceSecretChats` 再发 1 次会话查询 + 1 次 `Device` 查询（无 `deviceId` 或本页没有私聊对端时直接跳过，不发查询）。

因此固定成本是 **≤ 7 次查询**（成员关系、会话行、未读聚合、对端成员、对端用户、其他设备会话、其他设备信息），与列表里有 10 条还是 100 条会话无关。改动这块时必须守住这条性质：任何在 `conversations.map(...)` 里 `await` 一次仓库查询的写法都会把它退回 N+1——`test/modules/secret-chat/conversation-list.spec.ts` 正是用「两个私聊会话下 `memberRepo.find` 只调 2 次（成员关系 + 对端批量）、`userRepo.find` 只调 1 次、`userRepo.findOne` 一次都不调」把这条性质钉住的。

### 列表行的派生字段

每行是「会话实体 + 下列派生字段」，全部在内存里从上面五次查询的结果算出：

| 字段 | 来源与语义 |
|---|---|
| `unread_count` | 第 3 步的聚合 Map，缺省 0（`GET /conversations` 独有，其它接口的会话对象不含该字段） |
| `is_bound_device` | `e2e_mode === 1` 且当前 `deviceId` 等于 `e2e_device_a` 或 `e2e_device_b` |
| `peer_device_id` | `e2e_mode === 1` 时取**另一侧**的绑定设备（当前设备是 a 则给 b，反之给 a） |
| `e2e_expires_at` | 仅 `e2e_state = PENDING` 时给 `pendingExpiresAt(created_at)`（= `created_at` + 7 天），必须给绝对时间供前端显示「剩余 N 天」与角标，不能返回 null 了事 |
| `e2e_other_device` | 该对端在「我的其他设备」上是否还有进行中的加密会话，见下节 |
| `other_user` | 仅私聊且有对端时附加，经 `sanitizeUser` 裁剪（绝不带 `password_hash`） |

### `e2e_other_device`：挂在「对端用户」维度上的角标

这是 V7.2 新增字段，也是最容易放错位置的一个。`active` 私密会话只对两台绑定设备可见，**在当前设备上根本不会出现在列表里**，所以角标不能挂在「那条加密会话」上，只能按对端用户聚合成 `Map<peerId, OtherDeviceSecretChat>`，再挂到用户能看见的那一行（通常是和同一对端的普通私聊，或 `pending` 请求）。

`loadOtherDeviceSecretChats` 的查询条件是：`e2e_mode = 1 AND e2e_state = ACTIVE`，且会话双方是「我 + 本页某个对端」（`(user_a = :uid AND user_b IN peers) OR (user_b = :uid AND user_a IN peers)`），并排除当前设备绑定的那条（`e2e_device_a <> :deviceId AND e2e_device_b <> :deviceId`——`active` 会话两侧设备都非空，因此这个不等条件语义安全）。命中的会话再经一次 `Device` 查询补齐设备信息。

字段语义（`OtherDeviceSecretChat`，与 [openapi.yaml](../../openapi.yaml) 中同一字段定义、`docs/E2E_SECRET_CHAT.md` §6.3.1 一致）：

| 字段 | 语义 |
|---|---|
| `conversation_id` | 那条加密会话的 ID，可直接用于 `POST /conversations/{id}/e2e-close` |
| `device_id` | **我这一侧**的绑定设备 ID（不是对端的设备）：我在 a 侧取 `e2e_device_a`，否则取 `e2e_device_b` |
| `device_name` / `device_type` | 该设备的名称（形如 `Edge 157 · Windows`）与类型，设备记录缺失时为 null |
| `online` | 设备是否在线，取 `device.is_online`，无设备记录则 `false` |
| `last_seen_at` | `device.last_active_at ?? device.online_at ?? null`，用于提示「旧手机 3 天没上线了」 |

没有任何匹配时为 **`null`**（而不是省略字段）。三个必须记住的边界：`deviceId` 缺失、本页无私聊对端、以及群/频道行（没有 `peerId`）都会得到 `null`——`e2e_other_device: peerId ? (otherDeviceByPeer.get(peerId) ?? null) : null`。

这个字段**不含任何会话内容**，也不代表当前设备有权读取那条会话；它的产品用途只是角标与引导（「你在旧手机上和他有加密聊天，去结束它」）。前端若据此调用 `POST /conversations/{conversation_id}/e2e-close`，关闭流程本身还会重新做参与者与设备校验。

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
    B -->|"停用账号"| E0["closeSecretChatsOfUser + 删设备记录"]
    B -->|"DELETE /accounts/:id 软删账号"| E1["先回收私密会话与设备，再级联解散其群主的群"]

    C --> C1["校验 dissolved_at 为空"]
    C1 --> C2{"conv.owner_id == operatorId"}
    C2 -->|"否"| C3["403 仅群主可解散"]
    C2 -->|"是"| T1

    D --> D1["校验 dissolved_at 为空"]
    D1 --> T2

    E1 --> E2["逐群独立事务 + 独立审计"]
    E2 --> T1
    E0 --> Z["仅吊销 token，群与频道不受影响"]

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

`dissolveGroupsOnAccountDelete` 复用完全相同的焚毁语义，只是循环遍历该用户作为 owner 的活跃群（`owner_id` + `type: 'group'` + `dissolved_at IS NULL`），**每群一个独立事务、一条独立审计**（`dissolve_group_on_account_delete`），并 `catch` 掉单群失败以便其余群和账号注销主流程继续。返回值 `{ total, dissolved }` 被 `AccountService.softDeleteAccount` 写进 `delete_account` 审计的 detail 里。要留意：这条路径只处理**群组**，不处理该用户拥有的频道。

两条链路都遵守「解散记录本身保留」：`conversations` 行不会被删，`dissolved_at` 是软标记。`listMyConversations` 用 `c.dissolved_at IS NULL` 把已解散会话从列表中剔除，但数据仍在，供审计与 `include_dissolved=true` 的管理端视图使用。实体注释写「软解散标记（仅群聊）」，实际频道也复用同一列。

### 账号停用/注销的前置步骤：先回收私密会话

群解散**不是**账号回收的第一件事。`softDeleteAccount` 的顺序是（`toggleAccountStatus(disabled)` 执行同样的第 2–4 步，但**没有**第 5 步的群级联）：

1. 写 `deleted_at` / `status='disabled'`（停用路径只写 `status`）。
2. `closeSecretChatsOfUser(userId)`：取出该用户全部 `Device` 记录，逐台调用 `E2eService.closeSecretChatsBoundTo(deviceId, 'device_removed')`，由它把该设备绑定的 `pending`/`active` 私密会话逐条走「关闭 = 物理删除」流程。单台设备失败只 `Logger.warn`，继续处理其余设备。
3. 删除该用户的 `Device` 记录——这同时是**吊销 token 的机制**（JWT 守卫每请求校验设备存在性）。
4. 失效 `AuthCacheService` 缓存（避免 30 秒 TTL 内旧缓存放行）。
5. 仅注销路径：调用 `dissolveGroupsOnAccountDelete` 级联解散其群主的群。

第 2 步必须排在第 3 步**之前**，理由写在注释里：第 3 步会批量删设备行，如果会话行还残留，它既不归任何可见设备（`e2e_other_device` 与列表都查不到），又会让对方再次发起同一对的加密会话时撞上 `E2E_PAIR_EXISTS`——即「僵尸会话」。把回收放在删除设备之前，`closeSecretChatsBoundTo` 还能按 `e2e_device_a / e2e_device_b` 反查到会话行。触发语义与关闭细节见 [私密会话设备绑定](../concepts/secret-chat-device-binding.md) 与 [Workflow — 私密会话 E2E](../workflows/secret-chat-e2e.md)。

注意级联范围的分工：**私密会话由 `closeSecretChat` 物理删除（一行不留），群组由 `dissolveGroupsOnAccountDelete` 软标记 + 排焚，频道两者都不做**（账号注销后该用户仍 owner 的频道会留在广场上，这是一处尚未收口的边界）。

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
| 会话列表过滤 | `ConversationService.listMyConversations` | `dissolved_at IS NULL` + 三段 e2e 设备可见性；批量查询 + `e2e_other_device` 角标 |
| 私密会话回收 | `E2eService.closeSecretChatsBoundTo` | 由账号停用/注销、设备移除、登出调用；关闭即物理删除 |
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
- **会话列表的仓库查询次数是常量**：`listMyConversations` 的 5 步批量查询（≤ 7 次 repository 调用）与会话条数无关，禁止在逐行映射里再发查询。
- **停用/注销账号必须「先回收私密会话、再删设备」**：设备行是私密会话反查的唯一锚点，也是吊销 token 的机制；顺序颠倒会留下无主僵尸会话并让对端再次发起时撞 `E2E_PAIR_EXISTS`。
- **管理员旁路仅限于特定方法**：`getGroupMembers`、`removeMember`、`adminListGroups`、`dissolveGroup` 四处的 `admin` 判定是逐个写死的，没有统一的「管理员跳过一切群校验」封装。新增一个群操作时若期望管理员可用，必须自己加上这个判断。

## 测试锚点

- `test/modules/group/group-leave.spec.ts` 用 jest 替身 repository 固定了 `removeMember` 的七种分支：成员自退成功（含 `member_count` 回写与被救者收到推送）、群主自退 403、非成员自退 404、普通成员移除他人 403、群主移除成员成功、**管理员移除任意群成员成功（operator 不在本群也放行）**、移除群主 403。第 6 条是管理员旁路的回归保护。
- `test/modules/channel/channel-dissolve.spec.ts` 固定了频道主解散：标记 `dissolved_at/dissolved_by`、批量 `destroy_at` 只执行一次、WS 推送全部订阅者且 `reason='dissolved'`、审计 action 为 `dissolve_channel_by_owner`；另外覆盖非频道主 403、频道不存在 404、重复解散 400、已解散频道 detail 404、解散后可重建、活跃频道仍挡「一人一个」。
- `test/modules/secret-chat/conversation-list.spec.ts` 固定了会话列表的字段契约：`pending` 会话返回 `e2e_expires_at = created_at + 7 天`、`active` 会话 `e2e_expires_at` 为 null 但带 `is_bound_device` / `peer_device_id`（非绑定设备下 `peer_device_id` 指向发起端）；并覆盖 V7.2 的 `e2e_other_device`——命中时挂在**对端所在的普通私聊行**上且字段值完整、无其他设备会话时为 `null`、群会话行为 `null`；最后一条用 `memberRepo.find` 只调 2 次、`userRepo.find` 只调 1 次、`userRepo.findOne` 零调用把「私聊对端批量查询」钉死。注意该测试只校验返回值计算，SQL 层的设备可见性过滤仍需集成验证。

这几份测试都是「不接 DB」的替身风格，因此它们保护的是**分支与调用契约**，而不是 SQL 语义；`destroy_at` 批量更新、`INNER JOIN` 搜索隔离、会话行的三段 e2e 可见性过滤等行为仍需靠集成验证。
