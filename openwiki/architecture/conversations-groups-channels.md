---
type: architecture
title: 会话、群组与频道 — 会话列表读模型、群主权限与双语义解散
description: 会话域的读写模型：V7.2 的会话列表用固定次数的批量查询取代 N+1、私密会话可见性在 SQL 层三态过滤、unread_count 的统计口径与列表上 is_bound_device / peer_device_id / e2e_expires_at / e2e_other_device 的语义；以及「群主唯一」的群角色模型、系统管理员跨群旁路、频道纯广播与订阅生命周期、群主解散（消息焚毁）与管理员强制解散（留痕保留）两条解散语义。
tags: [conversation, conversation-list, unread-count, secret-chat, group, channel, membership, dissolution, authorization, broadcast, websocket]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-12T01:08:11.422Z
sources:
  - id: openwiki-source-da98711f041c9085ed5ed1c7
    resource: repo://docs/E2E_SECRET_CHAT.md
  - id: openwiki-source-8f7fe5967c33ec70065500a4
    resource: repo://src/app.module.ts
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
  - id: openwiki-source-ea10549cefe90ee13bd7f4bc
    resource: repo://src/modules/e2e/e2e.controller.ts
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
generated: { by: "openwiki/0.9.0", at: "2026-12-12T01:08:11.422Z" }
---

# 会话、群组与频道 — 会话列表读模型、群主权限与双语义解散

`conversations` 表用 `type` 区分三种会话：`private`、`group`、`channel`。本页覆盖两件事：**读侧**——会话列表这个接口如何用固定次数的查询同时给出可见性、未读数与私密会话角标；**写侧与生命周期**——私聊去重、群组成员与权限、频道广播与订阅，以及两条解散语义。设备配对的私密会话（`e2e_mode=1`）的绑定关系、生命周期与关闭等细节不在本页展开，见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md) 与 [私密会话生命周期](../workflows/secret-chat-e2e.md)；消息发送与焚毁计时见 [消息发送、回执与焚毁](../workflows/message-send-and-burn.md)。

一个贯穿全页的设计取向：**会话域只做「谁能进、谁能写、谁能让它消失、列表里长什么样」四件事，其余（消息落库、回执、焚毁、WS 推送）全部复用 `message` 模块的同一条通道**。频道之所以能非常薄，就是因为它把收发完全交给 `MessageService.sendMessage`，自己只额外守一条「仅频道主可发」。

## 入口与模块边界

NestJS 模块各自持有一个 controller/service 对，路由前缀挂在全局 `/api/v1` 下：

| 模块 | 路由前缀 | 职责 |
|---|---|---|
| `ConversationModule` | `/conversations` | 私聊创建去重、会话列表读模型、单会话读取 |
| `E2eModule` | `/conversations`（共用前缀） | 私密会话发起/接受/拒绝/关闭、`e2e-mine` 跨设备列表 |
| `GroupModule` | `/groups` | 群创建、成员增删、群资料、群主转让、群主解散、管理员全量列表与强制解散 |
| `ChannelModule` | `/channels` | 频道创建（一人一个）、资料、广场发现、订阅/退订、频道主解散 |

`/conversations` 这个前缀由两个 controller 共用（`ConversationController` 与 `E2eController`），它们的**字面量路由与参数路由是邻居**：`GET /conversations/e2e-mine`、`POST /conversations/e2e-request`、`POST /conversations/e2e-close-all` 必须优先于 `GET /conversations/:id` 匹配。目前靠 `app.module.ts` 里 `E2eModule` 注册在 `ConversationModule` 之前来保证这一点；调整模块顺序会让 `:id` 先吃掉 `e2e-mine`（随后走进 `getConversation` 的成员校验并 403）。给这个前缀加新路由时先确认这个顺序。

三个业务模块共享 `Conversation` / `ConversationMember` 两个实体与 `EventsGateway` / `AuditService` 两个横切依赖。成员关系的唯一真源是 `conversation_members`，它的 `(conversation_id, user_id)` 上有唯一约束 `idx_conv_members_unique`，这就是所有「幂等加入」的实现基础——重复插入在数据库层被挡住，服务层只是先查一次以决定是否要改 `member_count`。

## 成员与角色模型

`ConversationMember.role` 的类型只有两个值：`'owner' | 'member'`。

```ts
export type MemberRole = 'owner'| 'member';
```

`GroupService` 在 `assertOwner` 上方用注释把这条约束写明：**群内只有 owner / member 两种角色（无群管理员概念）**，系统管理员的跨群权限由各方法单独判断，不走这个断言。因此任何引入「群管理员」层的改动都必须同时改这里、改 `assertOwner` 的语义、并重新审视每个 `operatorRole === 'admin'` 的旁路——否则会出现「群管理员被当成普通成员」或「系统管理员被误当作群主」的权限错判。

所有者身份在**两处**冗余存储：`Conversation.owner_id`（会话级，用于列表排序、广场展示、解散鉴权、转让乐观锁）和 `ConversationMember.role='owner'`（成员级，用于 `assertOwner` 与成员列表排序）。这两处必须始终一致，`transferOwnership` 之所以包事务就是为了这个。

## 私聊：按「共同 private 会话」去重

`POST /conversations/private`（`createPrivate`）调用 `getOrCreatePrivateConversation`。它不去查「是否已有私聊」，而是：

1. 先校验对方账号存在且 `status === 'active'`，否则 404 —— 不允许与停用账号新建会话。
2. 分别取出双方的全部 `conversation_members` 记录，求 `conversation_id` 交集。
3. 在交集里用 `type: 'private'` **再过滤一次**。注释把这步的理由写得很直白：共同会话只认 `type='private'`，避免命中共同群。若不这样过滤，两个同处一个群的人点「发私信」会直接拿到那个群会话。
4. 都不命中才新建 `conversations`（`type='private'`，无 name/owner）+ 两条 `role='member'` 成员记录，并把 `member_count` 置 2。

代价是 O(成员会话数) 的内存集合运算而非单条 SQL，但在本项目的规模下这是可接受的，换来的是不受索引选择影响的确定性行为。

新私聊创建后会向双方 `emitToUsers(WS_EVENTS.CONVERSATION_UPDATED, ..., reason: 'created')`，无需客户端轮询。注意它新建的是一条 `e2e_mode=0` 的普通会话——私密会话不走这条路径，只能由 `POST /conversations/e2e-request` 产生。

## 会话列表读模型（V7.2）：固定次数的批量查询

`GET /conversations`（`ConversationController.list`）把 JWT 里的 `userId` 与 `deviceId` 原样交给 `listMyConversations(userId, deviceId)`。V7.2 之前每个私聊要额外查两次（成员关系 + 用户资料），列表成本随会话数线性增长；现在改成「先取整页会话行，再按对端/未读一次性批量补齐」，**查询次数与会话数无关**。

```mermaid
sequenceDiagram
    participant Client as 客户端
    participant Ctrl as ConversationController
    participant Svc as ConversationService
    participant DB as MySQL

    Client->>Ctrl: GET /conversations 携带 JWT 里的 userId 与 deviceId
    Ctrl->>Svc: listMyConversations(userId, deviceId)
    Svc->>DB: 1 我的全部成员关系 conversation_members
    alt 没有任何成员关系
        Svc-->>Ctrl: 空数组 一次查询即返回
    else 有成员关系
        Svc->>DB: 2 会话行 whereInIds + dissolved_at IS NULL + e2e 三态可见性 + 排序
        Svc->>DB: 3 未读数聚合 message_receipts JOIN messages
        Svc->>DB: 4 本页私聊的对端成员 一次 IN 查询
        Svc->>DB: 5 对端用户资料 一次 IN 查询
        Svc->>DB: 6 我其他设备上的 active 加密会话
        Svc->>DB: 7 第 6 步涉及设备的资料
        Svc-->>Ctrl: 会话行 + unread_count + e2e 字段 + other_user
    end
    Ctrl-->>Client: 会话列表
```

图注：七次查询是上限，且每一级都有短路；任何一次在 `map` 里按会话补查数据的改动都会把 N+1 带回来。

### 逐步拆解

| # | 查什么 | 关键条件 | 何时不发生 |
|---|---|---|---|
| 1 | `conversation_members`（我的成员关系） | `user_id = :userId` | 结果为空则直接返回 `[]`，后续全部跳过 |
| 2 | `conversations`（会话行） | `whereInIds(convIds)` + `dissolved_at IS NULL` + e2e 三态可见性 + 两个排序键 | 结果为空则直接返回 `[]` |
| 3 | 未读聚合（`message_receipts` JOIN `messages`） | `r.user_id` / `is_read=0` / 未焚毁未到期 / `conversation_id IN 可见 ids` | 从不跳过 |
| 4 | 本页 `type='private'` 会话的对端成员 | `conversation_id IN (...)` 且 `user_id <> :userId`，只取两列 | 本页没有 `private` 会话时 |
| 5 | 对端 `app_users` 资料 | `id IN (peerIds)`，去重后查询 | 无对端时 |
| 6 | 「我其他设备上的进行中加密会话」 | `e2e_mode=1 AND e2e_state=2` + 对端配对 + 排除当前设备 | 未传 `deviceId`，或本页无对端时 |
| 7 | 第 6 步命中行的 `devices` | `id IN (...)` | 第 6 步为空时 |

源码注释把上面归纳成「5 步」（会话行、未读、对端成员、对端资料、其他设备加密会话+设备），第 5 步内部实际是两次查询，所以上限是 **7 次数据库往返**。第 6/7 步的两次查询由 `loadOtherDeviceSecretChats` 独立完成，与会话数无关。

两个容易误解的点：

- **列表当前没有分页**：`listMyConversations` 没有 `take` / `skip`，`whereInIds` 一次取回该用户全部可见会话（注释里的「按页批量」是措辞而非实现）。真要加分页，`whereInIds` 换成 JOIN + 分页会同时影响排序与未读聚合的取值范围。
- **`other_user` 是安全裁剪后的对象**：对端资料经 `sanitizeUser`（`SAFE_USER_FIELDS` 白名单）后以 `other_user` 返回，`password_hash` 等列不可能出现；无对端（群/频道）时不带这个键。

### 可见性过滤：SQL 里的三态

私密会话的可见性不是取回后在内存里筛的，而是列表查询的 WHERE 条件之一：

```sql
AND (
  c.e2e_mode = 0
  OR (c.e2e_mode = 1 AND c.e2e_state = 1 AND :uid IN (c.user_a, c.user_b))
  OR (c.e2e_mode = 1 AND c.e2e_state = 2 AND :deviceId IN (c.e2e_device_a, c.e2e_device_b))
)
```

三态逐一对应：

- `e2e_mode = 0`：普通会话，成员的所有设备都可见。
- `e2e_state = 1`（pending）：对 `user_a` / `user_b` 的**所有设备**可见——这是「请求」语义，接收方任意一台设备都能看到并接受。
- `e2e_state = 2`（active）：仅 `e2e_device_a` / `e2e_device_b` 两台绑定设备可见。其余设备连会话行都拿不到，因此**也拿不到对方 user id、设备 id 这些元数据**。
- 没有 rejected / closed / expired 分支：终止动作是删除该行，状态空间里不存在这些值。

`deviceId` 缺失时参数传空串（`deviceId ?? ''`）。这是刻意的 fail-closed：`''` 不会等于任何 `varchar(36)` 的设备 id，`IN` 也不会因为列里有 `NULL` 而误判为真，于是「没带设备信息」落到「看不见 active 私密会话」而不是放行。

把它放在 SQL 里而不是返回后过滤，有三个直接后果：不可见行不会进入进程内存；排序与「新会话置顶」不会被看不见的行干扰；第 3 步的未读聚合可以直接用「可见 ids」作为范围，未绑定的设备不会通过未读数得知某条私密会话的存在。

同一套判定在单会话读取上**重复实现了一遍**：`getConversation` 先校验成员关系，再对 `e2e_state=2` 的会话要求当前 `deviceId` 是绑定设备，否则 403「本设备无权访问该私密会话」。会话列表、单会话、消息读写、销毁确认、搜索、实时广播这几个出口的完整清单见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)——那里强调的「任何一处漏改都会泄露元数据」正是本节这段 SQL 为什么必须与其它出口同步的原因。

### `unread_count` 的统计口径

未读数来自一次聚合查询（`message_receipts` 一人一份回执），口径写死在 SQL 里：

- 只统计 `r.user_id = :userId AND r.is_read = 0` 的回执。
- **排除** `m.is_destroyed = 1`（已被 `BurnScheduler` 标记）与 `(m.destroy_at IS NULL OR m.destroy_at > now)` 不成立的（已到期但还没被扫到的）消息。
- 反过来：**未点开的焚毁消息、未查看的加密消息仍然算未读**。回执的 `is_read` 只有在用户点开后才置 1（`revealMessage` 首次点开时写 `is_read: true`，或 `markAsRead` / `markMessagesRead` 按可视区域上报），所以「还没看过」本身就该计为未读——不因为它是焚毁消息就提前扣掉。
- 范围限制在「本页可见会话 id」内（`m.conversation_id IN (:...ids)`），而不是该用户全部回执。
- 聚合结果用 `unreadMap.get(conv.id) ?? 0` 兜底，没有回执的会话照样返回 `unread_count: 0`。

这条聚合**只按「是否已读 + 是否已焚/到期」过滤**，不看消息类型，也不看 `is_recalled`。如果将来要引入「某类消息不计未读」的规则，改这一处即可，因为仓库里没有第二处未读统计（`message` 模块只有写回执的地方，没有读口径）。

### 每行附带的私密会话字段

返回体是 `{...conv, unread_count, is_bound_device, peer_device_id, e2e_expires_at, e2e_other_device, other_user?}`。四个 e2e 字段都是**服务端算好的判定结果**，目的就是不让前端自己拼第二套规则：

| 字段 | 计算 | 语义 |
|---|---|---|
| `is_bound_device` | `e2e_mode===1 && (e2e_device_a===deviceId \|\| e2e_device_b===deviceId)` | 当前设备是否就是这条私密会话的绑定设备之一 |
| `peer_device_id` | `e2e_mode===1` 时取「不是当前设备的那一侧」，否则 `null` | 对端绑定的设备；pending 时 `e2e_device_b` 还是 `null` |
| `e2e_expires_at` | 仅 `e2e_mode===1 && e2e_state===1` 时给 `pendingExpiresAt(created_at)`，否则 `null` | pending 请求的绝对过期时刻（`created_at + 7 天`），供前端显示「剩余 N 天」 |
| `e2e_other_device` | 按对端 `userId` 查「我其他设备上的进行中加密会话」，见下节 | 该对端在我别的设备上是否还有加密聊天；`null` 表示没有 |

两个值得记住的边角：

- **pending 阶段 `is_bound_device` 对接收方恒为 `false`**：那时 `e2e_device_b` 还没写入，只有发起设备能匹配上。前端渲染「请求」时应以 `e2e_state` 为准，而不是用 `is_bound_device` 推断自己是否参与。
- **`e2e_expires_at` 由共享函数计算**：`pendingExpiresAt` 与 `PENDING_TTL_DAYS` 放在 `src/modules/e2e/e2e.constants.ts`，注释明确说是为了避免「服务端 7 天、列表里算出 3 天」的不一致。`getConversation` 返回同一字段（用同一函数、同一条件），列表与详情不会给出两个答案。

### `e2e_other_device`：为什么挂在「对端」而不是那条会话上

active 私密会话对当前设备不可见——那一行**压根不在列表里**（见上文《可见性过滤：SQL 里的三态》）。所以「你在旧手机上和他还有一条加密聊天」这个提示，唯一能挂的位置是「我和这个对端」这一行，而不是那条看不见的会话。这就是字段挂在**对端用户**维度、并且同名接口在 `null` 与对象之间切换的原因。

对应的批量查询（`loadOtherDeviceSecretChats`）形状是：

```sql
WHERE c.e2e_mode = 1 AND c.e2e_state = 2                                    -- 只认进行中
  AND ((c.user_a = :uid AND c.user_b IN (:...peerIds))
       OR (c.user_b = :uid AND c.user_a IN (:...peerIds)))                  -- 只查本页对端
  AND c.e2e_device_a <> :deviceId AND c.e2e_device_b <> :deviceId           -- 当前设备绑定的那条不算「其他设备」
```

随后一次 `devices` 查询补齐设备名，结果按 `peerId` 放进 Map。同一对用户同时只允许一条进行中私密会话（`uk_e2e_pair`），所以按 `peerId` 覆盖写入不会丢信息。

字段含义（全部来自那条会话行 + 我方绑定设备的设备行）：

| 字段 | 来源 | 说明 |
|---|---|---|
| `conversation_id` | `conversations.id` | 那条加密会话的 id。本设备看不到它，但可以直接拿它去关闭 |
| `device_id` | 我这一侧的绑定设备（`user_a==me` 取 `e2e_device_a`，否则 `e2e_device_b`） | **不是对端的设备**，是「我留在别的设备上的那一端」 |
| `device_name` | `devices.device_name` | 形如 `Edge 157 · Windows` |
| `device_type` | `devices.device_type` | 如 `web` |
| `online` | `devices.is_online` | 设备行缺失时回落 `false` |
| `last_seen_at` | `devices.last_active_at ?? devices.online_at` | 两者都空则为 `null` |

`null` 有三种成因，前端不必区分：该对端没有其它设备上的 active 会话；本页这一行没有对端（群、频道）；请求没带 `deviceId`（批量查询短路返回空 Map）。字段为空只影响角标，不改变这一行本身的可见性。

前端的后续动作也由这个字段承载：点「结束」时调 `POST /conversations/{e2e_other_device.conversation_id}/e2e-close`，服务端会**物理删除**会话行与全部消息。V6.2.1 起「同一用户的任意设备都可以关闭自己名下的会话」，正是为了解开「换设备后旧会话关不掉」的死锁；退出登录这类场景还有 `POST /conversations/e2e-close-all` 一次收口。关闭语义与副作用见 [私密会话生命周期](../workflows/secret-chat-e2e.md)。

一个 SQL 层的坑：`c.e2e_device_a <> :deviceId AND c.e2e_device_b <> :deviceId` 与 `NULL` 比较会得到 `NULL`（不为真）。active 行的两个设备列理论上都非空，所以现状没问题；但如果出现「active 但 `e2e_device_b` 为 NULL」的脏数据，这条谓词会把它过滤掉，角标静默消失。

### 排序：MySQL 没有 `NULLS LAST`

「有消息的会话按最新消息倒序，没消息的排最后」用表达式实现：

```ts
.orderBy('c.last_message_at IS NULL', 'ASC')
.addOrderBy('c.last_message_at', 'DESC')
```

MySQL 不支持 `ORDER BY ... DESC NULLS LAST`（那是 PostgreSQL/Oracle 语法），把 `last_message_at IS NULL` 作为第一排序键是为数不多可移植的替代。这条排序与可访问性无关，只影响顺序；改动它等于改动「新会话/刚活跃会话置顶」的产品行为，且因为可见性过滤在同一层 SQL 里，不可见行不会挤占位置。

### 查询路径与索引

列表的形状是「先按 `user_id` 取成员关系，再按主键批量取会话」——`conversations` 上没有「这个用户属于哪些会话」的列，所以列表不可能用一次 JOIN 得到，成员表的 `idx_conv_members_user_id` 与主键 `IN` 是这条路径的两条腿。e2e 过滤依赖类级声明的 `idx_e2e_state (e2e_mode, e2e_state)`，解散过滤依赖 `idx_conversations_dissolved_at`，未读聚合依赖回执/消息的既有索引。每张表的索引清单与它们各自服务哪条 SQL 见 [持久化模型](persistence-model.md)，改索引前务必以迁移文件为准（实体的 `@Index` 只是近似描述）。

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
- **他人移除**：`operatorRole !== 'admin'` 时走 `assertOwner`；`operatorRole === 'admin'` 时**完全跳过**做群主断言 —— 这就是「系统管理员在特定方法上旁路群校验」的实现。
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

图注：此图区分了三条解散入口，以及「解散即焚」与「软解散留痕」在消息处理上的分歧。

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

两条链路都遵守「解散记录本身保留」：`conversations` 行不会被删，`dissolved_at` 是软标记。列表查询用 `c.dissolved_at IS NULL` 把已解散会话剔除（它在可见性 SQL 的**同一层**，见上文），但数据仍在，供审计与 `include_dissolved=true` 的管理端视图使用。实体注释写「软解散标记（仅群聊）」，实际频道也复用同一列。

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
| 会话列表读模型 | `ConversationService.listMyConversations` | 固定 7 次批量查询；`dissolved_at IS NULL` + e2e 三态 SQL + unread 口径 + e2e 角标 |
| 单会话读取 | `ConversationService.getConversation` | active 私密会话的非绑定设备 → 403 |
| 解散消息清理 | `BurnScheduler` R1 + `DestroyService` | 借用 `destroy_at` 到期通道 |
| 全局搜索范围 | `MessageService.searchGlobal` | `INNER JOIN conversation_members` 焊死权限 |
| 统计口径 | `StatsService` | 会话/群计数均带 `dissolved_at IS NULL`，已解散不计入 |
| 审计 | `AuditService.log` | 群主解散、管理员解散、级联解散、群主转让 |

## 不变量与失败模式

- **`owner_id` 与成员表 `role='owner'` 必须一致**：只有 `transferOwnership`（事务 + 乐观锁）和 `createGroup` / `createChannel`（同时写两处）会改动它们。
- **`member_count` 以成员表为准**：群侧靠重算，频道侧靠幂等增量。频道订阅的幂等判断必须在 increment 之前。
- **不能移除群主**，**群主不能退群**：前者是「任何角色都不能」，后者是「只能先转让或解散」。这两条共同保证「活跃群永远有一个 owner」。
- **私密会话的可见性必须在 SQL 层判定**：`listMyConversations` 的 WHERE、`getConversation` 的 403、消息侧与销毁确认侧共用同一条规则；任何「先查出来再过滤」的改写都会让不可见元数据进入响应或内存。
- **列表查询次数与会话数无关**：新增字段要批量补齐，不能在 `map` 里按会话补查；测试用「`memberRepo.find` 恰好 2 次、`userRepo.find` 恰好 1 次、`findOne` 0 次」守住这一点。
- **未读口径只有一处实现**：「排除已焚毁/已到期，未点开的焚毁与未查看的加密消息仍算未读」写在 `listMyConversations` 的聚合里；新增「不计未读」规则必须改这里，不存在第二个读口径。
- **解散不可撤销**：两条链路都会在 `dissolved_at` 非空时返回 400，没有恢复接口。
- **频道「一人一个」只对活跃频道生效**：`createChannel` 的存在性检查带 `dissolved_at: IsNull()`，解散后可以重建。已解散频道对 detail / 订阅 / 退订 / 修改一律按 404 处理（`getChannelOr404` 的 `IsNull` 过滤），而 `dissolveChannel` 自己用不带 `IsNull` 的查询，才能把「已解散」判成 400 而不是 404。
- **WS 推送失败不能影响写操作**：`transferOwnership` 显式 try/catch；其余方法依赖 `EventsGateway` 的非阻塞语义（详见 [实时事件](realtime-events.md)）。
- **管理员旁路仅限于特定方法**：`getGroupMembers`、`removeMember`、`adminListGroups`、`dissolveGroup` 四处的 `admin` 判定是逐个写死的，没有统一的「管理员跳过一切群校验」封装。新增一个群操作时若期望管理员可用，必须自己加上这个判断。

## 测试锚点

`test/modules/secret-chat/conversation-list.spec.ts` 是会话列表字段的回归保护，用替身 repository 固定了四类行为：

- **pending 的绝对过期时间**：`e2e_expires_at` 等于 `pendingExpiresAt(created_at)`，与 `created_at` 的差值恰为 `PENDING_TTL_DAYS` 天。
- **active 的绑定字段**：`e2e_expires_at` 为 `null`，绑定设备视角下 `is_bound_device=true`、`peer_device_id` 指向对端设备；非绑定设备视角下 `is_bound_device=false`、`peer_device_id` 指向发起端。测试注释明确说明「真实的过滤在 SQL 里，这里只校验返回字段的计算」。
- **V7.2 的 `e2e_other_device`**：命中时挂在有对端的那一行并带上 `conversation_id` / 设备名 / 在线状态 / `last_seen_at`；没有其它设备会话时为 `null`；群会话（无对端）为 `null`。
- **批量而非 N+1**：两个私聊也只调一次对端成员查询、一次用户查询，且不再调用 `userRepo.findOne`。

`test/modules/group/group-leave.spec.ts` 用同样的替身风格固定了 `removeMember` 的七种分支：成员自退成功（含 `member_count` 回写与推送）、群主自退 403、非成员自退 404、普通成员移除他人 403、群主移除成员成功、**管理员移除任意群成员成功（operator 不在本群也放行）**、移除群主 403。第 6 条是管理员旁路的回归保护。

`test/modules/channel/channel-dissolve.spec.ts` 固定了频道主解散：标记 `dissolved_at/dissolved_by`、批量 `destroy_at` 只执行一次、WS 推送全部订阅者且 `reason='dissolved'`、审计 action 为 `dissolve_channel_by_owner`；另外覆盖非频道主 403、频道不存在 404、重复解散 400、已解散频道 detail 404、解散后可重建、活跃频道仍挡「一人一个」。

这三份测试都是「不接 DB」的替身风格，因此它们保护的是**分支、字段计算与调用次数契约**，而不是 SQL 语义；可见性三态过滤、`destroy_at` 批量更新、`INNER JOIN` 搜索隔离等行为仍需靠集成验证。
