---
type: concept
title: 设备与在线态 — 设备指纹、房间与在线判定，以及五条删除设备路径的级联责任
description: devices 行既是令牌有效性的校验对象（JwtAuthGuard 每请求看行是否还在，删行即吊销），也是私密会话可见性的载体，同时承载在线态；本页给出 is_online 的维护与读口径，并逐条列出会删除设备记录的五个路径族（七个具体入口）各自必须同步执行的清理动作、执行顺序契约与仍然存在的缺口。
tags: [devices, presence, heartbeat, online-status, revocation, device-fingerprint, session-policy, cascade]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-05T16:47:42.423Z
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
  - id: openwiki-source-6f310ef2539c2805ae18251e
    resource: repo://test/common/auth-cache-invalidation.spec.ts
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
  - id: openwiki-source-943ccaa36af05df4df72b28c
    resource: repo://test/modules/secret-chat/logout.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-05T16:47:42.423Z" }
---

# 设备与在线态 — 设备指纹、房间与在线判定，以及五条删除设备路径的级联责任

在这个系统里「设备」不是一条审计日志，而是一个**双重载体**，两点都必须先记住：

1. **令牌有效性**：访问令牌 payload 里的 `deviceId` 就是 `devices.id`。`JwtAuthGuard` 在缓存 miss 时确认那一行仍然存在，不存在即拒绝；`refresh` 换新令牌时同样先查设备行。因此**删除设备行 = 吊销该设备的令牌**，这也是全系统唯一的会话终止原语（登录/登出流程见 [认证与设备会话](../workflows/auth-and-device-sessions.md)）。
2. **私密会话可见性**：私密会话绑定到两台具体设备，绑定设备行一旦消失，这条会话对谁都不可见、却仍然挡住同一对用户再建私密会话。规则本身归 [私密会话与设备绑定](secret-chat-device-binding.md)，本页只负责「删除设备时必须回收它」。

同一行还承载第三种语义：在线态（`is_online` / `socket_count` / `last_active_at`），它决定离线推送发不发、通话能不能振铃。于是本页的主线是：行从哪来 → 在线态由谁维护、谁在读 → 被删除时每条入口必须同步做哪些清理、以什么顺序 → 还有哪些清理没人做。

## `devices` 行的两种身份：行主键与设备指纹

`Device` 实体上挂着复合唯一索引 `idx_devices_user_device`（`user_id + device_id` 唯一）。这里的两个 `device_id` 不是一回事：

- `devices.id` —— 行主键（uuid），令牌 payload 里的 `deviceId`、WS 的 `device:{id}` 房间、`e2e_device_a/b` 绑定、`call.caller_device_id` / `callee_device_id`、`device:online` / `device:offline` 事件里的 `device_id` 都是它。
- `devices.device_id` —— 客户端生成并持久化的**设备指纹**，只用于「同一设备重复登录不产生新行」。不同账号可以共用同一指纹（同一台物理机登录两个账号 → 两行）。

登录流程按 `(user_id, device_id)` 查已有行：命中则复用并刷新昵称/UA/在线字段，未命中才新建。客户端没传指纹时才用 `crypto.randomUUID()` 兜底，这也意味着此时每次登录都会生成新设备行。设备行的字段分三组：

| 字段组 | 语义 |
|---|---|
| `device_name` / `device_type` | 客户端自报的**昵称**（用户可能改过），为空时用 UA 解析结果兜底 |
| `user_agent` / `browser` / `browser_version` / `os` / `os_version` | 服务端从登录请求头 UA 解析出的客观信息，UA 截断 512 字符 |
| `is_online` / `socket_count` / `online_at` / `offline_at` / `last_active_at` | 在线状态机，见下文 |

在线列来自迁移 `1767900000000-AddDevicePresence`，UA 五列来自后续的 `1768200004000-AddDeviceUaFields`——两者分批添加，所以「V6.2 之前创建的存量设备」UA 列必然为 `NULL`，而在线列已被同一批迁移无条件重置过。

## UA 解析：只做展示，绝不参与判定

`parseUserAgent()` 是零依赖纯函数（`src/common/ua/ua-parser.ts`），登录时由 `AuthService.login` 调用。返回 `browser / browser_version / os / os_version / device_type` 五项，匹配顺序是刻意设计的：

- **浏览器**：内置/套壳先于内核——微信（`MicroMessenger`）、企业微信（`wxwork`）、`QQBrowser`、`QQ`、`UCBrowser`、`HuaweiBrowser`、`MiuiBrowser`、Android WebView（`; wv` 或 `Version/4.0 Chrome/`）都在 Edge / Opera / Samsung Internet / Firefox / Chrome 之前；Safari 只有在带 `Safari/` 且不被前面拦截时才算。
- **操作系统**：HarmonyOS/OpenHarmony 必须先于 Android（鸿蒙 UA 带 Android）；iPadOS 要先于 macOS，因为它默认伪装成 `Macintosh; Intel Mac OS X 10_15`，只能靠 `Mobile/` 特征识别。
- **设备类型**：`os = iPadOS` 或含 `iPad|Tablet` 或「Android 但不带 `Mobile`」判 `tablet`；`iPhone|iPod|Android.*Mobile|Windows Phone|Mobile Safari` 判 `mobile`；桌面系统判 `desktop`；其余 `unknown`。

解析结果的可信度有硬上限，代码与文档都把话说明白了：**UA 可被客户端任意伪造，只能当展示信息，不能用于风控、设备互信或举报定责**。其余局限同样是展示层问题：iOS 上 Chrome/Edge/Firefox 都是 WebKit，只能靠 `CriOS` / `EdgiOS` / `FxiOS` 区分；Chrome 101+ UA 冻结导致版本只可信大版本；Windows 10 与 11 的 UA 都是 `NT 10.0`；部分桌面版微信内置浏览器会退化成 Chrome。空值或异常 UA（如 `curl`）不抛错，返回全 `null` 的 `UNKNOWN`。

**这五列只在登录路径写入**：新建行时直接落库，复登录时逐字段兜底刷新（`user_agent` 仅在新 UA 非空时覆盖，其余仅在新解析值非 `null` 时覆盖）。心跳、WS 握手、`logout`、管理端接口都不碰它们，所以异常 UA 复登录不会把已有展示信息抹成 `Unknown`，但也不会跟着更新。

### `ua_display`：同一条规则的两份实现

`GET /auth/devices` 在返回每条设备时即时生成 `ua_display`（如 `"Chrome 129 · Windows 10/11"`），为 `null` 时前端回退 `device_name`。但拼接逻辑有两份：`ua-parser.ts` 导出了 `formatUaDisplay()`，`AuthService.getDevices` **没有调用它**，而是内联重写了一遍同样规则（浏览器只取主版本、OS 带 `os_version`、两段用 ` · ` 连接、空数组回 `null`）。`formatUaDisplay()` 目前在 `src/` 内没有调用点。改展示格式必须同时改两处，且 `ua_display` 没有单测（UA 解析本身由 `test/common/ua-parser.spec.ts` 覆盖）。

## 在线态：`is_online` 由 WS 连接数与心跳维护

`is_online` 曾经只在登录时置 `true`、从不置 `false`。现在的语义是：**`is_online` 是一座带过期兜底的缓存，真值由 `socket_count` 与 `last_active_at` 两条轨道推导**。写入方有三处：

1. **`EventsGateway.handleConnection`**（WS 握手成功后，且已校验设备行存在）：`socket_count + 1`，置 `is_online = true`、`online_at = now`、`last_active_at = now`，随后广播 `device:online`。
2. **`POST /auth/devices/:deviceId/heartbeat`**（60 次/分钟限流）：刷新 `last_active_at`、置 `is_online = true`，`online_at` 只在原值为空时写入（不重置在线时长），`offline_at` 清空，返回 `{ server_time, online_ttl }`。心跳存在的原因是移动端切后台/弱网会静默断连且不触发 disconnect，也可能根本不连 WS。
3. **`EventsGateway.handleDisconnect`**：`socket_count = GREATEST(socket_count - 1, 0)` 并刷新 `last_active_at`；**第二条** UPDATE 只在 `socket_count = 0 AND is_online = 1` 时置离线，`affected > 0` 才广播 `device:offline`。两条 UPDATE 必须分开执行，否则 MySQL `SET` 子句左到右求值会让计数语义含糊；两条都不 `await`，各自在 `.catch` 里降级为 `logger.warn`；握手未完成的连接（`client.data.deviceId` 为空）直接 `return`。

`socket_count` 的存在理由是多连接：同一浏览器开三个标签页就有 3 条 socket，关掉一个不等于离线，在线与否不能用 0/1 表达。心跳与前两条通道都不严格权威（断连事件可能丢失、进程可能被杀），所以 `PresenceScheduler`（`@Cron(EVERY_MINUTE)`，作为 `AuthModule` 的 provider 注册）每分钟做一次兜底清扫。

```mermaid
stateDiagram-v2
    [*] --> Offline
    Offline --> Online : WS 握手成功 socket_count 加 1
    Offline --> Online : 心跳刷新 last_active_at
    Online --> Online : 心跳在 ONLINE_TTL_SECONDS 内
    Online --> Online : 另一标签页握手 socket_count 大于 1
    Online --> Offline : WS 断开后 socket_count 归 0
    Online --> Offline : PresenceScheduler 清扫 socket_count 为 0 且心跳过期
    Offline --> Removed : 用户下线 或 管理员强制下线 或 单点登录踢人 或 超限淘汰 或 停用/注销账号
    Online --> Removed : 上述任一删除路径
    Removed --> [*]
```

上图是设备记录的生命周期：`Online` 与 `Offline` 是同一行上的状态翻转，`Removed` 是删除行（吊销）。两条「Online → Offline」边就是维护路径——WS 断开事件（即时）与 `PresenceScheduler` 清扫（兜底，覆盖断连事件丢失导致 `socket_count` 残留）。

### 清扫任务的判定与批量上限

`sweepOffline()` 的条件固定为：

```sql
is_online = 1
AND socket_count <= 0
AND (last_active_at IS NULL OR last_active_at < cutoff)   -- cutoff = now - ONLINE_TTL_SECONDS
```

它先 `select(['id', 'user_id'])` 取最多 500 行再批量 `update`，因为广播需要知道具体是哪几台设备；随后按 `user_id` 分组，逐台 `emitToUsers(DEVICE_OFFLINE, ...)`。异常只记日志（`Presence sweep failed: ...`），不会让调度器崩掉。受 `take(500)` 限制，积压超过 500 台时需要多分钟才能收敛。

注意 `PresenceScheduler` 的**类注释已经落后于实现**：它还写着「WS 断开时只把 `socket_count` 减 1，不直接置离线」，而 `handleDisconnect` 早已在计数归 0 时立即置离线。以 `EventsGateway` 的代码为准，清扫现在只负责「断连事件丢失」这一种情况。

`ONLINE_TTL_SECONDS` 默认 150 秒（容错 2~3 个心跳周期），三处读取它的地方必须保持一致：`PresenceScheduler.onlineTtlSeconds()`、`AuthService.onlineTtlSeconds()`（心跳返回给客户端的 `online_ttl`）、以及管理端概览里的 `online_ttl_seconds` 与 `stale_online_devices` 自检口径。运维参数见 [配置](../operations/configuration.md)。

### 在线判定的口径必须与两个下游对齐

**推送侧**：离线推送的候选集合由 `PushService.pickOffline()` 决定，唯一判据就是 `devices.is_online = 1`（没有任何设备记录的用户按离线处理）：

```ts
qb.andWhere('d.is_online = 1');
// 匹配到的 user_id 视为"在线"，剩下的才推
```

**只要 `is_online` 残留为 `1`，该用户就不会收到离线推送，且不报任何错**。旧的实现依赖「每分钟清扫 + `last_active_at` 超过 150s」才置离线，App 切后台断连后最长约 210 秒内被判在线 → 这段时间消息一律不推，前端表现为「控制台日志有、业务消息没有」。这正是 `handleDisconnect` 第二条 UPDATE 存在的原因，其回归测试 `test/modules/events/events.gateway.spec.ts` 钉死三条断言：计数用 `GREATEST`、置离线带 `socket_count = 0 AND is_online = 1` 守卫、只有 `affected > 0` 才广播。反向的失败模式同样存在：客户端不发心跳又不保持 WS，设备会在 `ONLINE_TTL_SECONDS` 后被清扫判离线。

**通话侧**：`is_online` 还是通话能否建立的硬前置条件——`CallService.pickCalleeDevice` 在普通会话默认分支里取 `user_id = callee AND is_online = 1` 并按 `ORDER BY last_active_at IS NULL ASC, last_active_at DESC` 排序（最近活跃优先），私密会话分支与显式 `to_device_id` 分支也各自校验 `is_online`，任一路径无在线设备即 409 `CALL_PEER_OFFLINE`。误判离线 → 主叫吃 409 打不通；误判在线 → 振铃推给已消失的设备，只能等 `CALL_RING_TIMEOUT_SECONDS` 判 `missed`。细节与状态机见 [通话信令](../workflows/call-signaling.md)。

### 在线状态的读路径

内部只有一个数据源（`devices.is_online`），对外有四个暴露面不同的读路径：

| 接口 | 面向 | 返回粒度 | 是否暴露设备细节 |
|---|---|---|---|
| `GET /presence/online` | 用户端 | 用户（分页、`keyword` 过滤，`pageSize` 钳到 100） | 否：通讯录白名单字段 + `online_devices` + `last_active_at` |
| `GET /presence/users?ids=` | 用户端 | 用户（单次 ≤ 200，重复 ID 去重，无设备记录按离线） | 否 |
| `GET /presence/me` | 用户端 | 本账号每台设备（含 `socket_count`、`is_current`） | 是，但只限本人 |
| `GET /admin/presence/overview`、`/admin/presence/devices` | 管理端 | 聚合数量 / 设备维度 | 是：设备名、指纹、`socket_count`、手机号 |

用户端能看「谁在线」是领域前提而非疏忽：通讯录本身是全员可见的组织架构（没有好友关系表），在线状态不构成信息升级；但设备名/IP/指纹仍然只在管理端可见。这条边界由 `test/modules/presence/presence.service.spec.ts` 守着——它断言 `listOnlineUsers` 的返回体里不含 `password_hash`，并把 `pageSize=999` 钳到 100、空 `ids` 与超过 200 个 `ids` 判 400。

聚合口径有两处 SQL 细节：`PresenceService.listOnlineUsers` 用 `getRawMany()`，因此每个字段都必须显式 `AS <字段名>`，否则 TypeORM 会把 `u.phone` 落成列名 `u_phone`，映射出来全是 `null`；`getMyPresence` 返回的 `socket_count` 从不参与「是否在线」判断，只用来说明当前有几条连接（`is_online` 由 `online_devices > 0` 推导）。

管理端概览里的 `stale_online_devices` 是**运维自检指标**：统计「`is_online = 1` 且 `socket_count <= 0` 且心跳已过期」的行数。正常应为 0；长期不为 0 说明清扫任务没跑（调度器未注册、DB 写入失败等），此时离线推送会持续沉默，通话也可能被误判在线而空振铃。

## 删一行 ≠ 只删一行：五个路径族、七个入口

删除设备记录分散在五条路径族里（用户自助下线、退出登录、登录时的会话策略、管理端强制下线、账号停用/注销），共七个具体入口。**每条入口都要回答同一组问题：私密会话回收了吗？进行中的通话结束了吗？设备公钥删了吗？鉴权缓存失效了吗？WS 收到通知了吗？审计写了吗？**答案并不一致，而且顺序约定也不同。

### 三层吊销，以及为什么「不 invalidate」会留窗口

删除设备行之后，吊销从三条互相独立的路径生效：

1. **`JwtAuthGuard`**：缓存 miss 时查 `devices` 行，不存在即 `401 设备已下线，请重新登录`；同一趟还会查 `app_users.status` / `deleted_at`。
2. **`AuthCacheService.invalidate(userId, deviceId)`**：守卫有 30s TTL（`AUTH_CACHE_TTL_MS`），命中缓存时**一次 SQL 都不发**（连设备存在性都不查，直接用缓存里的 `user`/`device` 快照），所以必须精准失效 `${userId}:${deviceId}` 这一条，否则窗口内旧令牌照常可用。`invalidate(userId)` 则清掉该用户全部设备的条目（停用/启用用）。
3. **WS**：`handleConnection` 握手时同样校验设备行存在，否则直接 `client.disconnect(true)`——已建立的连接不会主动断，但重连会被拒；`refresh` 接口也先查设备行，删行后无法续期。

由此得到一条必须写进改动清单的结论：**「只停用、不删设备」的做法会留下仍然可用的令牌**。`app_users.status` 只是软开关，且它的判定结果也缓存在上面那个 30s 快照里；设备行才是每请求、无 TTL 的硬吊销点。当前实现正是靠停用时删除设备行来保证「停用 → 启用」不可逆地废掉旧令牌（用户必须重新登录），而启用账号本身既不删设备也不回收会话。

### 顺序契约：默认「先回收、再删行」，`removeDevice` 是例外

`test/modules/secret-chat/device-cleanup.spec.ts` 用 `invocationCallOrder` 把两条路径的先后钉死（管理员强制下线、注销账号：`closeSecretChatsBoundTo` 的调用序号必须小于 `devices.delete`），`test/modules/secret-chat/logout.spec.ts` 的用例名同样写成「先结束该设备的加密会话，再删除设备记录」。这条契约的实质是两件事：

- 回收必须在设备行还在时尝试，因为设备一删，它绑定的私密会话就变成「谁也看不见、却仍占着 `E2E_PAIR_EXISTS`」的僵尸行（见 [私密会话与设备绑定](secret-chat-device-binding.md)）。
- 回收失败**不允许**阻止吊销：每个实现都把回收包在 `try/catch` 里，失败只 `logger.warn`（`removeDevice` 用的是 `console.warn`），然后照常删行。

```mermaid
flowchart TD
    A["删除入口触发"] --> B["closeSecretChatsBoundTo(deviceId, device_removed)"]
    B -->|失败只 warn| C["delete devices 行"]
    C --> D["authCache.invalidate"]
    D --> E["WS 通知 device:removed 或 session:conflict"]
    E --> F["audit.log"]
```

上图是默认契约：先尝试回收私密会话（失败降级），再删行、失效缓存、发 WS 事件、写审计。**`removeDevice` 不遵守这个顺序**——它把 `delete` 放在最前（顺序契约的显式例外），然后是 `endByDevice` → `closeSecretChatsBoundTo` + `deleteDeviceKeyByDeviceId` → `invalidate` → `emitToUsers` → 审计。

两条顺序的权衡值得记一笔：先删行让吊销在第一条语句后就生效、且天然幂等（重复调用只剩空转），代价是删除之后发生的任何清理失败都没有「行还在」这个补偿锚点——私密会话由 `E2eService.closeGoneDeviceChats` 兜底，通话由 `CallService.sweepTimeouts` 兜底，**设备公钥没有任何兜底**。因此新增入口时应默认照「先回收再删」的写法；若要学 `removeDevice` 先删行，必须自己回答兜底问题。

### 七个入口各自的顺序与清理项

| 路径族 | 入口（触发点） | 执行顺序 | 私密会话 trigger |
|---|---|---|---|
| 用户自助 | `POST /auth/devices/:deviceId/offline` → `AuthService.removeDevice` | `delete` → `endByDevice` → `closeSecretChatsBoundTo` + `deleteDeviceKeyByDeviceId` → `invalidate(userId, deviceId)` → `emitToUsers` → 审计 `remove_device` | `device_removed` |
| 退出登录 | `POST /auth/logout` → `AuthService.logout` | `closeSecretChatsBoundTo` → `removeDevice`（内部即上一行的顺序）→ 审计 `logout` | 先 `logout`，再由 `removeDevice` 用 `device_removed` 兜底（此时通常是空操作） |
| 会话策略 | `SESSION_POLICY=single` 踢其他设备（登录时，设备落库后、签发 token 前） | 逐台：`closeSecretChatsOf` → `delete` → `invalidate(userId, d.id)` → `emitToDevices(session:conflict, kicked_by_new_login)`；审计 `session_kicked_by_new_login` | `device_removed` |
| 会话策略 | `MAX_DEVICES_PER_USER` 超限淘汰（所有策略都执行） | 逐台：`closeSecretChatsOf` → `delete` → `invalidate(userId, d.id)` → `emitToDevices(device:removed)`；审计 `device_limit_exceeded` | `device_removed` |
| 管理端 | `POST /admin/devices/:deviceId/offline` → `AdminMessageService.forceOfflineDevice` | `closeSecretChatsBoundTo` → `delete` → `emitToUsers(device:removed)` → 审计 `admin_force_offline_device` | `device_removed` |
| 账号停用 | `AccountService.toggleAccountStatus(id, 'disabled')` | `update status` → `closeSecretChatsOfUser`（逐台）→ `delete({ user_id })` → `invalidate(userId)` → 审计 `disable_account` | `device_removed`（逐台） |
| 账号注销 | `AccountService.softDeleteAccount` | `update deleted_at + status` → `closeSecretChatsOfUser`（逐台）→ `delete({ user_id })` → `invalidate(userId)` → 级联解散群主的群 → 审计 `delete_account` | `device_removed`（逐台） |

再按「做了没做」排一次，缺口一眼可见：

| 入口 | 回收私密会话 | 结束通话 | 删 device key | 失效鉴权缓存 | WS 通知 | 审计 |
|---|---|---|---|---|---|---|
| `removeDevice` | ✅ | ✅ `endByDevice` | ✅ | ✅ 单条 | `emitToUsers`（该用户全部设备） | `remove_device` |
| `logout` | ✅ 两次（`logout` + `device_removed`） | ✅ 借 `removeDevice` | ✅ 借 `removeDevice` | ✅ 单条 | 同 `removeDevice` | `logout` + `remove_device` |
| `single` 踢人 | ✅ | ❌ | ❌ | ✅ 单条 | `emitToDevices`（仅被删设备的房间） | `session_kicked_by_new_login` |
| 超限淘汰 | ✅ | ❌ | ❌ | ✅ 单条 | `emitToDevices`（仅被删设备的房间） | `device_limit_exceeded` |
| `forceOfflineDevice` | ✅ | ❌ | ❌ | ❌ | `emitToUsers`（该用户全部设备） | `admin_force_offline_device` |
| 停用账号 | ✅ 逐台 | ❌ | ❌ | ✅ 用户维度 | ❌ 不发删除事件 | `disable_account` |
| 注销账号 | ✅ 逐台 | ❌ | ❌ | ✅ 用户维度 | ❌ 不发删除事件 | `delete_account` |

几处细节值得单独说明：

- **`removeDevice` 的内部容错不对称**：`endByDevice` 单独包一层 `try/catch`（失败只 `console.warn('[auth] end calls failed: ...')`，不允许阻塞下线）；`closeSecretChatsBoundTo` 与 `deleteDeviceKeyByDeviceId` 同在**第二个** `try` 块里、顺序是「先会话后公钥」，若关闭会话抛错，删公钥会被跳过。审计行只证明删行与流程走完，不证明各清理步骤成功——排查残留要翻服务日志而不是审计表。
- **`logout` 的差别只是语义与返回值**：先用 `logout` 触发器兜底关一次会话并拿到 `closed` 数（失败只 warn、`closed = 0`），再复用 `removeDevice`，返回 `{ closed_secret_chats }` 供前端提示「已结束 N 个加密聊天」。设备行已不存在时同样返回成功，因此幂等；它删的是本设备记录，不影响同账号其它设备。
- **会话策略两处的通知口径与 `removeDevice` 不同**：`emitToDevices(..., [d.id], ...)` 只推给被删设备自己的 `device:{id}` 房间（该设备早已断连就收不到），而 `removeDevice` / `forceOfflineDevice` 用 `emitToUsers` 推给该用户的**全部**设备。
- **账号路径是「逐台回收 + 批量删」**：`closeSecretChatsOfUser` 先按 `user_id` 取出全部设备 id，逐台 `closeSecretChatsBoundTo(id, 'device_removed')`，单台失败只 warn 并继续，然后一条 `delete({ user_id })` 收尾。停用与注销都走这条，`invalidate(userId)` 是用户维度清空，因为缓存里同时存了 `user.status` 与设备快照。

### 仍然没人做的两件事：通话与设备公钥

`CallService.endByDevice` 与 `KeysService.deleteDeviceKeyByDeviceId` 在 `src/` 内**只有 `removeDevice` 一个调用点**。于是除「用户自助下线 / 退出登录」之外的五个入口留下两类残留：

- **通话**：被踢/被停用/被管理员强制下线的设备参与的通话不会被立即结束，只能等 `CallService.sweepTimeouts`（每分钟）在 `CALL_RING_TIMEOUT_SECONDS`（默认 45s）或 `CALL_MAX_HOURS` 兜底，被叫会看到一个永远没人接的来电界面。**但私密会话里的通话是例外**：`closeSecretChatsBoundTo` → `closeSecretChat` → `hardDelete` 的第 ⓪ 步会先 `endByConversation(conversationId, 'session_closed')`，所以那条会话上的通话会被顺手结束（`end_reason=session_closed`，而非 `peer_offline`）。
- **设备公钥**：没人删。`E2eService.closeGoneDeviceChats`（每小时，最多 200 条）只把「绑定设备行已不存在，或最后活跃早于 `E2E_DEVICE_GONE_DAYS`（默认 7 天）」的进行中私密会话以 `device_gone` 关闭，不碰 `device_keys`。被强制下线或停用的设备可能长期留在可加密目标列表里。

**管理端强制下线是最值得盯的缺口**：它连 `authCache.invalidate` 都没调（`AdminMessageService` 的构造函数里没有 `AuthCacheService`，只注入了 `dataSource / events / audit / e2eService`），于是 `AUTH_CACHE_TTL_MS`（默认 30s）内被删设备的旧 access token 仍能命中缓存通过守卫，REST 接口照常可用；而 `AdminPresenceController` 上那行注释还写着「删设备记录 + 失效鉴权缓存 + WS 通知 + 审计」，与实现不一致。

加固方向很直接：让 `forceOfflineDevice`、会话策略的两处删除、账号停用/注销都复用 `removeDevice`（或把级联抽成一个共享的「设备下线钩子」），并把「先回收再删」的顺序契约写进钩子。V7.0 的通话清理就是这么漏掉的——新增清理项时只改了一条路径，症状要等到「有人正通话时被管理员踢下线」才会暴露。

### 这些行为是怎么被测试锁住的

- `test/modules/secret-chat/device-cleanup.spec.ts`：管理员强制下线「先关会话再删设备」（`invocationCallOrder` 断言）、停用账号「按该用户全部设备逐一回收 + 一次批量 delete」、启用账号「不回收会话、不删设备」、注销账号「先回收再删」（`invocationCallOrder` 断言）。注意其中的顺序断言只覆盖强制下线与注销；停用用例断言的是逐台回收次数与批量 delete 参数，顺序靠实现保证。
- `test/modules/auth/session-policy.spec.ts`：`notify` 只推其他设备且不删行、不 invalidate；`single` 逐台删行 + 逐台回收加密会话 + `invalidate(userId, d.id)` + 推 `kicked_by_new_login` + 写审计；`allow` 与「只有一台设备」不发冲突事件；`MAX_DEVICES_PER_USER=2` 只淘汰最久未活跃且同步回收其会话；`=0` 不限制；非法 `SESSION_POLICY` 按 `notify` 兜底。
- `test/modules/secret-chat/logout.spec.ts`：先关会话（`logout` 触发器）再删行、返回 `closed_secret_chats`、关会话抛错不阻塞退出、`deviceId` 为空时不做任何操作。
- `test/common/auth-cache-invalidation.spec.ts`：`removeDevice` 精确调用 `invalidate(userId, deviceId)`，停用/启用调用 `invalidate(userId)`，启用不删设备（用例标题里的「事务内」是历史措辞，实现已不是事务）。
- `test/modules/events/events.gateway.spec.ts` 与 `test/modules/presence/presence.service.spec.ts` 分别锁住断连即离线与在线读接口的边界。

## 扩展与改动时的注意点

- **新增删除路径 = 加全级联**：任何新的「删 `devices` 行」代码都必须回答六个问题——鉴权缓存失效了吗？私密会话回收了吗？进行中通话结束了吗？设备公钥清理了吗？WS 收到 `device:removed` 了吗？审计写了吗？少答一个就是上一节列出的那类缺口。
- **顺序默认「先回收、再删行」**：回收失败不得阻止吊销（`try/catch` + warn + 照删）。只有像 `removeDevice` 那样先删行才需要额外兜底，而设备公钥当前没有兜底。
- **模块依赖**：`AuthService` 通过构造函数注入 `CallService`，所以 `AuthModule` 显式 `imports: [E2eModule, KeysModule, CallModule]`；`AdminMessageService` 只注入 `E2eService`（没有 `AuthCacheService`、没有 `CallService`），`AccountService` 注入 `E2eService` 与 `AuthCacheService` 但没有 `CallService`——这正是上表里那一列 ✗ 的来源。新增级联的外部依赖时沿这条链补 import；`CallModule` 不得反向依赖 `AuthModule`，否则成环。
- **多实例部署**：`socket_count` 在 DB 里做 `increment/decrement`，多实例下计数仍然正确；但 `emitToUsers` / `emitToDevices` 依赖进程内 socket.io 的 `to(room).emit`，跨实例会失效，需要 socket.io Redis Adapter。目前是单实例设计，鉴权缓存也是进程内 `Map`。
- **改在线字段前先查读方**：`is_online` 的读侧至少有 `PresenceService`、`AdminMessageService`、`StatsService` 的 `online_devices`/`online_users`、`PushService.pickOffline`，以及 `CallService.pickCalleeDevice` 这个「不显眼但要命」的一侧；`last_active_at` 还是普通会话选被叫设备的排序键。新增或修改「在线」判定必须同步这些地方，尤其不能漏掉推送（静默丢消息）与通话（打不通 / 空振铃）。
- **迁移的存量修正**：`1767900000000-AddDevicePresence` 在建完 `socket_count` / `online_at` / `offline_at` 与 `idx_devices_online` 后，无条件把历史 `is_online = 1` 全部刷成 0（`socket_count` 归零），由真实连接与心跳重建；迁移用 `information_schema` 判断做幂等。上线时若前端还没接心跳，会让所有人「一直离线」，平滑手段是先把 `ONLINE_TTL_SECONDS` 调大再改回。UA 列由 `1768200004000-AddDeviceUaFields` 单独追加，存量行保持 `NULL`。
- **测试落点**：UA 解析的错误恢复与优先级在 `test/common/ua-parser.spec.ts`（含 iPadOS 桌面模式伪装、鸿蒙、微信/UC、`curl` 不抛错）；在线读接口在 `test/modules/presence/presence.service.spec.ts`；断连即离线在 `test/modules/events/events.gateway.spec.ts`；下线级联在 `test/modules/secret-chat/device-cleanup.spec.ts`、`logout.spec.ts`、`test/modules/auth/session-policy.spec.ts` 与 `test/common/auth-cache-invalidation.spec.ts`；下线结束通话的 `endByDevice` 语义在 `test/modules/call/call.service.spec.ts`（但「`removeDevice` 真的调了 `endByDevice`」目前只靠 mock 存在性，没有端到端断言）。测试分层原则见 [测试策略](../testing/test-strategy.md)。
