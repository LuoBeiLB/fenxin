---
type: workflow
title: 设备删除级联 —— 五条入口与共有不变量
description: 把 auth / account / admin 三处删 devices 行的代码收成一条跨系统工作流：八种用户可见的删除动作映射到五处删行调用点，逐条记录顺序、副作用、失败容忍与审计 action，并给出「先关私密会话再删行」这一核心不变量、不删行的 device_gone 定时兜底通道，以及改这里必须跑的测试。
tags: [device-deletion, session-revocation, secret-chat, call-teardown, auth-cache, websocket-events, audit-log, cron-cleanup]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-12T01:08:11.422Z
sources:
  - id: openwiki-source-56553476987ea38dba389963
    resource: repo://docs/E2E_LIFECYCLE.md
  - id: openwiki-source-cae0868f8b7258675a4a2ca7
    resource: repo://src/common/cache/auth-cache.service.ts
  - id: openwiki-source-8702013a1a0b1ec8366508d7
    resource: repo://src/common/guards/jwt-auth.guard.ts
  - id: openwiki-source-adb2ba960f234372e466b7ab
    resource: repo://src/database/migrations/1768200001000-AddDeviceKeys.ts
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-dca8032cff00afa199d061e5
    resource: repo://src/modules/admin/admin-presence.controller.ts
  - id: openwiki-source-acd473c84f08cfc0d3ad8e46
    resource: repo://src/modules/auth/auth.controller.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-bfd70ba958cc4ad8a6a63901
    resource: repo://src/modules/events/events.gateway.ts
  - id: openwiki-source-b22936119c2d1b66a59a14b9
    resource: repo://src/modules/keys/keys.service.ts
  - id: openwiki-source-6f310ef2539c2805ae18251e
    resource: repo://test/common/auth-cache-invalidation.spec.ts
  - id: openwiki-source-6f406b7369f6be0a972a45ea
    resource: repo://test/modules/auth/session-policy.spec.ts
  - id: openwiki-source-edf6bb1282a7491be8dce4cc
    resource: repo://test/modules/secret-chat/device-cleanup.spec.ts
  - id: openwiki-source-943ccaa36af05df4df72b28c
    resource: repo://test/modules/secret-chat/logout.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-12T01:08:11.422Z" }
---

# 设备删除级联 —— 五条入口与共有不变量

本页只讲一件事：**一台设备"被删掉"时，系统到底按什么顺序做了什么**。`devices` 行是会话的唯一载体，删行即吊销——这件原语有八种用户可见的触发方式（本人下线、退出登录、单点登录踢人、设备数淘汰、管理员强制下线、停用账号、注销账号、僵尸会话自动扫描），但落到代码只有**五处**会真的执行 `DELETE FROM devices`，其中两处藏在同一个 `applySessionPolicy` 里，另两处（停用 / 注销账号）是同构的两份实现。第八条（`device_gone` 扫描）**不删设备行**，却是同一条收敛链上的自动通道，因此也记录在本页。

各入口的**业务语义**（谁在什么场景下触发、前端看到什么）写在 [认证与设备会话生命周期](auth-and-device-sessions.md) 与 [设备与在线状态](../concepts/devices-and-presence.md)；本页不重复那部分，专心记录**顺序、副作用、差异与失败语义**——也就是改这段代码时最容易搞错的那些细节。

| 用户可见动作 | 路由 | 落到的删行代码点 |
|---|---|---|
| 本人下线其它设备 | `POST /auth/devices/:deviceId/offline` | `AuthService.removeDevice` |
| 退出登录 | `POST /auth/logout` | `AuthService.logout` → `removeDevice` |
| 单点登录踢人 | 登录流程内（`SESSION_POLICY=single`） | `AuthService.applySessionPolicy` single 分支 |
| 设备数淘汰 | 登录流程内（`MAX_DEVICES_PER_USER`） | `AuthService.applySessionPolicy` 上限分支 |
| 管理端强制下线 | `POST /admin/devices/:deviceId/offline` | `AdminMessageService.forceOfflineDevice` |
| 停用账号 | `POST /accounts/:id/toggle-status`（`status=disabled`） | `AccountService.toggleAccountStatus` |
| 注销账号 | `DELETE /accounts/:id` | `AccountService.softDeleteAccount` |
| 僵尸会话扫描（**不删行**） | 每小时 `@Cron('0 * * * *')` | `E2eService.closeGoneDeviceChats` |

## 核心不变量：删设备行之前必须先物理关闭它绑定的私密会话

私密会话（`conversations.e2e_mode = 1`）的可见性是**按绑定设备**过滤的：pending 阶段对目标用户所有设备可见，`active` 之后只有 `e2e_device_a` / `e2e_device_b` 两台设备能看到（见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)）。而会话的唯一性约束是「一对用户只允许一条 pending/active 行」，重复发起会被 `findActiveOrPending` 预检拦成 409 `E2E_PAIR_EXISTS`。

两条事实叠起来就是本页的主线：

- **设备行一删，这条会话在客户端就永远不可见**（没有任何设备还能把它列出来）；
- **只要行还在，同一对用户就再也发不起新的私密会话**（409 `E2E_PAIR_EXISTS`）。

于是产生一种谁也看不见、又阻断新会话的僵尸行。`AuthService.closeSecretChatsOf` 的注释把这个结论直接写成规则——「所有删除设备的地方都必须调用这里」：

```ts
/**
 * 设备记录被删除前，回收它绑定的加密会话。
 *
 * 会话只对绑定设备可见：设备记录一旦删除，会话在客户端就永远不可见，
 * 但只要行还在，同对用户就无法再发起新的加密会话（E2E_PAIR_EXISTS）。
 * 因此所有删除设备的地方都必须调用这里。失败只告警，不阻塞登录/下线主流程。
 */
private async closeSecretChatsOf(deviceId: string): Promise<void>
```

这条不变量是**当前唯一被五条入口全覆盖**的清理项，也是唯一被测试用调用顺序断言钉住的一项（`test/modules/secret-chat/device-cleanup.spec.ts` 用 `mock.invocationCallOrder` 比较关闭与删行的先后）。私密会话的关闭是**物理删除**：`E2eService.closeSecretChat → hardDelete` 依次删 OSS 附件、回执、墓碑、消息、会话级焚毁设置、成员、会话行，没有 `closed` 状态可查。

「删行即吊销」则由两层保证，与本页的入口无关：`JwtAuthGuard` 在缓存未命中时校验 `devices` 行存在，不存在即 401 `设备已下线，请重新登录`（缓存命中路径**不查库**，见下文「现状与风险」）；WS 握手同样校验，被拒后 `client.disconnect(true)`。细节见 [请求管线](../architecture/request-pipeline.md) 与 [实时事件](../architecture/realtime-events.md)。

## 入口 1 / 2：`removeDevice`（本人下线）与 `logout`（退出登录）

`removeDevice` 是**唯一**级联完整的路径，也是唯一顺序与众不同的路径：它**先删行，再收拾副作用**；其余四条入口都是先关会话再删行。

```mermaid
sequenceDiagram
    autonumber
    participant C as 客户端
    participant AC as AuthController
    participant AS as AuthService
    participant DB as devices 表
    participant Call as CallService
    participant E2E as E2eService
    participant Keys as KeysService
    participant Cache as AuthCacheService
    participant WS as EventsGateway
    participant Audit as AuditService

    C->>AC: POST /auth/devices/:deviceId/offline
    AC->>AS: removeDevice(userId, deviceId)
    AS->>DB: delete id=deviceId and user_id=userId
    Note over AS,DB: 第一步即删行 丢弃 affected
    AS->>Call: endByDevice(deviceId)
    Note over AS,Call: 独立 try/catch 失败只 console.warn
    Call-->>AS: 通话置 missed 或 ended reason=peer_offline
    AS->>E2E: closeSecretChatsBoundTo(deviceId, device_removed)
    E2E-->>AS: 绑定会话物理删除 并推 e2e:closed
    AS->>Keys: deleteDeviceKeyByDeviceId(deviceId)
    Note over AS,Keys: 与上一步同一 try 块 关会话抛错则跳过删公钥
    AS->>Cache: invalidate(userId, deviceId)
    AS->>WS: emitToUsers device:removed 房间 user:userId
    AS->>Audit: log action=remove_device targetId=deviceId
    AC-->>C: 200 设备已下线
```

上图是 `removeDevice` 的完整级联（`logout` 在其头部多一步，见后）。逐步的副作用：

1. **删行**：`delete({ id: deviceId, user_id: userId })`，返回值（`affected`）被丢弃。行不存在也照样往下走，所以这条路径是幂等的。
2. **结束通话**（独立 `try/catch`）：`callService.endByDevice(deviceId)` 把该设备参与的 `ringing` 通话置 `missed`、`active` 置 `ended`，`end_reason` 恒为 `peer_offline`，推 `call:ended` 给双方设备并写一条 `type='call'` 的通话摘要消息。返回的通话条数被丢弃（既不下发也不进审计）。失败只 `console.warn('[auth] end calls failed: ...')`。
3. **关私密会话**：`e2eService.closeSecretChatsBoundTo(deviceId, 'device_removed')`。pending 行推 `e2e:request_gone`（`reason: 'cancelled'`），active 行推 `e2e:closed`（`trigger: 'device_removed'`），都发往两条绑定设备的 `device:{id}` 房间。`hardDelete` 内部还会先调一次 `endByConversation(conversationId, 'session_closed')` 结束该会话里的通话。
4. **删设备公钥**：`keysService.deleteDeviceKeyByDeviceId(deviceId)`，按 `device_id` 删 `device_keys` 行（`device_id` 全局唯一，不用带 `user_id`）。
5. **失效鉴权缓存**：`authCache.invalidate(userId, deviceId)`，只清这一条 `${userId}:${deviceId}`，同账号其它设备不受影响。
6. **WS 广播**：`emitToUsers(DEVICE_REMOVED, [userId], { device_id })` 发往 `user:{userId}` 房间，同账号全部在线连接都会收到（含被删的那台，用于立即跳登录页）。
7. **审计**：`action: 'remove_device'`、`targetId: deviceId`。

第 3、4 步在**同一个** `try` 块里、按「先会话后公钥」排列，所以**关闭会话抛错会跳过删公钥**；而两者的失败日志文案完全相同（都是 `[auth] close secret chats failed: ...`），从日志分不出是哪一步挂的。

第 2 步排在第 3 步之前有一个可观测后果：私密会话关闭时会再调一次 `endByConversation`，但那时该设备参与的通话已被 `endByDevice` 结束、不再是 live 状态，因此**在这条路径上，通话的 `end_reason` 恒为 `peer_offline`**。把两步调换，私密会话里的通话就会记成 `session_closed`。

### `logout`：头部多一步、顺序相反

`logout(userId, deviceId)` 复用 `removeDevice`，只在本机绑定的私密会话上"抢跑"一步：

1. `closeSecretChatsBoundTo(deviceId, 'logout')` —— 拿到关闭数量（`rows.length`），失败只 `console.warn` 且 `closed = 0`；
2. `removeDevice(userId, deviceId)` —— 其中那次 `device_removed` 关闭此时通常是空转；`endByDevice` 只覆盖其余（普通/群会话里的）通话，记为 `peer_offline`；
3. `audit.log({ action: 'logout', targetId: deviceId })`；
4. 返回 `{ closed_secret_chats }`。

三个细节：

- **`closed` 是"找到的绑定会话数"，不是"逐条成功数"**。`closeSecretChatsBoundTo` 内部没有逐条容错（见下文「失败容忍」），一条抛错就整体冒泡，`closed` 保持 0——所以它要么等于命中数，要么等于 0。
- **`deviceId` 为空**：不关会话、不删行，只写一条 `logout` 审计、返回 0（控制器取的是令牌里的 `deviceId`，正常流量下非空，这是防御分支）。
- 同一个退出动作因此可能产生两种 `end_reason`：本机私密会话里的通话是 `session_closed`，其它通话是 `peer_offline`。

## 入口 3 / 4：`applySessionPolicy` 的两条分支

`applySessionPolicy(userId, current, ip)` 在登录流程里被调用，位置固定在**设备落库之后、签发令牌之前**（理由见 [认证与设备会话生命周期](auth-and-device-sessions.md)）。分支一（`single` 踢人）与分支二（设备数上限淘汰）共享同一套四步处置，区别只在事件名与审计 action。

**`single` 分支**（`SESSION_POLICY=single` 且存在其它设备）：

1. `closeSecretChatsOf(d.id)` —— 私有封装，内部 `closeSecretChatsBoundTo(d.id, 'device_removed')`，包在自己的 `try/catch` 里（`Logger('Auth').warn`）；
2. `deviceRepo.delete({ id: d.id })`；
3. `authCache.invalidate(userId, d.id)`；
4. `emitToDevices(SESSION_CONFLICT, [d.id], { reason: 'kicked_by_new_login', new_device, at })` —— 只进被踢设备的 `device:{id}` 房间；
5. 循环结束后写**一条**审计 `session_kicked_by_new_login`（`detail: policy=single kicked=N`），然后 `return`。

那个 `return` 有语义：`single` 分支**跳过**设备数上限逻辑（单点登录本来就把其它设备清空了）。每台设备是 `await` 串行的，且整段发生在**签发新令牌之前**——所以 `SESSION_POLICY=single` 下登录耗时随「被踢设备数 × 各自的私密会话数」线性增长，没有超时保护（只有失败降级）。

**上限分支**（所有策略都执行，`single` 除外）：

- 判定：`max = MAX_DEVICES_PER_USER`（默认 5，`<= 0` 不限制），`max > 0 && others.length + 1 > max`；`others` 按 `last_active_at DESC`，被淘汰的是 `others.slice(max - 1)`，即最久未活跃的那批。
- 每台同样四步，但第 4 步推的是 `emitToDevices(DEVICE_REMOVED, [d.id], { device_id })`。
- 循环后写**一条**审计 `device_limit_exceeded`（`detail: max=N evicted=M`）。

两条分支的**共同缺口**（相对 `removeDevice`）：不调 `endByDevice`，不调 `deleteDeviceKeyByDeviceId`，也不推 `device:removed` 给整个用户房间（`single` 走 `session:conflict`，淘汰只推给被删设备自己）。`notify` 策略与上限是互相独立的，所以同一台旧设备可能先后收到 `session:conflict`（提醒）与 `device:removed`（自己被淘汰）。

被淘汰设备的通话不会被立即结束，但因为该设备已拿不到令牌（守卫 401），它既不能接听也不能挂断——这通电话靠 `CALL_RING_TIMEOUT_SECONDS`（默认 45s）判 `missed(timeout)`，或 `CallService.sweepTimeouts`（每分钟）在超过 `CALL_MAX_HOURS`（默认 4h）时以 `timeout` 兜底，或对方挂断，详见 [通话信令与状态机](call-signaling.md)。

## 入口 5：管理端强制下线

`AdminMessageService.forceOfflineDevice(deviceRecordId, operatorId, ip)`：

1. `findOne({ id: deviceRecordId })`，不存在 → 404 `设备不存在`；
2. `try` `closeSecretChatsBoundTo(deviceRecordId, 'device_removed')`，失败 `Logger('AdminMessage').warn`；
3. `delete({ id: deviceRecordId })`；
4. `emitToUsers(DEVICE_REMOVED, [device.user_id], { device_id })`（发往该用户 `user:{id}` 房间）；
5. 审计 `admin_force_offline_device`，`targetType: 'device'`、`targetId: deviceRecordId`，`detail` 里带 `user_id` 与设备名/类型。

缺三样：**不结束通话**（无 `endByDevice`）、**不删设备公钥**、**不失效鉴权缓存**。

后一项需要把代码与注释分开陈述，因为两者不一致：

- **代码**：`AdminMessageService` 的构造函数只注入 `DataSource` / `EventsGateway` / `AuditService` / `E2eService`，没有 `AuthCacheService`；`forceOfflineDevice` 里也没有任何 `invalidate` 调用。
- **注释**：`AdminPresenceController` 上该路由的注释写的是「强制下线：删设备记录 + 失效鉴权缓存 + WS 通知 + 审计」。
- **实际后果**：`JwtAuthGuard` 命中缓存时**不查 `devices` 行**，因此在 `AUTH_CACHE_TTL_MS`（默认 30s）窗口内，被强制下线设备的旧 access token 仍能通过守卫、REST 接口照常可用。其余四条入口都会失效缓存，唯独这条不会。

## 入口 6：停用账号与注销账号

两个方法各写了一遍，顺序同构（先改账号状态 → 回收会话 → 批量删行 → 整用户失效缓存），差别只在首尾：

**`toggleAccountStatus(targetUserId, 'disabled', …)`**

1. `userRepo.update(targetUserId, { status: 'disabled' })`；
2. `closeSecretChatsOfUser(targetUserId)` —— 先 `find({ user_id }, select: ['id'])` 取该用户全部设备，再**逐台** `closeSecretChatsBoundTo(d.id, 'device_removed')`，单台失败只 `Logger('Account').warn`，继续下一台；
3. `delete({ user_id: targetUserId })` 批量删行（不带 `id`，一次删光）；
4. `authCache.invalidate(targetUserId)` —— **整用户**清除（单参调用清掉 `${userId}:` 前缀的全部条目）；
5. 审计 `disable_account`（`targetType: 'user'`）。

状态为 `active` 时只做第 1、4、5 步（审计 `enable_account`）：**启用账号不回收会话、不删设备行**——设备早已在停用时删光，启用后用户重新登录才会产生新行。

**`softDeleteAccount(targetUserId, …)`**

1. 校验：不存在或已删 → 404；删自己 → 400 `不能删除自己的账号`；目标是 `admin` → 400 `不能删除管理员账号`；
2. `userRepo.update({ deleted_at: NOW(), status: 'disabled' })`；
3. `closeSecretChatsOfUser`（同上，逐台容错）；
4. `delete({ user_id })`；
5. `authCache.invalidate(userId)`；
6. `groupService.dissolveGroupsOnAccountDelete(...)` —— 级联解散其为群主的全部群（这是停用没有的一步，见 [会话、群组与频道](../architecture/conversations-groups-channels.md)）；
7. 审计 `delete_account`（`detail` 里带 `cascade-dissolved X/Y owned groups`）。

两条路径共同的缺口：**不发任何 WS 事件**（既没有 `device:removed`，也没有 `session:conflict`），服务端也没有主动断开已建立的 socket——被停用/注销的用户只会在下一次 REST 请求（整用户缓存已失效，立即 401/`账号已被停用或不存在`）或 WS 重连握手被拒时才发现自己被吊销。同时**不结束通话、不删设备公钥**。

## 自动通道：`device_gone` 每小时扫描（不删设备行）

`E2eService.closeGoneDeviceChats`（`@Cron('0 * * * *')`）是所有入口失败后的最后兜底，它**只关私密会话，不碰 `devices` / `device_keys`**。执行分两段：

1. **SQL 过滤**：`e2e_mode = 1 AND e2e_state IN (1, 2) AND created_at < now - E2E_DEVICE_GONE_DAYS`（默认 7 天），按 `created_at ASC` 取最多 200 条；
2. **逐条判定绑定设备**（`e2e_device_a`/`e2e_device_b` 任一命中即关）：设备行**不存在** → 命中；否则 `last_active_at ?? online_at ?? created_at` 早于同一切点 → 命中。逐条 `try/catch` 调 `closeSecretChat(..., 'device_gone')`，单条失败只 warn 并继续。

三点必须分开陈述：

- **代码里有 `created_at < cutoff` 这个前置门槛**：一条刚建立几小时、但绑定设备行已被删除的会话，本轮扫描根本不会取到它，要等它满 7 天。`docs/E2E_LIFECYCLE.md` §4 把僵尸条件写成「设备行不存在 **或** 最后活跃超窗口」，没有提这个前置门槛——以代码为准。
- 它关掉 pending 与 active 两种状态，因此**也顺带结束了私密会话里的通话**（`hardDelete → endByConversation('session_closed')`），但普通会话里的通话不在它的范围内。
- 它不删设备公钥，也不回收 `devices` 行（没有行可回收——命中的情形之一恰恰是行已不存在）。

## 入口 × 副作用矩阵

| 入口 | 删行代码点 | 回收私密会话（trigger） | `endByDevice` 结束通话 | 删设备公钥 | 失效鉴权缓存 | WS 事件（房间） | 审计 action |
|---|---|---|---|---|---|---|---|
| 本人下线 | `removeDevice` | ✅ `device_removed`（**删行之后**） | ✅ `peer_offline` | ✅ | ✅ `invalidate(userId, deviceId)` | `device:removed`（`user:{id}`） | `remove_device` |
| 退出登录 | `logout` → `removeDevice` | ✅ `logout`（删行**之前**）+ `device_removed`（空转） | ✅ 其余通话 `peer_offline` | ✅ | ✅ 单设备 | `device:removed`（`user:{id}`） | `logout` + `remove_device` |
| `SESSION_POLICY=single` | `applySessionPolicy` single 分支 | ✅ `device_removed`（删行之前） | ❌ | ❌ | ✅ 单设备 | `session:conflict`（`device:{id}`，`kicked_by_new_login`） | `session_kicked_by_new_login` |
| 设备数淘汰 | `applySessionPolicy` 上限分支 | ✅ `device_removed`（删行之前） | ❌ | ❌ | ✅ 单设备 | `device:removed`（`device:{id}`） | `device_limit_exceeded` |
| 管理端强制下线 | `forceOfflineDevice` | ✅ `device_removed`（删行之前） | ❌ | ❌ | ❌（**无调用**） | `device:removed`（`user:{id}`） | `admin_force_offline_device` |
| 停用账号 | `toggleAccountStatus('disabled')` | ✅ `device_removed`（逐台，删行之前） | ❌ | ❌ | ✅ `invalidate(userId)` | ❌ | `disable_account` |
| 注销账号 | `softDeleteAccount` | ✅ `device_removed`（逐台，删行之前） | ❌ | ❌ | ✅ `invalidate(userId)` | ❌ | `delete_account` |
| `device_gone` 扫描 | 不删行 | ✅ `device_gone` | ❌（仅私密会话内的通话经 `session_closed` 结束） | ❌ | — | `e2e:closed` / `e2e:request_gone` | ❌（不写审计） |

矩阵里值得单独记住的三格：

- **设备公钥只有一格是 ✅**：`deleteDeviceKeyByDeviceId` 全仓唯一调用点是 `removeDevice`。`KeysService` 的方法注释写的是「用于管理员强制下线 / 会话策略踢人」，但这两处实际上都没调它——注释与实现不一致。`device_keys` 表**没有外键**（迁移里只建了唯一键与普通索引），因此其余入口删行后留下的 `device_keys` 行是孤儿，没有任何路径会回收；读取端按 `(user_id, device_id)` 精确取，而 `devices.id` 是服务端生成的一次性 uuid、不会复用，所以影响是存储残留而不是可用性。
- **通话只有两格是 ✅**，但没打勾的入口也并非完全不管：只要该入口关闭了私密会话，会话里的通话会以 `session_closed` 结束（`hardDelete` 的第一步）；遗留的是**普通/群会话里的通话**。
- **管理端强制下线是唯一不失效缓存的入口**，这是矩阵里唯一的"❌ 但代码能跑"的格子。

## 失败容忍：每条 `try/catch` 只告警不阻塞

所有清理步骤都被刻意设计成"失败不阻塞吊销"——设备下线是安全动作（令牌必须立刻失效），不能因为在收尾步骤里遇到一次 DB 抖动就整体失败。粒度与日志 API 并不统一：

| 位置 | 日志 API | 容错粒度 | 失败后的行为 |
|---|---|---|---|
| `AuthService.closeSecretChatsOf` | `Logger('Auth').warn` | 单台设备的全部会话（一次调用） | 继续删行、继续推事件 |
| `removeDevice` 通话段 | `console.warn` | 单台设备 | 继续会话/公钥清理 |
| `removeDevice` 会话+公钥段 | `console.warn` | 一个 `try` 包两步 | 关会话抛错 → **跳过删公钥** |
| `logout` 关会话段 | `console.warn` | 单次调用 | `closed = 0`，仍删行、仍审计 |
| `AccountService.closeSecretChatsOfUser` | `Logger('Account').warn` | **每台设备** | 该设备剩余会话中断，下一台继续 |
| `forceOfflineDevice` | `Logger('AdminMessage').warn` | 单台设备 | 继续删行、推事件、审计 |
| `closeGoneDeviceChats` | `Logger('E2E').warn` | **每条会话** | 继续下一条 |
| `hardDelete` 的 `endByConversation` | `Logger('E2E').warn` | 单条会话 | 继续物理删除 |

一个跨行都成立的细节：**`E2eService.closeSecretChatsBoundTo` 自身没有逐条 try/catch**——它查出该设备绑定的会话后逐条 `closeSecretChat`，任一条抛错就中断该设备剩余会话并冒泡给调用方。所以上表里"单台设备的全部会话"这种粒度是由**调用方**的 try/catch 决定的，不是由 `closeSecretChatsBoundTo` 保证的。想改成"单条失败不阻塞其它"，改的是 `closeSecretChatsBoundTo`（`closeAllMine` 与 `closeGoneDeviceChats` 就是逐条容错的写法）。

另一点：**审计行只证明「删行 + 流程走完」，不证明清理成功**。清理失败只进日志，而 `removeDevice` / `logout` 这两处用的是 `console.warn`（不是 Nest `Logger`），排查下线相关的残留数据时要翻进程 stdout 而不是审计表。

## 现状与风险：副作用按 `deviceId` 裸执行

`removeDevice` 的 `DELETE` 带了两列约束 `{ id: deviceId, user_id: userId }`，所以删不动别人的设备行；但**后续三步只按 `deviceId` 执行**：`endByDevice(deviceId)`、`closeSecretChatsBoundTo(deviceId, …)`、`deleteDeviceKeyByDeviceId(deviceId)`。控制器把路径参数直接透传，既没有前置的"这台设备属于当前用户"校验，也没有在 `affected === 0` 时提前返回。

因此用别人的设备 uuid 调 `POST /auth/devices/:deviceId/offline`，会得到这样的结果：设备行**删不掉**（`affected = 0`），但那台设备的通话被结束、它绑定的私密会话被物理关闭、它的设备公钥被删除，并且目标用户会收到一条 `device:removed`。`devices.id` 是服务端生成的 uuid、不可枚举，但这只是难度，不是校验。同一条路径上 `closeSecretChat` 的授权分支对 `device_removed` 触发器允许「参与者或绑定设备」，所以它不会在 E2E 层被拦下。

## 排查对照：不同入口留下的不同痕迹

| 现象 | 说明 |
|---|---|
| 普通会话里的通话一直显示进行中 | 走的是 `single` / 淘汰 / 强制下线 / 停用 / 注销中的一条；等 45s（ringing）或 4h（active）兜底 |
| 通话记录里 `end_reason` 是 `session_closed` | 该通话在私密会话里，会话被关闭时被 `hardDelete` 一并结束（任何关会话的入口都可能造成） |
| `device_keys` 里有查不到设备行的残留 | 该设备不是经由 `removeDevice` 删除的（其余四条入口都不删公钥，且无 FK 级联） |
| 被强制下线后 30 秒内旧 token 还能用 | `forceOfflineDevice` 不失效鉴权缓存，命中缓存的守卫不查 `devices` 行 |
| 一对用户发不起新私密会话、又看不到旧会话 | 关会话那一步失败了，等 `closeGoneDeviceChats`，且要等该会话 `created_at` 满 `E2E_DEVICE_GONE_DAYS` |
| 被停用/注销的用户 WS 还连着、还能收到推送 | 这两条路径不发 WS 事件、也不主动断连，只靠下一次 REST 401 或重连被拒 |

## 改这里要跑哪些测试

```bash
node node_modules/jest/bin/jest.js --ci --runInBand --coverage=false
```

（必须串行；测试范式与替身写法见 [测试策略](../testing/test-strategy.md)。）

| 测试文件 | 改什么必须跑 |
|---|---|
| `test/modules/secret-chat/device-cleanup.spec.ts` | **唯一锁顺序的用例**：管理员强制下线、注销账号用 `mock.invocationCallOrder` 断言「先关会话再删行」；停用账号断言逐台 `closeSecretChatsBoundTo('dev-1'/'dev-2', 'device_removed')` 后按 `user_id` 批量删；启用账号断言两者都不发生 |
| `test/modules/auth/session-policy.spec.ts` | `single` 逐台 `closeSecretChatsBoundTo(id, 'device_removed')` + `invalidate(userId, id)` + `session:conflict/kicked_by_new_login` + `session_kicked_by_new_login` 审计；上限淘汰只选最久未活跃那台（`d-old-2`）并回收其会话；`max=0` 不限制；非法策略兜底 `notify` |
| `test/common/auth-cache-invalidation.spec.ts` | `removeDevice` → `invalidate(userId, deviceId)`；`toggleAccountStatus` 两分支 → `invalidate(userId)`；`changePassword` / `resetPassword` 的整用户失效 |
| `test/modules/secret-chat/logout.spec.ts` | 先 `logout` 触发器关会话再删行、返回关闭数、关会话抛错不阻塞退出、空 `deviceId` 直接返回 0 |
| `test/modules/call/call.service.spec.ts` | `endByDevice` 结束该设备参与的通话（`reason=peer_offline`）、`endByConversation` 用 `session_closed` |

**明确的测试空白**（改动这些地方时回归测试不会告警，需要自己补断言）：

- 没有任何用例断言 `removeDevice` 真的调了 `endByDevice` 或 `deleteDeviceKeyByDeviceId`——`auth-cache-invalidation.spec.ts` 只断言 `invalidate`，五个 Auth 相关 spec 里的 `endByDevice` 替身纯属"为了构造成功"。
- `closeSecretChatsOf` 的失败降级（关会话抛错后仍删行、仍推事件）无用例；`session-policy.spec.ts` 的替身永远成功。
- `forceOfflineDevice` **不失效缓存**这一现状没有测试覆盖（也没有测试断言它调用过 `invalidate`），所以"补上失效"或"确认不失效"都不会有好坏信号。
- `closeGoneDeviceChats` 的 `created_at` 门槛、200 条上限、逐条容错都没有单测；`device_keys` 孤儿行同样无人断言。

## 相关页面

- [认证与设备会话生命周期](auth-and-device-sessions.md) — 登录四阶段、`applySessionPolicy` 的调用时机、`refresh` / 心跳、`removeDevice` 与 `logout` 的业务语义
- [设备与在线状态](../concepts/devices-and-presence.md) — `devices` 行的身份语义、`is_online` 双轨维护、六条删除入口的速查表与扩展注意点
- [私密会话与设备绑定](../concepts/secret-chat-device-binding.md) — 可见性为什么按设备过滤、`E2E_PAIR_EXISTS` 唯一约束与僵尸会话的来历
- [设备公钥服务](../clients/keys-service.md) — `(user_id, device_id)` 公钥行、`deleteDeviceKeyByDeviceId` 的删除口径
- [实时事件](../architecture/realtime-events.md) — `user:{id}` / `device:{id}` 房间与 `device:removed`、`session:conflict`、`e2e:closed` 的 payload 约定
- [通话信令与状态机](call-signaling.md) — `endByDevice` / `endByConversation` 的状态迁移与 `call:ended`
- [私密会话生命周期](secret-chat-e2e.md) — 发起 / 接受 / 关闭 / 清理的完整链路
- [首次启动与管理端能力](../operations/bootstrap-and-admin.md) — 停用 / 注销账号、重置密码等管理动作的运维口径
- [测试策略](../testing/test-strategy.md) — 「先回收再删」的顺序断言写法与 DB-free 替身范式
