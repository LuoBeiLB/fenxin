---
type: concept
title: 设备与在线状态 — 双轨 is_online、心跳与下线级联
description: devices 行既是 JWT 与 WS 握手的鉴权锚点，也是在线状态的唯一数据源：is_online 由 socket_count 与心跳 last_active_at 双轨写入、PresenceScheduler 兜底清扫，并被离线推送筛选与通话选被叫直接消费；删除设备行的级联进度因入口而异——六条删除路径都会先回收私密会话再删行，但只有 removeDevice/logout 会结束通话、删设备公钥。
tags: [devices, presence, heartbeat, online-status, revocation, device-deletion, call-signaling, session-policy]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-12T01:08:11.422Z
sources:
  - id: openwiki-source-26942ed0660d0a2a0f1b89b1
    resource: repo://docs/DEVICE_UA.md
  - id: openwiki-source-023eccd1264ca0acc2f6f030
    resource: repo://docs/ONLINE_PRESENCE.md
  - id: openwiki-source-cae0868f8b7258675a4a2ca7
    resource: repo://src/common/cache/auth-cache.service.ts
  - id: openwiki-source-8702013a1a0b1ec8366508d7
    resource: repo://src/common/guards/jwt-auth.guard.ts
  - id: openwiki-source-7f196e4e16292374d45df143
    resource: repo://src/common/ua/ua-parser.ts
  - id: openwiki-source-176fe1b4af39b0ef45634913
    resource: repo://src/database/migrations/1767900000000-AddDevicePresence.ts
  - id: openwiki-source-745c83e8243bcede404e0098
    resource: repo://src/entities/device.entity.ts
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-dca8032cff00afa199d061e5
    resource: repo://src/modules/admin/admin-presence.controller.ts
  - id: openwiki-source-acd473c84f08cfc0d3ad8e46
    resource: repo://src/modules/auth/auth.controller.ts
  - id: openwiki-source-79a60b5386a6e43591e22b01
    resource: repo://src/modules/auth/auth.module.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-76b180792080282088b51d99
    resource: repo://src/modules/auth/presence.scheduler.ts
  - id: openwiki-source-4afaea5a4d511c8241974098
    resource: repo://src/modules/call/call.module.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-bfd70ba958cc4ad8a6a63901
    resource: repo://src/modules/events/events.gateway.ts
  - id: openwiki-source-b22936119c2d1b66a59a14b9
    resource: repo://src/modules/keys/keys.service.ts
  - id: openwiki-source-bc657f10a08e1b3990f1cbdd
    resource: repo://src/modules/presence/presence.controller.ts
  - id: openwiki-source-ceecc4ba51d4faf54cc0a202
    resource: repo://src/modules/presence/presence.service.ts
  - id: openwiki-source-487cd2a78830f7701ca3e29f
    resource: repo://src/modules/push/push.service.ts
  - id: openwiki-source-45362568a8488c3a8ddd0aec
    resource: repo://src/modules/stats/stats.service.ts
  - id: openwiki-source-db60891c6b9970a5ef8fc782
    resource: repo://test/common/ua-parser.spec.ts
  - id: openwiki-source-6f406b7369f6be0a972a45ea
    resource: repo://test/modules/auth/session-policy.spec.ts
  - id: openwiki-source-62d1e4c91f9ac93591b6e58c
    resource: repo://test/modules/call/call.service.spec.ts
  - id: openwiki-source-126b7e8baa05ea43e33b667a
    resource: repo://test/modules/events/events.gateway.spec.ts
  - id: openwiki-source-6a06bed9d6a7dc3c625f094d
    resource: repo://test/modules/presence/presence.service.spec.ts
  - id: openwiki-source-edf6bb1282a7491be8dce4cc
    resource: repo://test/modules/secret-chat/device-cleanup.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-12T01:08:11.422Z" }
---

# 设备与在线状态 — 双轨 is_online、心跳与下线级联

在这个系统里「设备」不是一条审计日志，而是一个**鉴权主体**：访问令牌的 payload 带 `deviceId`，`JwtAuthGuard` 每次请求（缓存 miss 时）都要确认 `devices` 表里那一行仍然存在，因此删除设备行就是吊销（见 [认证与设备会话](../workflows/auth-and-device-sessions.md)）。同一行还承载在线状态、通话振铃的落点、加密密钥归属与私密会话绑定。本页讲清三件事：设备行从哪来、在线状态由谁维护又被谁消费、以及它被删除时（以及被误判在线/离线时）会发生什么。

## `devices` 行的身份与内容

`Device` 实体上挂着复合唯一索引 `idx_devices_user_device`（`user_id + device_id` 唯一）。注意这里的两个 `device_id` 不是一回事：

- `devices.id` —— 行主键（uuid），令牌 payload 里的 `deviceId`、WS 的 `device:{id}` 房间、`e2e` 绑定、`call.caller_device_id` / `callee_device_id` 用的都是它；`device:online` / `device:offline` 事件里的 `device_id` 也是它。
- `devices.device_id` —— 客户端生成并持久化的**设备指纹**，用于「同一设备重复登录不产生新行」。不同账号可以共用同一指纹（同一台物理机登录两个账号 → 两行）。管理端设备列表把它映射成 `device_fingerprint` 字段返回。

登录流程按 `(user_id, device_id)` 查已有行：命中则复用并刷新昵称/UA/在线字段，未命中才 `INSERT`。客户端没传指纹时才用 `crypto.randomUUID()` 兜底，这也意味着每次登录都会生成新设备行。

设备行的职责面很宽，远超「名字 + 类型」：

| 字段组 | 语义 |
|---|---|
| `device_name` / `device_type` | 客户端自报的**昵称**（用户可能改过），为空时用 UA 解析结果兜底 |
| `user_agent` / `browser` / `browser_version` / `os` / `os_version` | 服务端从登录请求头 UA 解析出的客观信息，UA 截断 512 字符 |
| `is_online` / `socket_count` / `online_at` / `offline_at` / `last_active_at` | 在线状态机，见下文 |
| `created_at` | 设备首次落库时间；用户侧设备列表按此倒序 |

在线列来自迁移 `1767900000000-AddDevicePresence`，UA 五列来自后续的 `1768200004000-AddDeviceUaFields`——两者是分批加的，所以「V6.2 之前创建的存量设备」UA 列必然为 `NULL`，而在线列已被同一批迁移无条件重置过。

## UA 解析：只做展示，绝不参与判定

`parseUserAgent()` 是一个零依赖的纯函数（`src/common/ua/ua-parser.ts`），登录时由 `AuthService.login` 调用，把解析结果写进设备行。它返回 `browser / browser_version / os / os_version / device_type` 五项，匹配顺序是刻意设计的：

- **浏览器**：内置/套壳浏览器先于内核匹配——微信（`MicroMessenger`）、企业微信（`wxwork`）、`QQBrowser`、`QQ`、`UCBrowser`、`HuaweiBrowser`、`MiuiBrowser`、Android WebView（`; wv` 或 `Version/4.0 Chrome/`）都在 Edge / Opera / Samsung Internet / Firefox / Chrome 之前；Safari 只有在带 `Safari/` 且不被前面拦截时才算。
- **操作系统**：HarmonyOS/OpenHarmony 必须先于 Android（鸿蒙 UA 带 Android）；iPadOS 要先于 macOS，因为它默认伪装成 `Macintosh; Intel Mac OS X 10_15`，只能靠 `Mobile/` 特征识别。
- **设备类型**：`os = iPadOS` 或含 `iPad|Tablet` 或「Android 但不带 `Mobile`」判 `tablet`；`iPhone|iPod|Android.*Mobile|Windows Phone|Mobile Safari` 判 `mobile`；桌面系统判 `desktop`；其余 `unknown`。注意 `device_type` 在登录时是「客户端自报优先、UA 兜底」，解析结果从不覆盖客户端昵称类字段。

**这五列只在登录路径写入**（`login` 的新建分支与复登录分支），心跳、WS 握手、`logout`、管理端接口都不碰它们。复登录的刷新是逐字段兜底的：`device.user_agent` 仅在新 UA 非空时覆盖，`browser` / `browser_version` / `os` / `os_version` 仅在新解析值非 `null` 时覆盖——所以一台曾经用 Chrome 登录过的设备，之后用 `curl` 之类的异常 UA 复登录，展示信息不会退化成 `Unknown`，但也**不会**跟着更新。

解析结果的可信度有硬上限，代码与文档都把话说明白了：

> **UA 可被客户端任意伪造，只能当展示信息，不能用于安全判定。** 风控、设备互信、举报定责都不能读 `browser` / `os` / `device_type`。

其余已知局限同样是展示层问题：iOS 上 Chrome/Edge/Firefox 都是 WebKit，只能靠 `CriOS` / `EdgiOS` / `FxiOS` 前缀区分，认不出就显示 Safari；Chrome 101+ UA 冻结导致版本号只剩大版本（`129.0.0.0`），所以展示串只取主版本；Windows 10 与 11 的 UA 都是 `NT 10.0`，统一显示 `10/11`；部分桌面版微信内置浏览器不带 `MicroMessenger`，会退化成 Chrome。空值或异常 UA（例如 `curl`）不抛错，返回全 `null` 的 `UNKNOWN`，`device_type` 为 `unknown`。

### `ua_display`：同一条规则的两份实现

`GET /auth/devices` 在返回每条设备时即时生成 `ua_display`（如 `"Chrome 129 · Windows 10/11"`），为 `null` 时前端回退显示 `device_name`。但拼接逻辑有两份：`ua-parser.ts` 导出了 `formatUaDisplay()`，而 `AuthService.getDevices` **没有调用它**，而是内联重写了一遍同样的规则（浏览器只取 `browser_version.split('.')[0]` 主版本、OS 带 `os_version`、两段用 ` · ` 连接、空数组回 `null`）。`formatUaDisplay()` 目前在 `src/` 内没有任何调用点。

管理端是另一套口径：`AdminMessageService.listDevices` 的 `select` 里**没有** UA 五列，只返回 `device_name`、`device_type` 与 `device_fingerprint`（= `devices.device_id`）。所以在管理台排查「这台设备到底用的什么浏览器/系统」只能查库，或让用户在自己设备的 `ua_display` 里看。

改动展示格式时必须同时改 `formatUaDisplay()` 与 `getDevices()`，否则「导出的工具函数」与「实际返回给前端的串」会漂移；`ua_display` 也没有专门的单测（UA 解析本身由 `test/common/ua-parser.spec.ts` 覆盖），改这段逻辑要自己补断言。

## 在线状态：双轨维护的 `is_online`

`is_online` 曾经只在登录时置 `true`、从不置 `false`，管理端「在线设备数」于是变成历史累计值。现在的语义是：**`is_online` 是一座带过期兜底的缓存，真值由 `socket_count` 与 `last_active_at` 两条轨道推导**。写入方有三条持续通道（另有登录时的一次性写入）：

1. **`EventsGateway.handleConnection`**（WS 握手成功后）：`socket_count + 1`，并置 `is_online = true`、`online_at = now`、`last_active_at = now`，随后广播 `device:online`。
2. **`POST /auth/devices/:deviceId/heartbeat`**（60 次/分钟限流）：刷新 `last_active_at`，置 `is_online = true`，`online_at` 只在原值为空时写入（不重置在线时长），`offline_at` 清空；返回 `{ server_time, online_ttl }` 供客户端校准。心跳存在的原因是移动端切后台/弱网会静默断连且不触发 disconnect，也可能根本不连 WS。
3. **`EventsGateway.handleDisconnect`**：`socket_count = GREATEST(socket_count - 1, 0)` 并刷新 `last_active_at`；**第二条** UPDATE 只在 `socket_count = 0 AND is_online = 1` 时置离线，`affected > 0` 才广播 `device:offline`。两条 UPDATE 都必须分开执行，否则 MySQL `SET` 子句左到右求值会让计数语义含糊。两条语句都不 `await`，各自在 `.catch` 里降级为 `logger.warn`——断连处理不能阻塞事件循环；握手未完成的连接（`client.data.deviceId` 为空）直接 `return`，不碰数据库。

`socket_count` 的存在理由是多连接：同一浏览器开三个标签页就有 3 条 socket，关掉一个不等于离线，所以在线与否不能用 0/1 表达。此外登录本身也会把复用/新建的行置 `is_online = true`（一次性、乐观写入），真正的收敛仍靠上面三条通道与下述清扫。

心跳与前两条通道都不是严格权威的——断连事件可能丢失、进程可能被杀。因此 `PresenceScheduler`（`@Cron(EVERY_MINUTE)`，作为 `AuthModule` 的 provider 注册）每分钟做一次兜底清扫。

```mermaid
stateDiagram-v2
    [*] --> Offline
    Offline --> Online : WS 握手成功 socket_count 加 1
    Offline --> Online : 心跳刷新 last_active_at
    Online --> Online : 心跳在 ONLINE_TTL_SECONDS 内
    Online --> Online : 另一标签页握手 socket_count 大于 1
    Online --> Offline : WS 断开后 socket_count 归 0
    Online --> Offline : PresenceScheduler 清扫 socket_count 为 0 且心跳过期
    Offline --> Removed : 自助下线 退出登录 强制下线
    Online --> Removed : 自助下线 退出登录 强制下线
    Offline --> Removed : 单点登录踢人 超限淘汰 停用注销账号
    Online --> Removed : 单点登录踢人 超限淘汰 停用注销账号
    Removed --> [*]
```

上图是设备记录的生命周期：`Online` 与 `Offline` 是同一行记录上的状态翻转，`Removed` 是删除行（吊销）。两条「Online → Offline」边就是维护路径——WS 断开事件（即时）与 `PresenceScheduler` 清扫（兜底，覆盖断连事件丢失导致 `socket_count` 残留）。`Removed` 的入口就是后文「吊销」一节列出的六条路径。

写入侧只有一处真值落点，读侧却有五个消费者，这是本页最重要的结构：

```mermaid
flowchart TD
    Login["login 复登录或新建行时置 true"]
    WSConn["handleConnection socket_count 加 1 并置 true"]
    HB["heartbeat 刷新 last_active_at 并置 true"]
    WSDis["handleDisconnect 计数减 1 归 0 置 false"]
    Sweep["PresenceScheduler 每分钟清扫无连接且心跳过期"]
    Col[("devices.is_online 与 last_active_at 单一真值")]
    Push["PushService.pickOffline 判在线即跳过离线推送"]
    Call["CallService.pickCalleeDevice 离线即 409 在线按 last_active_at 排序"]
    Pres["PresenceService 在线列表 批量查询 本人设备"]
    Adm["AdminMessageService 在线概览 设备列表 stale_online_devices"]
    Stats["StatsService online_devices 与 online_users"]
    Login --> Col
    WSConn --> Col
    HB --> Col
    WSDis --> Col
    Sweep --> Col
    Col --> Push
    Col --> Call
    Col --> Pres
    Col --> Adm
    Col --> Stats
```

上图左侧是 `is_online` 的全部写入者（含登录的一次性写入与清扫兜底），右侧是读这个列的消费者；改动任一写入时机都要回看右侧五个读方。

### 清扫任务的判定与批量上限

`sweepOffline()` 的条件固定为：

```sql
is_online = 1
AND socket_count <= 0
AND (last_active_at IS NULL OR last_active_at < cutoff)   -- cutoff = now - ONLINE_TTL_SECONDS
```

它先 `select(['id', 'user_id'])` 取最多 500 行再批量 `update`，因为广播需要知道具体是哪几台设备；随后按 `user_id` 分组，逐台 `emitToUsers(DEVICE_OFFLINE, ...)`。异常只记日志（`Presence sweep failed: ...`），不会让调度器崩掉。由于 `take(500)` 限制，一次积压超过 500 台时需要多分钟才能收敛。

注意 `PresenceScheduler` 的**类注释已经落后于实现**：它还写着「WS 断开时只把 `socket_count` 减 1，不直接置离线」，而 `handleDisconnect` 早已在计数归 0 时立即置离线。以 `EventsGateway` 的代码为准，清扫现在只负责「断连事件丢失」这一种情况。

`ONLINE_TTL_SECONDS` 默认 150 秒（容错 2~3 个心跳周期），三处读取它的地方必须保持一致：`PresenceScheduler.onlineTtlSeconds()`、`AuthService.onlineTtlSeconds()`（心跳返回给客户端的 `online_ttl`）、以及管理端概览里的 `online_ttl_seconds` 与 `stale_online_devices` 自检口径。运维参数见 [配置](../operations/configuration.md)。

### 关键失败模式：在线判定的延迟会静默吞掉推送

这是本页最值得记住的一条因果链。离线推送的候选集合由 `PushService.pickOffline()` 决定，而它的唯一判据就是 `devices.is_online = 1`：

```ts
qb.andWhere('d.is_online = 1');
// 匹配到的 user_id 视为"在线"，剩下的才推
```

也就是说：**只要 `is_online` 还残留为 `1`，该用户就不会收到离线推送**，而不会报任何错。旧的实现依赖「调度器每分钟 + `last_active_at` 超过 150s」才置离线，App 切后台断连后最长约 210 秒内被判在线 → 这段时间的消息一律不推，前端表现为「控制台日志有、业务消息没有」（推送信封与去重规则见 [极光推送集成](../integrations/push-jpush.md)）。这正是 `handleDisconnect` 里第二条 UPDATE（`socket_count = 0` 即置离线）存在的原因，其回归测试 `test/modules/events/events.gateway.spec.ts` 把三条断言钉死：计数用 `GREATEST`、置离线带 `socket_count = 0 AND is_online = 1` 守卫、只有 `affected > 0` 才广播。

反向的失败模式同样存在：如果客户端不发心跳又不保持 WS，设备会在 `ONLINE_TTL_SECONDS` 后被清扫判离线——这时对其他人而言推送反而会照发，但管理端与 `GET /presence/*` 会一致显示该设备离线。

## 在线状态决定通话能否振铃

V7.0 起，`is_online` 不再只是「绿点」和「推不推」的问题，它成了**通话能否建立的硬前置条件**。发起通话时 `CallService.create()` 的第一个实质动作就是选出**被叫的那一台设备**（`pickCalleeDevice`），三条分支全部要读在线字段：

1. **私密会话**（`e2e_mode = 1`）：被叫恒为「不是主叫那一台」的另一台绑定设备（`to_device_id` 显式指定且属于该会话时优先）。绑定设备缺失 → 409 `CALL_PEER_OFFLINE: 对方尚未绑定设备`；行不存在 → `对方绑定设备已下线`；`is_online = 0` → `对方设备当前不在线`。
2. **显式 `to_device_id`**（普通会话）：校验归属，不存在 → 400 `CALL_DEVICE_INVALID`；`is_online = 0` → 409 `CALL_PEER_OFFLINE: 对方设备当前不在线`。
3. **普通会话默认**：在 `user_id = callee AND is_online = 1` 里取一台，排序是 `ORDER BY last_active_at IS NULL ASC, last_active_at DESC`——即**最近活跃的在先、`last_active_at` 为空的排最后**。一台都没有 → 409 `CALL_PEER_OFFLINE: 对方当前不在线`。

因此在线状态的准确性变成了通话正确性的依赖，两个方向都会出问题：

- **误判离线**（心跳没接、清扫误清、客户端不发心跳也不连 WS）：明明人在，主叫却直接吃 409 打不通，而且错误文案会让用户以为对方真的离线。
- **误判在线**（`socket_count` 残留、进程被杀未清扫）：振铃会被推给一台已经消失的设备，`call:incoming` 无人接听，只能靠 `CallService.sweepTimeouts`（每分钟）在 `CALL_RING_TIMEOUT_SECONDS`（默认 45s）后判 `missed`，主叫白等一轮振铃。

同理，`last_active_at` 也不只是展示字段：多端用户「哪台设备响铃」完全由它决定（`NULL` 排最后），也就是说设备清单里的「最后活跃时间」具有业务含义，改动它的写入时机（例如停止心跳刷新）会直接改变振铃落点。回归测试在 `test/modules/call/call.service.spec.ts`：普通会话对端不在线 → 409、显式设备离线 → 409、私密会话三条分支各自的 409 文案，以及「`device_b` 方呼叫时不能再把自己当被叫」的 V7.1 修复。

## 设备下线 = 通话立即结束（仅 `removeDevice` 路径）

`CallService.endByDevice(deviceId)` 是设备侧的挂断入口：查出 `caller_device_id = :d OR callee_device_id = :d` 且 `state IN ('ringing','active')` 的通话，逐条 `finish()`——进行中的记 `ended`，还在振铃的记 `missed`，`end_reason` 统一为 `peer_offline`。`finish()` 负责落 `state` / `end_reason` / `ended_at`，向**双方设备房间**（`emitToDevices([caller_device_id, callee_device_id])`）推 `call:ended`（带 `duration_seconds`），并写一条 `type = 'call'` 的通话摘要消息；写记录失败只 `logger.warn`，不影响信令主流程。此时被删设备的 device room 已无连接，推送自然落空，不需要特判。

**调用方只有一个**：`AuthService.removeDevice`（也就是用户自助 `/auth/devices/:id/offline` 与 `/auth/logout` 两条路径）。管理端强制下线、单点登录踢人、设备数淘汰、停用/注销账号都不调用它，那些路径上的通话只能等 `sweepTimeouts` 兜底（振铃 45s 判 `missed`，通话最长 `CALL_MAX_HOURS` 判 `ended`），详见下一节的对照表。

对称的一条链路是会话关闭：私密会话被物理删除时，`hardDelete()` 的第 ⓪ 步先 `endByConversation(conversationId, 'session_closed')`。所以「设备下线」与「会话/私密会话被关闭」两条链路最终都收敛到同一个 `finish()`，状态机、WS 推送与通话记录只此一处实现。通话的状态机与信令细节见 [通话加密边界](call-encryption-boundary.md) 与 [实时事件](../architecture/realtime-events.md)、[通话信令](../workflows/call-signaling.md)。

## 在线状态的读路径

内部只有一个数据源（`devices.is_online`），但对外有四个不同暴露面的读路径，差异是刻意的：

| 接口 | 面向 | 返回粒度 | 是否暴露设备细节 |
|---|---|---|---|
| `GET /presence/online` | 用户端 | 用户（分页、`keyword` 过滤，`pageSize` 钳到 100） | 否：通讯录白名单字段 + `online_devices` + `last_active_at` |
| `GET /presence/users?ids=` | 用户端 | 用户（单次 ≤ 200，重复 ID 去重，无设备记录按离线） | 否 |
| `GET /presence/me` | 用户端 | 本账号每台设备（含 `socket_count`、`is_current`） | 是，但只限本人 |
| `GET /admin/presence/overview`、`/admin/presence/devices` | 管理端 | 聚合数量 / 设备维度 | 是：设备名、`device_fingerprint`、`socket_count`、手机号（不含 UA 五列与 IP） |

用户端可以看「谁在线」的理由是领域前提而非疏忽：通讯录本身是全员可见的组织架构（没有好友关系表），在线状态不构成信息升级；但设备名/IP/指纹仍然只在管理端可见。这条边界由 `test/modules/presence/presence.service.spec.ts` 守着——它断言 `listOnlineUsers` 的返回体里不含 `password_hash`，并把 `pageSize=999` 钳到 100、空 `ids` 与超过 200 个 `ids` 判 400。

聚合口径要注意两处 SQL 细节：`PresenceService.listOnlineUsers` 用 `getRawMany()`，因此每个字段都必须显式 `AS <字段名>`，否则 TypeORM 会把 `u.phone` 落成列名 `u_phone`，映射出来全是 `null`（`toUserView` 于是取到 `undefined` 再兜成 `null`）。而 `getMyPresence` 返回的 `socket_count` 从不参与「是否在线」的判断，只用来说明当前有几条连接。

管理端概览里的 `stale_online_devices` 是一个**运维自检指标**：统计「`is_online = 1` 且 `socket_count <= 0` 且心跳已过期」的行数。正常情况下它应当是 0；长期不为 0 说明清扫任务没跑（调度器未注册、DB 写入失败等），此时离线推送会持续沉默，通话也可能被误判在线而空振铃。

## 吊销：删行即失效

设备行的删除是全系统统一的「会话终止」原语。**六条**入口，级联深度逐列不同——只有 `removeDevice`/`logout` 是完整的（逐条路径的清理顺序与回归测试另见 [设备删除级联](../workflows/device-deletion-cascade.md)）：

| 入口 | 代码路径 | 回收私密会话 | 结束通话 | 删设备公钥 | 失效鉴权缓存 | WS 广播 |
|---|---|---|---|---|---|---|
| 用户自助下线 `POST /auth/devices/:id/offline` | `AuthService.removeDevice` | ✅ `device_removed` | ✅ | ✅ | ✅ 单设备 | `emitToUsers(device:removed)` |
| 退出登录 `POST /auth/logout` | `AuthService.logout` → `removeDevice` | ✅ 先 `logout` 再 `device_removed` | ✅ | ✅ | ✅ 单设备 | `emitToUsers(device:removed)` |
| 单点登录踢人 `SESSION_POLICY=single` | `applySessionPolicy` | ✅ `device_removed` | ❌ | ❌ | ✅ 单设备 | `emitToDevices(session:conflict, kicked_by_new_login)` |
| 设备数淘汰 `MAX_DEVICES_PER_USER` | `applySessionPolicy` | ✅ `device_removed` | ❌ | ❌ | ✅ 单设备 | `emitToDevices(device:removed)` |
| 管理端强制下线 `POST /admin/devices/:id/offline` | `AdminMessageService.forceOfflineDevice` | ✅ `device_removed` | ❌ | ❌ | ❌ | `emitToUsers(device:removed)` |
| 停用 / 注销账号 | `AccountService.toggleAccountStatus` / `softDeleteAccount` | ✅ 逐台 | ❌ | ❌ | ✅ 整个用户 | ❌ 无广播 |

吊销机制本身与入口无关，分三层同时生效，缺一层就会出现「设备已删但仍能发消息」的窗口：

1. **`JwtAuthGuard`**：缓存 miss 时查 `devices` 行，不存在即 `401 设备已下线，请重新登录`。
2. **`AuthCacheService.invalidate`**：守卫有 30s TTL（`AUTH_CACHE_TTL_MS`），必须精准失效该设备的条目，否则缓存窗口内旧令牌仍然通过。设备维度的 key 是 `${userId}:${deviceId}`，所以踢一台不影响同账号其它设备；`invalidate(userId)` 单参调用则清掉该用户的全部设备条目（停用/注销账号、改密、重置密码用这种）。
3. **WS**：`handleConnection` 握手时校验设备行存在，否则直接 `client.disconnect(true)`——已经建立的连接不会主动断（服务端没有 `disconnectSockets` 之类的强制断开逻辑），但重连会被拒；`removeDevice` 另外 `emitToUsers(DEVICE_REMOVED, ...)` 推给该用户全部设备（含被删的那台，用于立即跳登录页）。

### `removeDevice` 的级联顺序

```mermaid
sequenceDiagram
    participant Caller as AuthController
    participant Auth as AuthService
    participant DB as devices 表
    participant Call as CallService
    participant E2E as E2eService
    participant Keys as KeysService
    participant Cache as AuthCacheService
    participant WS as EventsGateway
    participant Audit as AuditService

    Caller->>Auth: removeDevice(userId, deviceId)
    Auth->>DB: delete id=deviceId AND user_id=userId
    Auth->>Call: endByDevice(deviceId)
    Note over Auth,Call: 独立 try/catch，失败只 console.warn
    Auth->>E2E: closeSecretChatsBoundTo(deviceId, device_removed)
    Auth->>Keys: deleteDeviceKeyByDeviceId(deviceId)
    Note over Auth,Keys: 同一 try 块，前一步抛错则跳过删公钥
    Auth->>Cache: invalidate(userId, deviceId)
    Auth->>WS: emitToUsers(device:removed)
    Auth->>Audit: log(remove_device)
```

顺序不是随意的，每一步都有可解释的理由：

1. **先删行**：删行是幂等锚点，也是吊销的真正生效点（守卫与 WS 握手都以「行是否存在」为准）。先删再清理，最坏情况是留下一堆待清理的副作用，而不是留下一个「仍能通过鉴权」的凭据。
2. **再结束通话**（`callService.endByDevice`）：放在独立 `try/catch` 里，失败只 `console.warn('[auth] end calls failed: ...')`。通话清理失败**不允许**阻塞设备下线——否则 `calls` 表一次异常就会让用户永远退出不了登录，这比一通僵尸通话严重得多。
3. **然后关私密会话 + 删设备公钥**：`e2eService.closeSecretChatsBoundTo(deviceId, 'device_removed')` 物理删除该设备绑定的私密会话并通知对方设备，`keysService.deleteDeviceKeyByDeviceId(deviceId)` 删掉设备级公钥，防止已下线设备继续被当作加密目标。两者在**同一个** `try/catch` 里，顺序是「先会话后公钥」，若关闭会话抛错，删公钥会被跳过——同一块里的第二步没有独立容错，改动这段时要意识到这个耦合。
4. **失效鉴权缓存**：单条精准清除，把「删行 → 守卫拒绝」的延迟从 30s 压到 0。放在广播之前，保证被踢设备收到事件时已经拿不到新权限。
5. **最后广播 + 审计**：`emitToUsers(DEVICE_REMOVED)` 让还连着的设备立即跳登录页；`audit.log({ action: 'remove_device' })` 收尾。审计行只保证「删行 + 流程走完」，并不证明上面每一步清理都成功——清理失败只进日志（`console.warn`，不是 `Logger`），排查下线相关的残留数据时要翻服务日志而不是审计表。

`logout` 与 `removeDevice` 的差别只是语义与返回值：它先 `closeSecretChatsBoundTo(deviceId, 'logout')` 拿到 `closed` 数（失败只 warn、`closed = 0`），再调 `removeDevice`（此时第二次关闭私密会话通常已是空操作），再写一条 `action: 'logout'` 审计，返回 `{ closed_secret_chats }` 供前端提示「已结束 N 个加密聊天」。设备行已不存在时同样返回成功（`delete` 影响 0 行、后续清理空转），所以它是幂等的。**注意它删的是「本设备记录」，不是删号**，同账号其它设备不受影响。

### 不走 `removeDevice` 的删除路径：私密会话已补齐，通话与公钥仍未

V6.2 起，「设备行一删，它绑定的私密会话就永远不可见」这个问题被统一处理：**所有删除 `devices` 行的路径都先回收私密会话再删行**（会话为什么只对绑定设备可见，见 [私密会话的设备绑定](secret-chat-device-binding.md)），只是实现在三处而不是复用 `removeDevice`：

- `AuthService.applySessionPolicy`：`single` 踢人与超限淘汰都先 `closeSecretChatsOf(d.id)`（内部即 `closeSecretChatsBoundTo(id, 'device_removed')`）再 `delete`。
- `AdminMessageService.forceOfflineDevice`：先 `e2eService.closeSecretChatsBoundTo(deviceRecordId, 'device_removed')` 再 `delete`（失败只 `logger.warn`）。
- `AccountService.toggleAccountStatus` / `softDeleteAccount`：用私有 `closeSecretChatsOfUser` 遍历该用户全部设备逐台回收，再按 `user_id` 批量删行。

剩下的缺口在别的方向：

- **通话**：只有 `removeDevice`/`logout` 调 `endByDevice`。管理端强制下线时，若该设备正在通话，服务端不会结束它——振铃中的通话要等 `CALL_RING_TIMEOUT_SECONDS`（默认 45s）判 `missed`，进行中的通话要等 `CALL_MAX_HOURS` 判 `ended(timeout)`。被叫/主叫会看到一个没人应答或永不结束的通话界面。
- **设备公钥**：只有 `removeDevice` 调 `deleteDeviceKeyByDeviceId`。其余五条路径删行后公钥仍在，该设备继续出现在可加密目标列表里，直到有人对它再走一次 `removeDevice`（删行影响 0 行，但后续清理照跑，包括删公钥）或人工清理。
- **鉴权缓存**：`AdminMessageService` **没有**注入 `AuthCacheService`，`forceOfflineDevice` 也不失效缓存。后果是 `AUTH_CACHE_TTL_MS`（默认 30s）内被删设备的旧 access token 仍能命中缓存通过 `JwtAuthGuard`，REST 接口照常可用。`AdminPresenceController` 上「删设备记录 + 失效鉴权缓存 + WS 通知 + 审计」的注释仍与实现不一致——注释里那一步缓存失效并不存在（设计文档也确认这是有意的：强制下线在缓存 TTL 内收敛）。
- **WS 广播**：停用/注销账号完全不发 `device:removed`，服务端也不会主动断开已建立的 socket。客户端只会在下一次 REST 请求（整用户缓存已失效，立即 401）或重连握手时才发现自己被吊销，之前那段时间仍能收到推送事件。

加固方向很直接：把「结束通话 + 删设备公钥 + 精准失效缓存 + 广播」抽成一个共享的设备下线钩子，供六条路径复用；至少要避免现在这种「三个地方各写一遍关闭私密会话」的重复实现（`AuthService.closeSecretChatsOf` 与 `AccountService.closeSecretChatsOfUser` 是两个功能相同的私有方法），否则下一次新增删除入口时漏掉的就会是另一项清理。

私密会话无论如何还有一层兜底：`E2eService.closeGoneDeviceChats`（每小时，最多 200 条）会把「绑定设备行已不存在，或最后活跃早于 `E2E_DEVICE_GONE_DAYS`（默认 7 天）」的进行中私密会话以 `device_gone` 触发器关闭。所以即使有人绕过这些服务直接删行，会话也不会永久悬挂；但**设备公钥不在它的清理范围**内。

## 扩展与改动时的注意点

- **加删除路径 = 加全级联**：本页最重要的规则。任何新的「删 `devices` 行」代码都必须回答五个问题——私密会话回收了吗（六条路径里唯一已全覆盖的一项，别因此跳过检查）？进行中通话结束了吗？设备公钥删了吗？鉴权缓存失效了吗（单设备 `invalidate(userId, deviceId)` 还是整用户 `invalidate(userId)`）？WS 收到 `device:removed` 了吗？少答一个就是上一节列出的那类缺口。
- **模块依赖**：`AuthService` 通过构造函数注入 `CallService`，所以 `AuthModule` 显式 `imports: [E2eModule, KeysModule, CallModule]`（`CallModule` 导出 `CallService`，自身只依赖 `MessageModule`）。新增下线级联的外部依赖时，沿这条链补 import；`CallModule` 不得反向依赖 `AuthModule`，否则成环。
- **多实例部署**：`socket_count` 在 DB 里做 `increment/decrement`，多实例下计数仍然正确；但 `emitToUsers` / `emitToDevices` 依赖进程内 socket.io 的 `to(room).emit`，跨实例会失效，需要 socket.io Redis Adapter。目前是单实例设计，鉴权缓存也是进程内 `Map`。
- **改在线字段前先查读方**：`is_online` 的读侧至少有 `PresenceService`、`AdminMessageService`（在线概览、设备列表、`stale_online_devices`）、`StatsService` 的 `online_devices`/`online_users`、`PushService.pickOffline`，以及 **`CallService.pickCalleeDevice`** 这个「不显眼但要命」的一侧。新增「在线」判定必须在这些地方同步，尤其不能漏掉推送（静默丢消息）与通话（打不通 / 空振铃）两条。
- **改 `last_active_at` 的写入时机前先想振铃**：它是普通会话选被叫设备的排序键，不只是展示字段。
- **迁移的存量修正**：`1767900000000-AddDevicePresence` 在建完 `socket_count` / `online_at` / `offline_at` 与 `idx_devices_online` 之后，无条件把历史 `is_online = 1` 全部刷成 0（`socket_count` 也归零），由真实连接与心跳重建；迁移用 `information_schema` 判断做幂等。上线时若前端还没接心跳，会让所有人「一直离线」，平滑手段是先把 `ONLINE_TTL_SECONDS` 调大再改回。UA 列由 `1768200004000-AddDeviceUaFields` 单独追加，存量行保持 `NULL`。
- **测试落点**：UA 解析的错误恢复与优先级在 `test/common/ua-parser.spec.ts`（含 iPadOS 桌面模式伪装、鸿蒙、微信/UC、`curl` 不抛错）；在线读接口在 `test/modules/presence/presence.service.spec.ts`；断连即离线在 `test/modules/events/events.gateway.spec.ts`；设备下线的缓存失效在 `test/common/auth-cache-invalidation.spec.ts`（断言 `removeDevice` 精确调用 `invalidate(userId, deviceId)`）；下线结束通话在 `test/modules/call/call.service.spec.ts` 的 `endByDevice` 用例，但「`removeDevice` 真的调了 `endByDevice`」目前只靠各 spec 里的 mock 存在性，没有端到端断言；会话策略与淘汰顺序（含被踢/被淘汰设备必须回收私密会话）在 `test/modules/auth/session-policy.spec.ts`；管理员强制下线、停用账号、注销账号三条路径的「先关会话再删设备」顺序在 `test/modules/secret-chat/device-cleanup.spec.ts`；退出登录的加密会话兜底在 `test/modules/secret-chat/logout.spec.ts`。测试分层原则见 [测试策略](../testing/test-strategy.md)。
