---
type: architecture-reference
title: 持久化模型 — 实体、索引与两阶段销毁的数据形态
description: 把 TypeORM 实体映射到 MySQL 表与关系，说明每个索引服务于哪条查询路径（焚毁扫描、purge 扫描、FULLTEXT 搜索、e2e 状态、设备唯一性），并记录墓碑/确认/回执三类数据如何支撑两阶段销毁以及几个必须绕开的实体与列陷阱。
tags: [persistence, typeorm, mysql, indexes, soft-delete, tombstone, fulltext, migrations]
verified:
  - by: openwiki/0.9.0
    at: 2026-11-10T06:51:51.918Z
sources:
  - id: openwiki-source-8f7fe5967c33ec70065500a4
    resource: repo://src/app.module.ts
  - id: openwiki-source-297f7331187d24afb2b16eba
    resource: repo://src/database/data-source.ts
  - id: openwiki-source-cf9f6a01bcafeef595d51d71
    resource: repo://src/database/migrations/1767500000000-AddMessageMentions.ts
  - id: openwiki-source-26df33a71582f67dbb661f25
    resource: repo://src/database/migrations/1767800000000-BurnV6SoftDelete.ts
  - id: openwiki-source-4a8945b3ae6154ab6848ff7b
    resource: repo://src/database/migrations/1768000000000-AddBurnSettings.ts
  - id: openwiki-source-d483f7acf42a9af1dac42697
    resource: repo://src/database/migrations/1768100000000-AddMessagesFulltextIndex.ts
  - id: openwiki-source-ed9b407405655e68c13269bd
    resource: repo://src/database/migrations/1768200000000-AddSecretChatFields.ts
  - id: openwiki-source-20d6f300c66705d296838be1
    resource: repo://src/database/migrations/1768200003000-AddTypeormMetadata.ts
  - id: openwiki-source-9754f7785330fb96bf413760
    resource: repo://src/entities/app-user.entity.ts
  - id: openwiki-source-89d2717dfa0bad9f00ca43e1
    resource: repo://src/entities/burn-setting.entity.ts
  - id: openwiki-source-9f991ebb83807504634c9aa6
    resource: repo://src/entities/conversation.entity.ts
  - id: openwiki-source-ae55c7e7c83f202a5d2eeb90
    resource: repo://src/entities/device-key.entity.ts
  - id: openwiki-source-745c83e8243bcede404e0098
    resource: repo://src/entities/device.entity.ts
  - id: openwiki-source-e32eccd31fe554c7019ad946
    resource: repo://src/entities/message-destroy-ack.entity.ts
  - id: openwiki-source-15379d58317c996e88086484
    resource: repo://src/entities/message-receipt.entity.ts
  - id: openwiki-source-e4e38cca6ae52c38b316367d
    resource: repo://src/entities/message-tombstone.entity.ts
  - id: openwiki-source-a3c579f281152974eebeb291
    resource: repo://src/entities/message.entity.ts
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
  - id: openwiki-source-bb4012f260543f261bd37552
    resource: repo://src/modules/group/group.service.ts
  - id: openwiki-source-287e86deb9630ba278195d56
    resource: repo://src/modules/message/burn.scheduler.ts
  - id: openwiki-source-06d5b389064f738e08610da3
    resource: repo://src/modules/message/destroy.service.spec.ts
  - id: openwiki-source-7cd0ae86db11d0b3c3dd8376
    resource: repo://src/modules/message/destroy.service.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
generated: { by: "openwiki/0.9.0", at: "2026-11-10T06:51:51.918Z" }
---

# 持久化模型 — 实体、索引与两阶段销毁的数据形态

本页回答三个问题：数据库里到底有哪些表、表之间怎么连；每个索引是被“哪条 SQL”养着的，改动前会影响谁；以及两阶段销毁在数据层留下的三种形态（软删行、确认记录、墓碑）分别长什么样。

所有表结构都以 `src/entities/*.entity.ts` 为「代码视角」的真相，以 `src/database/migrations/*` 为「生产库」的真相——两者**并不总是等价**，差异点集中在本页的《陷阱》一节。

## 两条建库通道：synchronize 与迁移

| 通道 | 配置位置 | 何时生效 | 风险 |
| --- | --- | --- | --- |
| 运行时 TypeORM | `src/app.module.ts` 的 `TypeOrmModule.forRoot` | 只要 `DB_SYNC=true` | 会按实体重建表，**删掉迁移建的索引与生成列** |
| CLI DataSource | `src/database/data-source.ts` | 仅 `migration:generate / run / revert` | `synchronize` 恒为 `false`，不会与应用抢表 |

运行时配置 `synchronize: (process.env.DB_SYNC || 'false') === 'true'`，即生产默认关闭；`data-source.ts` 则硬编码 `synchronize: false` 并在注释里说明「CLI 必须关闭 synchronize，避免和 migrations 抢着改表」。`src/main.ts` 在检测到 `DB_SYNC=true` 时会在启动日志里打印显式警告，点名它「会删除迁移创建的索引（含 messages 全文索引）与生成列 e2e_pair_key」。

把这件事记在这里而不是《迁移》页，是因为它决定了**索引与生成列的所有权**：它们属于迁移，不属于实体装饰器。只要 `DB_SYNC` 被误开一次，本页列出的若干索引就会消失，而且 TypeORM 不会报错——只会让查询悄悄变慢或在 `FULLTEXT` 上直接 500。运维细节见 [迁移与表结构变更](../operations/migrations-and-schema.md)。

## 运维核心表的关系

下图只画两阶段销毁与焚毁链路真正读写到的表；公告、审计日志、反馈、版本表等周边表不在此列。

```mermaid
erDiagram
    app_users ||--o{ devices : "拥有"
    app_users ||--o{ conversation_members : "参与"
    conversations ||--o{ conversation_members : "包含"
    conversations ||--o{ messages : "承载"
    devices ||--o{ device_keys : "一把设备密钥"
    devices ||--o{ message_destroy_acks : "发起确认"
    app_users ||--o{ burn_settings : "设置者视角"
    messages ||--o{ message_receipts : "每人一份"
    messages ||--o| message_tombstones : "purge 后 1 对 0/1"
    messages ||--o{ message_destroy_acks : "待确认"
```

图注：`message_tombstones.id` 复用原 `messages.id`，因此是真删除前后的一对一「影子行」；`message_receipts` 与 `message_destroy_acks` 在 purge 事务里被随之删除，是纯从属数据。

图中所有关系**都由代码维护，没有外键约束**：`conversation_id`、`sender_id`、`message_id` 等都只是 `varchar(36)`。这意味着 purge 必须手工「断引用」——见下文。

## 逐图说明

### `messages` — 唯一的业务主线表

`messages` 同时承担四件事，这也是它的索引为什么这么多：

- **正常消息流**：`conversation_id` + `created_at` 排序分页。
- **焚毁调度（阶段①）**：`BurnScheduler` 每分钟扫「到期应标记」的消息。
- **真删除兜底（阶段②）**：`DestroyService.purgeConfirmedOrExpired()` 扫「已标记待清理」的消息。
- **搜索**：`GET /messages/search` 的 FULLTEXT 匹配。

焚毁相关的列语义（`is_destroyed` / `destroyed_at` / `destroy_reason` / `destroy_at` / `burn_ttl_seconds`）在实体注释里被刻意区分开：`is_destroyed` 是**软删标记**（行与附件仍在），`destroyed_at` 是**标记时刻**（真删除任务的时间依据），`destroy_at` 是**绝对销毁上限**（发送时 = `now + max(兜底, ttl)`，首次点开时再按 `burn_at` 抬高）。三者的判定规则见 [焚毁语义](../concepts/burn-semantics.md)。

### `message_receipts` — 「点开才焚」的状态机载体

每条焚毁消息为**每个成员**（含发送方）建一行 receipt，`is_read` / `read_at` / `revealed_at` / `burn_at` 分别记录已读、点开时刻与个人倒计时终点。`burn_at = revealed_at + messages.burn_ttl_seconds`，NULL 表示还没点开、不计时。

`applyBurnView` 依据当前用户的 receipt 决定返回什么：未点开 → 马赛克占位（`is_blurred=true`，不下发内容）；已点开未到期 → 完整内容 + `burn_at` + `remain_seconds`；已到期 → 整条不返回。

### `message_destroy_acks` — 「可以真删了」的投票箱

`(message_id, user_id)` 唯一（`uk_ack_msg_user`），重复确认走 upsert。`device_id` 记录是哪台设备发起确认，仅用于审计（不参与策略判定）。策略判定在 `DestroyService.meetsPurgePolicy()`：私聊 `ackCount >= 1` 即可，群聊要求 `ackCount >= PURGE_ACK_THRESHOLD`（默认 1），阈值配 0 时要求**所有非发送方成员**都确认。

### `message_tombstones` — 行没了以后的占位来源

purge 前先写一条墓碑，主键沿用原消息 `id`。表里**没有任何内容字段**——没有 `content` / `file_url` / `cipher_*` / `mentions`，只有渲染占位必需的 `conversation_id` / `sender_id` / `type` / `created_at` / `destroyed_at` / `destroy_reason`。这个「刻意缺字段」是安全不变量：读墓碑的代码路径物理上无法泄露内容。

列表接口 `attachTombstones()` 会把**两种**占位一起补进聊天流：`message_tombstones` 里已真删的，以及 `messages` 里 `is_destroyed=1` 但还没真删的，按 `id` 去重。

### `conversations` — 普通会话与设备配对私密会话共用一张表

`e2e_mode=0/1` 区分普通/私密；`e2e_state=0/1/2` 表示非私密/pending/active。设计上**终止动作是删除该行**，不存在 `closed` / `rejected` / `expired` 状态——迁移注释明确说那些字段「本身就是『曾经有过私密会话』的痕迹」。`dissolved_at` 用于群解散软删：解散时把全部未焚消息的 `destroy_at` 批量置为解散时刻，让内容流立即不可见，再交给调度器清理。

### `devices` / `device_keys` — 设备唯一性是业务约束

`devices` 的 `@Index('idx_devices_user_device', ['user_id','device_id'], {unique: true})` 保证同一账号同一设备只有一条记录，不同账号可共用同一物理设备（`device_id` 由客户端生成）。`device_keys` 用同样的 `(user_id, device_id)` 唯一约束保证一台设备一把 X25519 公钥、后登录设备不覆盖前一台；设备被踢时删行，该设备从此解不开新消息。

### `burn_settings` / `app_users.default_burn_ttl_seconds` — 默认值，不是判定依据

`burn_settings` 是「owner 视角下对某个对象的默认焚毁时长」（私聊按对方 user，群/频道按会话），`uk_burn_owner_scope` 保证一人一对象一份。它**只决定发送时的默认值**，真正生效的时长会快照进 `messages.burn_ttl_seconds`；`app_users.default_burn_ttl_seconds` 同理，只是前端下次自动带上的偏好，服务端不参与任何焚毁判定。

## 索引服务于哪条查询

改索引之前先看这张表。左列是索引名，右列是当前真正依赖它的 SQL 形态。

| 表.索引 | 列 | 服务的查询 |
| --- | --- | --- |
| `messages.idx_messages_burn_scan` | `(is_destroyed, destroy_at)` | `BurnScheduler` 规则 R1：`is_destroyed=0 AND destroy_at IS NOT NULL AND destroy_at <= now` |
| `messages.idx_messages_purge` | `(is_destroyed, destroyed_at)` | `purgeConfirmedOrExpired()`：`WHERE is_destroyed = 1 ORDER BY destroyed_at ASC` |
| `messages.idx_messages_destroy_at` | `(destroy_at)` | 列表 / 搜索的「兜底到期不返回」前置过滤 `(destroy_at IS NULL OR destroy_at > now)` |
| `messages.idx_messages_conversation_id` | `(conversation_id)` | 会话内消息分页、`attachTombstones` 的已焚毁行查询 |
| `messages.idx_messages_created_at` | `(created_at)` | 消息流倒序分页与 `before` 游标 |
| `messages.ft_messages_search` | `FULLTEXT(content, file_name) WITH PARSER ngram` | `searchGlobal` 的 `MATCH(m.content, m.file_name) AGAINST (...)` |
| `message_receipts.idx_msg_receipts_message_id` / `_user_id` | 单列 | 回执批量加载、`applyBurnView` 按 `message_id IN (...) AND user_id = ?` 取当前用户回执 |
| `message_receipts.idx_msg_receipts_burn_at` | `(burn_at)` | 规则 R2 的 `NOT EXISTS ... burn_at > now` 子查询 |
| `message_receipts.idx_msg_receipts_unique` | `(message_id, user_id)` UNIQUE | 一人一消息一份回执，防重复 reveal |
| `message_destroy_acks.idx_ack_msg` | `(message_id)` | 每次 `meetsPurgePolicy` 的 `count({message_id})`，以及 `listPending` 的 `NOT EXISTS` 反连接 |
| `message_tombstones.idx_tomb_conv` | `(conversation_id, created_at)` | 注意：实体只标注了 `conversation_id`，实际索引是复合索引（迁移创建） |
| `conversations.idx_e2e_state` | `(e2e_mode, e2e_state)` | 会话列表按模式/状态过滤 |
| `conversations.uk_e2e_pair` | `(e2e_pair_key)` UNIQUE | 同一对用户同时只能有一条进行中的私密会话 |
| `conversations.idx_e2e_devices` | `(e2e_device_a, e2e_device_b)` | 绑定设备反查会话 |
| `devices.idx_devices_online` | `(is_online, last_active_at)` | 管理端在线设备统计 |
| `burn_settings.uk_burn_owner_scope` / `idx_burn_scope` | 见实体 | 发送时按「我 + 对象」查默认时长 |
| `app_users.idx_users_phone` | `(phone)` UNIQUE | 登录与通讯录查找 |

几个值得指出的耦合：

- **`idx_messages_burn_scan` 的第二列必须是 `destroy_at`，不能换成 `destroyed_at`。** 两条规则用的是两个不同的时间列：R1 看的是「还能活多久」，R2 看的是「什么时候被标记」。
- **`idx_messages_purge` 的排序键是 `destroyed_at`。** purge sweep 取 `LIMIT 200` 且 `ORDER BY m.destroyed_at ASC`，最老的先处理；把排序键改掉会改变清理顺序但不会报错。
- **FULLTEXT 的列清单是硬耦合。** 迁移注释写明「索引定义必须与代码里的 MATCH 列清单完全一致……少一列、换顺序、换解析器都会继续报同样的错」。实际代码里 `MATCH(m.content, m.file_name)` 与索引列一一对应，缺索引时会降级为 `LIKE` 并打 warn，不会 500。

## 两阶段销毁的数据形态

```mermaid
stateDiagram-v2
    [*] --> Active : INSERT messages + 每人一行 message_receipts
    Active --> Marked : 阶段① BurnScheduler，is_destroyed=1 + destroyed_at + destroy_reason
    Marked --> Marked : 前端 ack，写 message_destroy_acks（可多条）
    Marked --> Purged : 阶段② purge 事务
    Marked --> Purged : ACK_FALLBACK_DAYS 超期强制
    Purged --> [*] : 行已删，只剩 message_tombstones
```

图注：`Marked → Marked` 的自环表示群聊里确认人数未达阈值时只记录、不删除；`Purged` 状态的数据只剩墓碑。

**阶段①（标记，不删）**：`BurnScheduler.markBatch()` 先按条件选出最多 500 个 id，再 `UPDATE` 置 `is_destroyed=1`、`destroyed_at=now`、`destroy_reason`，且额外加 `AND is_destroyed = 0` 做并发双保险。此时消息行与附件都还在，只是不可见。

**阶段②（真删）**：`DestroyService.purge()` 是**唯一**的物理删除入口，`destroy.service.spec.ts` 用「消息不存在 → 不产生任何写操作」「消息未标记焚毁 → false」两条用例把这条不变量固定下来。它在**一个事务**里按固定顺序操作：

1. `upsert` 墓碑（`MessageTombstone`，冲突键 `['id']`）；
2. `delete` 该消息的全部 `message_destroy_acks`；
3. `delete` 该消息的全部 `message_receipts`；
4. `UPDATE messages SET reply_to_id = NULL WHERE reply_to_id = 本消息`（断开引用，因为库里没有外键）；
5. `delete` 消息行本身。

附件删除**刻意放在事务外**：`deleteAttachments()` 处理 `file_url` 与 `file_original_url`（OSS URL 走 `oss.deleteByUrl`，本地路径走 `fs.unlinkSync`），失败只告警——因为「附件残留不影响消息行已被删除的事实」，反过来如果放进事务就会让一次 I/O 失败回滚掉删行。

注意第 4 步的代价：`reply_to_id` 没有索引，这是一次按非索引列的全表 `UPDATE`。消息量增长后它会成为 purge 的主要开销来源，这也是为什么 `purgeConfirmedOrExpired()` 每轮只处理 200 条。

失败与顺序语义：`purge()` 对「消息不存在」或「未标记焚毁」直接返回 `false`（幂等），所以 `ack` 里对已被别的设备删掉的 id 会自然跳过。真正的风险窗口在事务与附件删除之间——事务提交后进程崩溃会留下孤儿附件，不会留下孤儿行。

## 陷阱清单

以下每一条都能直接导致线上故障，且都不是「读实体定义」就能发现的。

**1. `mentions` 必须是 `json`，不能是 `simple-json`。** `message.entity.ts` 的注释记录了 2026-09-02 的故障：mysql2 会把 `json` 列 parse 成 JS 值，而 TypeORM 0.3.20 的 `simple-json` hydrate 分支没有 `typeof` 保护，二次 parse 会抛 `Unexpected end of JSON input`，导致历史消息查询 500。同时**不能写默认值**——数组 default 会被序列化成空串 `DEFAULT`，MySQL 拒绝；库端默认值只由迁移的表达式 `DEFAULT (JSON_ARRAY())` 提供。存量 `null` 由 `applyBurnView` 入口归一化成 `[]`。

**2. `conversations.e2e_pair_key` 是数据库生成列，实体里根本没有。** 它的定义只存在于迁移 `1768200000000-AddSecretChatFields.ts`：

```sql
CASE WHEN e2e_mode = 1 AND e2e_state IN (1, 2)
     THEN CONCAT(LEAST(user_a, user_b), ':', GREATEST(user_a, user_b))
     ELSE NULL END
```

配合唯一键 `uk_e2e_pair`，实现「同一对用户同时只有一条进行中的私密会话」，且行被删除后唯一约束自动释放。后果有两层：其一，用实体重建表（`DB_SYNC=true`）会把它连同约束一起删掉；其二，TypeORM 在 `synchronize` 模式下会去查 `typeorm_metadata` 才能比对生成列表达式，而这张表历史上不存在——于是迁移 `1768200003000-AddTypeormMetadata.ts` 手工建了它并登记现有生成列。迁移注释里把根因写得很清楚：TypeORM「查询这张表发生在更早的 loadTables 阶段，鸡生蛋问题，永远建不起来」。

**3. 只在迁移里存在的索引。** `ft_messages_search`（FULLTEXT）与 `devices.idx_devices_online` 都只由迁移创建，实体上没有对应的 `@Index` 声明。前者是功能性的（缺了就 500 → 降级 LIKE），后者是性能性的（缺了在线设备统计变慢），两者都不会在 `DB_SYNC=true` 之后自愈。

**4. 实体装饰器与迁移 DDL 并不逐字相同。** 两个典型例子：`message_tombstones` 实体只在 `conversation_id` 上标 `@Index('idx_tomb_conv')`，而迁移建的是 `(conversation_id, created_at)` 复合索引；`idx_e2e_state` 在 `conversation.entity.ts` 里是**类级** `@Index`，注释还专门强调「不要在属性上单独声明，否则会与迁移里的复合索引不一致」。改这类索引时必须以迁移文件为准，实体的装饰器只是近似描述。

**5. 全仓库没有任何外键。** `conversation_id`、`sender_id`、`message_id`、`device_id` 全是裸 `varchar(36)`。因此「删会话不级联」「删用户不级联」「purge 必须手工删回执/确认/断 `reply_to`」都是已知的、必须由应用代码承担的责任。

**6. `messages` 上的软删标记与 purge 是两个时间轴。** `destroy_at`（还能活多久）和 `destroyed_at`（何时被标记）语义不同，且 `destroy_at` 会被 `reveal` 抬高、被群解散/频道解散批量改写。任何「按 `destroy_at` 判断是否已焚毁」的查询都是错的——那是 `is_destroyed` 的职责。

## 相关页面

- [焚毁语义](../concepts/burn-semantics.md) — `destroy_at` / `burn_at` / `burn_ttl_seconds` 的判定规则
- [两阶段销毁生命周期](../workflows/burn-destruction-lifecycle.md) — 调度器、确认接口与 purge 的完整时序
- [消息发送与焚毁](../workflows/message-send-and-burn.md) — 发送时如何算出落库值
- [迁移与表结构变更](../operations/migrations-and-schema.md) — 迁移执行顺序与 `DB_SYNC` 运维约束
