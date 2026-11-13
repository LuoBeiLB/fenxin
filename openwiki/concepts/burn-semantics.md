---
type: concept
title: 焚毁语义 — 「点开才焚」计时模型与按人设置
description: 解释阅后即焚的领域语义：时长归属发送方、按人/按会话设置的解析优先级、ttl 快照到 messages.burn_ttl_seconds、绝对上限 destroy_at、按回执各自计时的 burn_at，以及音视频消费窗口公式与相关环境变量。
tags: [burn-on-read, ephemeral-messaging, ttl-resolution, receipt-timing, media-window, privacy]
verified:
  - by: openwiki/0.9.0
    at: 2026-11-10T06:51:51.918Z
sources:
  - id: openwiki-source-26df33a71582f67dbb661f25
    resource: repo://src/database/migrations/1767800000000-BurnV6SoftDelete.ts
  - id: openwiki-source-4a8945b3ae6154ab6848ff7b
    resource: repo://src/database/migrations/1768000000000-AddBurnSettings.ts
  - id: openwiki-source-89d2717dfa0bad9f00ca43e1
    resource: repo://src/entities/burn-setting.entity.ts
  - id: openwiki-source-15379d58317c996e88086484
    resource: repo://src/entities/message-receipt.entity.ts
  - id: openwiki-source-a3c579f281152974eebeb291
    resource: repo://src/entities/message.entity.ts
  - id: openwiki-source-b1765e6e34e333df231270c3
    resource: repo://src/modules/burn-setting/burn-setting.service.ts
  - id: openwiki-source-52e9a05880a54fa3f800c9d2
    resource: repo://src/modules/burn-setting/dto/index.ts
  - id: openwiki-source-f6c23fa784a198a23a016dd1
    resource: repo://src/modules/burn-setting/dto/response.ts
  - id: openwiki-source-bdeb678b9597ba2e24f3f85d
    resource: repo://src/modules/message/dto/index.ts
  - id: openwiki-source-84b4e934c1875b5c6425f125
    resource: repo://src/modules/message/message.controller.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-41085e7cb4534ff73a1ebd3d
    resource: repo://test/modules/burn-setting/burn-setting.service.spec.ts
  - id: openwiki-source-9a223c758904d05216fae429
    resource: repo://test/modules/message/media-burn-consume.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-11-10T06:51:51.918Z" }
---

# 焚毁语义 — 「点开才焚」计时模型与按人设置

「焚毁」在本项目里不是一个开关，而是一组**相互约束的时间量**：谁设定的时长、哪条消息用了这个时长、每个人从何时开始倒计时、以及消息最迟什么时候必须消失。这一页只讨论这些语义本身；标记→确认真删的完整链路见 [焚毁销毁生命周期](../workflows/burn-destruction-lifecycle.md)，发送链路的端到端流程见 [消息发送与焚毁](../workflows/message-send-and-burn.md)。

## 四条时间轴

| 概念 | 落库位置 | 语义 |
|---|---|---|
| 消息持续时长 | `messages.burn_ttl_seconds` | 发送方选定的时长（秒）；`NULL` 表示**非焚毁消息**，永不自动销毁 |
| 兜底时长 | env `BURN_FALLBACK_TTL_HOURS`（默认 24h） | 防止「无人阅读的消息永不销毁」的硬上限 |
| 个人点开时刻 | `message_receipts.revealed_at` | 每个接收方各自一份，`NULL` = 还没点开，列表只下发马赛克 |
| 个人到期 | `message_receipts.burn_at` | `revealed_at + burn_ttl_seconds`（音视频例外，见下） |
| 绝对销毁上限 | `messages.destroy_at` | 整条消息的硬截止，见下文公式 |

核心时序是 **「先有人点开，才开始计时」**：消息刚发出时任何人的 `burn_at` 都是 `NULL`，倒计时并未开始；`destroy_at` 只是兜底天花板。计时落在回执而不是消息上，因此同一条消息对不同接收方可以有不同的到期时刻——这正是群聊「各看各的」的实现基础。

## 时长归属：设置属于发送方

`burn_settings` 表用 `owner_id + scope_type + scope_id` 唯一标识一条设置：`scope_type='user'` 时 `scope_id` 是私聊对方 `user_id`，`scope_type='conversation'` 时是会话 id。关键语义是：**owner 的设置只约束 owner 自己发出的消息**。

- A 给 B 设 5 秒 → 只影响 A→B 方向：B 点开后 5 秒焚毁
- B 给 A 设 1 小时 → 只影响 B→A 方向：A 点开后 1 小时焚毁

因此不存在「取较短」「谁优先」的问题，响应 DTO 里也**没有** `counterpart_setting` 这类来源；对方的设置永远不会影响我发出的消息。单测直接把这条规则钉死：只有对方设了 300 秒、我没设时，我查询到的仍是自己的全局默认。

## ttl 解析优先级

解析由 `BurnSettingService.resolveForConversation` 完成，进会话查询（`GET /burn-settings/conversations/:cid`）与发送消息（`resolveTtlForSend`）**共用同一套规则**，只是后者只取数字。

```mermaid
flowchart TD
    A["发送消息 POST /messages"] --> B{"请求体传了 burn_ttl_seconds 或 destroy_at"}
    B -- 是 --> C["消息级显式值优先，跳过设置解析"]
    B -- 否 --> D["resolveTtlForSend(owner, conversation)"]
    D --> E{"会话类型"}
    E -- private --> F{"我对对方的 user 级设置存在"}
    F -- 是 --> G["contact_setting"]
    F -- 否 --> J{"我的 default_burn_ttl_seconds"}
    E -- group/channel --> H{"我对本会话的 conversation 级设置存在"}
    H -- 是 --> I["conversation_setting"]
    H -- 否 --> J
    J -- 有 --> K["global_default"]
    J -- 无 --> L["none，burn_ttl_seconds 落 NULL，不焚毁"]
    C --> M["快照进 messages.burn_ttl_seconds"]
    G --> M
    I --> M
    K --> M
    L --> M
```

图：ttl 的解析优先级与「消息级显式值最高」的短路条件。

几个值得记住的细节：

- **短路发生在 controller**：只有 `burn_ttl_seconds` 与旧字段 `destroy_at` **都**未传时才调用 `resolveTtlForSend`，否则保留旧客户端「这一条临时指定」的语义。
- **群/频道只看会话级设置**，`counterpart` 返回 `null`；私聊只查 `scope_type='user'`。因此私聊用会话级设置会被 `setForConversation` 以 400 拒绝。
- **`source` 只有四种取值**：`contact_setting` / `conversation_setting` / `global_default` / `none`，前端据此渲染「焚毁 · 1 小时」这类标签。
- **全局默认是用户偏好而非判定依据**：`app_users.default_burn_ttl_seconds` 只读，值为 `null` 或非正数时视作「没有默认」。
- **写入约束**：`ttl_seconds` 必须是 1 ~ 2592000（30 天）的整数；给自己设置 → 400，目标用户不存在或已注销 → 404，非会话成员查询/写会话设置 → 403。

## ttl 快照：历史不可改写

设置表只决定**未来的默认值**。发送时解析出的时长会**快照**进 `messages.burn_ttl_seconds` 与 `messages.destroy_at`，因此：

- 之后修改或清除 `burn_settings`，只影响之后发出的消息；
- 已发出的消息的 `burn_at` 由当时快照的 `burn_ttl_seconds` 计算，不受任何后续改动影响；
- 这也意味着历史是可解释、可审计的——「这条为什么 5 秒焚」永远能在消息行上找到答案。

`message.service.ts` 的 `normalizeBurnTtl` 在落库前做归一化：优先 `burn_ttl_seconds`，缺失时用旧客户端的 `destroy_at` 反算剩余秒数（避免 `whitelist:true` 丢弃字段后老 APK 的焚毁消息变成永久消息），最后 clamp 到 `[1, 30 天]`；两者都无法解析则视为非焚毁消息。

## destroy_at：绝对上限及其延长

`destroy_at` 是「整条消息最迟何时必须消失」，它必须**不早于任何可能的个人到期时刻**，否则会出现「时长还没走完就被删」：

```
发送时：destroy_at = created_at + max(BURN_FALLBACK_TTL_HOURS, burn_ttl_seconds)
首次点开：destroy_at = max(destroy_at, burn_at)          ← 只延长，绝不缩短
```

反例说明为什么点开还要延长：ttl = 7 天、兜底 24h，对方在 send+23h 点开，其 `burn_at = send+7d23h`。不延长的话，兜底规则会在第 7 天把消息删掉，对方平白少了 23 小时。

存量的 `destroy_at` 曾与 ttl 脱钩（恒为 +24h），迁移里用一条 UPDATE 把所有 `destroy_at < created_at + burn_ttl_seconds` 的行抬到不早于该值。

前端展示的剩余时间取 **`min(burn_at, destroy_at)`**（`effectiveRemainSeconds`），而不是只看 `burn_at`；这是为了让「显示还有几天」与「实际还能活多久」在异常数据下也不会互相矛盾。

## 一条回执的生命周期

回执是计时与可见性的唯一真相：消息列表渲染（`applyBurnView`）和点开接口（`revealMessage`）都以当前用户的回执为准。

```mermaid
stateDiagram-v2
    [*] --> Unrevealed: 发送消息，给全体成员建 receipt
    Unrevealed --> Unrevealed: applyBurnView 只下发马赛克
    Unrevealed --> Revealed: POST /messages/:id/reveal 首次点开
    Revealed --> Revealed: 重复点开不重置 burn_at
    Revealed --> Burned: burn_at 到期，或音视频 consume 提前置为当下
    Burned --> Burned: applyBurnView 不再返回该消息
    Revealed --> Burned: messages.destroy_at 兜底到期
    Burned --> Purged: 阶段② 真删除行/回执/附件，留下墓碑
    Purged --> [*]
```

图：单条 `message_receipts` 记录从「未点开」到「已焚毁」再到「真删除」的状态迁移。

- **未点开**：`revealed_at IS NULL`，内容字段（含 `cipher_text`、`file_url`、`file_original_url`）全部置 `null` 并标记 `is_blurred=true`；WS 的 `message:new` 推送与离线推送也按此脱敏（推送文案固定为「你有一条阅后即焚消息」）。
- **已点开**：`revealed_at = now`、`burn_at = now + ttl`，同时把该回执标为已读并广播 `receipt:read`。重复点开**不会**重置计时。
- **已焚毁（对个人）**：`burn_at <= now` 时列表不再返回本条、`reveal` 返回 404「消息已焚毁」。即使消息行还在库里（阶段①只标记软删），对该用户也已经不可见。

`revealMessage` 在 return 之前会拒绝三种情况：消息不存在或 `is_destroyed`、`destroy_at` 已过期（一直没人点开的兜底）、该用户的 `burn_at` 已过期。有回执缺失的防御分支会补建一条回执，覆盖老数据。

顺带一个容易踩的耦合点：`markAsRead` 整会话标记已读时会**跳过** `burn_ttl_seconds` 非空且尚未 `reveal` 的回执——焚毁消息必须点开才算已读，否则「未读数」会泄露「有一条消息被你划过去了」。

## 音视频消费窗口（播完才焚）

文本/图片点开即倒计时，但 10 秒 ttl + 30 秒视频会被「还没播完就烧掉」。因此 voice/video（以及 `type='file'` 但 `file_name` 扩展名为 mp4/webm/mov/m4v/mkv/avi/3gp 的消息，由 `isMediaBurnMsg` 判定）走消费窗口公式：

```
windowSec  = media_duration > 0 ? media_duration + BURN_MEDIA_BUFFER_SECONDS（默认 30）
                                : BURN_MEDIA_DEFAULT_WINDOW_SECONDS（默认 300）
burn_at    = revealed_at + max(burn_ttl_seconds, windowSec)
```

要点：

- **只放大不缩小**：用户设的 ttl 若比媒体时长更长，以 ttl 为准（保护期不被缩短）。
- **`media_duration` 的优先级**：发送时落库的 `messages.media_duration` > reveal 请求体里的 `media_duration_seconds` > 默认窗口。
- **`consume` 是提前收尾，不是新机制**：`POST /messages/:id/consume` 把该用户回执的 `burn_at` 直接拨到当下，之后他再 `reveal` 即得「已焚毁」；物理删除仍由调度器按统一规则执行，群聊里未消费的成员不受影响。接口幂等：已到期、或消息行已被真删除（竞态）都返回 `already=true`。未 `reveal` 就 `consume` → 400，非音视频焚毁消息 → 400。
- reveal 响应用 `media_burn_pending` + `consume_deadline`（ISO8601）提示前端播放完成后回调；`consume` 成功后广播 `message:consumed`，让对端与本人其他设备就地切到「已焚毁」态，返回体带 `burned=true`。

## 配置与运维旋钮

| 变量 | 默认 | 作用 |
|---|---|---|
| `BURN_FALLBACK_TTL_HOURS` | 24 | `destroy_at = 发送 + max(此值, ttl)` 里的兜底小时数；非正数回落 24 |
| `BURN_MEDIA_BUFFER_SECONDS` | 30 | 音视频消费窗口的缓冲（切后台、接电话） |
| `BURN_MEDIA_DEFAULT_WINDOW_SECONDS` | 300 | `media_duration` 缺失时的窗口值 |
| `ACK_FALLBACK_DAYS` | 7 | 阶段②真删除的兜底天数，`0`/负数表示永不自动真删 |
| `PURGE_ACK_THRESHOLD` | 1 | 群聊真删除所需确认人数；`0` = 所有非发送方都要确认 |

`BURN_FALLBACK_TTL_HOURS` 与媒体窗口变量在 `message.service.ts` 顶层各有一个解析函数，非法值一律回落默认；`ACK_FALLBACK_DAYS` / `PURGE_ACK_THRESHOLD` 属于 `DestroyService`。注意 ttl 的**合法区间**（1 ~ 2592000）在 `burn-setting/dto` 与 `message.service.ts` 的 `MAX_BURN_TTL_SECONDS` 各有一份常量，二者必须保持一致。

## 扩展与修改时的不变量

1. **设置只影响未来**：任何改动都不允许回写已发送消息的 `burn_ttl_seconds`/`destroy_at`（除「抬到不早于 `burn_at`」这一个单向延长）。
2. **`destroy_at` 只能被延长**：`max(destroy_at, burn_at)` 是揭示路径唯一允许的写入方式。
3. **计时属于接收方**：判断「是否已焚毁」永远用**当前用户自己的**回执 `burn_at`，不要拿消息级字段替全体用户预判（只有调度器的 `all_read` 规则是明确的 n-1 聚合语义）。
4. **显示与实际一致**：任何倒计时字段都取 `min(burn_at, destroy_at)`。
5. **消息级覆盖永远最高**：新增任何默认值来源都应插在「消息级显式参数」之后，而不是置于其上。

## 聚焦测试

- `test/modules/burn-setting/burn-setting.service.spec.ts`：按人解析的优先级矩阵——私聊 `contact_setting` / 对方设置不干扰 / 双方都设不取 min / 回落全局默认 / `none`，群聊会话级优先，以及写入校验（给自己 400、目标不存在 404、越界 400、私聊会话级 400、非成员 403、清除幂等）。
- `test/modules/message/media-burn-consume.spec.ts`：消费窗口公式的三种情况（带 duration、缺 duration、ttl 更大）、`file` + 视频扩展名的判定、`media_duration` 优先级、consume 的正常流/幂等/竞态/400 分支。
- `test/modules/auth/burn-preference.spec.ts`：全局默认 `default_burn_ttl_seconds` 的校验与登录返回。
- `src/modules/message/burn.scheduler.spec.ts`：R1/R2 标记 SQL 与广播（与焚毁判定强相关，细节见 [焚毁销毁生命周期](../workflows/burn-destruction-lifecycle.md)）。

相关页面：[持久化模型](../architecture/persistence-model.md) · [焚毁销毁生命周期](../workflows/burn-destruction-lifecycle.md) · [消息发送与焚毁](../workflows/message-send-and-burn.md) · [测试策略](../testing/test-strategy.md)
