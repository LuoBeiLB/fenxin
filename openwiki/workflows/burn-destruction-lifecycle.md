---
type: workflow
title: Workflow — 两阶段销毁：标记、确认与唯一真删入口
description: 焚毁消息从 active 到 marked destroyed（阶段①每分钟两条规则标记 + WS 广播）再到 confirmed/timeout 与 purged（阶段② DestroyService.purge 是焚毁链路上唯一的物理删除入口）的完整生命周期，含幂等守卫、按会话类型的确认策略、每小时兜底清理，以及 type='call' 通话记录因 burn_ttl_seconds 与 destroy_at 恒为 NULL 而永远进不了两条扫描查询的后果。
tags: [burn, destruction, lifecycle, two-phase, purge, tombstone, idempotency, scheduler, call-records]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-02T05:22:49.699Z
sources:
  - id: openwiki-source-61e4a7ebebd58424d9453a8a
    resource: repo://docs/websocket-events.md
  - id: openwiki-source-e32eccd31fe554c7019ad946
    resource: repo://src/entities/message-destroy-ack.entity.ts
  - id: openwiki-source-e4e38cca6ae52c38b316367d
    resource: repo://src/entities/message-tombstone.entity.ts
  - id: openwiki-source-a3c579f281152974eebeb291
    resource: repo://src/entities/message.entity.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-50a19673c80ffac2353e2f26
    resource: repo://src/modules/channel/channel.service.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-bb4012f260543f261bd37552
    resource: repo://src/modules/group/group.service.ts
  - id: openwiki-source-85fc669a34afd02abda3c40c
    resource: repo://src/modules/message/burn.scheduler.spec.ts
  - id: openwiki-source-287e86deb9630ba278195d56
    resource: repo://src/modules/message/burn.scheduler.ts
  - id: openwiki-source-06d5b389064f738e08610da3
    resource: repo://src/modules/message/destroy.service.spec.ts
  - id: openwiki-source-7cd0ae86db11d0b3c3dd8376
    resource: repo://src/modules/message/destroy.service.ts
  - id: openwiki-source-bdeb678b9597ba2e24f3f85d
    resource: repo://src/modules/message/dto/index.ts
  - id: openwiki-source-84b4e934c1875b5c6425f125
    resource: repo://src/modules/message/message.controller.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-02T05:22:49.699Z" }
---

# Workflow — 两阶段销毁：标记、确认与唯一真删入口

「销毁」在本系统中被刻意拆成两个不连续的阶段：**阶段① 服务端自动标记**（内容仍留在库里，只是对用户不可见），**阶段② 由客户端确认或超期兜底触发的物理删除**。拆开的理由写在 [BURN_V2_DESIGN.md](../../docs/BURN_V2_DESIGN.md) 第 3.4 节：旧版调度器命中规则就直接 `DELETE FROM messages`，导致不可审计、前端只能靠本机 localStorage 伪造「已焚毁」占位、以及 `destroy_at` 与 `burn_ttl_seconds` 语义分裂。设计文档 §6 还给出了灰度建议——先只开阶段①（确认接口与真删除都关掉），观察一周再开阶段②。

发送侧如何产生 `burn_ttl_seconds` / `destroy_at`、点开时如何延长上限，见 [消息发送与焚毁](message-send-and-burn.md)；焚毁规则本身的语义讨论见 [焚毁语义](../concepts/burn-semantics.md)；三张焚毁相关表（`messages` 上的两阶段列、`message_destroy_acks`、`message_tombstones`）的字段语义见 [持久化模型](../architecture/persistence-model.md)。

本页同时要交代两条「不进这套机器」的边界：服务端生成的通话记录消息（`type='call'`）从不参与阶段①，见下文专节；私密会话（`e2e_mode=1`）关闭走的是整会话硬删，不经过单条消息的两阶段流程，见下文「焚毁链路只有一条删除路径」的守约方式。

## 状态生命周期

```mermaid
stateDiagram-v2
    [*] --> Active: 发送消息 burn_ttl_seconds 非空
    Active --> MarkedDestroyed: 阶段① BurnScheduler 每分钟 R1 兜底到期或 R2 阅读完成
    Active --> MarkedDestroyed: 管理端 manualDestroy 手动标记
    MarkedDestroyed --> MarkedDestroyed: 重复扫描被 whereAnd NOT is_destroyed 挡掉
    MarkedDestroyed --> Purged: 阶段② 客户端 destroy-ack 且满足确认策略
    MarkedDestroyed --> Purged: 阶段② 每小时 purgeConfirmedOrExpired 已确认
    MarkedDestroyed --> Purged: 阶段② 超过 ACK_FALLBACK_DAYS 未确认兜底
    Purged --> [*]: 墓碑留存 行与附件已物理删除
```

图：单条焚毁消息的三态生命周期；三条 `MarkedDestroyed` → `Purged` 的边都汇聚到同一个函数 `DestroyService.purge()`，焚毁链路上不存在第二条物理删除路径。

`type='call'` 的通话记录不在这张图里：它在发送时就落成 `burn_ttl_seconds = NULL` 且 `destroy_at = NULL`，两条标记规则都命中不了它，因此**永远停在 Active**，直到会话级动作把它推进（见下文通话记录专节）。

## 阶段①：每分钟标记（只写标记，不删行）

`BurnScheduler.markDestroyed()` 由 `@Cron(CronExpression.EVERY_MINUTE)` 驱动，依次执行两条规则，每条都走同一个批量方法 `markBatch()`（[burn.scheduler.ts](../../src/modules/message/burn.scheduler.ts)）：

| 规则 | WHERE 条件 | 写入的 `destroy_reason` |
|---|---|---|
| R1 兜底到期 | `is_destroyed = 0 AND destroy_at IS NOT NULL AND destroy_at <= now` | `fallback_expired` |
| R2 阅读完成 | `is_destroyed = 0 AND burn_ttl_seconds IS NOT NULL AND EXISTS(非发送方回执) AND NOT EXISTS(非发送方回执中 revealed_at IS NULL OR burn_at IS NULL OR burn_at > now)` | `all_read` |

R2 用一个 SQL 同时表达私聊与群聊：私聊是 `n-1 = 1` 的特例。`sender_id` 被显式排除（`r.user_id <> m.sender_id`），发送方既不参与也不阻塞焚毁——这与设计文档第 8.1 节的决策一致。

标记动作是一条按 id 的批量 `UPDATE ... SET is_destroyed = true, destroyed_at = now, destroy_reason = reason`（`whereInIds(ids)` + 二次 `andWhere`），随后按会话分组广播 WS `message:destroyed`（payload 结构见 [websocket-events.md](../../docs/websocket-events.md) 的 `WsMessageDestroyedPayload`，包含 `conversation_id`、`message_ids`、`reason`、`destroyed_at`）。前端据此就地切成墓碑、清掉本地倒计时，不必再依赖轮询。

`destroy_at` 被设为解散时刻是阶段①的另一类触发来源，现有三个写入点都只做「把到期时间拉到当下」，不写消息内容、也不删行：

- 群主解散群（`dissolveGroupByOwner`）：事务里对 `is_destroyed = false` 的全群消息 `set({ destroy_at: dissolvedAt })`（[group.service.ts](../../src/modules/group/group.service.ts)）；
- 账号注销级联（`dissolveGroupsOnAccountDelete`）：对每个该用户拥有的群做同样的批量 `destroy_at`；
- 频道主解散频道（`dissolveChannel`）：同一条链路，作用于该频道全部未焚消息（[channel.service.ts](../../src/modules/channel/channel.service.ts)）。

三者都会在下一个 tick 由 R1 统一标记为 `fallback_expired`。注意**管理员强制解散群**是例外：它只写 `dissolved_at / dissolved_by`，消息原样留在库里供审计，不会进入焚毁链路。

### 幂等与并发守卫

- **单批上限 500**：`markBatch` 用 `.take(BurnScheduler.BATCH)` 取 id，剩余行下个 tick 继续；避免单次事务过大。
- **选行时过滤**：两条规则的 WHERE 都以 `m.is_destroyed = false` 开头，重复执行只会命中仍然存活的行。
- **更新时二次过滤**：`UPDATE` 额外带 `.andWhere('is_destroyed = false')`，注释称之为「双重保险」——并发下若已被别的路径（例如管理端手动焚毁）标记，不会覆盖原有的 `destroyed_at`。
- **不回写 0**：没有到期就什么也不写，避免每分钟全表 UPDATE。
- `burn.scheduler.spec.ts` 直接断言了这两层守卫：两条规则的 `where` 参数都包含 `{ destroyed: false, now }`，且调度器对象上不存在 `delete` 方法。

## 阶段②：客户端确认 + 唯一真删入口

### 三个入口函数

`DestroyService`（[destroy.service.ts](../../src/modules/message/destroy.service.ts)）暴露两个对外方法、一个真删方法，以及一个内部策略判定：

1. `listPending(conversationId, userId, deviceId)` —— 入口 `GET /messages/:conversationId/pending-destroy`（[message.controller.ts](../../src/modules/message/message.controller.ts)）。查询 `is_destroyed = 1` 且 `NOT EXISTS` 本用户确认记录的行，按 `destroyed_at ASC` 取 500 条，**只返回元数据**（`message_id`、`destroy_reason`、`destroyed_at`、`has_attachment`），不含任何正文或密文。该接口本身不删除任何东西。
2. `ack({ conversationId, userId, deviceId, messageIds })` —— 入口 `POST /messages/:conversationId/destroy-ack`，body 由 `DestroyAckDto` 校验：`message_ids` 非空、`ArrayMaxSize(500)`、每项必须是 UUIDv4（[dto/index.ts](../../src/modules/message/dto/index.ts)）。
3. `purge(messageId, trigger)` —— **焚毁链路上唯一的物理删除入口**，`trigger` 类型为 `ack_by_user | ack_timeout | admin | manual`；生产调用点只有 `ack()` 与 `purgeConfirmedOrExpired()`，实际只出现前两个值，`trigger` 目前仅用于日志。

### ack 的校验与策略

`ack()` 的处理顺序决定了错误语义：

- 入参先做 `new Set` 去重，空数组直接返回 `{ acked: 0, purged: 0, purged_ids: [] }`。
- 调用者必须是会话成员，否则 `ForbiddenException`；私密会话（`e2e_mode = 1`）还要求当前设备是两个绑定设备之一且 `e2e_state = 2`，否则抛 `E2E_NOT_BOUND_DEVICE`（设备缺失时 fail-closed）。
- 请求里属于本会话但 `is_destroyed = false` 的消息 → `BadRequestException('只能确认已焚毁的消息')`；不能绕过阶段①直接真删。
- 消息 ID 在本会话中不存在 → **跳过**（可能已被真删，或属于别的会话），保证重放幂等。
- 写确认记录走 `upsert({ message_id, user_id, device_id, acked_at }, ['message_id', 'user_id'])`；`message_destroy_acks` 上 `uk_ack_msg_user` 唯一约束使重复 ack 不产生多行，`device_id` 记录是哪台设备确认的。
- 逐条调用 `meetsPurgePolicy()`：私聊 `ackCount >= 1` 即删；群聊当 `PURGE_ACK_THRESHOLD >= 1`（默认 1）时要求 `ackCount >= 阈值`，当阈值取 **0** 时改为要求所有非发送方成员都已确认（`need > 0 && ackCount >= need`）。
- 返回 `{ acked, purged, purged_ids }`，前端把 `purged_ids` 从本地列表移除并改渲染墓碑。

### purge 的删除清单与顺序

`purge()` 先 `findOne` 拿到消息，若消息不存在或 `is_destroyed` 为 false 则**直接返回 false 且不开启事务**——这是「未标记不得物理删除」的守卫，也是重复处理的幂等守卫（`destroy.service.spec.ts` 对此有两条专门断言）。符合条件时在一个数据库事务内按固定顺序执行：

1. **写墓碑**：`MessageTombstone.upsert({ id, conversation_id, sender_id, type, created_at, destroyed_at, destroy_reason }, ['id'])`。墓碑以原消息 ID 作主键，先写它是为了行删掉之后前端仍有「此消息已焚毁」的占位来源；墓碑**不含 content / file_url / cipher_* / mentions**（[message-tombstone.entity.ts](../../src/entities/message-tombstone.entity.ts)）。
2. **删确认记录**：`message_destroy_acks WHERE message_id`。
3. **删回执**：`message_receipts WHERE message_id`（每人一份的 `revealed_at` / `burn_at` 一并消失）。
4. **断引用**：把其他消息的 `reply_to_id = msg.id` 置 `null`，避免悬空引用。
5. **删消息行**：`messages WHERE id`。

事务提交后，在事务**之外**调用 `deleteAttachments(msg)` 清理附件：`file_url` / `file_original_url` 若是 `http(s)` 地址走 `OssService.deleteByUrl()`，否则按 `path.basename` 拼 `UPLOAD_DIR`（默认 `./uploads`）删除本地文件。附件删除失败只吞掉异常并保留日志——消息行已被删除的事实绝不能被回滚；缩略图按团队决定暂不清理。

### 「焚毁链路只有一条删除路径」的守约方式

这条不变量不是靠约定，而是靠其它代码主动回避：

- 管理端不提供物理删除接口，`AdminMessageService.manualDestroy()` 只写 `is_destroyed = 1 / destroyed_at / destroy_reason = 'manual'` 并广播 WS，注释明言「真删除只能走 DestroyService.purge，避免出现第二条删除路径」——手动焚毁只是在服务端直接写下阶段①的那三个字段（不经调度器），之后仍要等 ack 或超期；
- 管理端查询焚毁记录时把两个阶段合并成一个统一视图——`pending_purge` 来自 `messages.is_destroyed = 1`，`purged` 来自 `message_tombstones`（[admin-message.service.ts](../../src/modules/admin/admin-message.service.ts)）。

唯一的例外是**会话级硬删**，它属于另一条语义、不是焚毁路径：私密会话被关闭 / 撤回 / 拒绝 / 设备清理 / 过期时，`E2eService.hardDelete()` 在「整个会话不该再存在」的前提下直接拆表（先 `endByConversation('session_closed')` 结束进行中的通话，再按 OSS 附件 → 回执 → 墓碑 → 消息行 → 会话级焚毁设置 → 成员 → 会话行的顺序删除，见 [e2e.service.ts](../../src/modules/e2e/e2e.service.ts) 与[私密会话](secret-chat-e2e.md)）。它不经过阶段①、也不为每条消息写墓碑，只在会话整体消失时使用；给单条消息做销毁时**不要**把它当成可选捷径。

## 每小时清理扫描

`BurnScheduler.purgeSweep()` 用 `@Cron('0 * * * *')` 每小时调用一次 `DestroyService.purgeConfirmedOrExpired()`：

- 用一条原生 SQL 一次性取出最多 200 条 `is_destroyed = 1` 的消息（`JOIN conversations` 取类型、子查询取确认计数，`ORDER BY destroyed_at ASC`）。
- **条件 A（已确认）**：私聊 `ackCount >= 1`；群聊在阈值 `>= 1` 时 `ackCount >= 阈值`。满足即 `purge(id, 'ack_by_user')`。阈值 0 的「全员确认」场景故意留空，交给 `ack()` 即时判定，这里不重复计算。
- **条件 B（超期兜底）**：`destroyed_at < now - ACK_FALLBACK_DAYS` 时 `purge(id, 'ack_timeout')`。兜底的意义是：用户永不打开该会话时确认永远不会来，行与附件会无限堆积。
- `ACK_FALLBACK_DAYS` 解析失败回落 7；**为 0 或负数时 `cutoff = null`，即关闭超期兜底，永不自动真删**。
- `purgeSweep` 内包了 `try/catch`：清理失败只记 error 日志，绝不影响每分钟的标记任务，下个周期重试（`burn.scheduler.spec.ts` 用 `destroyService.purgeConfirmedOrExpired` 抛错来断言这一点）。

扫描批次上限 200 意味着积压超过 200 条时需要多个小时清空；这是可控性优先于吞吐的选择。

这条 SQL **没有 `type` 过滤**：任何 `is_destroyed = 1` 的行都会进入候选，包括被管理端手动标记或被解散批量拉平到期时间的通话记录。但它同样不会捡到「只是类型为 call」的行——因为这类行从来不会被标记成 `is_destroyed = 1`，屏障在列值上，而不在查询条件里。

## 通话记录（type='call'）为什么不在这两条扫描查询里

`CallService.writeRecord()` 在挂断 / 拒接 / 振铃超时后调 `messageService.sendMessage({ ..., type: 'call', content })`，**既不传 `burnTtlSeconds` 也不传 `destroyAt`**（[call.service.ts](../../src/modules/call/call.service.ts)）。`sendMessage` 里 `normalizeBurnTtl(undefined, undefined)` 返回 `null`，于是落库时 `burn_ttl_seconds = NULL`，而 `destroy_at` 只在 `burnTtl` 非空时才赋值，因此也是 `NULL`（[message.service.ts](../../src/modules/message/message.service.ts)）。

另一条容易误判的路是「按人设置」：`BurnSettingService` 的解析只发生在 `MessageController.send` 里，也就是客户端 `POST /messages`。`CallService` 是进程内直接调 `sendMessage`，**不经过**也没法经过那层解析，所以主叫给自己设了 5 秒焚毁，通话摘要照样不会烧（[message.controller.ts](../../src/modules/message/message.controller.ts)）。

把两个 `NULL` 代进两条扫描查询，结论是硬性的：

| 扫描 | WHERE 里的关键谓词 | 对 `type='call'` 行的结果 |
|---|---|---|
| R1 `fallback_expired` | `destroy_at IS NOT NULL AND destroy_at <= now` | `destroy_at` 为 NULL → 第一个谓词即失败，永不命中 |
| R2 `all_read` | `burn_ttl_seconds IS NOT NULL AND EXISTS(非发送方回执…)` | `burn_ttl_seconds` 为 NULL → 永不命中 |
| 每小时 `purgeConfirmedOrExpired` | `is_destroyed = 1` | 上一步永远不会把它标成 `1`，因此也永不入选 |

**直接后果**（这正是排查「为什么通话记录还在」时最需要知道的一条）：两条查询都不是按 `type` 排除 call，而是它在结构上就缺少被扫描所需的两个时间列；所以 `BurnScheduler` 对它完全无动作——不标记、不写 `destroyed_at`、不广播 `message:destroyed`、不写墓碑，`listPending` / `destroy-ack` 也永远看不到它（它们只查 `is_destroyed = 1`）。

```mermaid
flowchart TD
    A["CallService.writeRecord"] --> B["sendMessage type=call 无 burnTtlSeconds 与 destroyAt"]
    B --> C["burn_ttl_seconds 与 destroy_at 均为 NULL"]
    C --> D["R1 跳过 缺少 destroy_at"]
    C --> E["R2 跳过 缺少 burn_ttl_seconds"]
    D --> F["永不进入阶段① 永不进入 pending-destroy 与 destroy-ack"]
    E --> F
    F --> G["群主解散群 或 频道解散 或 注销级联 写入 destroy_at 为解散时刻"]
    G --> H["下一分钟 R1 标记 fallback_expired 再走 purge 真删"]
    F --> I["管理端 manualDestroy 标记 manual 再走 purge 真删"]
    F --> J["私密会话关闭 E2eService.hardDelete 整会话硬删"]
    F --> K["管理员强制解散群 只置 dissolved_at 记录长期保留"]
```

图：通话记录在两条扫描之外的落点——能被删掉的三条路径都要先由**会话级或管理端动作**把它推进到已标记/整会话删除。

因此「通话记录随会话一起消失」要分成两种机制看：

- **群主解散 / 频道解散 / 账号注销级联**：只替它把 `destroy_at` 提前到解散时刻，其余完全复用同一条焚毁链路——下一分钟 R1 标记 `fallback_expired`，之后仍要**客户端 ack 或 `ACK_FALLBACK_DAYS` 超期**才由 `DestroyService.purge()` 真删。急于让解散立刻释放磁盘是常见误解。
- **私密会话硬删**：整会话 `hardDelete`，与两阶段无关（见上节）。

补充两条与可见性相关的后果：通话记录不是焚毁消息，所以 `applyBurnView` 不会给它马赛克或倒计时，`reveal` / `consume` 对它直接 400「该消息不是焚毁消息」；这些读路径细节与「为什么 call 不进 `SendMessageDto` 枚举」的约束写在[焚毁语义](../concepts/burn-semantics.md)的「服务端生成的通话记录」一节。

## 标记态与已删态的可见性

两个阶段对外都表现为「已焚毁」，但正文来源不同：

- `MessageService.listMessages()` 默认过滤 `is_destroyed = false` 且 `destroy_at > now`；传 `include_destroyed=1` 时，把已焚毁（或 `destroy_at` 已过期）的行交给 `tombstoneOf()` 渲染成无内容视图（`content`、`file_url`、`cipher_*` 等一律 `null`，`is_destroyed` / `is_burned` 为 true）。
- 随后 `attachTombstones()` 再把 `message_tombstones` 中当前页时间区间内的记录补回聊天流，按 `created_at` 合并排序。两个数据源用 `seen` 集合去重，因此「已标记未删」与「已真删」的墓碑不会重复出现——这也是重新进入会话后仍能看到占位的原因。
- 详情、reveal、编辑、补传原图等路径一律把 `is_destroyed` 视为不可见（返回 404 / 400），搜索也排除已焚毁与点开才焚的行。
- 通话记录走的是普通消息的分支：没有遮蔽、没有限时，列表里就是完整一行摘要，直到上面某条会话级路径把它推进或删除。

## 配置项（环境变量）

| 变量 | 作用 | 默认 | 生效位置 |
|---|---|---|---|
| `ACK_FALLBACK_DAYS` | 标记后多久未确认即强制真删；`<= 0` 关闭兜底 | `7` | `DestroyService.ackFallbackDays()`、管理端保留策略读取 |
| `PURGE_ACK_THRESHOLD` | 群聊真删所需确认人数；`1` = 任一成员，`0` = 所有非发送方 | `1` | `DestroyService.ackThreshold()` |
| `UPLOAD_DIR` | 本地附件的根目录 | `./uploads` | `DestroyService.uploadDir` |

管理端 `retentionSettings()` 以只读方式暴露 `ack_fallback_days` / `purge_ack_threshold` / `burn_fallback_hours` / `online_ttl_seconds`，`editable: false`，且刻意只提供 `GET`、没有 `PUT`——修改需重启生效。`ACK_FALLBACK_DAYS` 与 `PURGE_ACK_THRESHOLD` 的解析函数在 `DestroyService` 与 `AdminMessageService` 里**各有一份**，改默认值或「0 的特殊语义」时必须两处同改，否则管理台显示与线上执行会不一致。细节见[管理后台能力](../operations/bootstrap-and-admin.md)与[配置](../operations/configuration.md)。

## 已知边界与失败语义

- **确认阈值取 0 时的超期扫描不会清理**该消息：`purgeConfirmedOrExpired` 在群聊阈值 0 时 `policyMet` 恒为 false，只能等条件 B 超期。
- **兜底关闭（`ACK_FALLBACK_DAYS <= 0`）** 时若客户端永不 ack，标记态行与附件将永久驻留，磁盘不会释放。
- **附件删除失败不回滚**：本地文件删除用 `try/catch` 静默，OSS 删除失败只告警，可能出现「消息行已删但 OSS 对象残留」。
- ack 中同一批次里若有一条 `is_destroyed = false`，整个请求抛 400，该批其它合法消息也不会写入确认记录。
- **通话记录不会自燃**：它没有焚毁时钟，也不会被按人设置兜到；「解散即焚」实际是「解散即到期」，真正释放磁盘仍取决于有人 ack 或 `ACK_FALLBACK_DAYS` 到期。管理员强制解散的群与其通话记录长期保留。
- **阶段②的进度受批次限制**：每条待删消息一个事务、一次 `meetsPurgePolicy` 查询；`ack()` 单请求上限 500 条，`purgeConfirmedOrExpired()` 单轮上限 200 条，积压时需要多轮才清空。

## 相关单测

`burn.scheduler.spec.ts` 覆盖：无到期时不 UPDATE 也不广播；R1 写入 `fallback_expired` 且调度器上不存在 `delete`；R2 按会话分组广播；两条规则 WHERE 均限定 `is_destroyed = false`；R2 的 SQL 包含 `<> m.sender_id`、`revealed_at IS NULL`、`burn_at > :now`、`burn_ttl_seconds IS NOT NULL`；`purgeSweep` 调用一次 `purgeConfirmedOrExpired` 且吞掉其异常。

`destroy.service.spec.ts` 覆盖：`purge` 对不存在 / 未标记消息返回 false 且不开事务不写墓碑；正常路径断言墓碑 upsert、ack 删除、回执删除、`reply_to_id` 置空、行删除五步；OSS URL 走 `deleteByUrl`；`listPending` 非成员 403 且返回项无 `content`；`ack` 非成员 403、未焚毁 400、私聊确认即 `purge(id, 'ack_by_user')`、群聊未达阈值只记录不删。

通话记录这一侧由 `test/modules/call/call.service.spec.ts` 保护：只断言写记录的触发点、文案与 `type: 'call'`，**没有任何焚毁字段**——这条断言本身就是「call 行不带 `burn_ttl_seconds` / `destroy_at`」的守约测试。
