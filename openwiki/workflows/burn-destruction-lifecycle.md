---
type: workflow
title: Workflow — 两阶段销毁：标记、确认与唯一真删入口
description: 焚毁消息从 active 到 marked destroyed（阶段①每分钟标记 + WS 广播）再到 confirmed/timeout 与 purged（阶段② DestroyService.purge 唯一物理删除入口）的完整生命周期，含幂等守卫、按会话类型的确认策略与每小时兜底清理。
tags: [burn, destruction, lifecycle, two-phase, purge, tombstone, idempotency, scheduler]
verified:
  - by: openwiki/0.9.0
    at: 2026-11-10T06:51:51.918Z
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
generated: { by: "openwiki/0.9.0", at: "2026-11-10T06:51:51.918Z" }
---

# Workflow — 两阶段销毁：标记、确认与唯一真删入口

「销毁」在本系统中被刻意拆成两个不连续的阶段：**阶段① 服务端自动标记**（内容仍留在库里，只是对用户不可见），**阶段② 由客户端确认或超期兜底触发的物理删除**。拆开的理由写在 [BURN_V2_DESIGN.md](../../docs/BURN_V2_DESIGN.md) 第 3.4 节：旧版调度器命中规则就直接 `DELETE FROM messages`，导致不可审计、前端只能靠本机 localStorage 伪造「已焚毁」占位、以及 `destroy_at` 与 `burn_ttl_seconds` 语义分裂。设计文档还给出了灰度建议——先只开阶段①，观察一周再开阶段②。

发送侧如何产生 `burn_ttl_seconds` / `destroy_at`、点开时如何延长上限，见 [消息发送与焚毁计时](message-send-and-burn.md)；焚毁规则本身的语义讨论见 [焚毁语义](../concepts/burn-semantics.md)。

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

图中 `MarkedDestroyed` 到 `Purged` 的三条边都汇聚到同一个函数 `DestroyService.purge()`，因此不存在第二条物理删除路径。

## 阶段①：每分钟标记（只写标记，不删行）

`BurnScheduler.markDestroyed()` 由 `@Cron(CronExpression.EVERY_MINUTE)` 驱动，依次执行两条规则，每条都走同一个批量方法 `markBatch()`（[burn.scheduler.ts](../../src/modules/message/burn.scheduler.ts)）：

| 规则 | WHERE 条件 | 写入的 `destroy_reason` |
|---|---|---|
| R1 兜底到期 | `is_destroyed = 0 AND destroy_at IS NOT NULL AND destroy_at <= now` | `fallback_expired` |
| R2 阅读完成 | `is_destroyed = 0 AND burn_ttl_seconds IS NOT NULL AND EXISTS(非发送方回执) AND NOT EXISTS(非发送方回执中 revealed_at IS NULL OR burn_at IS NULL OR burn_at > now)` | `all_read` |

R2 用一个 SQL 同时表达私聊与群聊：私聊是 `n-1 = 1` 的特例。`sender_id` 被显式排除（`r.user_id <> m.sender_id`），发送方既不参与也不阻塞焚毁——这与设计文档第 8.1 节的决策一致。

标记动作是单条 `UPDATE ... SET is_destroyed = true, destroyed_at = now, destroy_reason = reason`，随后按会话分组广播 WS `message:destroyed`（payload 结构见 [websocket-events.md](../../docs/websocket-events.md) 的 `WsMessageDestroyedPayload`，包含 `conversation_id`、`message_ids`、`reason`、`destroyed_at`）。前端据此就地切成墓碑、清掉本地倒计时，不必再依赖轮询。

`destroy_at` 被设为解散时刻也是阶段①的一条触发来源：群主解散群把本群所有未焚毁消息的 `destroy_at` 置为当下（[group.service.ts](../../src/modules/group/group.service.ts)），下一个 tick 由 R1 统一标记。

### 幂等与并发守卫

- **单批上限 500**：`markBatch` 用 `.take(BurnScheduler.BATCH)` 取 id，剩余行下个 tick 继续；避免单次事务过大。
- **选行时过滤**：两条规则的 WHERE 都以 `m.is_destroyed = false` 开头，重复执行只会命中仍然存活的行。
- **更新时二次过滤**：`UPDATE` 额外带 `.andWhere('is_destroyed = false')`，注释称之为「双重保险」——并发下若已被别的路径（例如管理端手动焚毁）标记，不会覆盖原有的 `destroyed_at`。
- **不回写 0**：没有到期就什么也不写，避免每分钟全表 UPDATE。
- `burn.scheduler.spec.ts` 直接断言了这两层守卫：两条规则的 `where` 参数都包含 `{ destroyed: false, now }`，且调度器对象上不存在 `delete` 方法。

## 阶段②：客户端确认 + 唯一真删入口

### 三个入口函数

`DestroyService`（[destroy.service.ts](../../src/modules/message/destroy.service.ts)）暴露三个对外/半对外方法，以及一个内部策略判定：

1. `listPending(conversationId, userId, deviceId)` —— 入口 `GET /messages/:conversationId/pending-destroy`（[message.controller.ts](../../src/modules/message/message.controller.ts)）。查询 `is_destroyed = 1` 且 `NOT EXISTS` 本用户确认记录的行，按 `destroyed_at ASC` 取 500 条，**只返回元数据**（`message_id`、`destroy_reason`、`destroyed_at`、`has_attachment`），不含任何正文或密文。该接口本身不删除任何东西。
2. `ack({ conversationId, userId, deviceId, messageIds })` —— 入口 `POST /messages/:conversationId/destroy-ack`，body 由 `DestroyAckDto` 校验（非空数组、单次最多 500 条、必须是 UUIDv4）。
3. `purge(messageId, trigger)` —— **本系统唯一的物理删除入口**，`trigger` 取值 `ack_by_user | ack_timeout | admin | manual`。

### ack 的校验与策略

`ack()` 的处理顺序决定了错误语义：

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

### 「唯一删除路径」的守约方式

这条不变量不是靠约定，而是靠其它代码主动回避：管理端不提供物理删除接口，`AdminMessageService.manualDestroy()` 只写 `is_destroyed = 1 / destroyed_at / destroy_reason = 'manual'` 并广播 WS，注释明言「真删除只能走 DestroyService.purge，避免出现第二条删除路径」；管理端查询焚毁记录时把两个阶段合并成一个统一视图——`pending_purge` 来自 `messages.is_destroyed = 1`，`purged` 来自 `message_tombstones`（[admin-message.service.ts](../../src/modules/admin/admin-message.service.ts)）。

## 每小时清理扫描

`BurnScheduler.purgeSweep()` 用 `@Cron('0 * * * *')` 每小时调用一次 `DestroyService.purgeConfirmedOrExpired()`：

- 先一次性取出最多 200 条 `is_destroyed = 1` 的消息（`ORDER BY destroyed_at ASC`），并带上会话类型与该消息的确认计数。
- **条件 A（已确认）**：私聊 `ackCount >= 1`；群聊在阈值 `>= 1` 时 `ackCount >= 阈值`。满足即 `purge(id, 'ack_by_user')`。阈值 0 的「全员确认」场景故意留空，交给 `ack()` 即时判定，这里不重复计算。
- **条件 B（超期兜底）**：`destroyed_at < now - ACK_FALLBACK_DAYS` 时 `purge(id, 'ack_timeout')`。兜底的意义是：用户永不打开该会话时确认永远不会来，行与附件会无限堆积。
- `ACK_FALLBACK_DAYS` 解析失败回落 7；**为 0 或负数时 `cutoff = null`，即关闭超期兜底，永不自动真删**。
- `purgeSweep` 内包了 `try/catch`：清理失败只记 error 日志，绝不影响每分钟的标记任务，下个周期重试（`burn.scheduler.spec.ts` 用 `destroyService.purgeConfirmedOrExpired` 抛错来断言这一点）。

扫描批次上限 200 意味着积压超过 200 条时需要多个小时清空；这是可控性优先于吞吐的选择。

## 标记态与已删态的可见性

两个阶段对外都表现为「已焚毁」，但正文来源不同：

- `MessageService.listMessages()` 默认过滤 `is_destroyed = false` 且 `destroy_at > now`；传 `include_destroyed=1` 时，把已焚毁（或 `destroy_at` 已过期）的行交给 `tombstoneOf()` 渲染成无内容视图（`content`、`file_url`、`cipher_*` 等一律 `null`，`is_destroyed` / `is_burned` 为 true）。
- 随后 `attachTombstones()` 再把 `message_tombstones` 中当前页时间区间内的记录补回聊天流，按 `created_at` 合并排序。两个数据源用 `seen` 集合去重，因此「已标记未删」与「已真删」的墓碑不会重复出现——这也是重新进入会话后仍能看到占位的原因。
- 详情、reveal、编辑、补传原图等路径一律把 `is_destroyed` 视为不可见（返回 404 / 400），搜索也排除已焚毁与点开才焚的行。

## 配置项（环境变量）

| 变量 | 作用 | 默认 | 生效位置 |
|---|---|---|---|
| `ACK_FALLBACK_DAYS` | 标记后多久未确认即强制真删；`<= 0` 关闭兜底 | `7` | `DestroyService.ackFallbackDays()`、管理端保留策略读取 |
| `PURGE_ACK_THRESHOLD` | 群聊真删所需确认人数；`1` = 任一成员，`0` = 所有非发送方 | `1` | `DestroyService.ackThreshold()` |
| `UPLOAD_DIR` | 本地附件的根目录 | `./uploads` | `DestroyService.uploadDir` |

<!-- openwiki: broken internal link [../operations/admin-console-backend.md] file "../operations/admin-console-backend.md" does not exist. Fix the href or restore the target, then delete this comment. -->
管理端 `retentionSettings()` 以只读方式暴露这三个值（外加 `burn_fallback_hours`、`online_ttl_seconds`），`editable: false`，修改需重启生效——详见 [管理后台](../operations/admin-console-backend.md) 与 [配置](../operations/configuration.md)。

## 已知边界与失败语义

- **确认阈值取 0 时的超期扫描不会清理**该消息：`purgeConfirmedOrExpired` 在群聊阈值 0 时 `policyMet` 恒为 false，只能等条件 B 超期。
- **兜底关闭（`ACK_FALLBACK_DAYS <= 0`）** 时若客户端永不 ack，标记态行与附件将永久驻留，磁盘不会释放。
- **附件删除失败不回滚**：本地文件删除用 `try/catch` 静默，OSS 删除失败只告警，可能出现「消息行已删但 OSS 对象残留」。
- ack 中同一批次里若有一条 `is_destroyed = false`，整个请求抛 400，该批其它合法消息也不会写入确认记录。
- 每条待删消息一个事务、一次 `meetsPurgePolicy` 查询，`ack()` 单请求上限 500 条，`purgeConfirmedOrExpired()` 单轮上限 200 条；批量大小是这类操作的天然护栏。

## 相关单测

`burn.scheduler.spec.ts` 覆盖：无到期时不 UPDATE 也不广播；R1 写入 `fallback_expired` 且调度器上不存在 `delete`；R2 按会话分组广播；两条规则 WHERE 均限定 `is_destroyed = false`；R2 的 SQL 包含 `<> m.sender_id`、`revealed_at IS NULL`、`burn_at > :now`、`burn_ttl_seconds IS NOT NULL`；`purgeSweep` 调用一次 `purgeConfirmedOrExpired` 且吞掉其异常。

`destroy.service.spec.ts` 覆盖：`purge` 对不存在 / 未标记消息返回 false 且不开事务不写墓碑；正常路径断言墓碑 upsert、ack 删除、回执删除、`reply_to_id` 置空、行删除五步；OSS URL 走 `deleteByUrl`；`listPending` 非成员 403 且返回项无 `content`；`ack` 非成员 403、未焚毁 400、私聊确认即 `purge(id, 'ack_by_user')`、群聊未达阈值只记录不删。
