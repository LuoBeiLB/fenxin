---
type: architecture-reference
title: 持久化模型 — 18 张表、无外键约定与删除策略差异
description: 数据库 schema 的权威说明：18 张表的构成（16 张有实体 + destroy_receipts 仅迁移 + typeorm_metadata 簿记）、uuid 主键与「全库无 FOREIGN KEY、关联靠应用保证」的前提、物理删除/软删除/软解散三类删除策略的落地位置，以及每个索引服务哪条查询路径、两阶段销毁的数据形态与 calls 表刻意不存什么。
tags: [persistence, typeorm, mysql, schema, indexes, soft-delete, tombstone, fulltext, migrations, calls, er-diagram]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-25T15:27:17.537Z
sources:
  - id: openwiki-source-fc283225a65b356b2a30a8bd
    resource: repo://docs/ER_DIAGRAM.md
  - id: openwiki-source-8f7fe5967c33ec70065500a4
    resource: repo://src/app.module.ts
  - id: openwiki-source-8702013a1a0b1ec8366508d7
    resource: repo://src/common/guards/jwt-auth.guard.ts
  - id: openwiki-source-297f7331187d24afb2b16eba
    resource: repo://src/database/data-source.ts
  - id: openwiki-source-a7894ed4bb049ad9040374a3
    resource: repo://src/database/migrations/1709000000000-AddDestroyReceipts.ts
  - id: openwiki-source-b70faebdeb0bcfa9504a568a
    resource: repo://src/database/migrations/1767300000000-AddAppVersions.ts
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
  - id: openwiki-source-adb2ba960f234372e466b7ab
    resource: repo://src/database/migrations/1768200001000-AddDeviceKeys.ts
  - id: openwiki-source-d596c5ad4748aa6dce1d1cc5
    resource: repo://src/database/migrations/1768200002000-DropUserKeys.ts
  - id: openwiki-source-20d6f300c66705d296838be1
    resource: repo://src/database/migrations/1768200003000-AddTypeormMetadata.ts
  - id: openwiki-source-0b835da2a1363844e36bb071
    resource: repo://src/database/migrations/1768300000000-AddCalls.ts
  - id: openwiki-source-9754f7785330fb96bf413760
    resource: repo://src/entities/app-user.entity.ts
  - id: openwiki-source-89d2717dfa0bad9f00ca43e1
    resource: repo://src/entities/burn-setting.entity.ts
  - id: openwiki-source-e18a142351fdc06d175ff04f
    resource: repo://src/entities/call.entity.ts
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
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-6bbb399204232e4bdcf3fae2
    resource: repo://src/modules/call/dto/response.ts
  - id: openwiki-source-c34a6d1fbba74a443ee6112f
    resource: repo://src/modules/call/turn.service.ts
  - id: openwiki-source-50a19673c80ffac2353e2f26
    resource: repo://src/modules/channel/channel.service.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-bb4012f260543f261bd37552
    resource: repo://src/modules/group/group.service.ts
  - id: openwiki-source-b22936119c2d1b66a59a14b9
    resource: repo://src/modules/keys/keys.service.ts
  - id: openwiki-source-287e86deb9630ba278195d56
    resource: repo://src/modules/message/burn.scheduler.ts
  - id: openwiki-source-06d5b389064f738e08610da3
    resource: repo://src/modules/message/destroy.service.spec.ts
  - id: openwiki-source-7cd0ae86db11d0b3c3dd8376
    resource: repo://src/modules/message/destroy.service.ts
  - id: openwiki-source-bdeb678b9597ba2e24f3f85d
    resource: repo://src/modules/message/dto/index.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-25T15:27:17.537Z" }
---

# 持久化模型 — 18 张表、无外键约定与删除策略差异

本页回答五个问题：数据库里到底有哪些表、表之间怎么连；主键与关联列约定是什么、为什么全库都没有外键；各类数据在删除时分别走物理删除、软删除还是软解散；每个索引是被“哪条 SQL”养着的，改动前会影响谁；以及两阶段销毁在数据层留下的三种形态（软删行、确认记录、墓碑）与 V7.0 `calls` 表为什么只有状态、没有内容。

所有表结构都以 `src/entities/*.entity.ts` 为「代码视角」的真相，以 `src/database/migrations/*` 为「生产库」的真相——两者**并不总是等价**，差异点集中在本页的《陷阱》一节。另有一份派生参考 [docs/ER_DIAGRAM.md](../../docs/ER_DIAGRAM.md)，它是从实体与迁移整理出的 ER 图与表清单，本页是权威版本；两者冲突处集中登记在《与 docs/ER_DIAGRAM.md 的差异登记》一节。

## 全库表清单：18 张表 = 16 张有实体 + 2 张仅迁移

按 `src/entities/*.entity.ts` 与 `src/database/migrations/*` 逐个数，当前 schema 恰好 **18 张表**：

| 类别 | 表 | 来源 | 说明 |
| --- | --- | --- | --- |
| 有实体（16 张） | `app_users` `devices` `device_keys` `conversations` `conversation_members` `messages` `message_receipts` `message_destroy_acks` `message_tombstones` `calls` `burn_settings` `announcements` `announcement_reads` `app_versions` `audit_logs` `feedbacks` | 16 个实体文件，一文件一表 | 表名由 `@Entity('...')` 声明，与文件名不总是同名（`message-destroy-ack.entity.ts` → `message_destroy_acks`、`app-user.entity.ts` → `app_users`） |
| 仅迁移、无实体（1 张） | `destroy_receipts` | `1709000000000-AddDestroyReceipts.ts` | **全仓库唯一引用点就是这个迁移文件**：没有 entity、没有 repository、没有任何写入或查询方，因此已跑过迁移的库里是「有表无数据」 |
| TypeORM 簿记（1 张） | `typeorm_metadata` | `1768200003000-AddTypeormMetadata.ts` | 只登记生成列 `conversations.e2e_pair_key` 的表达式，不含业务数据（见陷阱 2） |

已退役的表：`user_keys` 由 `1768200002000-DropUserKeys.ts` 的 `up()` 删除，只在该迁移的 `down()` 里重建空表结构。所以在**完整跑完 16 个迁移**的库上，数出 19 张表说明还残留着 `user_keys`；数出 18 张才是常态。

还需要知道「18 张」描述的是**生产库现状**，不是「只跑迁移的空库」：迁移链里 `CREATE TABLE` 只覆盖 8 张表（`destroy_receipts`、`app_versions`、`message_tombstones`、`message_destroy_acks`、`burn_settings`、`device_keys`、`typeorm_metadata`、`calls`），其余 10 张基础表（`app_users`、`devices`、`conversations`、`conversation_members`、`messages`、`message_receipts`、`announcements`、`announcement_reads`、`audit_logs`、`feedbacks`）历史上由 `synchronize` 建立，迁移只做后续的 `ALTER`。原因与后果见 [迁移与表结构变更](../operations/migrations-and-schema.md)。

> 核对结论：[docs/ER_DIAGRAM.md](../../docs/ER_DIAGRAM.md) 声称的「18 张表 = 16 张有实体 + `destroy_receipts` + `typeorm_metadata`」与实体文件、迁移文件**完全对得上**（16 个实体文件、16 个迁移文件、表名逐一对齐）。该文档与代码的其它分歧见文末《差异登记》。

### 主键形态与「全库无外键」

- 全部主键都是 `varchar(36)` 的 uuid，**全库 0 个 `AUTO_INCREMENT`**。16 张实体表里 14 张用 `@PrimaryGeneratedColumn('uuid')`（uuid 由 TypeORM 在插入时生成）；例外是 `calls` 与 `message_tombstones`，两者用 `@PrimaryColumn({ length: 36 })`——前者的 id 由 `CallService.create()` 侧的 `randomUUID()` 生成，后者直接沿用原 `messages.id`（这也是墓碑能与已删消息一一对上的原因）。仅迁移的 `destroy_receipts` 同样是 `varchar(36)` 主键、无自增。
- **全库 0 个 `FOREIGN KEY`**：`conversation_id` / `sender_id` / `message_id` / `device_id` / 通话的四个 user/device id 一律是裸 `varchar(36)`，ER 图上的连线只是逻辑外键，一律由应用代码维护。后果见陷阱 5 与下文《删除策略差异》。

## 两条建库通道：synchronize 与迁移

| 通道 | 配置位置 | 何时生效 | 风险 |
| --- | --- | --- | --- |
| 运行时 TypeORM | `src/app.module.ts` 的 `TypeOrmModule.forRoot` | 只要 `DB_SYNC=true` | 会按实体重建表，**删掉迁移建的索引与生成列** |
| CLI DataSource | `src/database/data-source.ts` | 仅 `migration:generate / run / revert` | `synchronize` 恒为 `false`，不会与应用抢表 |

运行时配置 `synchronize: (process.env.DB_SYNC || 'false') === 'true'`，即生产默认关闭；`data-source.ts` 则硬编码 `synchronize: false` 并在注释里说明「CLI 必须关闭 synchronize，避免和 migrations 抢着改表」。`src/main.ts` 在检测到 `DB_SYNC=true` 时会在启动日志里打印显式警告，点名它「会删除迁移创建的索引（含 messages 全文索引）与生成列 e2e_pair_key」。

把这件事记在这里而不是《迁移》页，是因为它决定了**索引与生成列的所有权**：它们属于迁移，不属于实体装饰器。只要 `DB_SYNC` 被误开一次，本页列出的若干索引就会消失，而且 TypeORM 不会报错——只会让查询悄悄变慢或在 `FULLTEXT` 上直接 500。运维细节见 [迁移与表结构变更](../operations/migrations-and-schema.md)。

## 运维核心表的关系

下图只画两阶段销毁与焚毁链路、通话链路真正读写到的表；公告、审计日志、反馈、版本表等周边表不在此列。

```mermaid
erDiagram
    app_users ||--o{ devices : "拥有"
    app_users ||--o{ conversation_members : "参与"
    conversations ||--o{ conversation_members : "包含"
    conversations ||--o{ messages : "承载"
    conversations ||--o{ calls : "通话信令"
    devices ||--o{ device_keys : "一把设备密钥"
    devices ||--o{ message_destroy_acks : "发起确认"
    app_users ||--o{ burn_settings : "设置者视角"
    messages ||--o{ message_receipts : "每人一份"
    messages ||--o| message_tombstones : "purge 后 1 对 0/1"
    messages ||--o{ message_destroy_acks : "待确认"
```

图注：`message_tombstones.id` 复用原 `messages.id`，因此是真删除前后的一对一「影子行」；`message_receipts` 与 `message_destroy_acks` 在 purge 事务里被随之删除，是纯从属数据；`calls` 挂在外键意义上属于 `conversations`，但会话被硬删除时它的行**不会被删**（见下文）。

图中所有关系**都由代码维护，没有外键约束**：`conversation_id`、`sender_id`、`message_id` 等都只是 `varchar(36)`；`calls` 的 `conversation_id` / `caller_user_id` / `callee_user_id` / 两个 `*_device_id` 同样是裸 `varchar(36)`。这意味着 purge 必须手工「断引用」、会话硬删除必须手工清从属表——见下文。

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

`e2e_mode=0/1` 区分普通/私密；`e2e_state=0/1/2` 表示非私密/pending/active。设计上**终止动作是删除该行**，不存在 `closed` / `rejected` / `expired` 状态——迁移注释明确说那些字段「本身就是『曾经有过私密会话』的痕迹」。`dissolved_at` 用于群与频道的软解散（软删）：**群主/频道主自行解散**会在同一事务里把全部未焚消息的 `destroy_at` 批量置为解散时刻，让内容流立即不可见，再交给调度器清理；**管理员强制解散群**只写 `dissolved_at`，消息与成员记录保留供审计。差异细节见下文《删除策略差异》。

### `devices` / `device_keys` — 设备唯一性是业务约束

`devices` 的 `@Index('idx_devices_user_device', ['user_id','device_id'], {unique: true})` 保证同一账号同一设备只有一条记录，不同账号可共用同一物理设备（`device_id` 由客户端生成）。`device_keys` 用同样的 `(user_id, device_id)` 唯一约束保证一台设备一把 X25519 公钥、后登录设备不覆盖前一台；设备被踢时删行，该设备从此解不开新消息。

### `burn_settings` / `app_users.default_burn_ttl_seconds` — 默认值，不是判定依据

`burn_settings` 是「owner 视角下对某个对象的默认焚毁时长」（私聊按对方 user，群/频道按会话），`uk_burn_owner_scope` 保证一人一对象一份。它**只决定发送时的默认值**，真正生效的时长会快照进 `messages.burn_ttl_seconds`；`app_users.default_burn_ttl_seconds` 同理，只是前端下次自动带上的偏好，服务端不参与任何焚毁判定。

### `calls` — 通话信令与状态（V7.0，唯一不进销毁链路的表）

`calls` 由迁移 `1768300000000-AddCalls.ts` 建立，是 `src/database/migrations/` 里时间戳最大的一个迁移。建表语句带 `information_schema` 表存在性守卫（可重复执行），`down()` 直接 `DROP TABLE`（无数据迁移，回滚即丢历史）。它的列按「什么时候写」分三组，这正好解释了为什么一半列可空：

| 组 | 列 | 可空 | 写入时机 |
| --- | --- | --- | --- |
| 身份与拓扑 | `id` / `conversation_id` / `caller_user_id` / `caller_device_id` / `callee_user_id` / `callee_device_id` / `kind` / `state` | 否 | `CallService.create()` 一次 INSERT 填齐；`id` 是应用侧 `randomUUID()`，不是自增 |
| 主叫侧协作材料 | `caller_eph_pub` / `caller_fp_mac` / `invite_payload` | 是 | 同一次 INSERT |
| 被叫侧与收尾 | `callee_eph_pub` / `callee_fp_mac` / `answer_payload` / `accepted_at` / `ended_at` / `end_reason` | 是 | `accept()` / `reject()` / `hangup()` / 超时清扫逐批回填，未走到就一直是 NULL |

主叫侧那三列虽然 `create()` 总会填值，DDL 里仍然是 `NULL`——同一张表要同时承载两侧，而两侧材料天然不同时到达，只能给两侧都留空。这个「可空性由写入时序决定」的设计在实体与迁移里**逐列一致**（下面《陷阱 7》只谈索引）。

**刻意缺席的列**：没有媒体流、没有 `call_key`、没有 TURN 凭据、没有任何明文通话内容。三类协作材料各自的归属是：

- `invite_payload` / `answer_payload` 是客户端用 `call_key` 加密后的 SDP/ICE blob，服务端只存取与转发，既不解析也不解密；
- `caller_eph_pub` / `callee_eph_pub` 是两端临时 X25519 公钥，公开材料，用来让对方算出同一把 `call_key`（HKDF salt = `conversationId:callerEphPub`，所以 `POST /calls` 能在拿到 `call_id` 之前就带上 `fp_mac` 与 `payload`）；
- `caller_fp_mac` / `callee_fp_mac` 是各自对自身 DTLS 指纹的 HMAC，服务端只存储与转发，由**对端**校验；
- TURN 临时凭据压根没有列：`TurnService.issue()` 每次用 `TURN_SECRET` 现算 HMAC-SHA1 用户名/口令并带 TTL 返回，从不落库。

于是这张表的泄露面被收敛成元数据（谁在什么时间、与哪台设备、通了多久、怎么结束的），而不是通话内容。边界讨论见 [通话加密边界](../concepts/call-encryption-boundary.md)。

**读路径同样没有这几个字段**：`GET /calls/:id` 返回的 `CallView` 由 `CallService.toView()` 逐字段映射——只有 `id` / `conversation_id` / `kind` / `state` / 四个 user/device id / `end_reason` / 三个时间戳 / 计算出的 `duration_seconds`。六个协作材料列从不进入任何响应，和墓碑「刻意缺字段」是同一套思路：不靠调用方自觉，而让读路径上没有这些东西。

**状态推进只发生在这张表，聊天里那条「通话记录」在 `messages`。** 每次通话收尾（`finish()` / `markRejected()`）都会额外调 `writeRecord()`，通过 `messageService.sendMessage({ type: 'call' })` 往 `messages` 写一条摘要（`语音通话 · 01:23` / `视频通话 · 未接听` / `视频通话 · 已拒接`），失败只告警（会话可能已被并发关闭）。所以会话里看到的通话记录是一条**普通消息**，会跟着焚毁链路被标记、被 purge；而 `calls` 行只做状态收尾。

```mermaid
stateDiagram-v2
    [*] --> ringing : POST /calls 写主叫侧字段与 invite_payload
    ringing --> active : accept 回填被叫侧字段与 accepted_at
    ringing --> rejected : reject end_reason 置 reject
    ringing --> missed : 振铃超时 或 主叫取消
    active --> ended : hangup 或超时清扫或会话关闭或设备下线
    rejected --> [*]
    missed --> [*]
    ended --> [*]
```

图注：`ringing` / `active` 是 `CALL_LIVE_STATES`，「一个用户同时只能一通、一个会话同时只能一通」的 `assertNotBusy()` 只认这两个状态；所有终态都写 `ended_at` 与 `end_reason`，并触发上面那条摘要消息。

**没有任何删除路径。** 全仓库不存在 `calls` 行的 `delete`：会话硬删除（`e2e.service.ts` 的 `hardDelete`）只在事务外先调 `endByConversation(conversationId, 'session_closed')`，把进行中的行推到 `ended`/`missed`，然后照常删 `message_receipts` / `message_tombstones` / `messages` / `burn_settings` / `conversation_members` / `conversations`——`calls` 行留着；设备被踢时 `auth.service.ts` 调 `endByDevice()`，同样只改状态。也就是说 `calls` 是审计性留存表，保留期限、归档或脱敏目前完全由 DBA 侧决定，代码不会自动回收。要给它加 TTL 清理，必须自己写迁移或定时任务，且要注意 `state` 过滤别把 `ringing`/`active` 的行删掉。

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
| `calls.idx_calls_state` | `(state)` | 每分钟清扫的 `state = 'ringing'` / `state = 'active'` 分支 |
| `calls.idx_calls_created` | `(created_at)` | 清扫的 `created_at < cutoff`（振铃超时）与按时间审计 |
| `calls.idx_calls_callee` | `(callee_device_id, state)` | `endByDevice()` 的 `callee_device_id = ? AND state IN (...)` |
| `calls.idx_calls_caller` | `(caller_device_id, state)` | `endByDevice()` 的 `caller_device_id = ? AND state IN (...)` |
| `calls.idx_calls_conversation` | `(conversation_id, state)` | `assertNotBusy()` 与会话关闭时的 `endByConversation()` |
| `burn_settings.uk_burn_owner_scope` / `idx_burn_scope` | 见实体 | 发送时按「我 + 对象」查默认时长 |
| `app_users.idx_users_phone` | `(phone)` UNIQUE | 登录与通讯录查找 |

几个值得指出的耦合：

- **`idx_messages_burn_scan` 的第二列必须是 `destroy_at`，不能换成 `destroyed_at`。** 两条规则用的是两个不同的时间列：R1 看的是「还能活多久」，R2 看的是「什么时候被标记」。
- **`idx_messages_purge` 的排序键是 `destroyed_at`。** purge sweep 取 `LIMIT 200` 且 `ORDER BY m.destroyed_at ASC`，最老的先处理；把排序键改掉会改变清理顺序但不会报错。
- **FULLTEXT 的列清单是硬耦合。** 迁移注释写明「索引定义必须与代码里的 MATCH 列清单完全一致……少一列、换顺序、换解析器都会继续报同样的错」。实际代码里 `MATCH(m.content, m.file_name)` 与索引列一一对应，缺索引时会降级为 `LIKE` 并打 warn，不会 500。
- **`calls` 上所有复合索引的第二列都是 `state`。** 因为三个热查询（设备下线清扫、会话关闭清扫、忙线判定）都是「某维度 + 进行中状态」的形状；`state` 单独成索引则服务「全表按状态挑批」的清扫扫描。
- **`calls` 的用户维度没有索引。** `assertNotBusy()` 的谓词是 `state IN ('ringing','active') AND (caller_user_id IN (...) OR callee_user_id IN (...) OR conversation_id = ?)`，其中两个 `*_user_id` 在迁移和实体里都没有索引，能被索引命中的只有 `conversation_id + state` 那一支。同理，仓库里**没有**「我的通话历史」类接口；若将来要加，需要新的 `(caller_user_id, created_at)` / `(callee_user_id, created_at)` 索引，而不是指望现有索引复用。

## `MessageType` 的 `'call'` 与它为什么不需要迁移

`MessageType` 从 `'text' | 'image' | 'voice' | 'video' | 'file'` 扩成再加 `'call'`。这**没有**配套迁移，原因在数据层是硬事实：

- `messages.type` 是 `varchar(20)`（实体 `@Column({ length: 20 })`），不是 MySQL `ENUM`；墓碑表 `message_tombstones.type` 同样是 `varchar(20)`。取值域只由 TypeScript 联合类型和 DTO 校验表达，加一个字面量不改列类型、长度、默认值与约束，因此没有任何 DDL 可做。
- 这与仓库的迁移惯例一致：迁移只承担 DDL、索引与存量数据修正，且必须用 `information_schema` 守卫做到可重复执行、可回滚；`AddCalls` 迁移里也确实只有 `CREATE TABLE calls`，没有一句 `ALTER TABLE messages`。惯例细节见 [迁移与表结构变更](../operations/migrations-and-schema.md)。

真正值得记住的是**类型联合不是准入控制**：

- 对外 `SendMessageDto.type` 的 `@IsIn(['text','image','voice','video','file'])`（以及 Swagger 的 `enum`）**不含** `'call'`，所以客户端无法通过 `POST /messages` 伪造一条通话记录；`'call'` 只能由服务端内部 `sendMessage({ type: 'call' })` 产生（`sendMessage` 的 `params.type` 是宽 `string`，落库时 `as Message['type']`）。
- `sendMessage()` 里有两处护栏显式放行 `'call'`，因为通话摘要是服务端生成的系统消息、不含用户内容：非文本消息要求 `file_url` 的检查写成 `params.type !== 'text' && params.type !== 'call'`；私密会话「必须加密」的检查写成 `conv.e2e_mode === 1 && !isEncrypted && params.type !== 'call'`。后者的后果要明确知道：**私密会话里会出现一条明文的通话摘要消息**（只有时长/状态文本），这是有意的例外，改这两处判断前先读 [通话信令](../workflows/call-signaling.md)。
- 通话摘要消息在焚毁链路上没有特权：`sendMessage()` 照常为全体成员建 receipt，`BurnScheduler` 照常标记，`DestroyService.purge()` 照常真删；墓碑里 `type` 会写 `'call'`，所以「行已删但还能渲染一条『通话已焚毁』占位」照样成立。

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

## 删除策略差异：物理删除 / 软删除 / 软解散

同一套库里三种删除语义并存，而且**没有一种依赖数据库级联**（全库无外键）：

| 数据 | 策略 | 落地位置 |
| --- | --- | --- |
| 单条焚毁消息 | 两阶段：`is_destroyed=1` 软标记 → `DestroyService.purge()` 物理删除（同事务删回执、确认，写墓碑并断开 `reply_to_id`） | `burn.scheduler.ts` / `destroy.service.ts` |
| 私密会话 | **物理删除**：先结束其上进行中的通话，再在事务里删回执 → 墓碑 → 消息 → 会话级 `burn_settings` → 成员 → 会话行；附件在事务外先删 | `e2e.service.ts` 的 `hardDelete()` |
| 设备 | **物理删除**：被踢 / 退出登录删 `devices` 行（JWT 守卫每请求校验设备存在性，因此 token 立即失效），并删该设备的 `device_keys`、关闭其绑定的私密会话、结束其通话 | `auth.service.ts` 的 `removeDevice()` |
| 账号 | **软删除**：`deleted_at = NOW()` + `status='disabled'`，历史消息 / 审计 / 反馈保留；同一路径还会删除其 `devices` 行、回收其设备绑定的私密会话、级联软解散其为群主的群。停用账号（`status='disabled'`）走同样的设备删除与私密会话回收，但不写 `deleted_at` | `account.service.ts` 的 `softDeleteAccount()` / `toggleAccountStatus()` |
| 群 | **软解散**：写 `dissolved_at` / `dissolved_by`。群主自行解散在同一事务里把全群未焚消息的 `destroy_at` 置为解散时刻（走焚毁链路）；管理员强制解散只标记，消息与成员记录保留供审计 | `group.service.ts` 的 `dissolveGroupByOwner()` / `dissolveGroup()` |
| 频道 | **软解散** + 批量置 `destroy_at`（仅频道主可解散，与群主解散同一条链路） | `channel.service.ts` 的 `dissolveChannel()` |
| 公告阅读记录 | **物理删除**：删公告时按 `announcement_id` 删 `announcement_reads` | `announcement.service.ts` |
| `message_tombstones` | 随私密会话硬删（`hardDelete()` 第 ③ 步）删除；单条焚毁的墓碑在 purge 事务里 upsert | `e2e.service.ts` / `destroy.service.ts` |
| `calls` | **无删除路径**：只 `endByConversation()` / `endByDevice()` 改状态，会话硬删与设备下线都不删行 | `call.service.ts` / `e2e.service.ts` / `auth.service.ts` |
| `destroy_receipts` | 无写入、无删除：只有建表迁移，没有代码路径接触它 | `1709000000000-AddDestroyReceipts.ts` |

两条由「无外键」直接推出来的维护规则：

1. 新增任何引用 `messages` / `conversations` 的表，必须把删除步骤**同时**补进 `DestroyService.purge()`（单条焚毁）与 `e2e.service.ts` 的 `hardDelete()`（私密会话关闭），否则留下的就是永久孤行。
2. 现有手工清理并不覆盖所有路径：账号软删与停用都只 `DELETE devices`，不会删该用户的 `device_keys`（只有 `removeDevice()` 按设备删公钥），所以这条路径会留下孤立的公钥行。因为 `user_keys` 已退役、账号重建会得到新的 `user_id`，它不造成功能冲突，但属于无外键约定下的已知缺口。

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

**7. `calls` 的索引形状在实体与迁移之间是错位的（这次可空性倒是一致的）。** 五个索引名一一对应，但列不是：

| 索引名 | `AddCalls` 迁移的 DDL | `call.entity.ts` 的装饰器 | 差异 |
| --- | --- | --- | --- |
| `idx_calls_state` | `(state)` | `state` | 一致 |
| `idx_calls_created` | `(created_at)` | `created_at` | 一致 |
| `idx_calls_conversation` | `(conversation_id, state)` | `conversation_id` | 实体丢了第二列 |
| `idx_calls_callee` | `(callee_device_id, state)` | `callee_device_id` | 实体丢了第二列 |
| `idx_calls_caller` | `(caller_device_id, state)` | `caller_user_id` | 列都不是同一个：设备列被换成用户列 |

后果：生产库按迁移建成 `(x_device_id, state)` 复合索引，`endByDevice()` 的两个设备谓词都在索引上；一旦 `DB_SYNC=true` 按实体重建，三个复合索引退化成单列，`caller_device_id` 彻底失去索引（`endByDevice()` 的一半谓词变成全表扫），同时凭空多出一个迁移从未创建的 `caller_user_id` 索引。因为索引名相同、可空性也逐列一致（见 `calls` 一节的三组表），这类偏差既不会让 TypeORM 报错，也不会出现在启动日志里——只有 `SHOW INDEX FROM calls` 或一次慢查询才会暴露。**改 `calls` 的索引必须改迁移文件**，实体装饰器不能当作依据。

## 与 docs/ER_DIAGRAM.md 的差异登记

[docs/ER_DIAGRAM.md](../../docs/ER_DIAGRAM.md) 是从实体与迁移整理的派生参考（ER 图、逻辑外键明细、18 张表速查），不是证据源。它的表清单与「全库 0 个外键」前提与代码一致；下面这些描述与实体 / 迁移 / 代码冲突，按 [知识分层与可靠度](../testing/knowledge-map.md) 的证据优先级一律以代码为准，本页对应段落已按代码书写：

| 派生文档的说法 | 代码证据 | 结论 |
| --- | --- | --- |
| 「`conversations` → `calls`：会话删除 → 通话记录随会话一起删」 | `hardDelete()` 只调 `endByConversation(conversationId, 'session_closed')`，随后删的是回执 / 墓碑 / 消息 / 会话级设置 / 成员 / 会话行，**没有**对 `calls` 的 `delete` | 与代码相反：`calls` 行是审计性留存，保留期限由 DBA 侧决定（见上文 `calls` 一节） |
| 「`conversations` → `message_tombstones`：**不级联**（墓碑用于审计）」 | `hardDelete()` 第 ③ 步执行 `MessageTombstone.delete({ conversation_id })` | 私密会话硬删**会**删墓碑；「不级联」不成立 |
| `destroy_receipts` 被描述为在用的销毁回执（签名、审计留痕，V4.0 §M5.4） | 该表只在 `1709000000000-AddDestroyReceipts.ts` 中出现，无 entity、无 repository、无读写方 | 表存在但无数据；现有的销毁留痕实际落在 `message_tombstones` |
| 「主键多为 uuid 字符串……`messages` / `calls` 部分表用自增或 uuid」 | 18 张表里 0 个 `AUTO_INCREMENT`；14 张实体为 `@PrimaryGeneratedColumn('uuid')`，`calls` / `message_tombstones` 为 `@PrimaryColumn({ length: 36 })` | 不存在自增主键，全部是 uuid |
| 索引表写「`messages.idx_messages_conversation_*`（迁移建立）」 | 迁移在 `messages` 上只建 `idx_messages_burn_scan`、`idx_messages_purge`、`ft_messages_search`；`idx_messages_conversation_id` / `idx_messages_created_at` / `idx_messages_sender_id` 只存在于实体装饰器 | 归属写错（这也正是 `DB_SYNC=true` 会一并建/删这些基础查询索引的原因） |
| 索引表写「`calls.idx_calls_caller` 服务于个人通话记录」 | 迁移建的是 `(caller_device_id, state)`，实体标的是 `caller_user_id`，且仓库没有「我的通话历史」接口 | 列与用途都不准，以陷阱 7 为准 |

## 相关页面

- [数据库 ER 图（派生参考）](../../docs/ER_DIAGRAM.md) — 18 张表的 ER 图与速查表，与代码的分歧见上文《差异登记》
- [焚毁语义](../concepts/burn-semantics.md) — `destroy_at` / `burn_at` / `burn_ttl_seconds` 的判定规则
- [两阶段销毁生命周期](../workflows/burn-destruction-lifecycle.md) — 调度器、确认接口与 purge 的完整时序
- [消息发送与焚毁](../workflows/message-send-and-burn.md) — 发送时如何算出落库值
- [通话信令](../workflows/call-signaling.md) — `calls` 的状态机、信令接口与事件
- [通话加密边界](../concepts/call-encryption-boundary.md) — 服务端为什么存不了、也解不了通话内容
- [会话、群聊与频道](conversations-groups-channels.md) — `conversations` / `conversation_members` 上的查询模型、可见性过滤与软解散后的可见性
- [私密会话与设备绑定](../concepts/secret-chat-device-binding.md) — `e2e_mode` / `e2e_state`、`uk_e2e_pair` 与设备级隔离
- [迁移与表结构变更](../operations/migrations-and-schema.md) — 迁移执行顺序与 `DB_SYNC` 运维约束
- [知识分层与可靠度](../testing/knowledge-map.md) — 源码 / 迁移 / 设计文档冲突时的证据优先级
