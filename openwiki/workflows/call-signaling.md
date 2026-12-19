---
type: workflow
title: 通话信令工作流 — 1:1 语音/视频的建单、状态迁移与拆除
description: 1:1 音视频通话的端到端执行路径：7 个 HTTP 信令接口与限流、ringing→active→ended/rejected/missed 状态机及其 409 守卫、发起时的八道有序闸门（会话存在 / 成员 / 未解散 / 仅 1:1 / 私密会话已建立 / 绑定设备 / 被叫设备选择含 V7.1 反向呼叫修复 / 忙线）、5 个 call:* WS 事件的设备房间扇出、每分钟超时清理与设备下线/私密会话关闭两条强制拆除入口（设备删除路径中只有 AuthService.removeDevice 会调 endByDevice，踢人/超限/停用/管理员强制下线都不拆线），以及结束时落库的 type='call' 摘要消息与错误码词汇表。
tags: [call-signaling, call-state-machine, ws-events, device-selection, busy-check, cron-cleanup, call-record, error-codes, workflow]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-19T13:49:47.487Z
sources:
  - id: openwiki-source-cc0b101db5f3a323263f5adc
    resource: repo://docs/CALL_ENCRYPTION.md
  - id: openwiki-source-2af3421ebc474ea55fea8a3b
    resource: repo://openapi.yaml
  - id: openwiki-source-0b835da2a1363844e36bb071
    resource: repo://src/database/migrations/1768300000000-AddCalls.ts
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-e00680ea691cefc47e6be250
    resource: repo://src/modules/call/call.constants.ts
  - id: openwiki-source-e4cde3030979011109e061e9
    resource: repo://src/modules/call/call.controller.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-bfd70ba958cc4ad8a6a63901
    resource: repo://src/modules/events/events.gateway.ts
  - id: openwiki-source-eceed436240c2c225f21f376
    resource: repo://src/modules/events/events.types.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-6f310ef2539c2805ae18251e
    resource: repo://test/common/auth-cache-invalidation.spec.ts
  - id: openwiki-source-6f406b7369f6be0a972a45ea
    resource: repo://test/modules/auth/session-policy.spec.ts
  - id: openwiki-source-62d1e4c91f9ac93591b6e58c
    resource: repo://test/modules/call/call.service.spec.ts
  - id: openwiki-source-943ccaa36af05df4df72b28c
    resource: repo://test/modules/secret-chat/logout.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-19T13:49:47.487Z" }
---

# 通话信令工作流 — 1:1 语音/视频的建单、状态迁移与拆除

通话子系统（V7.0 / V7.1）在架构上只有一句话：**HTTP 进、WebSocket 出**。客户端 → 服务端的所有动作都是 `POST /api/v1/calls/...`（与全站 REST 惯例一致，可鉴权、可限流、可审计），服务端 → 客户端的所有结果都经 `device:{deviceId}` 房间推送 5 个 `call:*` 事件。服务端自己不解析 SDP/ICE、不参与 `call_key` 派生——这条安全边界在 [通话加密边界](../concepts/call-encryption-boundary.md) 里单独论证，本页只讲**执行路径**：谁在什么条件下能建单、状态怎么走、谁在什么时候被强制拆除、最后留下了什么记录。

涉及代码：[call.controller.ts](../../src/modules/call/call.controller.ts)（7 个 HTTP 入口 + 限流）、[call.service.ts](../../src/modules/call/call.service.ts)（状态机、权限闸门、选设备、超时清理、写记录）、[call.constants.ts](../../src/modules/call/call.constants.ts)（状态/原因枚举与两个超时开关）、[dto/index.ts](../../src/modules/call/dto/index.ts) 与 [dto/response.ts](../../src/modules/call/dto/response.ts)（请求体形状与 `CallView` / `CallSignalAck`）、[call.entity.ts](../../src/entities/call.entity.ts) 与迁移 [1768300000000-AddCalls.ts](../../src/database/migrations/1768300000000-AddCalls.ts)（唯一的状态载体）。

## 职责分层

| 层 | 做什么 | 明确不做 |
|---|---|---|
| `CallController` | 7 个路由、按接口收紧限流、把 JWT 里的 `userId` / `deviceId` 注入 service | **不接受 body 传设备 ID**：设备身份一律取自 `@CurrentUser()`（[call.controller.ts](../../src/modules/call/call.controller.ts#L31-L37)） |
| `CallService` | 权限闸门、被叫设备选择、忙线判定、状态落库、WS 扇出、超时清理、写通话记录 | 不解析 `payload`、不校验 `fp_mac` 正确性、不接触媒体或 TURN 密码 |
| `EventsGateway` | `emitToDevices` 把事件投到 `device:` 房间 | 无队列、无重试、未初始化 server 时静默 no-op（见 [实时事件网关](../architecture/realtime-events.md)） |
| `MessageService` | 通话记录复用普通消息的落库路径（回执 / `last_message_at` / `message:new` 推送 / 随会话删除） | 不区分来源是用户还是系统（靠 `type='call'` 豁免） |
| `TurnService` | `GET /calls/turn-credentials` 签发临时 ICE 凭据 | 与通话状态机无关（详见 [TURN / STUN 与 coturn](../integrations/turn-stun-coturn.md)） |

`CallService` 的构造函数依赖只有 `DataSource`、`EventsGateway`、`MessageService`（[call.service.ts](../../src/modules/call/call.service.ts#L43-L55)）；模块导出 `CallService` 供 `AuthService` 与 `E2eService` 反向调用（[call.module.ts](../../src/modules/call/call.module.ts#L14-L19)、[auth.module.ts](../../src/modules/auth/auth.module.ts#L12)、[e2e.module.ts](../../src/modules/e2e/e2e.module.ts#L14)）。

## 上行接口清单

| 方法 / 路径（全局前缀 `api/v1`） | 语义 | 限流（`@Throttle` default） | WS 出口 | 成功 envelope 的 `message` |
|---|---|---|---|---|
| `POST /calls` | 建单 `ringing`，选被叫设备 | 10 / 60s | `call:incoming` → 被叫那一台 | `正在呼叫` |
| `POST /calls/:id/accept` | `ringing → active`，落被叫 `eph_pub` / `fp_mac` / answer | 30 / 60s | `call:accepted` → 主叫那一台 | `已接听` |
| `POST /calls/:id/reject` | `ringing → rejected`（`decline` / `busy`） | 30 / 60s | `call:rejected` → 主叫那一台 | `已拒接` |
| `POST /calls/:id/ice` | 转发加密 ICE blob | 200 / 60s | `call:ice` → 对端那一台 | `ok` |
| `POST /calls/:id/hangup` | 挂断（振铃中 = 取消） | 30 / 60s | `call:ended` → 双方 | `已挂断` |
| `GET /calls/turn-credentials` | ICE 服务器配置（TURN 临时凭据） | 6 / 60s | — | `ok` |
| `GET /calls/:id` | 参与者查状态（重连 / 多标签对齐） | 120 / 60s | — | `ok` |

所有响应经全局 `TransformInterceptor` 包成 `{ code: 0, message, data }`（[transform.interceptor.ts](../../src/common/interceptors/transform.interceptor.ts#L8-L18)），因此客户端判断成败看 `code` 与 HTTP 状态，不看 `message` 文案。

两个容易被改坏的路由细节：

- **`turn-credentials` 必须声明在 `GET :id` 之前**，否则会被当成通话 ID 匹配（[call.controller.ts](../../src/modules/call/call.controller.ts#L91-L101)）。
- 只有 `POST /calls` **没有** `@HttpCode(200)`，其余写接口都显式声明了 200：所以建单的真实 HTTP 状态是 Nest 的 POST 默认值 **201**，而 [openapi.yaml](../../openapi.yaml#L5989-L6003) 把它写成了 `200`。前端按 `code: 0` 判成功时无感，但基于状态码做重试/断言的客户端会踩到。

限流是这次「HTTP 上行」设计的主要防滥用手段：`create` 最紧（一次呼叫就会给对端推一条 `call:incoming`，防呼叫轰炸），`ice` 最松（trickle 天然是多条短请求）。限流在全局管线中的位置见 [请求管线](../architecture/request-pipeline.md)。

## 状态机

`calls.state` 是唯一的状态载体，五个取值定义在 [call.constants.ts](../../src/modules/call/call.constants.ts#L13-L20)、表结构在迁移里以注释列明取值（[1768300000000-AddCalls.ts](../../src/database/migrations/1768300000000-AddCalls.ts#L22-L48)）。进行中的状态只有 `ringing` 与 `active`（`CALL_LIVE_STATES`），这个集合同时被忙线判定、`endByDevice`、`endByConversation`、`sweepTimeouts` 复用——改它等于同时改四处语义。

```mermaid
stateDiagram-v2
    [*] --> ringing: POST /calls
    ringing --> active: accept
    ringing --> rejected: reject decline 或 busy
    ringing --> missed: 挂断取消 / 振铃超时 / 设备下线 / 会话关闭
    active --> ended: hangup / 超长兜底 / 设备下线 / 会话关闭
    ended --> [*]
    rejected --> [*]
    missed --> [*]
```

图注：`missed` 有四个来源，只有其中之一（振铃超时）是 `sweepTimeouts` 造成的；`ended` 的四个来源里只有 `hangup` 由客户端主动触发（[call.service.ts](../../src/modules/call/call.service.ts#L336-L444)、[#L446-L503](../../src/modules/call/call.service.ts#L446-L503)）。

| 迁移 | 触发者 | `state` | `end_reason` | 推给谁的事件 |
|---|---|---|---|---|
| — → `ringing` | `create()` | `ringing` | `null` | `call:incoming`（被叫那一台） |
| `ringing → active` | `accept()` | `active` | `null` | `call:accepted`（主叫那一台） |
| `ringing → rejected` | `reject(decline\|busy)` | `rejected` | `reject` | `call:rejected`（reason 保留 `decline` / `busy`） |
| `ringing → missed` | `hangup()` 在振铃阶段 | `missed` | 入参（默认 `hangup`） | `call:ended` |
| `ringing → missed` | `sweepTimeouts()` 超时 | `missed` | `timeout` | `call:rejected(timeout)` |
| `ringing → missed` | `endByDevice()` / `endByConversation()` | `missed` | `peer_offline` / `session_closed` | `call:ended` |
| `active → ended` | `hangup()` | `ended` | 入参（默认 `hangup`） | `call:ended`（含 `duration_seconds`） |
| `active → ended` | `sweepTimeouts()` 超长兜底 | `ended` | `timeout` | `call:ended` |
| `active → ended` | `endByDevice()` / `endByConversation()` | `ended` | `peer_offline` / `session_closed` | `call:ended` |

两条非显然的映射，客户端与运维都要记住：

1. **`rejected` 的 `end_reason` 恒为 `reject`**，`decline` 与 `busy` 的区别只活在下发的 `call:rejected.payload.reason` 里，落库后无法区分（[markRejected](../../src/modules/call/call.service.ts#L453-L471)）。
2. **事件名不等于状态名**：振铃阶段被主叫取消落 `missed` 却发 `call:ended`；振铃超时落 `missed` 却发 `call:rejected`。客户端必须按事件类型 + reason 双维度处理，不能把事件名当状态。

### 409 守卫与幂等边界

状态迁移的守卫只有三处，语义各不相同：

- `accept()` / `reject()` 要求 `state === 'ringing'`，否则 409 `CALL_STATE_INVALID`（`assertState()`，[call.service.ts](../../src/modules/call/call.service.ts#L545-L550)）。被叫在超时之后才点「接听」拿到的就是这条。
- `ice()` 允许 `ringing` 与 `active`，其余 409 `CALL_STATE_INVALID`；注释文案是「通话已结束」。
- `hangup()` **不报 409，而是幂等**：状态不在 `ringing` / `active` 时直接回 `{ call_id, state: <当前状态>, pending: false }`，既不改行也不写记录（[call.service.ts](../../src/modules/call/call.service.ts#L336-L354)）。这是刻意设计——挂断是最容易被重试/重复点击的动作（客户端重连、双端同时挂断），把「已结束」当错误会让前端多一条无意义的分支。单测把它钉成 `已结束再挂断 → 幂等（不重复写记录）`（[call.service.spec.ts](../../test/modules/call/call.service.spec.ts#L340-L347)）。

`hangup()` 只校验 `assertParticipant`（是主叫或被叫之一），**不校验设备**：同一用户换任何一台在线设备都能挂断自己那一侧的通话。`accept()` / `reject()` 相反，要求 `userId === callee_user_id && deviceId === callee_device_id`（`assertCalleeDevice()`），错一台设备就 403 `CALL_NOT_BOUND_DEVICE`——这个错误码在「接听」语境下的真实含义是"你不是被叫的那台设备"，与私密会话的绑定设备校验共用了一个名字，读日志时不要混淆。

## 发起路径：八道闸门

`create()` 的校验是**有序**的，顺序决定了错误码的可观测分布：同一通不合法的呼叫可能同时违反多条规则，最终只暴露最靠前的那一条。

```mermaid
flowchart TD
    A["POST /calls"] --> B{"会话存在"}
    B -- 否 --> E1["404 CALL_NOT_FOUND 会话不存在"]
    B -- 是 --> C{"是会话成员"}
    C -- 否 --> E2["403 CALL_NOT_MEMBER"]
    C -- 是 --> D{"会话可通话"}
    D -- 已解散 --> E3["400 CALL_SESSION_CLOSED"]
    D -- 非 private 类型 --> E4["400 CALL_NOT_SUPPORTED"]
    D -- 私密会话未建立 --> E5["409 CALL_STATE_INVALID"]
    D -- 通过 --> F{"私密会话的绑定设备"}
    F -- 本设备不是 e2e_device_a/b --> E6["403 CALL_NOT_BOUND_DEVICE"]
    F -- 通过或非私密会话 --> G["确定被叫用户与被叫设备"]
    G -- 无可用在线设备 --> E7["409 CALL_PEER_OFFLINE"]
    G -- 显式 to_device_id 不属于对端 --> E8["400 CALL_DEVICE_INVALID"]
    G -- 成功 --> H{"双方或该会话已有进行中通话"}
    H -- 是 --> E9["409 CALL_BUSY"]
    H -- 否 --> I["INSERT state=ringing 并推 call:incoming"]
```

图注：闸门实现按顺序分布在 [create()](../../src/modules/call/call.service.ts#L57-L112) 与四个私有断言（[assertCallableConversation / assertDeviceAllowed / peerUserId](../../src/modules/call/call.service.ts#L144-L183)、[assertNotBusy](../../src/modules/call/call.service.ts#L250-L270)）里。

| # | 闸门 | 判据 | 失败 |
|---|---|---|---|
| 1 | 会话存在 | `conversations` 按 `dto.conversation_id` 查行 | 404 `CALL_NOT_FOUND`（message 是"会话不存在"） |
| 2 | 会话成员 | `conversation_members` 有 `(conversation_id, user_id)` | 403 `CALL_NOT_MEMBER` |
| 3 | 会话未解散 | `dissolved_at == null` | 400 `CALL_SESSION_CLOSED` |
| 4 | 仅 1:1 | `conv.type === 'private'` | 400 `CALL_NOT_SUPPORTED`（群/频道留给二期 SFU） |
| 5 | 私密会话已建立 | `e2e_mode === 1` 时要求 `e2e_state === 2` | 409 `CALL_STATE_INVALID`（复用状态码表达"私密会话尚未建立"） |
| 6 | 绑定设备 | `e2e_mode === 1` 时要求 `deviceId ∈ {e2e_device_a, e2e_device_b}` | 403 `CALL_NOT_BOUND_DEVICE` |
| 7 | 被叫设备可推导且在线 | 见下节 | 409 `CALL_PEER_OFFLINE` / 400 `CALL_DEVICE_INVALID` |
| 8 | 忙线 | 见「忙线判定」 | 409 `CALL_BUSY` |

另外 `peerUserId()` 在对端成员缺失时抛 400 `CALL_NOT_SUPPORTED`（"会话中缺少对端成员"）——这是私聊数据不完整时的兜底，和第 4 道闸门共用一个错误码。

## 选被叫设备（含 V7.1 反向呼叫修复）

被叫设备的规则分三条互斥分支，实现是 [pickCalleeDevice()](../../src/modules/call/call.service.ts#L193-L248)：

**私密会话（`e2e_mode === 1`）**——只有两台绑定设备，被叫**恒为「不是主叫那一台」的另一台**：

```
主叫 device_a → 被叫 device_b
主叫 device_b → 被叫 device_a
```

优先级是：`to_device_id` 显式指定且确实属于该会话的绑定设备 → 用它；否则按 `callerDeviceId` 反推另一台；`e2e_device_a` / `e2e_device_b` 任一为空 → 409 `CALL_PEER_OFFLINE`（"对方尚未绑定设备"）。选定后还要按 `(id, user_id = callee)` 取设备行并检查 `is_online`，任一不满足即 409 `CALL_PEER_OFFLINE`（"对方绑定设备已下线" / "对方设备当前不在线"）。

早期实现固定拿 `e2e_device_b` 当被叫，于是 device_b 那一方呼叫时把自己当成了被叫，再按 `user_id` 查不到行，误报 `CALL_PEER_OFFLINE: 对方绑定设备已下线`——**双向呼叫只能单向成功**。V7.1 的修复就是把 `callerDeviceId` 作为入参带进选择函数，反推另一台（[call.service.ts](../../src/modules/call/call.service.ts#L185-L192) 的注释明确写了这一点）。回归测试覆盖了四个方向：device_a 呼、device_b 呼、显式指定对端、显式指定第三方设备时回落（[call.service.spec.ts](../../test/modules/call/call.service.spec.ts#L199-L284)）。

**普通会话 + 显式 `to_device_id`**——按 `(id, user_id = callee)` 查；查不到 400 `CALL_DEVICE_INVALID`（"目标设备不存在"），查到但 `is_online` 为假则 409 `CALL_PEER_OFFLINE`。注意这里只接受**对端用户的设备**：传自己的另一台设备会得到 `CALL_DEVICE_INVALID`（私密会话则静默回落到另一台绑定设备，不报错）。

**普通会话 + 未指定**——`is_online = 1` 且属于对端用户的设备中，按 `last_active_at IS NULL ASC, last_active_at DESC` 取一台：最近活跃的优先，"从没活跃过"的排最后。没有在线设备 → 409 `CALL_PEER_OFFLINE`（"对方当前不在线"）。

这条链路解释了为什么「对方离线」在建单阶段就是硬失败而不是排队：`call:incoming` 只能投到 `device:` 房间，房间里有活 socket 才有人收到，服务端既没有离线队列也没有 `PushService` 兜底（[events.gateway.ts](../../src/modules/events/events.gateway.ts#L174-L189)）。离线推送缺口见 [实时事件网关](../architecture/realtime-events.md)。

## 忙线判定

`assertNotBusy(callerUserId, calleeUserId, conversationId)` 是通话唯一的多方约束执行点，语义是「三方任一维已有进行中的通话就算忙」（[call.service.ts](../../src/modules/call/call.service.ts#L251-L270)）：

```
WHERE state IN ('ringing', 'active')
  AND ( caller_user_id IN (caller, callee)
     OR callee_user_id IN (caller, callee)
     OR conversation_id = :conversationId )
```

三个条件写进**一条** `OR` 查询、只取 `getOne()`，因此命中哪一维都返回同一个 409 `CALL_BUSY`（"当前已有进行中的通话"）。几个必须知道的性质：

- **是用户级而非设备级**：同一用户另一台设备上有 `ringing` 通话，本设备就再也发不起第二通。`CALL_LIVE_STATES` 一旦被改动（比如有人把 `rejected` 也算"进行中"），四条链路（忙线、两条 `endBy*`、sweeper）同时变语义。
- **会话维条件在 1:1 下几乎冗余**（私聊只有两个成员，会话里有活跃通话必然意味着这两个用户之一忙），但它防的是数据不一致的历史行，不要顺手删。
- **对调用方不具可分辨性**：前端拿到 `CALL_BUSY` 无法判断是"我被占用"还是"对方被占用"，只能统一提示。
- **顺序在选设备之后**：被叫设备离线时先得到 `CALL_PEER_OFFLINE`；也就是说「对方忙且某台设备显示离线」时会报离线。想先报忙线就得把 `assertNotBusy` 提到 `pickCalleeDevice` 之前，那是行为变更而非重构。
- **检查与建单之间没有锁、也没有唯一索引**（`create()` 不做事务，`calls` 表也没有针对 `state` 的唯一约束）：两个用户的 `POST /calls` 若在同一瞬间各自通过检查，理论上会留下两行 `ringing`。当前的兜底只有 `sweepTimeouts` 的超时回收；要真正消除竞态需要事务内的 `SELECT ... FOR UPDATE` 或一张"活跃通话"唯一键表。

## WS 扇出

5 个事件全部经 `emitToDevices`（不是 `emitToUsers`）发出，收件人就是 `calls` 行上的 `caller_device_id` / `callee_device_id`：

| 事件 | 目标设备 | 触发点 |
|---|---|---|
| `call:incoming` | `[callee_device_id]` | `create()`，带 `from_user`、`eph_pub`、`fp_mac`、加密 offer |
| `call:accepted` | `[caller_device_id]` | `accept()`，带被叫 `eph_pub` / `fp_mac` / 加密 answer |
| `call:rejected` | `[caller_device_id]` | `reject()` 与 `markRejected()`（含 `expireRinging()` 的 `timeout`） |
| `call:ice` | 对端那一台（主叫↔被叫互推） | `ice()` |
| `call:ended` | `[caller_device_id, callee_device_id]` | `finish()`：`hangup()` / `endByDevice()` / `endByConversation()` / 超长兜底 |

`ice()` 的目标推导是 `deviceId === caller_device_id ? callee_device_id : caller_device_id`：它假设调用者一定是行上的两台设备之一。若某用户用**第三台**设备（既非主叫设备也非被叫设备）发 ICE，blob 会被推回主叫设备而不是对端——属于当前实现的隐含前提，扩展多设备接听时必须先改这里。

事件 payload 的完整字段、以及与 `message:*` 事件"必带 `conversation_id`"惯例相反（只有 `call:incoming` 带 `conversation_id`）的差异，见 [实时事件网关](../architecture/realtime-events.md)。

## 端到端时序

```mermaid
sequenceDiagram
    autonumber
    participant CA as 主叫设备
    participant API as CallController
    participant SVC as CallService
    participant DB as calls 表
    participant GW as EventsGateway
    participant CB as 被叫设备
    CA->>API: POST /calls 带 eph_pub fp_mac 加密 offer
    API->>SVC: create(userId, deviceId, dto)
    SVC->>DB: 查会话 与 成员 与 绑定设备 与 忙线
    SVC->>DB: INSERT state=ringing
    SVC->>GW: emitToDevices call:incoming 到 callee_device_id
    GW-->>CB: call:incoming 原样带 eph_pub fp_mac payload
    API-->>CA: code 0 message 正在呼叫 data pending=true
    CB->>API: POST /calls/:id/accept 带自己的 eph_pub fp_mac answer
    API->>SVC: accept(callId, userId, deviceId, dto)
    SVC->>DB: UPDATE state=active 落 callee 字段与 accepted_at
    SVC->>GW: emitToDevices call:accepted 到 caller_device_id
    GW-->>CA: call:accepted 原样带加密 answer
    CA->>API: POST /calls/:id/ice
    SVC->>GW: emitToDevices call:ice 到对端设备
    CA->>API: POST /calls/:id/hangup
    SVC->>DB: UPDATE state=ended end_reason=hangup 落 ended_at
    SVC->>GW: emitToDevices call:ended 到双方设备
    SVC->>DB: MessageService.sendMessage type=call 写摘要记录
```

图注：服务端在整条链路上只做「鉴权 + 状态机 + 原样转发」；`call:incoming` / `call:accepted` 里的 `eph_pub`、`fp_mac`、`payload` 逐字节透传，客户端靠自己派生的 `call_key` 解密与校验（[call.service.ts](../../src/modules/call/call.service.ts#L57-L112)、[#L273-L301](../../src/modules/call/call.service.ts#L273-L301)）。

`sweepTimeouts` 与两条 `endBy*` 会在任意时刻插入这条时序的中间态：例如 `active` 的通话可能直接变成 `ended(reason=peer_offline)`，客户端不应假设"我发过 hangup 就一定由我结束这通通话"。

## 三条强制拆除入口

| 入口 | 触发者 | 选中范围 | `ringing` 行的终态 | `active` 行的终态 | 失败处理 |
|---|---|---|---|---|---|
| `sweepTimeouts()` `@Cron('* * * * *')` | `ScheduleModule`（每分钟） | `state='ringing' AND created_at < now - CALL_RING_TIMEOUT_SECONDS`；`state='active' AND accepted_at < now - CALL_MAX_HOURS`；每桶 `limit(100)` | `missed` + `call:rejected(timeout)` | `ended` + `call:ended(timeout)` | 进程内 `sweeping` 标志防重入，`finally` 复位 |
| `endByDevice(deviceId)` | `AuthService.removeDevice()`（**唯一调用点**；`logout()` 也经它） | `caller_device_id = d` **或** `callee_device_id = d` 的进行中通话 | `missed` | `ended` | 调用方 `try/catch` + `console.warn` |
| `endByConversation(conversationId, reason)` | `E2eService.hardDelete()` 的第 ⓪ 步 | 该会话上的进行中通话 | `missed` | `ended` | 调用方 `try/catch` + `logger.warn` |

三条入口最终都落在同一个 `finish()` 上（`endBy*`）或 `markRejected()`（超时）：前者推 `call:ended` 并写记录，后者推 `call:rejected` 并写记录。返回被结束的通话数，便于调用方日志。

**调用方的 try/catch 不是防御性冗余，而是有意的解耦**：

- `AuthService.removeDevice()` 先删除 `devices` 行，再 `await this.callService.endByDevice(deviceId)`，包在 `try/catch` 里只打 `console.warn`（[removeDevice](../../src/modules/auth/auth.service.ts#L300-L326)，其中 `endByDevice` 调用在 [#L303-L308](../../src/modules/auth/auth.service.ts#L303-L308)）。设备下线是用户可见的主流程，通话清理失败绝不能让它 5xx（设备下线 / 退出的完整链路见 [认证与设备会话](./auth-and-device-sessions.md)）。
- `E2eService.hardDelete()` 把 `endByConversation(conversationId, 'session_closed')` 放在**第一步**（删附件、回执、消息之前），同样包在 `try/catch` 里（[e2e.service.ts](../../src/modules/e2e/e2e.service.ts#L627-L632)）。顺序很关键：通话必须先结束（此时会话行还在，记录消息才写得进去），随后 `hardDelete` 的删消息循环会连同刚写下的那条记录一起物理删除——即「私密会话关闭时通话记录不会留存」在实现上是顺序自然的结果（六种关闭触发见 [私密会话生命周期](./secret-chat-e2e.md)）。

拆除链路里两个时序细节值得记住：

1. `removeDevice()` 里 `endByDevice` 先跑，`closeSecretChatsBoundTo`（→ `hardDelete` → `endByConversation`）后跑；后者对已结束的通话是空操作，因此**设备下线导致的通话终态 reason 是 `peer_offline` 而不是 `session_closed`**。
2. 若设备下线导致 caller 侧的 `caller_device_id` 已从 `devices` 表删除，随后 `writeRecord()` 在私密会话里会因"非绑定设备"被 `MessageService` 拒绝（`E2E_NOT_BOUND_DEVICE`）——这也被 `writeRecord` 自己吞掉了。

`sweepTimeouts` 的单实例局限写在代码注释里：`sweeping` 只是进程内标志，多实例部署需要 Redis 锁；当前 WS 推送同样是进程内的，所以暂时不引入（[call.service.ts](../../src/modules/call/call.service.ts#L400-L444)）。

### 只有 `removeDevice` 会拆线

`endByDevice` 在全仓库只有一个调用点：`AuthService.removeDevice()`（[auth.service.ts](../../src/modules/auth/auth.service.ts#L303-L308)）。其余五条设备删除路径都只回收私密会话并删设备行，**不碰通话**：

| 删除路径 | 实现位置 | 删行前后的动作 | 调 `endByDevice` |
|---|---|---|---|
| 用户下线某台设备 `POST /auth/devices/:deviceId/offline` | `AuthService.removeDevice`（[#L300-L326](../../src/modules/auth/auth.service.ts#L300-L326)） | 删行 → `endByDevice` → `closeSecretChatsBoundTo` + 删设备公钥 → 缓存失效 → `device:removed` → 审计 | ✅ |
| 退出登录 `POST /auth/logout` | `AuthService.logout`（[#L338-L350](../../src/modules/auth/auth.service.ts#L338-L350)） | 先 `closeSecretChatsBoundTo(deviceId, 'logout')`，再委托 `removeDevice` | ✅（经 `removeDevice`） |
| 单点登录踢人（`SESSION_POLICY=single`） | `applySessionPolicy`（[#L423-L442](../../src/modules/auth/auth.service.ts#L423-L442)） | `closeSecretChatsOf` → 删行 → 缓存失效 → `session:conflict` | ❌ |
| 设备数超限淘汰（`MAX_DEVICES_PER_USER`） | `applySessionPolicy`（[#L455-L464](../../src/modules/auth/auth.service.ts#L455-L464)） | `closeSecretChatsOf` → 删行 → 缓存失效 → `device:removed` | ❌ |
| 账号停用 / 注销 | `AccountService.toggleAccountStatus` / `softDeleteAccount`（[#L204-L210](../../src/modules/account/account.service.ts#L204-L210)、[#L236-L240](../../src/modules/account/account.service.ts#L236-L240)） | 逐台 `closeSecretChatsOfUser` → 批量删设备行 → 缓存失效 | ❌ |
| 管理员强制下线 | `AdminMessageService.forceOfflineDevice`（[#L525-L545](../../src/modules/admin/admin-message.service.ts#L525-L545)） | `closeSecretChatsBoundTo` → 删行 → `device:removed` → 审计 | ❌ |

因此「设备被踢 / 账号被停用时要立刻结束它正在进行的通话」目前只在用户自助下线这一条路径上成立。缺口实际落在**普通会话（`e2e_mode=0`）的通话**上：私密会话里的通话会被 `closeSecretChatsOf` / `closeSecretChatsOfUser` 顺带结束，因为 `closeSecretChatsBoundTo` 只处理 `e2e_mode = 1` 的会话、其 `hardDelete` 第 ⓪ 步正是 `endByConversation(..., 'session_closed')`（[e2e.service.ts](../../src/modules/e2e/e2e.service.ts#L510-L526)）；普通会话没有这个钩子，其中的 `ringing` / `active` 行只能靠 `CALL_RING_TIMEOUT_SECONDS` 振铃超时、`CALL_MAX_HOURS` 超长兜底，或由仍在线的另一端 `hangup` 收尾——期间被踢方收不到 `call:ended`，另一端则卡在一通无人应答（或看似仍在进行）的通话上直到超时。六条路径的完整语义对照见 [设备与在线状态](../concepts/devices-and-presence.md) 与 [认证与设备会话](./auth-and-device-sessions.md)。

## 结束后的通话记录消息

每次终态迁移（除 `hangup` 幂等早返回）都会写**一条** `type='call'` 的消息，走的是普通发消息路径 `MessageService.sendMessage`：

| 终态 | `content` |
|---|---|
| `active → ended` | `语音通话 · 1:23` / `视频通话 · 1:05:07`（`h:mm:ss` 仅在 ≥1h 时出现） |
| `ringing → missed` | `语音通话 · 未接听` / `视频通话 · 未接听` |
| `ringing → rejected` | `语音通话 · 已拒接` / `视频通话 · 已拒接`（`decline` 与 `busy` 文案相同） |
| 无 `accepted_at` 又非 missed/rejected 的兜底 | `<label> · 未接通`（`formatDuration()` 的早返回） |

实现细节（[writeRecord / formatDuration](../../src/modules/call/call.service.ts#L513-L544)）：

- **发送者恒为主叫**（`senderId = caller_user_id`、`deviceId = caller_device_id`），哪怕是被叫挂断的。这决定了记录在私密会话里要通过主叫设备的绑定校验。
- **`type='call'` 在 `MessageService` 里有两处豁免**：私密会话强制加密的规则放行它（否则系统生成的明文摘要无法落库），"非 text 类型必须有 `file_url`"的规则同样放行它（[message.service.ts](../../src/modules/message/message.service.ts#L288-L299)）。摘要是唯一允许在 `e2e_mode=1` 会话里明文落库的消息类型。
- **不设 `burn_ttl_seconds`**：记录不会按焚毁倒计时消失，它随会话被 `hardDelete` 或消息清理一起物理删除。
- **失败只记 warn 不抛出**：`catch` 里 `logger.warn('call record skipped ...')`。理由写在注释里——并发删除会话（例如私密会话刚被关闭）不能让写记录失败反噬信令主流程。
- 由于复用普通消息路径，记录同时会触发 `message:new` / `conversation:updated` 推送、为全体成员建回执、更新 `last_message_at`（非私密会话还有离线推送）。客户端因此可能先收到 `call:ended`、再收到 `message:new` 里的通话摘要，两条要能正确合并展示（`sendMessage` 的完整副作用链见 [消息发送与焚毁](./message-send-and-burn.md)）。

## 错误码词汇表

所有错误都是 `{ code: '<STRING>', message }` 形式的异常体；HTTP 状态由异常类型决定（`BadRequest` 400 / `Forbidden` 403 / `NotFound` 404 / `Conflict` 409）。对调用方而言：

| 错误码 | HTTP | 出现位置 | 对主叫/被叫意味着什么 |
|---|---|---|---|
| `CALL_NOT_FOUND` | 404 | `create()`（会话不存在）、`loadCall()`（通话不存在） | 会话或通话 ID 无效。重连后 `GET /calls/:id` 拿它说明 ID 已过期/写错，直接丢弃本地通话状态 |
| `CALL_NOT_MEMBER` | 403 | `create()`（非会话成员）、`get`/`ice`/`hangup`（非通话参与者） | 不是成员或不是这通电话的两端之一，重试无意义；`ice`/`hangup` 尤其要先确认自己确实在 `caller_user_id` / `callee_user_id` 里 |
| `CALL_NOT_SUPPORTED` | 400 | 会话类型非 `private`；或会话缺对端成员 | 本期不支持群/频道通话，用户侧应提示"当前版本仅支持 1:1 通话"；数据缺失那条属于异常数据 |
| `CALL_SESSION_CLOSED` | 400 | `create()` 时会话已解散 | 会话已解散，不能再通话（**不在设计稿的错误码清单里**，代码里确实存在） |
| `CALL_STATE_INVALID` | 409 | `create()`（私密会话未建立）、`accept`/`reject`（非 `ringing`）、`ice`（已结束） | 状态不对：最常见的是超时/被挂断后才接听，或对端已结束后还在发 ICE。前端应据此清理本地 PC 与 UI，而不是提示"重试" |
| `CALL_NOT_BOUND_DEVICE` | 403 | 私密会话发起（本设备非 `e2e_device_a/b`）、`accept`/`reject`（不是被叫那台设备） | 两个含义共用一个码：① 私密会话只能用绑定设备，换设备需重新建立私密会话；② 只能由被叫那一台设备接听/拒接（主叫设备调用也是这个码） |
| `CALL_PEER_OFFLINE` | 409 | 被叫无绑定设备 / 绑定设备离线 / 无任何在线设备 | 对端此刻不可达。因 `device:` 房间无离线队列，唯一正确的处理是提示"对方不在线"并结束本次呼叫，别轮询重试 |
| `CALL_BUSY` | 409 | `create()` 忙线判定 | 主叫、被叫或该会话已有 `ringing`/`active` 通话；错误体不区分是谁忙。前端统一按"正在通话中"提示 |
| `CALL_DEVICE_INVALID` | 400 | 普通会话里显式 `to_device_id` 不属于对端用户 | 指定的设备不是对方设备（含"选了自己的另一台"）。私密会话不会报这个码，会静默回落到另一台绑定设备 |

## 配置与运维

| 变量 | 默认 | 影响 |
|---|---|---|
| `CALL_RING_TIMEOUT_SECONDS` | 45 | 振铃多久后 `sweepTimeouts` 判 `missed` 并推 `call:rejected(timeout)`；解析失败或 ≤0 回落 45 |
| `CALL_MAX_HOURS` | 4 | `active` 通话最长时长，超过即 `ended(reason=timeout)` 兜底防僵尸通话；解析失败或 ≤0 回落 4 |

两个读取函数都是「每次调用时读 `process.env` 并做合法性回落」（[call.constants.ts](../../src/modules/call/call.constants.ts#L29-L39)），因此改环境变量不必改代码，但也不会在启动时被校验——配错的症状是「照默认值运行」。相关但独立的 ICE/TURN 变量（`STUN_URLS`、`TURN_URLS`、`TURN_SECRET`、`TURN_TTL_SECONDS`）见 [TURN / STUN 与 coturn](../integrations/turn-stun-coturn.md)。

运维上需要盯的两件事：① 日志 `call sweep: missed=N overlong=M`（每分钟一次，仅在非零时打印，能直接看出清理压力）；② `call ringing id=... / call active id=...` 两条业务日志用于交叉核对客户端上报的通话时长。

## 与设计稿的偏差 & 已知缺口

[docs/CALL_ENCRYPTION.md](../../docs/CALL_ENCRYPTION.md) 是设计稿，以下三处与当前代码不一致，**以代码为准**：

| 设计稿说法 | 代码事实 |
|---|---|
| §5：「只允许 `ringing → active`、`ringing → rejected/missed`、`active → ended`。所有其它迁移返回 409 `CALL_STATE_INVALID`」（[doc](../../docs/CALL_ENCRYPTION.md#L81-L102)） | `hangup()` 对非进行中状态**幂等返回 200**，不报 409；且 `missed` 还有一个设计稿未列出的来源——振铃阶段被挂断取消（推的是 `call:ended`） |
| §8：记录文案形如 `语音通话 · 01:23 已接通`（[doc](../../docs/CALL_ENCRYPTION.md#L170-L176)） | 实际是 `语音通话 · 1:23`：分钟不补零、没有「已接通」后缀；未接通时后缀是 `未接通`，`missed` / `rejected` 才是 `未接听` / `已拒接`（[formatDuration / writeRecord](../../src/modules/call/call.service.ts#L513-L544)） |
| §13：「单测 15 条」（[doc](../../docs/CALL_ENCRYPTION.md#L236-L252)） | [call.service.spec.ts](../../test/modules/call/call.service.spec.ts) 实有 21 个 `it`，另有 [turn.service.spec.ts](../../test/modules/call/turn.service.spec.ts) 6 个 |

设计稿并没有集中维护错误码表（`CALL_ENCRYPTION.md` 只在状态机与权限规则里散落提到 `CALL_STATE_INVALID` / `CALL_PEER_OFFLINE`），因此代码里的 `CALL_SESSION_CLOSED`（会话已解散）与 `CALL_DEVICE_INVALID`（仅普通会话、且必须是对方设备）都没有设计侧描述可对照——以上表为准。

已知实现缺口（改这几处属于**行为变更**，需要配套前端与文档）：

- **并发建单无锁**：`assertNotBusy` 是读后写，无事务、无唯一索引，极端并发下可产生双 `ringing`；只能靠 sweeper 回收。
- **`ice()` 的目标设备推导假设调用者一定在行上**（见上文），多设备接听前必须先改。
- **客户端可自定义 `end_reason`**：`HangupCallDto.reason` 允许传 `session_closed`，服务端不校验调用者身份是否真有资格用这个原因。
- **跨实例投递**：`call:*` 全部走进程内 socket.io，主被叫落在不同实例时 `call:incoming` 根本到不了对端；多实例上线前必须接 socket.io Redis adapter。
- **通话事件无离线兜底**：`emitToDevices` 无队列、无推送，主叫在 `call:accepted` 之前掉线就真的收不到，只能靠 `GET /calls/:id` 重新对齐。
- **拆线只挂在一条删除路径上**：单点登录踢人、超限淘汰、账号停用/注销与管理员强制下线都不调 `endByDevice`（它们只回收私密会话），普通会话上的通话不会收到 `call:ended`，只能等超时兜底。补齐需要把这四条路径都接上 `endByDevice`，代价是登录/账号管理链路要与通话模块共享失败面。

## 测试锚点

单测不接 DB：用替身 repository + 假 QueryBuilder 直接构造 `CallService`，断言落库对象、`emitToDevices` 的 `(event, targets, payload)` 三元组与 `MessageService.sendMessage` 的入参（[call.service.spec.ts](../../test/modules/call/call.service.spec.ts#L39-L134)）。这个模式的好处是**能断言"事件发给哪一台设备"**，而这正是 V7.1 修复的缺陷所在。

| 覆盖点 | 断言 | 位置 |
|---|---|---|
| 权限闸门 | 非成员 403、群聊 `CALL_NOT_SUPPORTED`、私密会话 pending 409、非绑定设备 403、对端离线 409、忙线 409 | [#L136-L195](../../test/modules/call/call.service.spec.ts#L136-L195) |
| 建单成功 | 落 `ringing` + `callee_device_id`，`call:incoming` 目标为被叫设备，加密 payload 原样透传 | [#L181-L194](../../test/modules/call/call.service.spec.ts#L181-L194) |
| 反向呼叫（V7.1） | a 呼→`[DEV_B]`、b 呼→`[DEV_A]`、显式指定生效、第三方 ID 回落、绑定设备缺失/离线报 `CALL_PEER_OFFLINE` | [#L199-L284](../../test/modules/call/call.service.spec.ts#L199-L284) |
| 接听/拒接/挂断 | 非被叫设备接听 403；接听落 `active` 并推 `call:accepted`；拒接写「已拒接」；挂断推含时长的 `call:ended` 并写记录 | [#L286-L347](../../test/modules/call/call.service.spec.ts#L286-L347) |
| 幂等 | 已结束后再挂断 → 不重复写记录 | [#L340-L347](../../test/modules/call/call.service.spec.ts#L340-L347) |
| 拆除 | 振铃超时 → `missed` + `call:rejected(timeout)` + 「未接听」；`endByDevice` → `peer_offline` 且推双方；`endByConversation` → `session_closed`（`ringing` 行落 `missed`） | [#L349-L421](../../test/modules/call/call.service.spec.ts#L349-L421) |

没被单测覆盖的路径：`sweepTimeouts` 本身（cron 只被间接验证——`expireRinging()` 单独测），`toView()` 的 `duration_seconds` 计算，以及控制器层的限流与路由顺序（`turn-credentials` 先于 `:id`）。改这些地方时没有测试兜底。

另一处只有替身、没有断言的链路是 `removeDevice → endByDevice`：各 auth 相关 spec（[auth-cache-invalidation.spec.ts](../../test/common/auth-cache-invalidation.spec.ts#L89)、[logout.spec.ts](../../test/modules/secret-chat/logout.spec.ts#L49)、[session-policy.spec.ts](../../test/modules/auth/session-policy.spec.ts#L92)）都只注入 `{ endByDevice: jest.fn(async () => 0) }` 让构造函数跑通，从不断言它被调用；`call.service.spec.ts` 只验证 `endByDevice()` 自身的行为。因此把 `endByDevice` 从 `removeDevice` 里删掉、或把它挪到别的位置，回归测试不会告警。
