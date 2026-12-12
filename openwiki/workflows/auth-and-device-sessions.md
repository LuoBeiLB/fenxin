---
type: workflow
title: 认证与设备会话生命周期
description: 从 POST /auth/login 到设备落库、会话策略处置（single 踢人 / notify 提醒 / 设备数淘汰）、token 对签发，再到 refresh、强制改密门、心跳、设备列表、下线设备与幂等退出登录的完整链路；重点记录 applySessionPolicy 在删行前逐台 closeSecretChatsOf、以及 logout 先回收会话再走 removeDevice 的顺序语义。
tags: [authentication, jwt, login, session-policy, device-session, token-refresh, heartbeat, logout, auth-cache, secret-chat, call-teardown]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-12T01:08:11.422Z
sources:
  - id: openwiki-source-26942ed0660d0a2a0f1b89b1
    resource: repo://docs/DEVICE_UA.md
  - id: openwiki-source-56553476987ea38dba389963
    resource: repo://docs/E2E_LIFECYCLE.md
  - id: openwiki-source-023eccd1264ca0acc2f6f030
    resource: repo://docs/ONLINE_PRESENCE.md
  - id: openwiki-source-8702013a1a0b1ec8366508d7
    resource: repo://src/common/guards/jwt-auth.guard.ts
  - id: openwiki-source-dfce0906732bec6aeb0eece9
    resource: repo://src/database/seed.service.ts
  - id: openwiki-source-745c83e8243bcede404e0098
    resource: repo://src/entities/device.entity.ts
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-acd473c84f08cfc0d3ad8e46
    resource: repo://src/modules/auth/auth.controller.ts
  - id: openwiki-source-79a60b5386a6e43591e22b01
    resource: repo://src/modules/auth/auth.module.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-3a6323d22114c3bcad743034
    resource: repo://src/modules/auth/token.service.ts
  - id: openwiki-source-e00680ea691cefc47e6be250
    resource: repo://src/modules/call/call.constants.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-bfd70ba958cc4ad8a6a63901
    resource: repo://src/modules/events/events.gateway.ts
  - id: openwiki-source-eceed436240c2c225f21f376
    resource: repo://src/modules/events/events.types.ts
  - id: openwiki-source-04d358a5ceebd5c5fe19ff93
    resource: repo://test/auth/token.service.spec.ts
  - id: openwiki-source-6f310ef2539c2805ae18251e
    resource: repo://test/common/auth-cache-invalidation.spec.ts
  - id: openwiki-source-a8910c0f87789450dadb25ce
    resource: repo://test/modules/auth/auth.service.spec.ts
  - id: openwiki-source-5b3b25e9d399e1d2235161e3
    resource: repo://test/modules/auth/burn-preference.spec.ts
  - id: openwiki-source-6f406b7369f6be0a972a45ea
    resource: repo://test/modules/auth/session-policy.spec.ts
  - id: openwiki-source-62d1e4c91f9ac93591b6e58c
    resource: repo://test/modules/call/call.service.spec.ts
  - id: openwiki-source-943ccaa36af05df4df72b28c
    resource: repo://test/modules/secret-chat/logout.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-12T01:08:11.422Z" }
---

# 认证与设备会话生命周期

本页把认证链路从头走到尾：一次 `POST /auth/login` 如何在同一个方法里完成「账号门禁 → 设备落库 → 会话策略处置 → 签发令牌」，之后的 `refresh`、强制改密门、心跳、设备列表，以及三条终止路径（用户自助下线、退出登录、被策略踢掉）各自做了哪些收尾、漏了哪些收尾。设备的**身份语义与在线状态机**写在 [设备与在线状态](../concepts/devices-and-presence.md)，请求管道的守卫细节写在 [请求管道](../architecture/request-pipeline.md)，私密会话与设备的绑定关系写在 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)，通话状态机写在 [通话信令与状态机](call-signaling.md)——本页只讲这些机制在认证流程里的**时序与边界**。

一条贯穿全页的主线：`devices` 行是「会话」的唯一载体，删行即吊销。但删行有六条入口，级联深度各不相同；本页覆盖其中四条（`removeDevice`、`logout`、`SESSION_POLICY=single` 踢人、`MAX_DEVICES_PER_USER` 淘汰），管理端强制下线与停用/注销账号的路径由 [设备删除级联](device-deletion-cascade.md) 统一说明，本页只在需要对照时点名。[设备与在线状态](../concepts/devices-and-presence.md) 里那张六行对照表是速查版，本页讲的是为什么顺序那样排。

整个链路的入口都在同一个控制器上（`src/modules/auth/auth.controller.ts`），全部业务判断集中在 `AuthService`：

| 路由 | 鉴权 | 限流 | 服务方法 |
|---|---|---|---|
| `POST /auth/login` | `@Public()` | 每 IP 5 次 / 分钟 | `login()` |
| `POST /auth/refresh-token` | `@Public()` | 30 次 / 分钟 | `refresh()` |
| `POST /auth/change-password` | 需 access token | 默认 | `changePassword()` |
| `GET` / `PUT /auth/profile` | 需 access token | 默认 | `getProfile()` / `updateProfile()` |
| `GET /auth/devices` | 需 access token | 默认 | `getDevices()`（含 `ua_display`） |
| `POST /auth/devices/:deviceId/offline` | 需 access token | 默认 | `removeDevice()`（结束通话 + 关私密会话） |
| `POST /auth/devices/:deviceId/heartbeat` | 需 access token | 60 次 / 分钟 | `heartbeat()` |
| `POST /auth/logout` | 需 access token，`@HttpCode(200)` | 默认 | `logout()`（复用 `removeDevice`） |

登录被单独收紧到每分钟 5 次，是为了挡住手机号遍历与暴力破解——这与账号维度的锁定是**两套互不替代**的防线：限流按 IP 计数，锁定按账号计数。

## 服务骨架：`AuthService` 的依赖清单（位置参数）

`AuthService` 是这条链路唯一的业务实现，构造函数按**位置**注入 8 个依赖：

| # | 依赖 | 在认证链路里干什么 |
|---|---|---|
| 1 | `DataSource` | 取 `AppUser` / `Device` 仓库 |
| 2 | `AuditService` | `login` / `change_password` / `remove_device` / `logout` / `session_kicked_by_new_login` / `device_limit_exceeded` 留痕 |
| 3 | `TokenService` | `issueTokenPair` |
| 4 | `AuthCacheService` | 主动失效鉴权缓存 |
| 5 | `EventsGateway` | `emitToUsers` / `emitToDevices` |
| 6 | `KeysService` | 设备下线时删设备级公钥 |
| 7 | `E2eService` | 关设备绑定的私密会话（`removeDevice`、`logout`、`applySessionPolicy` 三处都会调）；登录时 `listMine` 带回 `e2e_on_other_devices` |
| 8 | `CallService` | 设备下线 / 退出时 `endByDevice` 结束进行中的通话 |

`AuthModule` 因此 `imports: [E2eModule, KeysModule, CallModule]`，三者各自导出对应 service，且都不反向依赖 `AuthModule`（没有 `forwardRef`）。

这条清单是**改代码时会踩的坑**：`test/modules/auth/auth.service.spec.ts`、`test/modules/auth/session-policy.spec.ts`、`test/modules/auth/burn-preference.spec.ts`、`test/common/auth-cache-invalidation.spec.ts`、`test/modules/secret-chat/logout.spec.ts` 都用 `new AuthService(dataSource, audit, tokenService, authCache, events, keys, e2e, call)` 直接构造，并各自手写一份替身（末位是 `{ endByDevice: jest.fn(async () => 0) }`）。这些替身大多以 `as any` / `as unknown as X` 断言，**在构造函数中间插入或调换依赖不会引起编译错误，只会让替身错位**（错位的 `endByDevice` 变成别的依赖，直到某条断言找不到方法才炸）；追加到末尾则会先以「参数个数不匹配」暴露。新增依赖时请追加在末尾，并同步这五个文件的替身。

## 登录：一次调用里的四个阶段

`AuthService.login(phone, password, deviceInfo, meta)` 的四个阶段是**顺序敏感**的，理解顺序比记住每一步更重要。

```mermaid
sequenceDiagram
    autonumber
    participant C as 客户端
    participant AC as AuthController
    participant AS as AuthService
    participant DB as MySQL
    participant ACache as AuthCacheService
    participant EG as EventsGateway
    participant E2E as E2eService

    C->>AC: POST /auth/login phone password device_name device_type device_id
    AC->>AS: login 附带 req.ip 与 user-agent
    AS->>DB: SELECT app_users WHERE phone
    alt 手机号不存在
        AS-->>C: 401 Invalid phone or password
    end
    alt locked_until 未过期
        AS-->>C: 401 Account locked 附带剩余秒数
    end
    alt status 非 active 或已软删除
        AS-->>C: 401 账号已被停用
    end
    AS->>AS: argon2.verify 校验密码
    alt 校验失败或 verify 抛错
        AS->>DB: login_fail_count 加 1 达 5 次写 locked_until 并清零计数
        AS-->>C: 401 Invalid phone or password
    end
    AS->>DB: login_fail_count 清零 locked_until 置空
    AS->>AS: parseUserAgent 解析 user-agent
    alt 客户端 device_id 命中已有设备行
        AS->>DB: UPDATE 复用该行 刷新昵称 UA 在线字段
    else 无命中
        AS->>DB: INSERT 新设备行 device_id 缺省用 randomUUID
        alt 该账号设备行数大于 1
            AS->>EG: emitToUsers device:added 账号全部设备
        end
    end
    AS->>AS: applySessionPolicy userId device ip
    alt SESSION_POLICY 为 single 且存在其他设备
        loop 每台其他设备 按 last_active_at DESC
            AS->>E2E: closeSecretChatsOf 即 closeSecretChatsBoundTo id device_removed
            AS->>DB: DELETE 该设备行
            AS->>ACache: invalidate userId 与该设备 id
            AS->>EG: emitToDevices session:conflict kicked_by_new_login
        end
        AS->>DB: 写一条 session_kicked_by_new_login 审计
        Note over AS: 直接 return 跳过设备数上限逻辑
    else SESSION_POLICY 为 notify 且存在其他设备
        AS->>EG: emitToDevices session:conflict new_device_login
    end
    alt 超出 MAX_DEVICES_PER_USER
        loop 每台被淘汰设备
            AS->>E2E: closeSecretChatsOf 即 closeSecretChatsBoundTo id device_removed
            AS->>DB: DELETE 该设备行
            AS->>ACache: invalidate userId 与该设备 id
            AS->>EG: emitToDevices device:removed
        end
        AS->>DB: 写 device_limit_exceeded 审计
    end
    AS->>AS: tokenService.issueTokenPair 生成 access 与 refresh
    AS->>DB: 写 action 为 login 的审计
    AS->>E2E: listMine boundDevice 为 other
    E2E-->>AS: 结果为 e2e_on_other_devices 失败则回退空数组
    AS-->>C: user 与令牌对 device force_change_pwd e2e_on_other_devices
```

上图是 `login()` 的完整时序：设备落库与会话策略都排在签发令牌之前，`e2e_on_other_devices` 在最后且失败不阻塞登录。注意**登录链路本身从不调 `endByDevice`**——被 `single` 或设备数上限删掉的设备，其通话不会在这一步被结束（见下文「被策略踢掉或超限淘汰」）。

### 阶段一：账号门禁（不泄露账号是否存在）

依次是四个判断，全部抛 `UnauthorizedException`：

1. `phone` 查不到用户 → `Invalid phone or password`。
2. `locked_until` 仍在未来 → `Account locked. Try again in N seconds`（N 是剩余秒数，向上取整）。
3. `status !== 'active'` 或 `deleted_at` 非空 → `账号已被停用`。
4. `argon2.verify` 失败（含 verify 本身抛错，被 `.catch(() => false)` 吞成「校验失败」）→ `login_fail_count + 1`；累计到 `MAX_LOGIN_FAILS = 5` 时同时写入 `locked_until = now + LOCK_DURATION_MINUTES(15) 分钟` 并把计数**重置为 0**，然后抛 `Invalid phone or password`。

两个常量写死在文件顶部（`MAX_LOGIN_FAILS`、`LOCK_DURATION_MINUTES`），没有走环境变量。第 1 步和第 4 步返回**同一条消息**，所以攻击者无法从响应区分「手机号不存在」与「密码错」；但第 2、3 步的消息不同——被停用或被锁的账号是已知存在的，泄露这一点并不增加攻击面，反而让真实用户知道该找管理员。

失败计数清零的时机有两个：成功登录（`login_fail_count: 0, locked_until: null`）与触发锁定（计数归 0，改由 `locked_until` 承担惩罚）。这意味着锁定到期后是全新的 5 次机会。

> 锁定是按**账号**计数的：任何人用错误密码打某个手机号 5 次，就能让真实用户 15 分钟登不进来。这是暴力破解防护的固有代价，靠 IP 维度的 5 次/分钟限流降低触发频率。

### 阶段二：设备落库与去重

设备的唯一性锚点是 `(user_id, device_id)` 复合唯一索引（`idx_devices_user_device`），其中 `devices.device_id` 是**客户端生成并持久化**的指纹，不是主键：

- 客户端传了 `device_id` 且命中已有行 → 复用，**不新建**，刷新 `device_name`（客户端为准，空值不覆盖）、`device_type`、`user_agent`（截断 512 字符）、`browser/browser_version/os/os_version`，并置 `is_online = true`、`online_at = online_at ?? now`、`offline_at = null`、`last_active_at = now`。
- 未命中 → `INSERT`，`device_id` 缺省时用 `crypto.randomUUID()` 兜底。**没传指纹的旧客户端每次登录都会产生一条新设备行。**

UA 只在「客户端没给」时兜底：`device_name` 回退到 `ua.browser`（再退到 `'Unknown device'`），`device_type` 回退到 `ua.device_type`（再退到 `'unknown'`）。UA 解析规则与可信度边界见 [设备与在线状态](../concepts/devices-and-presence.md)——一句话：**UA 只做展示，可被伪造，不能用于安全判定**。

`device:added` 的触发条件很窄：**只有真正新建了设备行、并且在插入之后该账号的设备行数大于 1** 时才推（推给该账号全部在线设备，含新设备自己，客户端按 `device_id` 自行忽略）。首台设备登录不打扰用户；同一设备重复登录走复用分支，同样不推——`test/modules/auth/auth.service.spec.ts` 把这两条都钉成了回归断言。

### 阶段三：会话策略与设备数上限（必须在落库之后、签发令牌之前）

代码把这条顺序约束写在了注释里，理由也写在注释里：

```ts
// V6.0 会话策略（SESSION_POLICY=allow|notify|single）+ 设备数上限
// 放在设备落库之后、签发 token 之前：single 模式下先踢旧设备再发 token，
// 避免"新设备登录失败导致两边都掉线"。
await this.applySessionPolicy(user.id, device, meta.ip);
```

`applySessionPolicy(userId, current, ip)` 先用 `deviceRepo.find({ user_id })` 按 `last_active_at DESC` 取出该账号全部设备，再滤掉当前设备得到 `others`，构造一次 `newDevice = { id, name, ip, at }`，然后按 `SESSION_POLICY` 分支：

| 策略 | 行为 | 推送目标与 payload |
|---|---|---|
| `allow` | 不推任何冲突事件，不删任何设备（仍会执行设备数上限） | — |
| `notify`（默认，非法值也按此兜底） | 多端并存，只提醒 | `emitToDevices(SESSION_CONFLICT, others.map(d => d.id), { reason: 'new_device_login', new_device, at })` |
| `single` | 逐台处置其他设备后写一条审计并**直接 return** | 每台单独 `emitToDevices(SESSION_CONFLICT, [d.id], { reason: 'kicked_by_new_login', new_device, at })` |

`single` 分支里**每一台**设备都按固定四步顺序处理，全部 `await`（串行，不是并发）：

1. `closeSecretChatsOf(d.id)` —— 私有封装，内部 `e2eService.closeSecretChatsBoundTo(d.id, 'device_removed')`，包在自己的 `try/catch` 里，失败只 `logger.warn`，**不阻塞删行**。
2. `deviceRepo.delete({ id: d.id })` —— 删行即吊销（守卫下一请求 401）。
3. `authCache.invalidate(userId, d.id)` —— 把 30 秒缓存窗口压到零。
4. `events.emitToDevices(SESSION_CONFLICT, [d.id], { reason: 'kicked_by_new_login', new_device, at })` —— 只进该设备的 `device:{id}` 房间。

循环结束后写**一条**审计 `session_kicked_by_new_login`（`detail` 里带 `policy=single kicked=N`），然后 `return`，因此 `single` 分支**跳过**下面的设备数上限逻辑——单点登录本来就把其他设备清空了。

**为什么「先关会话再删行」不能反过来**：私密会话行只对绑定设备可见，设备行一删，这些会话在客户端就永远不可见，但行还在时同一对用户再发起加密会话会撞 `E2E_PAIR_EXISTS`，变成谁也看不见、又阻断新会话的僵尸记录。`closeSecretChatsOf` 的注释明确要求「所有删除设备的地方都必须调用这里」，`test/modules/auth/session-policy.spec.ts` 用 `expect(closeSecretChatsBoundTo).toHaveBeenCalledWith('d-old-1', 'device_removed')` 把这条钉住。

三个容易踩的细节：

- **推送用 `emitToDevices` 而不是 `emitToUsers`**：冲突提示只进其他设备的房间，新登录的这台不会收到一次「账号在另一台设备登录」的无用弹窗。
- **`single` 的 `return` 是有语义的**：它同时保证了「上限审计不会在单点登录时出现」。反过来说，若把 `single` 改成「保留部分设备」的语义，这行 `return` 就会成为 bug。
- **关会话失败只降级不阻断**：`closeSecretChatsOf` 吞掉异常后，第 2 步照样删行——被踢设备仍然立刻掉线，代价是可能留下一条僵尸会话，只能等 `E2eService.closeGoneDeviceChats` 的每小时兜底（见下文）。

设备数上限在 `single` 之外的所有策略下都执行：`MAX_DEVICES_PER_USER` 默认 5，`<= 0` 表示不限制。判定条件是 `max > 0 && others.length + 1 > max`，超出时取 `others.slice(max - 1)`（`others` 已按 `last_active_at DESC`，所以取到的是最久未活跃的那批），对每台同样按「`closeSecretChatsOf(d.id)` → `deviceRepo.delete` → `authCache.invalidate` → `emitToDevices(DEVICE_REMOVED, [d.id], { device_id: d.id })`」处理，循环后写**一条** `device_limit_exceeded` 审计（`detail` 里带 `max=N evicted=M`）。淘汰路径推的是 `device:removed` 而不是 `session:conflict`。

`notify` 模式与上限是**互相独立**的两件事：策略只提醒不踢人时，设备仍可能因超限被淘汰——于是同一台旧设备可能先后收到 `session:conflict`（提醒）与 `device:removed`（自己被淘汰），前端要分别处理两个事件。

被删设备的令牌为什么立刻失效？因为 `JwtAuthGuard` 每次请求（缓存 miss 时）都要求 `devices` 行存在，而 `authCache.invalidate(userId, deviceId)` 又把 30 秒缓存窗口压到零。守卫细节见 [请求管道](../architecture/request-pipeline.md)。

> 这两条删行路径只做**四件事**：回收私密会话、删设备行、失效缓存、推 WS 事件。它们**不**调 `endByDevice`、也**不**调 `deleteDeviceKeyByDeviceId`——这就是「被踢」与「主动退出」之间残余的差异，详见下文。

### 阶段四：签发令牌

`TokenService.issueTokenPair(payload)` 返回 `{ access_token, refresh_token, expires_in }`，payload 是 `AuthPayload = { userId, phone, role, deviceId }`，其中 `deviceId` 是**设备行主键** `devices.id`（不是客户端指纹）。

两套密钥刻意分开：

| 令牌 | 密钥 env | 有效期 env（默认） | 额外 claim |
|---|---|---|---|
| access | `JWT_SECRET` | `ACCESS_TOKEN_TTL`（7200 秒 = 2h） | — |
| refresh | `JWT_REFRESH_SECRET` | `REFRESH_TOKEN_TTL`（2592000 秒 = 30d） | `type: 'refresh'` |

`verifyRefreshToken` 除了验签还要求 `type === 'refresh'`，因此两个密钥互不通用；`test/auth/token.service.spec.ts` 用「access secret 校验 refresh token 必须失败」和反向断言守住这条边界。密钥与 TTL 的运维口径见 [配置](../operations/configuration.md)。

### 响应体与 `e2e_on_other_devices`

登录成功返回 `user`（`sanitizeUserWithPrefs`，比常规 `sanitizeUser` 多带 `topic` 与 `default_burn_ttl_seconds` 两个偏好字段，让前端登录后不必再拉一次 profile）、`access_token` / `refresh_token` / `expires_in`、`device`（整行设备记录）、`force_change_pwd`，以及 `e2e_on_other_devices`。

最后这个字段是一次**尽力而为**的查询：`e2eService.listMine(user.id, { deviceId: device.id, boundDevice: 'other' })` 返回绑在其它设备上的未结束加密会话，失败时 `.catch(() => [])` 静默回退为空数组。设计上的理由是加密会话治理不能阻塞登录主链路——宁可登录后少一个提示，也不能让登录 500。

`device` 行原样返回，说明响应里带着 `socket_count`、`user_agent` 等字段；`user` 走 sanitize，`password_hash` 不会出现。

## 刷新令牌：只认 refresh token，且回查设备

`POST /auth/refresh-token` 是公开路由，只读 body 里的 `refresh_token`，**不要求 access token 仍然有效**——access 过期正是它存在的场景。流程是：

1. `verifyRefreshToken` 失败（过期 / 签名错 / 没有 `type: 'refresh'`）→ 401 `refresh token 无效或已过期`。
2. 用 payload 里的 `deviceId + userId` 查设备行，不存在 → 401 `设备已下线，请重新登录`。
3. 查用户，`status !== 'active'` 或 `deleted_at` 非空 → 401 `账号已被停用或不存在`。
4. 用**当前的** `user.role` 与 `device.id` 重新 `issueTokenPair`。

三个后果值得记住：

- **删设备行 = 吊销 refresh 能力**。被 `single` 踢掉、超限淘汰、自己下线的设备，连刷新 token 换新令牌的路都被堵死。
- **角色变更随刷新生效**：payload 里取的是数据库当前的 `role`，不是旧 token 里的值。
- **refresh token 不在服务端存储、不轮换**：同一个 refresh token 在 30 天内可以反复换新 access token。没有 jti 黑名单，所以「提前吊销一个尚未过期的 refresh token」只能通过删设备行实现。

## 强制改密门：拦截在守卫层，不在登录接口

`force_change_pwd = true` 时登录**照样成功**并下发令牌——拦截发生在 `JwtAuthGuard`，不在 `login()` 里。置为 `true` 的来源有三处：初始管理员 seed、后台新建账号（含批量导入与 Excel 导入）、管理员重置密码。

守卫的白名单（`FORCE_CHANGE_PWD_WHITELIST`）按 `(method, path)` 精确匹配：

```
POST /api/v1/auth/change-password
GET  /api/v1/auth/profile
PUT  /api/v1/auth/profile
GET  /api/v1/auth/devices
POST /api/v1/auth/devices/:deviceId/offline
GET  /api/v1/
```

其余一律 403 `{ code: 'FORCE_CHANGE_PASSWORD' }`。注意 `POST /auth/logout` 与 `POST /auth/devices/:id/heartbeat` **不在白名单里**：未改密用户既不能随手退出（会被 403），也无法刷新在线状态；但至少还能改密、看资料、看设备列表并下线其它设备。

改密成功后 `changePassword` 必须调 `authCache.invalidate(userId)`——否则缓存里各设备的 `force_change_pwd` 仍是 `true`，用户会在 30 秒 TTL 内继续被 403 拦在业务接口之外。这是「缓存里的判定字段改了就必须主动失效」这条规律最典型的一例，完整清单见 [请求管道](../architecture/request-pipeline.md) 与 [初始化与管理员运维](../operations/bootstrap-and-admin.md)。

`changePassword` 本身是 `old_password` 校验 + `argon2.hash` 写库 + `force_change_pwd: false`，旧密码错返回 **400** `Current password is incorrect`（不是 401），并写 `change_password` 审计。

同一条规律在管理侧的三处体现（都由 `AccountService` 负责）：`resetPassword` 把 `force_change_pwd` 翻回 `true` 后 `invalidate(targetUserId)`；`toggleAccountStatus('disabled')` 先 `closeSecretChatsOfUser` 逐台回收私密会话、再删该账号全部设备行、最后 `invalidate(userId)`；`softDeleteAccount` 同样「先回收会话 → 删全部设备行 → invalidate」再级联解散群。**删除整账号设备行不等于调 `removeDevice`**：这两条路径不会 `endByDevice`、也不删设备公钥，级联细节见 [设备删除级联](device-deletion-cascade.md)。

## 心跳：维护真实在线态

`POST /auth/devices/:deviceId/heartbeat`（60 次/分钟限流）是客户端每 45~60 秒调一次的后台请求：

- 设备行不属于当前用户 → **404** `设备已下线，请重新登录`（与守卫的 401 区分：走到这里说明设备行在守卫查询之后、本次查询之前被删了，或者路径参数与令牌里的 `deviceId` 不一致）。
- 命中 → `last_active_at = now`、`is_online = true`、`online_at = online_at ?? now`（已在线不重置，保证在线时长统计不被心跳拉长）、`offline_at = null`，返回 `{ server_time, online_ttl }`。

`online_ttl` 与 `PresenceScheduler` 读同一个 `ONLINE_TTL_SECONDS`（默认 150 秒，非法或非正数回退到 150），客户端可以据此校准本地时钟与心跳节奏。为什么心跳不能省：移动端切后台/弱网会静默断连且不触发 `disconnect`，也可能根本不连 WS，心跳是「人还在用」最可靠的信号。清扫任务的三方判定与离线推送的因果链见 [设备与在线状态](../concepts/devices-and-presence.md)。

注意心跳的副作用也受「设备数上限」影响：被淘汰的设备已经拿不到令牌，因此连心跳都发不出去，`last_active_at` 就此冻结——这也是超限淘汰按 `last_active_at` 挑选受害者能稳定收敛的原因。

## 设备列表：`ua_display` 由服务端拼装

`GET /auth/devices` → `getDevices(userId)` 按 `created_at DESC` 返回该账号所有设备行，并在原始字段之外补一个 `ua_display`：

- 有 `browser` → 拼 `浏览器 主版本号`（`browser_version` 只取第一段，如 `Chrome 129`）；
- 有 `os` → 拼 `os os_version`（版本原样，如 `Windows 10/11`）；
- 两者用 ` · ` 连接，得到 `Chrome 129 · Windows 10/11`；**两端都解析不出来时值为 `null`**（老设备或空 UA），前端应回退到 `device_name`。

`ua_display` 只是展示层派生字段，不写库，也不改变 `browser/browser_version/os/os_version` 的存储口径；字段语义与 UA 可信度边界见 [设备与在线状态](../concepts/devices-and-presence.md)。

## 终止路径：下线设备、退出登录、被策略踢掉

三条路径最终都落到「删设备行」这一原语上，差别只在语义、附带清理与返回值。管理端强制下线与停用/注销账号另外三条不在本页展开，见 [设备删除级联](device-deletion-cascade.md)。

### `removeDevice`：用户自助下线任意设备

`POST /auth/devices/:deviceId/offline` → `removeDevice(userId, deviceId)`，顺序固定（四段副作用，前两段各自独立容错）：

1. `deviceRepo.delete({ id: deviceId, user_id: userId })` —— 删行即吊销（守卫的每请求校验 + 第 4 步的缓存失效）。
2. **通话收尾（独立 `try/catch`，失败只 `console.warn`）**：`callService.endByDevice(deviceId)` 结束该设备参与的全部进行中通话——`ringing` → `missed`、`active` → `ended`，`end_reason = 'peer_offline'`——并向双方设备推 `call:ended`、写一条 `type='call'` 的通话摘要消息。`endByDevice` 返回的通话数被丢弃（既不下发也不审计）。
3. **设备强绑定清理（另一个独立 `try/catch`）**：`e2eService.closeSecretChatsBoundTo(deviceId, 'device_removed')` 关闭该设备绑定的全部私密会话（物理删除并通知对方 `e2e:closed`），`keysService.deleteDeviceKeyByDeviceId(deviceId)` 删除设备级公钥。两者在**同一个** `try` 块里、按「先会话后公钥」排列，因此关闭会话抛错会**跳过**删公钥；失败只 warn，不阻塞下线。
4. `authCache.invalidate(userId, deviceId)` → `emitToUsers(DEVICE_REMOVED, [userId], { device_id })` → 写 `remove_device` 审计（`targetId = deviceId`）。

第 2 步排在第 3 步**之前**是有后果的：私密会话关闭时 `hardDelete` 内部还会调一次 `callService.endByConversation(conversationId, 'session_closed')`，但那时该设备参与的通话已被 `endByDevice` 结束、不再是 live 状态，因此**下线设备路径上通话的 `end_reason` 恒为 `peer_offline`**。把这两步的顺序调换，私密会话里的通话就会记成 `session_closed`。

两个 `try/catch` 互相独立：通话收尾失败不影响私密会话与公钥清理，反之亦然。这条「失败只 warn」的语义是刻意的——设备下线是安全动作（吊销令牌），不能因为在收尾步骤里遇到一次 DB 抖动就整体失败。注意审计行只保证「删行 + 流程走完」，并不证明清理都成功；排查残留数据要翻服务日志而不是审计表。

### `logout`：幂等，先回收会话再走 `removeDevice`

`POST /auth/logout` 与 `removeDevice` 的区别只在语义与返回值，实现上它**复用** `removeDevice`，并且把「关私密会话」提到最前面：

```mermaid
sequenceDiagram
    autonumber
    participant C as 客户端
    participant AS as AuthService
    participant E2E as E2eService
    participant DB as devices 表
    participant Call as CallService
    participant Keys as KeysService
    participant Cache as AuthCacheService
    participant WS as EventsGateway

    C->>AS: POST /auth/logout 取令牌里的 deviceId
    alt deviceId 非空
        AS->>E2E: closeSecretChatsBoundTo(deviceId, logout)
        E2E-->>AS: 返回 closed 会话数 抛错则记 0 并只告警
        Note over E2E,Call: 私密会话关闭时其通话以 session_closed 结束
        AS->>AS: removeDevice(userId, deviceId)
        AS->>DB: delete id=deviceId AND user_id
        AS->>Call: endByDevice 其余通话以 peer_offline 结束
        AS->>E2E: closeSecretChatsBoundTo(deviceId, device_removed) 此时通常空转
        AS->>Keys: deleteDeviceKeyByDeviceId
        AS->>Cache: invalidate(userId, deviceId)
        AS->>WS: emitToUsers device:removed
        AS->>AS: 审计 remove_device
    end
    AS->>AS: 审计 logout
    AS-->>C: closed_secret_chats
```

上图是退出登录的完整级联：会话回收在最前、设备行删除在中间、`logout` 审计在最后。

幂等与失败语义精确如下：

| 场景 | 结果 |
|---|---|
| 有绑定会话 | 先关会话（trigger 为 `logout`，`closed` 为关闭数量），再删设备行，返回 `{ closed_secret_chats: N }` |
| 没有会话 | 正常退出，`closed_secret_chats` 为 0 |
| 关会话抛错 | `closed` 记 0，**仍然**删设备行、仍然写 `logout` 审计，返回 0 |
| `deviceId` 为空 | 不调 `closeSecretChatsBoundTo`、不删任何行，只写审计，返回 0（控制器取的是令牌里的 `deviceId`，正常流量下非空，这是防御分支） |
| 设备记录已不存在（重复调用） | `delete` 的 `affected` 为 0，流程照常走完并返回成功——这是「幂等」的具体含义 |

`closed_secret_chats` 的语义是「因为这次退出而被结束的加密会话数」，前端可提示「已结束 N 个加密聊天」。注意它统计的是**本设备**绑定的会话（`e2e_mode = 1 AND e2e_state IN (1, 2)` 且 `e2e_device_a = d OR e2e_device_b = d`），不是该用户名下全部会话——批量结束其它设备的会话走 `POST /conversations/e2e-close-all`。四类场景由 `test/modules/secret-chat/logout.spec.ts` 逐一固定，其中「抛错不阻塞退出」一条同时断言了删行与审计仍发生。

退出登录同样会结束通话（因为它最终调 `removeDevice`），但**返回值里没有通话数量**：前端只能拿到 `closed_secret_chats`，通话结束只能通过 `call:ended` 事件与通话记录消息观察。

与 `removeDevice` 相反，`logout` 里私密会话清理排在删行之前，所以顺序效应是反的：该设备**私密会话中**的通话先被 `closeSecretChatsBoundTo → hardDelete → endByConversation` 以 `session_closed` 结束（`removeDevice` 里那次 `closeSecretChatsBoundTo(..., 'device_removed')` 此时已是空操作）；随后 `removeDevice` 的 `endByDevice` 只能覆盖其余通话（普通/群会话里的通话），它们记为 `peer_offline`。同一个退出动作因此可能产生两种 `end_reason`。

### 被策略踢掉或超限淘汰

由 `applySessionPolicy` 在登录过程中完成，只做「回收私密会话 + 删行 + 失效缓存 + 推事件」。它**不经过** `logout` / `removeDevice`，因此缺了两项收尾，形成两处真实的不对称：

- **私密会话会被关掉，但只在「尽力而为」的意义上**：`closeSecretChatsOf` 用的是 `device_removed` 触发词，与 `removeDevice` 一致；区别是它没有外层兜底也不会重试——失败只 `logger.warn`，随后设备行照样被删。此时那条会话就成了真正的僵尸记录，只能等 `E2eService.closeGoneDeviceChats()` 的每小时兜底（`@Cron('0 * * * *')`）。该兜底的条件比「绑定设备不存在」更窄：先筛 `e2e_mode = 1 AND e2e_state IN (1, 2) AND created_at < now - E2E_DEVICE_GONE_DAYS`（默认 7 天），再逐条判定绑定设备行是否已不存在、或最后活跃时间超过同一天数窗口。也就是说，**一条刚建立几小时、绑定设备已被踢掉、且关会话失败的私密会话，要等它的 `created_at` 早于 7 天窗口才会被扫到**。
- **设备公钥不会被删**：`deleteDeviceKeyByDeviceId` 只在 `removeDevice`（以及管理端强制下线）里出现，`applySessionPolicy` 不调它。被踢设备的 `device_keys` 行因此留在库里（读取端按「会话绑定的对端设备」取公钥，所以实际风险局限于该设备日后重登时撞上旧密钥行）。
- **通话不会立即结束**：不调 `endByDevice`。被踢设备自己已经拿不到令牌（守卫按设备行校验 → 401），所以它既不能接听也不能挂断；这通电话靠别的机制收尾——振铃中的等 `CALL_RING_TIMEOUT_SECONDS`（默认 45 秒）超时判 `missed`（`end_reason = 'timeout'`），已接通（`active`）的等对方挂断，或等 `CallService.sweepTimeouts`（`@Cron('* * * * *')`）在超过 `CALL_MAX_HOURS`（默认 4 小时）时以 `timeout` 兜底结束。

还有一个只在 `single` 策略下出现的操作性后果：踢人循环里每台设备是 `await` 串行的，`closeSecretChatsBoundTo` 会把该设备绑定的会话逐条关闭（每条都写库并向对方推 `e2e:closed`），而这一切发生在**签发新令牌之前**。因此 `SESSION_POLICY=single` 下登录延迟随旧设备数与其私密会话数线性增长；会话很多或 E2E 关闭链路变慢时，登录会明显变慢（没有超时保护，只有失败降级）。

这是「用户主动退出」与「被服务端踢」两种语义之间的真实差异，排查「旧设备上的加密会话还在」「电话一直显示通话中」「被踢设备的公钥还能查到」时应先确认走的是哪条路径。若要抹平差异，改动点都集中在 `applySessionPolicy` 的两个删行循环（补 `endByDevice` 与 `deleteDeviceKeyByDeviceId`），代价是把登录链路与通话模块的失败面耦合起来。

## 状态与生命周期总览

```mermaid
flowchart TD
    A["POST /auth/login"] --> B{"账号门禁 通过"}
    B -->|"手机号不存在 密码错 已锁定 已停用"| X["401 登录失败"]
    X -->|"密码错且累计到 5 次"| Y["locked_until 写入 15 分钟 计数清零"]
    B -->|"通过"| D["设备行 upsert 复用或新建"]
    D -->|"新建且账号设备数大于 1"| E["推 device:added"]
    D --> F["applySessionPolicy"]
    F -->|"single 存在其他设备"| G["逐台 关私密会话 device_removed 再删行 失效缓存 推 kicked_by_new_login"]
    F -->|"notify 存在其他设备"| H["推 new_device_login"]
    F --> I["超出 MAX_DEVICES_PER_USER 逐台 关私密会话 再删行 推 device:removed"]
    G --> J["issueTokenPair"]
    H --> J
    I --> J
    J --> K["登录成功 返回令牌与 e2e_on_other_devices"]
    K --> L["每请求 JwtAuthGuard 校验缓存或 DB"]
    L -->|"设备行不存在"| R["401 设备已下线"]
    L -->|"force_change_pwd 且路径不在白名单"| S["403 FORCE_CHANGE_PASSWORD"]
    K --> M["POST /auth/refresh-token"]
    M -->|"设备行或账号无效"| R
    M -->|"有效"| K
    K --> N["POST /auth/logout 或 devices/:id/offline"]
    N --> N0["先关私密会话 logout 路径"]
    N0 --> P0["删设备行 令牌立即失效"]
    P0 --> T["endByDevice 结束该设备通话 reason=peer_offline"]
    T --> O["closeSecretChatsBoundTo device_removed 尽力而为 删设备公钥"]
    O --> P["失效设备缓存 推 device:removed 写审计"]
    P --> R
    G -->|"被踢设备 不结束通话 不删公钥"| Z["通话等 45s 或 4h 兜底 会话仅关会话失败时才靠 7 天兜底"]
    I -->|"被淘汰设备 同上"| Z
```

上图把登录、策略处置、守卫判定与三条终止路径串起来：所有终止路径最终都收敛到「设备行不存在 → 401」，而且四条删除路径都会先回收私密会话；差异剩下两项——通话是否立即结束（只有 `removeDevice` / `logout` 会）、设备公钥是否删除（同样只有它们会）。

## 配置项

| env | 取值 | 默认 | 行为后果 |
|---|---|---|---|
| `JWT_SECRET` / `JWT_REFRESH_SECRET` | 随机串，**两者必须不同** | 硬编码的开发默认值 | access 与 refresh 互不通用，生产务必替换 |
| `ACCESS_TOKEN_TTL` | 秒 | `7200` | 也作为 `expires_in` 返回 |
| `REFRESH_TOKEN_TTL` | 秒 | `2592000` | refresh 有效期 |
| `SESSION_POLICY` | `allow` / `notify` / `single` | `notify` | 非法值按 `notify` 兜底，不会静默变宽松 |
| `MAX_DEVICES_PER_USER` | 整数，`<= 0` 不限制 | `5` | 超限淘汰最久未活跃设备 |
| `ONLINE_TTL_SECONDS` | 正整数秒 | `150` | 心跳返回的 `online_ttl` 与清扫阈值 |
| `AUTH_CACHE_TTL_MS` | 毫秒，`0` 关闭 | `30000` | 守卫缓存窗口；0 时每请求 2 次 SQL |

与终止路径相关、但由通话 / 私密会话模块读取的三个变量：`CALL_RING_TIMEOUT_SECONDS`（默认 45）与 `CALL_MAX_HOURS`（默认 4）决定「被踢设备的通话多久后自然消失」，`E2E_DEVICE_GONE_DAYS`（默认 7）决定「关会话失败留下的僵尸会话何时被兜底扫到」，口径见 [通话信令与状态机](call-signaling.md)。注意「哪条路径清理到哪一步」是**代码里写死的**，没有对应的开关：想让被踢设备也立即结束通话，只能改 `applySessionPolicy`。

账号锁定阈值（5 次 / 15 分钟）与登录限流（5 次 / 分钟 / IP）写死在代码里，没有配置开关。部署时这些变量必须真的进到容器里——只改 `.env` 对 compose 无效，核对方式见 [部署](../operations/deployment.md)。

## 测试落点

| 测试文件 | 覆盖的命题 |
|---|---|
| `test/auth/token.service.spec.ts` | access/refresh 往返、`type=refresh` 标记、两个密钥互不通用、伪造令牌抛错、`expires_in` 为正数 |
| `test/modules/auth/session-policy.spec.ts` | `notify` 只推其他设备且不删行、`single` 删行 + **逐台 `closeSecretChatsBoundTo(id, 'device_removed')`** + 失效缓存 + 推 `kicked_by_new_login` + 写审计、`allow` 不发事件、单设备不发冲突、`MAX_DEVICES_PER_USER` 淘汰顺序并同步回收会话、`0` 不限制、非法策略兜底 |
| `test/modules/auth/auth.service.spec.ts` | 首台登录不推 `device:added`、`device_id` 命中复用行不新建不推送、未命中按客户端指纹新建、`topic` 偏好随登录返回 |
| `test/modules/auth/burn-preference.spec.ts` | `default_burn_ttl_seconds` 三态写入（设置 / 清空 / 不动）、登录与 profile 出口、存量行归一化为 `null`、DTO 上下界 |
| `test/common/auth-cache-invalidation.spec.ts` | `changePassword` → `invalidate(userId)`、`removeDevice` → `invalidate(userId, deviceId)`、停用/启用/重置密码的账号级失效 |
| `test/modules/secret-chat/logout.spec.ts` | 先关会话再删设备（trigger 为 `logout`）、无会话退出、关会话抛错不阻塞、空 `deviceId` 直接返回 0 |
| `test/modules/call/call.service.spec.ts` | `endByDevice` 结束该设备参与的通话并推 `call:ended`（`reason=peer_offline`）、`endByConversation` 用 `session_closed` |

上表五个 Auth 相关 spec（`auth.service`、`session-policy`、`burn-preference`、`auth-cache-invalidation`、`logout`）都必须传满 8 个位置参数，末位是 `endByDevice` 替身。其中只有 `logout.spec.ts` 的替身会真的被调到（`logout` → `removeDevice` → `endByDevice`），但**没有任何测试断言它被调用**；其余四份纯属「为了构造成功」。

明确的测试空白：

- **登录锁定（失败计数与 `locked_until`）、`refresh`、`heartbeat` 没有专门单测**——现有替身里 `locked_until` 恒为 `null`、`argon2.verify` 恒返回 `true`。
- **`removeDevice` 的收尾链路没有断言**：`test/common/auth-cache-invalidation.spec.ts` 只断言 `invalidate(userId, deviceId)`；`endByDevice` 替身从头到尾没被检查；`logout.spec.ts` 用 `toHaveBeenCalledWith('dev-1', 'logout')` 断言的只是 `removeDevice` 之前那次调用，`device_removed` 那次与 `deleteDeviceKeyByDeviceId` 都没被检查。改动这段顺序或异常处理时，回归测试不会告警。
- **`closeSecretChatsOf` 的失败降级没有单测**：`session-policy.spec.ts` 的替身永远成功，因此「关会话抛错后仍然删行、仍然发事件」这条被刻意保留的语义没有守卫。
- **`getDevices` 的 `ua_display` 拼装没有单测**（`docs/DEVICE_UA.md` 只给了示例与前端回退约定）。

整体分层原则见 [测试策略](../testing/test-strategy.md)。

## 相关页面

- [请求管道](../architecture/request-pipeline.md) — 全局守卫、`AuthCacheService` 的 30 秒窗口与主动失效清单
- [设备与在线状态](../concepts/devices-and-presence.md) — `devices` 行的身份语义、UA 解析、`is_online` 的三方维护、六条删除入口的对照表
- [设备删除级联](device-deletion-cascade.md) — 管理端强制下线、停用/注销账号删除设备行的完整级联（不在本页展开）
- [私密会话与设备绑定](../concepts/secret-chat-device-binding.md) — `closeSecretChatsBoundTo` 的会话状态与通知对方设备的细节
- [通话信令与状态机](call-signaling.md) — `endByDevice` / `endByConversation` 的状态迁移、`call:ended` 与通话记录消息
- [实时事件](../architecture/realtime-events.md) — `session:conflict` / `device:added` / `device:removed` 的房间与 payload 约定
- [初始化与管理员运维](../operations/bootstrap-and-admin.md) — 初始管理员 seed、停用/删除账号的吊销链
- [测试策略](../testing/test-strategy.md) — 单测与 e2e 的分层与替身原则
