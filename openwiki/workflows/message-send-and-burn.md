---
type: workflow
title: 消息发送闸门、回执扇出与焚毁计时 — 端到端流程
description: 从 POST /messages 到列表、搜索、已读、reveal 的完整链路：controller 侧 ttl 解析、service 侧校验闸门清单（含 type='call' 通话摘要的两处例外与文案格式）、回执扇出、WS 广播的房间选择与马赛克契约、推送脱敏、分页与墓碑合并、全局搜索降级，以及路由与查询构造中的已知陷阱。
tags: [message-lifecycle, send-pipeline, call-record, websocket-broadcast, content-masking, read-receipts, search, route-ordering]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-02T05:22:49.699Z
sources:
  - id: openwiki-source-15379d58317c996e88086484
    resource: repo://src/entities/message-receipt.entity.ts
  - id: openwiki-source-a3c579f281152974eebeb291
    resource: repo://src/entities/message.entity.ts
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
  - id: openwiki-source-b1765e6e34e333df231270c3
    resource: repo://src/modules/burn-setting/burn-setting.service.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-bdeb678b9597ba2e24f3f85d
    resource: repo://src/modules/message/dto/index.ts
  - id: openwiki-source-84b4e934c1875b5c6425f125
    resource: repo://src/modules/message/message.controller.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-487cd2a78830f7701ca3e29f
    resource: repo://src/modules/push/push.service.ts
  - id: openwiki-source-62d1e4c91f9ac93591b6e58c
    resource: repo://test/modules/call/call.service.spec.ts
  - id: openwiki-source-86c6b7e419c19ffc55c012dd
    resource: repo://test/modules/message/encrypted-send.spec.ts
  - id: openwiki-source-1b82d136ca20e5433cedc6f2
    resource: repo://test/modules/message/mentions.spec.ts
  - id: openwiki-source-b0af9694a88ae2b503ece494
    resource: repo://test/modules/message/receipts.spec.ts
  - id: openwiki-source-772b0431e62f3628fd82999e
    resource: repo://test/modules/message/search-fallback.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-02T05:22:49.699Z" }
---

# 消息发送闸门、回执扇出与焚毁计时 — 端到端流程

消息是这个系统里唯一「一条写入、多条读出」的实体：`MessageService` 一次性负责写入校验、回执扇出、实时广播、离线推送、分页视图、搜索与已读水位线。本页沿一条消息的生命周期走完全程，重点放在**哪些门是必须通过的**、**哪些字段绝不能出现在广播体里**，以及代码里几个真实踩过的坑。

焚毁时长本身的领域语义（归属哪个方向、`destroy_at` 公式、消费窗口）由 [焚毁语义](../concepts/burn-semantics.md) 定义；标记→确认→真删除的后半程见 [焚毁销毁生命周期](burn-destruction-lifecycle.md)；房间与事件名总表见 [实时事件](../architecture/realtime-events.md)；推送侧的完整决策链见 [离线推送 — 极光](../integrations/push-jpush.md)；通话信令本身见 [通话信令](call-signaling.md)。

## 端点地图

`MessageController`（`@Controller('messages')`，全局前缀 `api/v1`）把 14 个端点全部交给同一个 service，`user.deviceId` 由 JWT 守卫注入、不接受请求体传入：

| 方法与路径 | 作用 | 关键点 |
|---|---|---|
| `POST /messages` | 发送 | controller 解析默认 ttl，service 做全部校验；**DTO 不接受 `type='call'`** |
| `GET /messages/search` | 全局搜索 | **必须声明在 `GET :conversationId` 之前** |
| `GET /messages/:conversationId/pending-destroy` | 待确认真删除列表 | 转交 `DestroyService` |
| `POST /messages/:conversationId/destroy-ack` | 确认真删除 | 两阶段销毁的阶段② |
| `GET /messages/:conversationId` | 会话历史分页 | 焚毁视图 + 墓碑合并 |
| `GET /messages/:conversationId/search` | 会话内搜索 | 纯 `LIKE`，不含焚毁/加密消息 |
| `PATCH /messages/:id/original-file` | 补传原图 | 仅发送者、仅从 `NULL` 补一次 |
| `PUT /messages/:id` | 编辑 | 48 小时限制、焚毁消息禁止 |
| `POST /messages/:id/recall` | 撤回 | 48 小时限制 |
| `POST /messages/:id/reveal` | 点开查看 | 首次点开启动该用户倒计时 |
| `POST /messages/:id/consume` | 音视频消费 | 幂等，提前焚毁 |
| `POST /messages/:id/read` | 整段/到某条已读 | 跳过未 reveal 的焚毁与未查看的加密消息 |
| `POST /messages/:conversationId/read-messages` | 按 id 已读 | 最多 200 条，只动列出的条目 |
| `GET /messages/:id/receipt` | 回执列表 | 单次 JOIN，带 `is_sender` |

### 路由顺序：`search` 必须写在参数路由之前

NestJS 按**声明顺序**匹配路由。代码在 `searchGlobal` 上保留了一条显式警告：如果把 `@Get('search')` 放到 `@Get(':conversationId')` 之后，请求会被动态参数吞掉，表现为 404 或空列表。同一约束也适用于 `:conversationId/pending-destroy`、`:id/receipt` 这些带静态后缀的路径——它们之所以安全，是因为 `:conversationId` 的单段匹配无法吞掉多段路径。

新增端点时最安全的做法是：**静态段越多的路由越靠上**，任何 `@Get('<字面量>')` 都放在 `@Get(':param')` 之前。

## 发送：POST /messages

### controller 侧：ttl 短路解析

`send()` 只做一件事——决定「这条消息用哪个焚毁时长」：

```ts
const resolvedTtl =
  dto.burn_ttl_seconds == null && dto.destroy_at == null
    ? await this.burnSetting.resolveTtlForSend(user.userId, dto.conversation_id)
    : undefined;
```

只有新协议字段 `burn_ttl_seconds` 与旧客户端的 `destroy_at` **都**缺省时才查询设置表，否则保留「这一条临时指定」的语义。`resolveTtlForSend` 复用与 `GET /burn-settings/conversations/:cid` 完全相同的优先级（私聊按人 → 群/频道按会话 → 全局默认 → `none`），因此入会话时展示的时长和实际生效的时长不会漂移。**服务端内部**直接调 `sendMessage` 的路径（目前只有 `CallService.writeRecord`）不经过 controller，因此既不解析设置、也不会继承任何人的焚毁偏好。

### service 侧：校验闸门

`sendMessage` 的校验按「越便宜越先」和「越危险越先」混合排序，任何一关不过都**不会落库**。下面的时序图覆盖了全部闸门与随之发生的副作用。

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant Ctrl as MessageController
    participant BS as BurnSettingService
    participant MS as MessageService
    participant DB as MySQL
    participant GW as EventsGateway
    participant Push as PushService
    participant JP as JpushProvider

    C->>Ctrl: POST /messages (SendMessageDto)
    Ctrl->>BS: resolveTtlForSend(userId, conversationId) 仅当 ttl 与 destroy_at 都缺省
    BS-->>Ctrl: 生效 ttl 或 null
    Ctrl->>MS: sendMessage(params, deviceId 取自 JWT)
    MS->>DB: assertMember(conversation_id, sender_id)
    alt 非成员
        MS-->>C: 403
    end
    MS->>DB: 读 conversation
    alt 会话已解散
        MS-->>C: 403
    else e2e_mode=1 且 state 不等于 2 或设备未绑定
        MS-->>C: 403 E2E_STATE_INVALID 或 E2E_NOT_BOUND_DEVICE
    else channel 且 role 不是 owner
        MS-->>C: 403 频道仅频道主可发布
    end
    MS->>DB: 读成员列表
    Note over MS: mentions 只保留成员 uid 并去重
    Note over MS: 加密三态校验 全填或全空 否则 400
    Note over MS: 文本需 content 但加密消息豁免 非文本需 file_url 但 call 豁免
    Note over MS: 私密会话必须加密 但 type=call 豁免
    MS->>DB: INSERT messages (content 加密时强制 占位)
    MS->>DB: UPDATE conversations.last_message_at
    MS->>DB: INSERT message_receipts 全体成员各一条 发送者 is_read=1
    MS-)GW: emitConversationEvent(message:new, 焚毁时经 maskBurnMessage)
    MS-)GW: emitConversationEvent(conversation:updated, reason=message)
    MS-)Push: notifyNewMessage (void 不 await, e2e_mode=1 时跳过)
    Push->>DB: pickOffline(devices.is_online)
    Push->>JP: pushToUsers(脱敏文案)
    MS-->>C: savedMsg
```

图：`POST /messages` 的校验闸门、回执扇出、两种 WS 事件与 fire-and-forget 推送。

逐关说明：

1. **成员身份**（`assertMember`）：非成员发消息是历史漏洞的修复点，直接 403。
2. **会话状态**：`dissolved_at` 非空 → 403「群组已解散，不能再发送消息」。
3. **私密会话设备绑定**：`e2e_mode === 1` 时要求 `e2e_state === 2`，且 `deviceId` 必须等于 `e2e_device_a` 或 `e2e_device_b`；`deviceId` 缺失一律 fail-closed。私密会话的完整语义见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)。
4. **频道广播规则**：`type === 'channel'` 且成员角色不是 `owner` → 403「频道为广播模式，仅频道主可以发布内容」。订阅者只读。
5. **@提及过滤**：成员列表一次查询两用——既用于 `mentions` 过滤，也用于落库后建回执。`new Set(params.mentions)` 去重后只保留 `memberUids` 里的 uid，因此伪造的 uid 会被静默丢弃；全部非法时落库为 `[]`。`mention` 的 uid 属成员关系元数据，不在加密范围内，所以加密消息也照常透传。
6. **加密三态**：`sender_ephemeral_pubkey` / `cipher_nonce` / `cipher_text` 必须**同时提供或同时缺省**，半加密状态 400「加密字段不完整」。判定用的是「三者都非空才算加密」，所以只填一个空串也落入三态检查。
7. **内容必填**：`type === 'text'` 需要 `content`，但 `isEncrypted` 时豁免（密文在 `cipher_text`）。
8. **附件必填**：非文本消息必须有 `file_url`，**`type === 'call'` 例外**（服务端摘要没有附件）。
9. **私密会话强制加密**：`e2e_mode === 1` 且未加密 → 400 `E2E_ENCRYPTION_REQUIRED`，**例外是 `type === 'call'`**。

DTO 层的校验在管道里先行一步：`type` 限定为 `text/image/voice/video/file`，公钥必须是 44 字符 base64（`^[A-Za-z0-9+/]{43}=$`），nonce 必须是 16 字符 base64（12 字节），`mentions` 最多 50 个 UUID v4，`media_duration_seconds` 限定 1~7200。全局 `ValidationPipe({ whitelist: true })` 会**静默丢弃**未声明字段——`SendMessageDto.destroy_at` 之所以必须保留，正是为了让 2026-09-09 之前的老 APK 发的焚毁消息不至于退化成永久消息。

**注意公开 DTO 的 `type` 枚举至今不含 `'call'`**（`@IsIn` 与 Swagger `enum` 都是那五个值），所以客户端无法通过 `POST /messages` 伪造一条通话记录。`'call'` 只存在于 `Message['type']` 联合类型里，且唯一生产者是服务端内部的 `CallService.writeRecord`——`sendMessage` 的 `params.type` 是宽 `string`，落库时才 `as Message['type']`。要放开客户端发送，改的是 DTO，但那是产品决策。

### `type='call'`：服务端生成的通话摘要

通话记录不是独立实体，而是 `CallService` 调 `MessageService.sendMessage({ type: 'call' })` 写的一条**普通消息**，因此自动继承回执扇出、`message:new` 广播与推送链路。

**谁写入**：`finish()`（挂断 / 超过最大时长 / 对端下线 / 会话关闭）与 `markRejected()`（拒接 / 忙线 / 振铃超时）在落完 `calls` 行后调用 `writeRecord(call)`，以**主叫身份**写入：`conversationId = call.conversation_id`、`senderId = call.caller_user_id`、`deviceId = call.caller_device_id`，不带 `burnTtlSeconds` / `destroyAt`，也不带任何加密字段。

```mermaid
sequenceDiagram
    autonumber
    participant Call as CallService
    participant MS as MessageService
    participant DB as MySQL
    participant GW as EventsGateway
    participant Push as PushService

    Call->>Call: finish 或 markRejected 落 calls 行并推 call:ended 或 call:rejected
    Call->>Call: writeRecord 取 label 与 formatDuration 生成摘要文本
    Call->>MS: sendMessage type=call senderId=主叫 deviceId=主叫设备 content=摘要
    alt 任一闸门失败 例如会话已被并发关闭
        MS-->>Call: 抛出异常
        Call->>Call: catch 只 warn call record skipped 信令不失败
    else 校验通过
        MS->>DB: INSERT messages burn_ttl_seconds=NULL destroy_at=NULL
        MS->>DB: INSERT message_receipts 全体成员 主叫 is_read=1
        MS-)GW: message:new 未马赛克 与 conversation:updated
        opt e2e_mode 不等于 1
            MS-)Push: notifyNewMessage 不 await
        end
    end
```

图：通话结束后摘要文本的生成、两处闸门例外、落库形态与后续扇出。

**文案映射**（`writeRecord` + `formatDuration`）：

| 条件 | `content` |
|---|---|
| `kind === 'video'`，其他 state | `视频通话 · m:ss`（≥1 小时为 `h:mm:ss`） |
| `kind === 'audio'`，其他 state | `语音通话 · m:ss` |
| `state === 'missed'` | `{label} · 未接听` |
| `state === 'rejected'` | `{label} · 已拒接` |
| `accepted_at` 或 `ended_at` 缺失（防御分支） | `{label} · 未接通` |

两个易错点：分钟的**不补零**（`1:05`，不是 `01:05`），只有小时位存在时才输出 `h:mm:ss`，所以源码注释里的示例 `语音通话 · 01:23` 与实际输出 `语音通话 · 1:23` 并不一致；文案里也**没有**「已接通」后缀。另外 `decline` 与 `busy` 两种原因都落到 `已拒接`（`markRejected` 只把 `timeout` 映射成 `missed`）。`test/modules/call/call.service.spec.ts` 直接断言 `/^语音通话 · 1:0\d$/`、`视频通话 · 未接听`、`语音通话 · 已拒接`，按文档示例做字符串匹配的前端会全部落空。

**sendMessage 里的两处例外**，缺任一处摘要都写不进去：

```ts
// 私密会话「必须加密」的唯一例外：call 是服务端摘要，只含时长/状态
if (conv.e2e_mode === 1 && !isEncrypted && params.type !== 'call') {
  throw new BadRequestException({ code: 'E2E_ENCRYPTION_REQUIRED', ... });
}
// 非文本消息要求附件，call 不需要 file_url
if (params.type !== 'text' && params.type !== 'call' && !params.fileUrl) {
  throw new BadRequestException(`${params.type} 消息 file_url 不能为空`);
}
```

除这两处外，其余闸门对 call 记录一视同仁：成员身份、会话未解散、私密会话设备绑定、频道 owner、加密三态都照常生效——只是这条记录的发送者身份与设备绑定都按**主叫**计算（`senderId = caller_user_id`、`deviceId = caller_device_id`），私密会话里因此依赖主叫那台绑定设备仍然有效。

**落库形态与下游后果**：`burn_ttl_seconds = NULL`、`destroy_at = NULL`，所以它不是焚毁消息——不马赛克、没有 reveal/consume 倒计时、`editMessage` 的「焚毁消息禁止编辑」拦不到它（仍受 48 小时限制）、已读 SQL 也不会跳过它（跳过条件只针对已销毁、加密与未 reveal 的焚毁消息）。`BurnScheduler` 的两条规则都命中不了它（规则②显式要求 `burn_ttl_seconds IS NOT NULL`），它的消亡由会话级动作决定，见 [焚毁语义](../concepts/burn-semantics.md)。

- **回执**：与任何消息一样给全体成员建回执，主叫那份 `is_read = 1`。「通话记录已读」与「消息已读」共用同一套水位线。
- **WS**：`message:new` 经 `emitConversationEvent` 发出，`burn_ttl_seconds` 为空所以**不做马赛克**，payload 里带完整 `content`；会话列表另收 `conversation:updated`。在 `e2e_mode = 1` 的私密会话里，这等于把一条明文摘要投到两台绑定设备的 `device:` 房间——这是设计允许的例外，摘要只含时长与状态。
- **推送**：私密会话里整条推送被 `e2e_mode === 1` 分支跳过；普通 1:1 会话里会真的推，而 `PushService.buildContent` 的 `switch` **没有 `call` 分支**，落到默认文本分支 → `张三：语音通话 · 1:23`。内容仍只是时长/状态，但它会出现在锁屏上；将来若往摘要里塞别的东西，必须同时给 `buildContent` 加 `call` 分支。
- **搜索**：摘要落在 `content` 且 `is_encrypted = 0`、`burn_ttl_seconds IS NULL`，所以会话内搜索（`LIKE`）能命中它——**包括 `e2e_mode = 1` 的会话**；全局搜索则因排除私密会话永远搜不到。

**失败语义**：`writeRecord` 用 `try/catch` 包住 `sendMessage`，失败只 `logger.warn('call record skipped call=... err=...')`，**信令主流程绝不因为写消息失败而失败**（会话可能刚被并发关闭）。代价是这两处例外若被误删，症状是「通话记录莫名其妙没有」而不是报错。相关安全边界见 [通话加密边界](../concepts/call-encryption-boundary.md)。

### 落库时被强制改写的字段

- **`content`**：`isEncrypted` 时一律写成 `'[加密消息]'`，即使调用方传了明文也不落库——服务端不见明文是硬约束。
- **`burn_ttl_seconds` / `destroy_at`**：由 `normalizeBurnTtl` 归一化后写入；`destroy_at = now + max(BURN_FALLBACK_TTL_HOURS, ttl)`，保证兜底不早于用户设定。两者都缺省 → `null`（普通消息，也是通话记录走到的分支）。
- **`mentions`**：过滤去重后的数组，从不缺省为 `undefined`。

### 回执扇出：全体成员，含发送者

```ts
await receiptRepo.save(
  members.map((m) => receiptRepo.create({
    message_id: savedMsg.id,
    user_id: m.user_id,
    is_read: m.user_id === params.senderId,
    read_at: m.user_id === params.senderId ? now : null,
  })),
);
```

关键设计：**发送者也拿一条回执**。焚毁消息的计时落在回执上，发送者自己那份也必须走 `reveal` 才开始倒计时，否则「我发的这条我永远能看」。`message_receipts` 上 `(message_id, user_id)` 唯一约束保证重试不会产生重复回执。

### WS 广播与房间选择

两个事件都经 `emitConversationEvent` 发出，都不 `await`（`void`）：

- `message:new` —— 携带完整消息体，焚毁消息先过 `maskBurnMessage`；
- `conversation:updated`，`reason: 'message'` —— 让客户端刷新会话列表的 `last_message_at`。

`emitConversationEvent` 是「一条业务事件默认推给用户、必要时降级到设备」的统一入口：它先只查会话的 `id / e2e_mode / e2e_device_a / e2e_device_b`，若 `e2e_mode === 1` 且有绑定设备，就改投 `emitToDevices([e2e_device_a, e2e_device_b], ...)`（`device:{deviceId}` 房间），否则 `emitToUsers(memberIds, ...)`（`user:{userId}` 房间）。私密会话必须降级到设备房间，否则该用户的其它未绑定设备会收到「存在一条私密消息」的元数据。

注意这与 `emitToUsers` 实际投递到**用户全部在线设备**并不矛盾：`message:new` 本来就要覆盖发送者自己的其他设备。

## 马赛克契约

这是本页最不能违反的规则。`maskBurnMessage` 把内容相关字段全部清空并打上 `is_blurred: true`：

```ts
content / file_url / file_name / file_size / file_original_url
cipher_nonce / cipher_text / sender_ephemeral_pubkey
```

保留下来的只有身份与结构信息（`id`、`conversation_id`、`sender_id`、`type`、`created_at`、`burn_ttl_seconds`、`mentions` 等）。为什么 `mentions` 保留？因为它只是 uid 数组，不含内容，而「有人@我」的提醒不受马赛克影响（`mentions.spec.ts` 专门钉死这条）。

同一契约在四条**出口**上都成立，改动任一条出口都要同步其余三条：

| 出口 | 规则 |
|---|---|
| WS `message:new`（发送时） | `burn_ttl_seconds` 非空 → 过 `maskBurnMessage` |
| 列表视图 `applyBurnView` | 未 reveal → 马赛克；已 reveal 未到期 → 完整内容 + `burn_at` + `remain_seconds`；已到期 → 整条不返回 |
| 墓碑视图 `tombstoneOf` | 已焚毁/已真删：所有内容字段 `null`，`is_destroyed / is_burned` 为 `true` |
| 离线推送 `buildContent` | 焚毁 → 「你有一条阅后即焚消息」；加密 → 「你有一条加密消息」；附件 → 「[图片] 张三」；文本 → 前 30 字 |

加密消息本身**不会**在 `message:new` 里被马赛克化——WS 推送体里带着 `cipher_text` 与 `cipher_nonce` 是正确的（客户端要解密），`content` 字段此时已经是 `[加密消息]` 占位。但**推送通知绝不能带密文或明文**，`PushService.buildContent` 在 `switch` 之前就为 `burn_ttl_seconds != null` 与 `is_encrypted` 提前返回，附件类消息也只输出 `[图片] 张三` 这类标签。

`consume` 返回的同样是焚毁视图（`is_blurred: true`、`content/file_url/file_original_url` 置 `null`、`burned: true`），这样即使前端把响应体直接渲染也不会泄露内容。

## 离线推送：fire-and-forget

```ts
if (conv.e2e_mode !== 1) {
  void this.push
    .notifyNewMessage({ message: savedMsg, memberIds, senderId: params.senderId })
    .catch((err: any) => this.logger.warn(`[push] notify skipped: ${err?.message || err}`));
}
```

三条约束同时成立：不 `await`（极光慢不拖慢响应）、`e2e_mode === 1` 时**根本不调用**（`alias = userId` 会覆盖全部设备，等于向未绑定设备泄露「存在一条加密消息」）、外层 `.catch` 落日志防止将来改动把异常吞掉。`PushService` 内部再筛「排除发送者 + 只推 `devices.is_online = 0` 的成员」，`JpushProvider` 在非 2xx / `fetch` 抛错时返回 `false` 而不抛出。

`buildContent` 的类型分派只覆盖 `image / voice / video / file`，因此 `type = 'call'` 的摘要走默认文本分支（`{display_name}：语音通话 · 1:23`）——见上文「服务端生成的通话摘要」。

## 读侧视图：列表、分页与墓碑

`listMessages` 的步骤固定为：`assertMember` → `assertDeviceAccess` → 分页查询 → 焚毁视图 → 墓碑合并。

- **默认过滤**：`is_destroyed = false` 且 `(destroy_at IS NULL OR destroy_at > now)`，即使调度器还没跑，到期消息也不会被返回。
- **`include_destroyed=1`**：先按 `is_destroyed` 或 `destroy_at <= now` 把已焚毁行拆出来直接渲染成墓碑，**剩下的才走 `applyBurnView`**——否则焚毁消息会因为回执已到期被整条丢弃，历史里就出现空洞。
- **`applyBurnView`** 入口先把 `mentions` 归一化成数组（存量行可能是 JSON `null`），再按当前用户回执决定每条消息的三种形态。
- **`attachTombstones`** 把两处数据源补回时间轴：`messages.is_destroyed = 1`（行还在）与 `message_tombstones`（行已真删）。时间窗策略是「当前页有消息取 `[最早, 最晚]`，当前页为空时取最近 `limit` 条 / `before` 之前」，最后按 `created_at` 升序合并、按 id 去重。

`remaining_seconds` 一律取 `min(burn_at, destroy_at) - now`（`effectiveRemainSeconds`），使展示的倒计时与真实存活时间在异常数据下也不矛盾。

## 已读：两种粒度

| 接口 | 语义 | 跳过规则 |
|---|---|---|
| `POST /messages/:id/read` | ≤ `up_to_message_id` 全部置已读（不传 = 整会话） | 已焚毁；`is_encrypted = 1`；焚毁消息但 `revealed_at` 仍为 `NULL` |
| `POST /messages/:conversationId/read-messages` | 只动 `message_ids` 列出的条目（≤ 200） | 不属于本会话的 id 静默忽略；已读幂等跳过 |

两者都用**单条 JOIN UPDATE** 而不是「先查全量 id 再 UPDATE」，并且刻意避开 `message_id IN (SELECT ... FROM message_receipts)` 这种写法——MySQL 1093（不能在子查询里引用正在更新的表）会直接报错。整会话版把 `r.revealed_at` 取自被更新的同一行，语义更准确还省一次查询。

两个细节值得记住：

- **`read-messages` 必须是独立端点**。如果复用 `POST /:id/read` 并把 `message_ids` 塞进去，`whitelist: true` 会静默丢弃该字段，语义退化成「整会话已读」。前端按「404 则降级到旧接口」实现，所以新端点路径不能复用。
- **只有真的把某些行从 0 翻成 1（`affected > 0`）才广播 `receipt:read`**。否则用户每次打开聊天页都会向会话其他成员推一次无效事件。

已读水位线由 `advanceLastRead` 推进，只增不减：一条带 JOIN 的 UPDATE 只在「候选消息的 `created_at` ≥ 当前水位线消息的 `created_at`，或水位线为空」时写入，避免读-改-写竞态。注意上界生效时水位线取的是**本次标记范围内**的最后一条，而不是会话最后一条，否则会把水位线错误推进到未读消息上。

## 回执查询

`GET /messages/:id/receipt` 返回**数组**（不加外层包装，老前端 `asArray(resp)` 无需改动），每条带 `is_read / read_at / revealed_at / burn_at / user_display_name / is_sender`。V6.9 把原 `GET /messages/:id/readers` 的聚合能力并入此处并删除该路由：前端用 `items.filter(r => !r.is_sender && r.is_read).length` 自行算出「3/4 已读」，同时也消灭了「每个回执查一次 users」的 N+1（100 人群聊从 101 次 SQL 降到 2 次）。

## 搜索

本服务有两个搜索入口，行为差异很大：

| | `GET /messages/:conversationId/search` | `GET /messages/search` |
|---|---|---|
| 引擎 | `LIKE '%kw%'` | `MATCH(content, file_name) AGAINST (... IN BOOLEAN MODE)`，缺索引降级 `LIKE` |
| 范围 | 单个会话 | 我所在的全部会话（INNER JOIN `conversation_members`） |
| 关键词 | 非空、≤ 100 字符 | trim 后 2~64 字符；单字 400（ngram 最小切 2 字） |
| 命中字段 | 仅 `content` | `MATCH(content, file_name)` 两列都搜；摘要按类型取 `content` 或 `file_name`，都取不到时回退 `content` |
| 分页 | `before` + `limit`（≤ 200） | `page` / `pageSize`（≤ 50）+ `after` / `before` |
| 返回 | 消息数组（升序） | `{ list, total, page, pageSize }`，每项含 `content_snippet` |

两者共享的**保护性过滤**：只搜明文（`is_encrypted = false`）、排除已焚毁（`is_destroyed` / `destroy_at`）、排除点开才焚（`burn_ttl_seconds IS NULL`，否则搜索会泄露马赛克内容）、全局搜索额外排除已撤回（`is_recalled`）与 `e2e_mode = 1` 的私密会话（服务端无明文，也不应暴露消息存在性）。

推论：会话内搜索**不排除**私密会话本身（只靠 `assertDeviceAccess` 守设备），所以 `e2e_mode = 1` 会话里的明文通话摘要能被会话内搜索命中；全局搜索则永远看不到它。

### FULLTEXT → LIKE 降级（MySQL 1191）

索引 `ft_messages_search (content, file_name) WITH PARSER ngram` 由迁移 `1768100000000-AddMessagesFulltextIndex` 建立；`MATCH` 的列清单必须与索引**完全一致**，少一列、换顺序、换解析器都会得到 1191 `ER_CANT_FIND_FULLTEXT_INDEX_MATCHING_THE_COLUMN_LIST`。历史环境可能漏跑（早期只在 docs 里要求「手工执行」），所以运行时再兜一层：

```ts
try {
  rows = await qb.getRawMany();
  total = await qb.getCount();
} catch (err: any) {
  if (!MessageService.isFulltextIndexMissing(err)) throw err;
  this.logger.warn('FULLTEXT 索引 ft_messages_search 不存在，搜索降级为 LIKE（请执行 npm run migration:run）');
  qb = buildQb('like');
  rows = await qb.getRawMany();
  total = await qb.getCount();
}
```

`isFulltextIndexMissing` 同时认 `errno / code / driverError.errno` 三种位置上的 `1191` 与错误消息正则，所以驱动封装变化不会让降级失效。降级路径的两点差异：

- **转义**：`LIKE` 分支把 `\ % _` 三个字符转义（`'100%_完成'` → `'%100\%\_完成%'`），否则关键词会被当成通配符。
- **模式串来源**：`MATCH` 用的是清洗后的 `ftKeyword`（`+ - > < ( ) ~ * " @` 被替换成空格，防 BOOLEAN MODE 语法错 → 500），`LIKE` 用的是原始 `keyword`。两者都是**首词**作为 `where()` 的条件、其余全部 `andWhere()`。

其他错误（例如 1213 死锁）照常抛出，不会被静默降级掩盖。想知道索引在不在，看日志里有没有那条 warning——「搜索能返回结果」证明不了索引存在。

### `where()` 会清空 `andWhere()`：过滤条件永远不能放在最前

这是本模块最容易复发的 bug：TypeORM 的 `SelectQueryBuilder.where()` **会清空已有的 wheres**，所以 `buildQb` 里 `MATCH` / `LIKE` 必须在第一次 `where()` 写下，之后全部用 `andWhere()`。反过来写会把「加密 / 焚毁 / 撤回 / 已销毁 / 私密会话」这些保护性过滤全部丢掉——历史上真的出现过「搜索结果里出现焚毁消息」。

`search-fallback.spec.ts` 用断言把这条钉死：`where` 只允许被调用一次，且 `MATCH`（或 `LIKE`）在 `where`、五个过滤字段全在 `andWhere` 的 SQL 里。任何重构 `buildQb` 的人都应先跑这组用例。

### 摘要生成

`buildSnippet` 在关键词首个命中位置前后各取 15 个 **Unicode 码点**（`Array.from` 切片，emoji / 代理对安全），越界补 `…`；未直接命中完整关键词（多词 OR 命中分词组合）时兜底截前 34 个码点。这里刻意不用 SQL `SUBSTRING`，它对 4 字节字符有截断风险。

## 编辑、撤回、补传原图

三个写操作都要求发送者本人，并都被 `assertDeviceAccess` 保护（私密会话只有绑定设备可用）：

- **编辑**：48 小时内；已撤回 400；**焚毁消息禁止编辑**（内容只在点开时下发，编辑会破坏「点开才焚」的计时语义）。
- **撤回**：48 小时内；成功后广播 `message:recalled`，前端把气泡就地换成灰条。
- **补传原图**：仅允许从 `NULL` 补填一次（防覆盖篡改）；已撤回或已焚毁 400。

## 失败语义与需要知道的不一致

- **广播失败绝不影响写入**：`emitToUsers` / `emitToDevices` 内部 `try/catch` 只记日志，业务侧统一 `void`，REST 响应不依赖实时层。
- **`consume` 与 `edit` / `recall` 走的是 `emitToUsers` 而非 `emitConversationEvent`**：`message:consumed`、`message:edited`、`message:recalled` 三个事件会把元数据推给私密会话成员的全部在线设备，与 `emitConversationEvent` 的「私密会话只推绑定设备」原则不一致（`message:new` 与 `receipt:read` 是正确的）。改动这几个事件时应先修房间选择，再加新字段。
- **`message:new` 对加密消息不做马赛克**：推送体里带 `cipher_text` 是设计如此，但任何新增的「预览」类字段都必须先判断 `is_encrypted`。
- **`receiveReceipt` 与已焚毁互斥**：`getMessageReceipts` 对 `is_destroyed` 的消息直接 404，不再提供回执。
- **通话记录是「悄悄失败」的**：`writeRecord` 吞异常，所以 `sendMessage` 里那两处 `type !== 'call'` 例外一旦被删或写错，没有任何报错，只有「通话记录消失」。

## 聚焦测试

| 用例 | 钉住的契约 |
|---|---|
| [`test/modules/message/encrypted-send.spec.ts`](../../test/modules/message/encrypted-send.spec.ts) | 明文老路 / 全填加密路 / 半填 1 与 2 字段 → 400 / 加密 + `burnTtlSeconds=5` 组合（`destroy_at` 落在 24h 兜底）/ 加密路径不传 `content` 时强制占位；`emitToUsers('message:new', ...)` 的 payload 形状 |
| [`test/modules/message/mentions.spec.ts`](../../test/modules/message/mentions.spec.ts) | 非成员 uid 过滤、重复去重、缺省落 `[]`、WS 推送体带 `mentions`、焚毁马赛克化后 `mentions` 仍保留、加密 + `mentions` 组合 |
| [`test/modules/message/receipts.spec.ts`](../../test/modules/message/receipts.spec.ts) | 返回数组而非包装对象、`is_sender` 标记、50 条回执仅 1 次查询、已焚毁/不存在 404、非成员 403 |
| [`test/modules/message/search-fallback.spec.ts`](../../test/modules/message/search-fallback.spec.ts) | 1191 → `LIKE` 重试、索引正常只查一次、其他错误照抛、`% _` 转义、`where` 只调一次且五个保护性过滤都在 `andWhere` |
| [`test/modules/call/call.service.spec.ts`](../../test/modules/call/call.service.spec.ts) | 通话记录文案三条分支（`语音通话 · 1:0x`、`视频通话 · 未接听`、`语音通话 · 已拒接`）、已结束再挂断幂等不重复写记录；但 `MessageService` 在这里是 **stub**，`sendMessage` 中 `type='call'` 的两处例外本身没有被这组用例覆盖 |

未覆盖的相邻面：`sendMessage` 的频道/解散/私密会话三条 403 分支、`type='call'` 的两处例外、`applyBurnView` 的三态渲染、`attachTombstones` 的时间窗策略，目前只有 `src/modules/message/burn.scheduler.spec.ts`、`destroy.service.spec.ts` 与 `call.service.spec.ts` 间接覆盖。改动这些分支时建议补用例，详见 [测试策略](../testing/test-strategy.md)。

相关页面：[实时事件](../architecture/realtime-events.md) · [焚毁语义](../concepts/burn-semantics.md) · [焚毁销毁生命周期](burn-destruction-lifecycle.md) · [通话信令](call-signaling.md) · [通话加密边界](../concepts/call-encryption-boundary.md) · [私密会话与设备绑定](../concepts/secret-chat-device-binding.md) · [离线推送 — 极光](../integrations/push-jpush.md) · [持久化模型](../architecture/persistence-model.md)
