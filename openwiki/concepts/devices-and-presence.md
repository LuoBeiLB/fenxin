---
type: concept
title: 设备与在线状态 — 吊销语义、心跳与 socket_count
description: 设备是认证的第一类主体：devices 行既承载 (user_id, device_id) 唯一性与 UA 派生的展示信息，也是 JWT 校验与吊销的锚点；is_online 由 socket_count、心跳与 PresenceScheduler 三方共同维护，且离线判定的延迟会直接决定离线推送是否发出。
tags: [devices, presence, heartbeat, online-status, revocation, user-agent, push-notification, session-policy]
verified:
  - by: openwiki/0.9.0
    at: 2026-11-10T06:51:51.918Z
sources:
  - id: openwiki-source-26942ed0660d0a2a0f1b89b1
    resource: repo://docs/DEVICE_UA.md
  - id: openwiki-source-023eccd1264ca0acc2f6f030
    resource: repo://docs/ONLINE_PRESENCE.md
  - id: openwiki-source-8702013a1a0b1ec8366508d7
    resource: repo://src/common/guards/jwt-auth.guard.ts
  - id: openwiki-source-7f196e4e16292374d45df143
    resource: repo://src/common/ua/ua-parser.ts
  - id: openwiki-source-176fe1b4af39b0ef45634913
    resource: repo://src/database/migrations/1767900000000-AddDevicePresence.ts
  - id: openwiki-source-745c83e8243bcede404e0098
    resource: repo://src/entities/device.entity.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-dca8032cff00afa199d061e5
    resource: repo://src/modules/admin/admin-presence.controller.ts
  - id: openwiki-source-79a60b5386a6e43591e22b01
    resource: repo://src/modules/auth/auth.module.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-76b180792080282088b51d99
    resource: repo://src/modules/auth/presence.scheduler.ts
  - id: openwiki-source-bfd70ba958cc4ad8a6a63901
    resource: repo://src/modules/events/events.gateway.ts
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
  - id: openwiki-source-126b7e8baa05ea43e33b667a
    resource: repo://test/modules/events/events.gateway.spec.ts
  - id: openwiki-source-6a06bed9d6a7dc3c625f094d
    resource: repo://test/modules/presence/presence.service.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-11-10T06:51:51.918Z" }
---

# 设备与在线状态 — 吊销语义、心跳与 socket_count

在这个系统里「设备」不是一条审计日志，而是一个**鉴权主体**：访问令牌的 payload 带 `deviceId`，`JwtAuthGuard` 每次请求都要确认 `devices` 表里那一行仍然存在，因此删除设备行就是吊销（见 [认证与设备会话](../workflows/auth-and-device-sessions.md)）。同一行还承载在线状态、加密密钥归属与私密会话绑定。本页讲清三件事：设备行从哪来、在线状态由谁维护、以及它们各自失效时的后果。

## `devices` 行的身份与内容

`Device` 实体上挂着复合唯一索引 `idx_devices_user_device`（`user_id + device_id` 唯一）。注意这里的两个 `device_id` 不是一回事：

- `devices.id` —— 行主键（uuid），令牌 payload 里的 `deviceId`、WS 的 `device:{id}` 房间、`e2e` 绑定用的都是它；`device:online` / `device:offline` 事件里的 `device_id` 也是它。
- `devices.device_id` —— 客户端生成并持久化的**设备指纹**，用于「同一设备重复登录不产生新行」。不同账号可以共用同一指纹（同一台物理机登录两个账号 → 两行）。

登录流程按 `(user_id, device_id)` 查已有行：命中则复用并刷新昵称/UA/在线字段，未命中才 `INSERT`。客户端没传指纹时才用 `crypto.randomUUID()` 兜底，这也意味着每次登录都会生成新设备行。

设备行的职责面很宽，远超「名字 + 类型」：

| 字段组 | 语义 |
|---|---|
| `device_name` / `device_type` | 客户端自报的**昵称**（用户可能改过），为空时用 UA 解析结果兜底 |
| `user_agent` / `browser` / `browser_version` / `os` / `os_version` | 服务端从登录请求头 UA 解析出的客观信息，UA 截断 512 字符 |
| `is_online` / `socket_count` / `online_at` / `offline_at` / `last_active_at` | 在线状态机，见下文 |
| `created_at` | 设备首次落库时间；用户侧设备列表按此倒序 |

## UA 解析：只做展示，绝不参与判定

`parseUserAgent()` 是一个零依赖的纯函数（`src/common/ua/ua-parser.ts`），登录时由 `AuthService.login` 调用，把解析结果写进设备行。它返回 `browser / browser_version / os / os_version / device_type` 五项，匹配顺序是刻意设计的：

- **浏览器**：内置/套壳浏览器先于内核匹配——微信（`MicroMessenger`）、`wxwork`、`QQBrowser`、`QQ`、`UCBrowser`、`HuaweiBrowser`、`MiuiBrowser`、Android WebView（`; wv` 或 `Version/4.0 Chrome/`）都在 Edge / Opera / Samsung Internet / Firefox / Chrome 之前；Safari 只有在带 `Safari/` 且不被前面拦截时才算。
- **操作系统**：HarmonyOS/OpenHarmony 必须先于 Android（鸿蒙 UA 带 Android）；iPadOS 要先于 macOS，因为它默认伪装成 `Macintosh; Intel Mac OS X 10_15`，只能靠 `Mobile/` 特征识别。
- **设备类型**：`os = iPadOS` 或含 `iPad|Tablet` 或「Android 但不带 `Mobile`」判 `tablet`；`iPhone|iPod|Android.*Mobile|Windows Phone|Mobile Safari` 判 `mobile`；桌面系统判 `desktop`；其余 `unknown`。注意 `device_type` 在登录时是「客户端自报优先、UA 兜底」，只有解析结果从不覆盖客户端昵称类字段。

解析结果的可信度有硬上限，代码与文档都把话说明白了：

> **UA 可被客户端任意伪造，只能当展示信息，不能用于安全判定。** 风控、设备互信、举报定责都不能读 `browser` / `os` / `device_type`。

其余已知局限同样是展示层问题：iOS 上 Chrome/Edge/Firefox 都是 WebKit，只能靠 `CriOS` / `EdgiOS` / `FxiOS` 前缀区分，认不出就显示 Safari；Chrome 101+ UA 冻结导致版本号只剩大版本（`129.0.0.0`），所以 `ua_display` 只取主版本；Windows 10 与 11 的 UA 都是 `NT 10.0`，统一显示 `10/11`；部分桌面版微信内置浏览器不带 `MicroMessenger`，会退化成 Chrome。

空值或异常 UA（例如 `curl`）不抛错，返回全 `null` 的 `UNKNOWN`，`device_type` 为 `unknown`。展示串由 `formatUaDisplay()` 拼成 `"Chrome 129 · Windows 10/11"`；`GET /auth/devices` 在返回每条设备时用同一套拼接逻辑即时生成 `ua_display` 字段，为 `null` 时前端回退显示 `device_name`。存量设备（V6.2 之前创建）这 5 列全为 `NULL`，因此必然回退。

## 在线状态：三方维护的 `is_online`

`is_online` 曾经只在登录时置 `true`、从不置 `false`，管理端「在线设备数」于是变成历史累计值。现在的语义是：**`is_online` 是一座带过期兜底的缓存，真值由 `socket_count` 与 `last_active_at` 推导**。写入方有三处：

1. **`EventsGateway.handleConnection`**（WS 握手成功后）：`socket_count + 1`，并置 `is_online = true`、`online_at = now`、`last_active_at = now`，随后广播 `device:online`。
2. **`POST /auth/devices/:deviceId/heartbeat`**（60 次/分钟限流）：刷新 `last_active_at`，置 `is_online = true`，`online_at` 只在原值为空时写入（不重置在线时长），`offline_at` 清空；返回 `{ server_time, online_ttl }` 供客户端校准。心跳存在的原因是移动端切后台/弱网会静默断连且不触发 disconnect，也可能根本不连 WS。
3. **`EventsGateway.handleDisconnect`**：`socket_count = GREATEST(socket_count - 1, 0)` 并刷新 `last_active_at`；**第二条** UPDATE 只在 `socket_count = 0 AND is_online = 1` 时置离线，`affected > 0` 才广播 `device:offline`。两条 UPDATE 都必须分开执行，否则 MySQL `SET` 子句左到右求值会让计数语义含糊。两条语句都不 `await`，各自在 `.catch` 里降级为 `logger.warn`——断连处理不能阻塞事件循环；握手未完成的连接（`client.data.deviceId` 为空）直接 `return`，不碰数据库。

`socket_count` 的存在理由是多连接：同一浏览器开三个标签页就有 3 条 socket，关掉一个不等于离线，所以在线与否不能用 0/1 表达。

心跳与前两条通道都不是严格权威的——断连事件可能丢失、进程可能被杀。因此 `PresenceScheduler`（`@Cron(EVERY_MINUTE)`，随 `AuthModule` 注册）每分钟做一次兜底清扫。

```mermaid
stateDiagram-v2
    [*] --> Offline
    Offline --> Online : WS 握手成功 socket_count 加 1
    Offline --> Online : 心跳刷新 last_active_at
    Online --> Online : 心跳在 ONLINE_TTL_SECONDS 内
    Online --> Online : 另一标签页握手 socket_count 大于 1
    Online --> Offline : WS 断开后 socket_count 归 0
    Online --> Offline : PresenceScheduler 清扫 socket_count 为 0 且心跳过期
    Offline --> Removed : 用户下线 或 管理员强制下线 或 单点登录踢人 或 超限淘汰
    Online --> Removed : 上述任一删除路径
    Removed --> [*]
```

上图是设备记录的生命周期：`Online` 与 `Offline` 是同一行记录上的状态翻转，`Removed` 是删除行（吊销）。图中的两条「Online → Offline」边就是维护路径——WS 断开事件（即时，2026 起的 V6.2 行为）与 `PresenceScheduler` 清扫（兜底，覆盖断连事件丢失导致 `socket_count` 残留）。

### 清扫任务的判定与批量上限

`sweepOffline()` 的条件固定为：

```sql
is_online = 1
AND socket_count <= 0
AND (last_active_at IS NULL OR last_active_at < cutoff)   -- cutoff = now - ONLINE_TTL_SECONDS
```

它先 `select(['id', 'user_id'])` 取最多 500 行再批量 `update`，因为广播需要知道具体是哪几台设备；随后按 `user_id` 分组，逐台 `emitToUsers(DEVICE_OFFLINE, ...)`。异常只记日志（`Presence sweep failed: ...`），不会让调度器崩掉。由于 `take(500)` 限制，一次积压超过 500 台时需要多分钟才能收敛。

`ONLINE_TTL_SECONDS` 默认 150 秒（容错 2~3 个心跳周期），三处读取它的地方必须保持一致：`PresenceScheduler.onlineTtlSeconds()`、`AuthService.onlineTtlSeconds()`（心跳返回给客户端的 `online_ttl`）、以及管理端概览里的 `online_ttl_seconds` 与 `stale_online_devices` 自检口径。运维参数见 [配置](../operations/configuration.md)。

### 关键失败模式：在线判定的延迟会静默吞掉推送

这是本页最值得记住的一条因果链。离线推送的候选集合由 `PushService.pickOffline()` 决定，而它的唯一判据就是 `devices.is_online = 1`：

```ts
qb.andWhere('d.is_online = 1');
// 匹配到的 user_id 视为"在线"，剩下的才推
```

也就是说：**只要 `is_online` 还残留为 `1`，该用户就不会收到离线推送**，而不会报任何错。旧的实现依赖「调度器每分钟 + `last_active_at` 超过 150s」才置离线，App 切后台断连后最长约 210 秒内被判在线 → 这段时间的消息一律不推，前端表现为「控制台日志有、业务消息没有」。这正是 `handleDisconnect` 里第二条 UPDATE（`socket_count = 0` 即置离线）存在的原因，其回归测试 `test/modules/events/events.gateway.spec.ts` 把三条断言钉死：计数用 `GREATEST`、置离线带 `socket_count = 0 AND is_online = 1` 守卫、只有 `affected > 0` 才广播。

反向的失败模式同样存在：如果客户端不发心跳又不保持 WS，设备会在 `ONLINE_TTL_SECONDS` 后被清扫判离线——这时对其他人而言推送反而会照发，但管理端与 `GET /presence/*` 会一致显示该设备离线。

## 在线状态的读路径

内部只有一个数据源（`devices.is_online`），但对外有四个不同暴露面的读路径，差异是刻意的：

| 接口 | 面向 | 返回粒度 | 是否暴露设备细节 |
|---|---|---|---|
| `GET /presence/online` | 用户端 | 用户（分页、`keyword` 过滤，`pageSize` 钳到 100） | 否：通讯录白名单字段 + `online_devices` + `last_active_at` |
| `GET /presence/users?ids=` | 用户端 | 用户（单次 ≤ 200，重复 ID 去重，无设备记录按离线） | 否 |
| `GET /presence/me` | 用户端 | 本账号每台设备（含 `socket_count`、`is_current`） | 是，但只限本人 |
| `GET /admin/presence/overview`、`/admin/presence/devices` | 管理端 | 聚合数量 / 设备维度 | 是：设备名、指纹、`socket_count`、手机号 |

用户端可以看「谁在线」的理由是领域前提而非疏忽：通讯录本身是全员可见的组织架构（没有好友关系表），在线状态不构成信息升级；但设备名/IP/指纹仍然只在管理端可见。这条边界由 `test/modules/presence/presence.service.spec.ts` 守着——它断言 `listOnlineUsers` 的返回体里不含 `password_hash`，并把 `pageSize=999` 钳到 100、空 `ids` 与超过 200 个 `ids` 判 400。

聚合口径要注意两处 SQL 细节：`PresenceService.listOnlineUsers` 用 `getRawMany()`，因此每个字段都必须显式 `AS <字段名>`，否则 TypeORM 会把 `u.phone` 落成列名 `u_phone`，映射出来全是 `null`。而 `getMyPresence` 返回的 `socket_count` 从不参与「是否在线」的判断，只用来说明当前有几条连接。

管理端概览里的 `stale_online_devices` 是一个**运维自检指标**：统计「`is_online = 1` 且 `socket_count <= 0` 且心跳已过期」的行数。正常情况下它应当是 0；长期不为 0 说明清扫任务没跑（调度器未注册、DB 写入失败等），此时离线推送会持续沉默。

## 吊销：删行即失效

设备行的删除是全系统统一的「会话终止」原语，共有四条入口：

- 用户自助：`POST /auth/devices/:deviceId/offline`（`AuthService.removeDevice`）。
- 退出登录：`POST /auth/logout`（`AuthService.logout`），会在删行前兜底关闭该设备绑定的加密会话并返回 `closed_secret_chats`，幂等。
- 管理端强制下线：`POST /admin/devices/:deviceId/offline`（`AdminMessageService.forceOfflineDevice`），带 `device_name`/`device_type`/`user_id` 的审计记录。
- 会话策略：`SESSION_POLICY=single` 踢掉其他设备，或 `MAX_DEVICES_PER_USER` 超限淘汰最久未活跃的设备。

删除后有三层吊销同时生效，缺一层就会出现「设备已删但仍能发消息」的窗口：

1. **`JwtAuthGuard`**：缓存 miss 时查 `devices` 行，不存在即 `401 设备已下线，请重新登录`。
2. **`AuthCacheService.invalidate(userId, deviceId)`**：守卫有 30s 缓存，必须精准失效该设备的条目，否则缓存窗口内旧令牌仍然通过。`single` 模式与超限淘汰同样逐台调用它。
3. **WS**：`handleConnection` 握手时校验设备行存在，否则直接 `client.disconnect(true)`——已经建立的连接不会主动断，但重连会被拒；同时 `emitToUsers(DEVICE_REMOVED, ...)` 推给该用户全部设备（含被删的那台，用于立即跳登录页）。

`removeDevice` 还捆绑了两条与设备强绑定的清理，且都包在 `try/catch` 里以免阻塞主流程：`e2eService.closeSecretChatsBoundTo(deviceId, 'device_removed')` 关闭该设备绑定的所有私密会话（并通知对方设备），`keysService.deleteDeviceKeyByDeviceId(deviceId)` 删除设备级公钥，防止已下线设备继续被当作加密目标。这是「设备即身份」的直接后果：私密会话按设备配对，下线设备等于销毁它的加密身份。

`SESSION_POLICY` 的执行点是**设备落库之后、签发 token 之前**（`applySessionPolicy`），这样新设备登录失败不会连带踢掉旧设备。`notify`（默认）只向**其他**设备的 `device:{id}` 房间推 `session:conflict`，用 `emitToDevices` 而非 `emitToUsers`，避免新设备自己收到一次多余的弹窗；`single` 则逐台删行 + 失效缓存 + 推 `kicked_by_new_login`。设备数上限在所有策略下都执行，被淘汰者收到 `device:removed` 并写 `device_limit_exceeded` 审计。事件细节见 [实时事件](../architecture/realtime-events.md)。`test/modules/auth/session-policy.spec.ts` 覆盖三种策略的分支与淘汰顺序。

## 扩展与改动时的注意点

- **多实例部署**：`socket_count` 在 DB 里做 `increment/decrement`，多实例下计数仍然正确；但 `emitToUsers` / `emitToDevices` 依赖进程内 socket.io 的 `to(room).emit`，跨实例会失效，需要 socket.io Redis Adapter。目前是单实例设计。
- **改在线字段前先查读方**：`is_online` 有四个读侧（`PresenceService`、`AdminMessageService`、`StatsService` 的 `online_devices`/`online_users`、`PushService.pickOffline`）外加 `AdminMessageService.presenceOverview` 的 `stale_online_devices` 自检。新增「在线」判定必须在这些地方同步，尤其不能漏掉推送那条，否则又是一次静默丢消息。
- **迁移的存量修正**：`1767900000000-AddDevicePresence` 在建完 `socket_count` / `online_at` / `offline_at` 与 `idx_devices_online` 之后，无条件把历史 `is_online = 1` 全部刷成 0（`socket_count` 也归零），由真实连接与心跳重建；迁移用 `information_schema` 判断做幂等。上线时若前端还没接心跳，会让所有人「一直离线」，平滑手段是先把 `ONLINE_TTL_SECONDS` 调大再改回。
- **测试落点**：UA 解析的错误恢复与优先级在 `test/common/ua-parser.spec.ts`（含 iPadOS 桌面模式伪装、鸿蒙、微信/UC、`curl` 不抛错）；在线读接口在 `test/modules/presence/presence.service.spec.ts`；断连即离线在 `test/modules/events/events.gateway.spec.ts`；吊销与设备生命周期在 `test/modules/auth/auth.service.spec.ts` 与 `test/modules/secret-chat/logout.spec.ts`。测试分层原则见 [测试策略](../testing/test-strategy.md)。
