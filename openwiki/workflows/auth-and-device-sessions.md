---
type: workflow
title: 流程：登录、会话策略与设备会话回收
description: 从 POST /auth/login 到设备落库、SESSION_POLICY（allow/notify/single）与 MAX_DEVICES_PER_USER 的组合语义、踢人/淘汰的执行顺序（先回收私密会话 → 删设备行 → 失效缓存 → 推 WS → 整批写审计），再到 refresh、强制改密门、心跳、设备列表与 logout/removeDevice 的语义差别；AuthService 的位置依赖清单决定测试替身怎么写。
tags: [authentication, jwt, login, session-policy, device-session, device-eviction, token-refresh, heartbeat, logout, auth-cache, secret-chat, call-teardown]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-25T15:27:17.537Z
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
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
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
  - id: openwiki-source-edf6bb1282a7491be8dce4cc
    resource: repo://test/modules/secret-chat/device-cleanup.spec.ts
  - id: openwiki-source-943ccaa36af05df4df72b28c
    resource: repo://test/modules/secret-chat/logout.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-25T15:27:17.537Z" }
---

# 流程：登录、会话策略与设备会话回收

本页把认证链路从头走到尾：一次 `POST /auth/login` 如何在同一个方法里完成「账号门禁 → 设备落库 → 会话策略处置 → 签发令牌」，之后的 `refresh`、强制改密门、心跳、设备列表，以及设备会话被回收的四条路径（用户自助下线、退出登录、被策略踢掉/超限淘汰、管理端强制下线与停用/注销账号）各自做了什么。设备的**身份语义与在线状态机**本身写在 [设备与在线状态](../concepts/devices-and-presence.md)，请求管道的守卫细节写在 [请求管道](../architecture/request-pipeline.md)，私密会话与设备的绑定关系写在 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)，通话的状态机与信令写在 [通话信令与状态机](call-signaling.md)——本页只讲这些机制在认证流程里的**时序与边界**。

V7.0 起，设备下线不再只影响令牌与私密会话：`removeDevice`（以及复用它实现的 `logout`）会结束该设备参与的所有进行中通话——通常记为 `end_reason = 'peer_offline'`，`logout` 路径下私密会话里的通话会先以 `session_closed` 结束（见下文顺序说明）。这是挂在原有链路尾部的一个**尽力而为**副作用——它与私密会话清理各自独立 `try/catch`、失败只 `console.warn`，绝不阻塞下线本身。

登录期被策略踢掉或超限淘汰的那批设备，同样是**在删行之前先回收它绑定的私密会话**（`applySessionPolicy` 的删行循环里，第一句就是 `closeSecretChatsOf` → `closeSecretChatsBoundTo(d.id, 'device_removed')`，失败只告警）。这让「被服务端踢掉」与「用户自助下线」在私密会话上不再有 7 天级的不对称；剩余的不对称只有两项：**设备级公钥不删**、**普通会话里的通话不结束**，见下文。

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
| 6 | `KeysService` | 只有 `removeDevice` 用它删设备级公钥（`deleteDeviceKeyByDeviceId`） |
| 7 | `E2eService` | 删任何设备行之前用 `closeSecretChatsBoundTo` 回收其私密会话（含登录期踢人/淘汰）；登录时 `listMine` 带回 `e2e_on_other_devices` |
| 8 | `CallService` | 设备下线 / 退出时 `endByDevice` 结束进行中的通话（`applySessionPolicy` 不调它） |

`AuthModule` 因此 `imports: [E2eModule, KeysModule, CallModule]`，三者各自导出对应 service，且都不反向依赖 `AuthModule`（没有 `forwardRef`）。

这条清单是**改代码时会踩的坑**：`test/modules/auth/auth.service.spec.ts`、`test/modules/auth/session-policy.spec.ts`、`test/modules/auth/burn-preference.spec.ts`、`test/common/auth-cache-invalidation.spec.ts`、`test/modules/secret-chat/logout.spec.ts` 都用 `new AuthService(dataSource, audit, tokenService, authCache, events, keys, e2e, call)` 直接构造，并各自手写一份替身（末位是 `{ endByDevice: jest.fn(async () => 0) }`）。这些替身大多以 `as any` / `as unknown as X` 断言，**在构造函数中间插入或调换依赖不会引起编译错误，只会让替身错位**（错位的 `endByDevice` 变成别的依赖，直到某条断言找不到方法才炸）；追加到末尾则会先以「参数个数不匹配」暴露。新增依赖时请追加在末尾，并同步这五个文件的替身。

## 登录：一次调用里的四个阶段

`AuthService.login(phone, password, deviceInfo, meta)` 的四个阶段是**顺序敏感**的，理解顺序比记住每一步更重要。

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant AC as AuthController
    participant AS as AuthService
    participant DB as MySQL
    participant ACache as AuthCacheService
    participant EG as EventsGateway
    participant E2E as E2eService

    C->>AC: POST /auth/login phone password device_name device_type device_id
    AC->>AS: login(...) 附带 req.ip 与 user-agent
    AS->>DB: SELECT app_users WHERE phone
    alt 无此手机号
        AS-->>C: 401 Invalid phone or password
    end
    alt locked_until 未过期
        AS-->>C: 401 Account locked 附带剩余秒数
    end
    alt status 非 active 或已软删除
        AS-->>C: 401 账号已被停用
    end
    AS->>AS: argon2.verify password_hash 与 password
    alt 校验失败
        AS->>DB: login_fail_count 加 1 达 5 次则写 locked_until 并清零计数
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
        loop 每一台其他设备
            AS->>E2E: closeSecretChatsBoundTo d.id device_removed
            AS->>DB: DELETE 该设备行
            AS->>ACache: invalidate userId 与 d.id
            AS->>EG: emitToDevices session:conflict reason 为 kicked_by_new_login
        end
        AS->>DB: 写 session_kicked_by_new_login 审计后 return
    else SESSION_POLICY 为 notify 且存在其他设备
        AS->>EG: emitToDevices session:conflict reason 为 new_device_login
    end
    alt 非 single 且 MAX_DEVICES_PER_USER 大于 0 且超出上限
        loop 每一台最久未活跃的设备
            AS->>E2E: closeSecretChatsBoundTo d.id device_removed
            AS->>DB: DELETE 该设备行
            AS->>ACache: invalidate userId 与 d.id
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

上图是 `login()` 的完整时序：设备落库与会话策略都排在签发令牌之前，`e2e_on_other_devices` 在最后且失败不阻塞登录。注意**登录链路本身不直接调 `endByDevice`**——被 `single` 或设备数上限删掉的设备，其普通会话里的通话不会在这一步被结束；只有它绑定的私密会话里的通话会随 `closeSecretChatsBoundTo` 以 `session_closed` 结束（见下文「被策略踢掉或超限淘汰」）。

### 阶段一：账号门禁（不泄露账号是否存在）

依次是四个判断，全部抛 `UnauthorizedException`：

1. `phone` 查不到用户 → `Invalid phone or password`。
2. `locked_until` 仍在未来 → `Account locked. Try again in N seconds`（N 是剩余秒数，向上取整）。
3. `status !== 'active'` 或 `deleted_at` 非空 → `账号已被停用`。
4. `argon2.verify` 失败 → `login_fail_count + 1`；累计到 `MAX_LOGIN_FAILS = 5` 时同时写入 `locked_until = now + LOCK_DURATION_MINUTES(15) 分钟` 并把计数**重置为 0**，然后抛 `Invalid phone or password`。

两个常量写死在文件顶部（`MAX_LOGIN_FAILS`、`LOCK_DURATION_MINUTES`），没有走环境变量。第 1 步和第 4 步返回**同一条消息**，所以攻击者无法从响应区分「手机号不存在」与「密码错」；但第 2、3 步的消息不同——被停用或被锁的账号是已知存在的，泄露这一点并不增加攻击面，反而让真实用户知道该找管理员。

失败计数清零的时机有两个：成功登录（`login_fail_count: 0, locked_until: null`）与触发锁定（计数归 0，改由 `locked_until` 承担惩罚）。这意味着锁定到期后是全新的 5 次机会。

> 锁定是按**账号**计数的：任何人用错误密码打某个手机号 5 次，就能让真实用户 15 分钟登不进来。这是暴力破解防护的固有代价，靠 IP 维度的 5 次/分钟限流降低触发频率。

### 阶段二：设备落库与去重

设备的唯一性锚点是 `(user_id, device_id)` 复合唯一索引，其中 `devices.device_id` 是**客户端生成并持久化**的指纹，不是主键：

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

`applySessionPolicy` 先用 `deviceRepo.find({ user_id })` 按 `last_active_at DESC` 取出该账号全部设备，再滤掉当前设备得到 `others`，然后按 `SESSION_POLICY` 分支：

| 策略 | 行为 | 推送目标与 payload |
|---|---|---|
| `allow` | 不推任何冲突事件，不删任何设备（仍可能被上限淘汰） | — |
| `notify`（默认，非法值也按此兜底） | 多端并存，只提醒 | `emitToDevices(SESSION_CONFLICT, others.map(d => d.id), { reason: 'new_device_login', new_device, at })` |
| `single` | 逐台**先回收私密会话、再删其他设备**（`closeSecretChatsOf(d.id)` → `deviceRepo.delete({ id })` → `authCache.invalidate(userId, d.id)`），写完 `session_kicked_by_new_login` 审计后**直接 return** | 每台单独 `emitToDevices(SESSION_CONFLICT, [d.id], { reason: 'kicked_by_new_login', new_device, at })` |

两个环境变量读取函数的兜底口径要记准（都写死在 `AuthService` 里，没有别的来源）：

- `sessionPolicy()`：`(process.env.SESSION_POLICY || 'notify').toLowerCase()`，只有字面量 `allow` / `single` 会被采用，**其余任何值（拼错、空、`multi`）一律按 `notify` 兜底**——配置写错不会静默变宽松成 `allow`，但也不会变成 `single`。
- `maxDevicesPerUser()`：`parseInt(process.env.MAX_DEVICES_PER_USER || '5', 10)`，只用 `Number.isFinite` 判有效（非法 / NaN 回退 5）。**`<= 0`（0 或负数）是「不限制」的有效取值**，因为淘汰分支的守卫是 `max > 0 && others.length + 1 > max`。

淘汰分支每台设备的处理与 `single` 同形但事件不同：`closeSecretChatsOf(d.id)` → `deviceRepo.delete({ id: d.id })` → `authCache.invalidate(userId, d.id)` → `emitToDevices(DEVICE_REMOVED, [d.id], { device_id: d.id })`，循环结束后写一条 `device_limit_exceeded`（`detail: max=N evicted=M`）审计。`single` 与上限都是**每台一次 WS 事件、但整批只写一条审计**。

三个容易踩的细节：

- **推送用 `emitToDevices` 而不是 `emitToUsers`**：冲突提示只进其他设备的 `device:{id}` 房间，新登录的这台不会收到一次「账号在另一台设备登录」的无用弹窗。
- **`single` 分支 `return` 掉了设备数上限逻辑**：单点登录本来就把其他设备清空了，无需再淘汰；反过来说，上限只在 `allow` / `notify` 路径会真正淘汰设备（注释里写的「所有策略都执行」与早退的代码并不完全一致）。若把 `single` 改成「保留部分设备」的语义，`return` 这行就会成为 bug。
- **删行前必先回收私密会话**：`closeSecretChatsOf` 包住 `e2eService.closeSecretChatsBoundTo(d.id, 'device_removed')`，自身 `try/catch` + `logger.warn`，所以私密会话清理失败**不会**中断踢人/淘汰，也不会回滚已完成的登录。这一条现在是两条删行路径共用的不变量——设备行一旦删除，绑在它上面的私密会话就永远不可见，同时还会阻塞同一对用户发起新会话。

`notify` 模式与上限是**互相独立**的两件事：即使策略是「只提醒不踢人」，账号仍可能因为设备数超限被淘汰——被淘汰者收到的是 `device:removed` 而不是 `session:conflict`，前端要分别处理。同理 `allow` 下仍会淘汰超限设备。

被删设备的令牌为什么立刻失效？因为 `JwtAuthGuard` 每次请求都要求 `devices` 行存在，而 `authCache.invalidate(userId, deviceId)` 又把 30 秒缓存窗口压到零。`test/modules/auth/session-policy.spec.ts` 覆盖了三种策略、单设备场景、超限淘汰顺序、`MAX_DEVICES_PER_USER=0` 不限制、非法值兜底，并断言 `single` 踢掉的每台设备、被上限淘汰的那台设备都各自调过一次 `closeSecretChatsBoundTo(id, 'device_removed')`。

> 这两条删行路径做四件事：回收私密会话、删设备行、失效缓存、推 WS 事件（外加一条整批审计）。它们**不像 `removeDevice` 那样**删设备级公钥、也不调 `endByDevice` 结束普通会话里的通话——差异逐条列在下文「被策略踢掉或超限淘汰」的对照表里。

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

改密成功后 `changePassword` 必须调 `authCache.invalidate(userId)`——否则缓存里的 `force_change_pwd` 仍是 `true`，用户会在 30 秒 TTL 内继续被 403 拦在业务接口之外。这是「缓存里的判定字段改了就必须主动失效」这条规律最典型的一例，完整清单见 [请求管道](../architecture/request-pipeline.md) 与 [初始化与管理员运维](../operations/bootstrap-and-admin.md)。

`changePassword` 本身是 `old_password` 校验 + `argon2.hash` 写库 + `force_change_pwd: false`，旧密码错返回 **400** `Current password is incorrect`（不是 401），并写 `change_password` 审计。

## 心跳：维护真实在线态

`POST /auth/devices/:deviceId/heartbeat`（60 次/分钟限流）是客户端每 45~60 秒调一次的后台请求：

- 设备行不属于当前用户 → **404** `设备已下线，请重新登录`（与守卫的 401 区分：走到这里说明设备行在守卫查询之后、本次查询之前被删了，或者路径参数与令牌里的 `deviceId` 不一致）。
- 命中 → `last_active_at = now`、`is_online = true`、`online_at = online_at ?? now`（已在线不重置，保证在线时长统计不被心跳拉长）、`offline_at = null`，返回 `{ server_time, online_ttl }`。

`online_ttl` 与 `PresenceScheduler` 读同一个 `ONLINE_TTL_SECONDS`（默认 150 秒，非法或非正数回退到 150），客户端可以据此校准本地时钟与心跳节奏。为什么心跳不能省：移动端切后台/弱网会静默断连且不触发 `disconnect`，也可能根本不连 WS，心跳是「人还在用」最可靠的信号。清扫任务的三方判定与离线推送的因果链见 [设备与在线状态](../concepts/devices-and-presence.md)。

## 设备列表：`ua_display` 由服务端拼装

`GET /auth/devices` → `getDevices(userId)` 按 `created_at DESC` 返回该账号所有设备行，并在原始字段之外补一个 `ua_display`：

- 有 `browser` → 拼 `浏览器 主版本号`（`browser_version` 只取第一段，如 `Chrome 129`）；
- 有 `os` → 拼 `os os_version`（版本原样，如 `Windows 10/11`）；
- 两者用 ` · ` 连接，得到 `Chrome 129 · Windows 10/11`；**两端都解析不出来时值为 `null`**（老设备或空 UA），前端应回退到 `device_name`。

`ua_display` 只是展示层派生字段，不写库，也不改变 `browser/browser_version/os/os_version` 的存储口径；字段语义与 UA 可信度边界见 [设备与在线状态](../concepts/devices-and-presence.md)。

## 终止路径：下线设备、退出登录、被策略踢掉

这些路径（自助下线、退出登录、策略踢人/超限淘汰，以及管理端的强制下线与停用/注销账号）最终都落到「删设备行」这一原语上，差别只在语义、附带清理与返回值。下面先展开用户自助的两条（`removeDevice` / `logout`），再回到登录期被策略删行的路径；逐项对照表见上一节。

### `removeDevice`：用户自助下线任意设备

`POST /auth/devices/:deviceId/offline` → `removeDevice(userId, deviceId)`，顺序固定：

1. `deviceRepo.delete({ id: deviceId, user_id: userId })` —— 删行即吊销（守卫的每请求校验 + 30 秒缓存会被第 4 步清掉）。
2. **通话收尾（独立 `try/catch`）**：`callService.endByDevice(deviceId)` 结束该设备参与的全部进行中通话——`ringing` → `missed`、`active` → `ended`，`end_reason = 'peer_offline'`——并向双方设备推 `call:ended`、写一条 `type='call'` 的通话摘要消息。失败只 `console.warn`，不阻塞下线；`endByDevice` 返回的通话数被丢弃（既不下发也不审计）。
3. **设备强绑定清理（另一个独立 `try/catch`）**：`e2eService.closeSecretChatsBoundTo(deviceId, 'device_removed')` 关闭该设备绑定的全部私密会话（物理删除并通知对方 `e2e:closed`），`keysService.deleteDeviceKeyByDeviceId(deviceId)` 删除设备级公钥，防止已下线设备继续被当作加密目标。失败只 warn，不阻塞下线。
4. `authCache.invalidate(userId, deviceId)` —— 单条精准清除，不影响该账号其它在线设备。
5. `emitToUsers(DEVICE_REMOVED, [userId], { device_id })` —— 推给该账号**全部**设备（含被删的那台，用于立即跳转登录页）。
6. 写 `remove_device` 审计（`targetId = deviceId`）。

第 2 步排在第 3 步**之前**是有后果的：私密会话关闭时 `hardDelete` 内部还会调一次 `callService.endByConversation(conversationId, 'session_closed')`，但那时该设备参与的通话已被 `endByDevice` 结束、不再是 live 状态，因此**下线设备路径上通话的 `end_reason` 恒为 `peer_offline`**。把这两步的顺序调换，私密会话里的通话就会记成 `session_closed`。

两个 `try/catch` 互相独立：通话收尾失败不影响私密会话与公钥清理，反之亦然。这条「失败只 warn」的语义是刻意的——设备下线是安全动作（吊销令牌），不能因为在收尾步骤里遇到一次 DB 抖动就整体失败。

### `logout`：幂等，并且兜底结束加密会话

`POST /auth/logout` 与 `removeDevice` 的区别只在语义与返回值，实现上它**复用** `removeDevice`：

```ts
async logout(userId, deviceId): Promise<{ closed_secret_chats: number }> {
  let closed = 0;
  if (deviceId) {
    try {
      closed = await this.e2eService.closeSecretChatsBoundTo(deviceId, 'logout');
    } catch (err) {
      console.warn(...);            // 关闭会话失败不阻塞退出
    }
    await this.removeDevice(userId, deviceId);
  }
  await this.audit.log({ userId, action: 'logout', targetId: deviceId });
  return { closed_secret_chats: closed };
}
```

幂等与失败语义精确如下：

| 场景 | 结果 |
|---|---|
| 有绑定会话 | 先关会话（trigger 为 `logout`，`closed` 为关闭数量），再删设备行，返回 `{ closed_secret_chats: N }` |
| 没有会话 | 正常退出，`closed_secret_chats` 为 0 |
| 关会话抛错 | `closed` 记 0，**仍然**删设备行、仍然写 `logout` 审计，返回 0 |
| `deviceId` 为空 | 不调 `closeSecretChatsBoundTo`、不删任何行，只写审计，返回 0 |
| 设备记录已不存在（重复调用） | `delete` 的 `affected` 为 0，流程照常走完并返回成功——这是「幂等」的具体含义 |

`closed_secret_chats` 的语义是「因为这次退出而被结束的加密会话数」，前端可提示「已结束 N 个加密聊天」。注意它统计的是**本设备**绑定的会话（`e2e_device_a = d OR e2e_device_b = d` 且 `e2e_state IN (1, 2)`），不是该用户名下全部会话——批量结束其它设备的会话走 `POST /conversations/e2e-close-all`。四类场景由 `test/modules/secret-chat/logout.spec.ts` 逐一固定，其中「抛错不阻塞退出」一条同时断言了删行与审计仍发生。

退出登录同样会结束通话（因为它最终调 `removeDevice`），但**返回值里没有通话数量**：前端只能拿到 `closed_secret_chats`，通话结束只能通过 `call:ended` 事件与通话记录消息观察。

与 `removeDevice` 相反，`logout` 里私密会话清理排在删行之前，所以顺序效应是反的：该设备**私密会话中**的通话先被 `closeSecretChatsBoundTo → hardDelete → endByConversation` 以 `session_closed` 结束（`removeDevice` 里那次 `closeSecretChatsBoundTo(..., 'device_removed')` 此时已是空操作）；随后 `removeDevice` 的 `endByDevice` 只能覆盖其余通话（普通/群会话里的通话），它们记为 `peer_offline`。同一个退出动作因此可能产生两种 `end_reason`。

### 被策略踢掉或超限淘汰

由 `applySessionPolicy` 在登录过程中完成，对每台被踢 / 被淘汰的设备执行「回收私密会话 → 删行 → 失效缓存 → 推事件」，整批补一条审计。它**不经过** `logout` / `removeDevice`，所以只剩两处真实的不对称：

- **设备级公钥不删**：`keysService.deleteDeviceKeyByDeviceId` 只在 `removeDevice` 里被调用（全仓唯一调用点），`applySessionPolicy`、管理端强制下线、停用/注销账号都不删 `device_keys` 行。`closeSecretChatsBoundTo` 已经把这些设备绑定的私密会话结束掉了，所以残留公钥不会再是任何私密会话的目标，但行还在（细节见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)）。
- **普通会话里的通话不会立即结束**：`applySessionPolicy` 不调 `endByDevice`。被踢设备自己已经拿不到令牌（守卫按设备行校验 → 401），所以它既不能接听也不能挂断；这类通话靠别的机制收尾——振铃中的等 `CALL_RING_TIMEOUT_SECONDS`（默认 45 秒）超时判 `missed`（`end_reason = 'timeout'`），已接通（`active`）的等对方挂断，或等 `CallService.sweepTimeouts` 在超过 `CALL_MAX_HOURS`（默认 4 小时）时以 `timeout` 兜底结束。

**私密会话里的通话则是立即结束的**，而且记的原因不是 `peer_offline` 而是 `session_closed`：`closeSecretChatsOf(d.id)` 在删行**之前**执行，它内部的 `closeSecretChat` → `hardDelete` 第一步就是 `callService.endByConversation(conversationId, 'session_closed')`（幂等，无通话时为空操作），随后物理删除会话并向两台绑定设备推 `e2e:closed`（`trigger: 'device_removed'`；pending 会话推 `e2e:request_gone`）。因为 `endByDevice` 从未被调用，非私密会话里的通话不会拿到 `peer_offline`。

被策略路径结束的私密会话不会再落到 `E2eService.closeGoneDeviceChats()` 的每小时兜底（`@Cron('0 * * * *')`）上——那条路径现在只负责**漏网的僵尸会话**（绑定设备连续 7 天以上未上线，或设备行以其它方式消失后残留的行）。兜底的扫描条件比「绑定设备不存在」更窄：先筛 `e2e_mode = 1 AND e2e_state IN (1, 2) AND created_at < now - E2E_DEVICE_GONE_DAYS`（默认 7 天），再逐条判定绑定设备行是否已不存在、或最后活跃时间超过同一天数窗口。它的含义是：**一条绑定设备已静默 7 天以上、但 `created_at` 还不到 7 天的会话，要等 `created_at` 也越过窗口才会被扫到**。

### 设备会话回收的四条路径对照

同一台设备记录被删除，四条路径（自助下线、策略踢人/超限淘汰、管理端强制下线、停用/软删除账号；`logout` 复用自助下线）做的事差别很大；排查「下线了怎么还能用 30 秒」「电话怎么还挂着」时按这张表定位。

| 动作 | `removeDevice`（自助下线） | `logout` | `applySessionPolicy` 踢人 / 超限淘汰 | 管理端 `forceOfflineDevice` | 停用 / 软删除账号 |
|---|---|---|---|---|---|
| 删 `devices` 行 | 单台（`{ id, user_id }`） | 经 `removeDevice` 删本设备 | 逐台 `{ id }` | 单台 `{ id }` | 该用户全部（`{ user_id }`） |
| 先回收私密会话 | ✅ `device_removed` | ✅ 先 `logout`，再 `device_removed`（第二次为空操作） | ✅ 逐台 `device_removed` | ✅ `device_removed` | ✅ 按该用户全部设备逐一 `device_removed` |
| 删设备级公钥 | ✅ | ✅（经 `removeDevice`） | ❌ | ❌ | ❌ |
| `endByDevice` 结束通话 | ✅（`peer_offline`） | ✅（经 `removeDevice`） | ❌ | ❌ | ❌ |
| `authCache.invalidate` | `(userId, deviceId)` 单条 | 经 `removeDevice` | 逐台 `(userId, d.id)` | ❌ | `(userId)` 整用户 |
| WS 事件 | `device:removed` → 用户房间 | 同左 | `session:conflict`（`kicked_by_new_login`）或 `device:removed`（淘汰），→ 设备房间 | `device:removed` → 用户房间 | 无 |
| 审计动作 | `remove_device` | `logout` + `remove_device` | `session_kicked_by_new_login` / `device_limit_exceeded` | `admin_force_offline_device` | `enable_account` / `disable_account` / `delete_account` |

两处值得单独记住的落差：

- **管理端强制下线不失效鉴权缓存**：`AdminMessageService` 只注入 `DataSource` / `EventsGateway` / `AuditService` / `E2eService`（`AdminPresenceController` 的注释写着「删设备记录 + 失效鉴权缓存 + WS 通知 + 审计」，服务方法里并没有这一步，它自己的注释只写「删设备记录（token 立即失效）+ WS 通知 + 审计」），所以被强制下线的设备最长还能凭 `JwtAuthGuard` 的缓存窗口（`AUTH_CACHE_TTL_MS`，默认 30 秒）继续通过校验，之后才 401。停用/注销账号路径没有这个窗口，因为它调了 `authCache.invalidate(userId)`。
- **停用 / 注销账号结束了私密会话，但没结束通话，也没删设备公钥**：`AccountService.closeSecretChatsOfUser` 只做 `closeSecretChatsBoundTo`，`AccountService` 未注入 `CallService` / `KeysService`。

这是「用户主动退出」与「被服务端踢」两种语义之间的剩余差异，排查「电话一直显示通话中」时应先确认走的是哪条路径；排查「加密会话还在」则要看它是不是 `closeGoneDeviceChats` 那 7 天窗口里的漏网项。若要让各路径语义完全一致，改动点集中在 `applySessionPolicy` 的删行循环与 `AdminMessageService.forceOfflineDevice`（补 `endByDevice`、`deleteDeviceKeyByDeviceId`、`authCache.invalidate`），代价是把登录 / 管理链路与通话 / 密钥模块的失败面耦合起来，并要给这几处补上 `CallService` / `AuthCacheService` 依赖。

## 状态与生命周期总览

```mermaid
flowchart TD
    A["POST /auth/login"] --> B{"账号门禁 通过"}
    B -->|"手机号不存在 密码错 已锁定 已停用"| X["401 登录失败"]
    X -->|"密码错且累计到 5 次"| Y["locked_until 写入 15 分钟 计数清零"]
    B -->|"通过"| D["设备行 upsert 复用或新建"]
    D -->|"新建且账号设备数大于 1"| E["推 device:added"]
    D --> F["applySessionPolicy"]
    F -->|"single 且存在其他设备"| G["逐台 回收私密会话 删行 失效缓存 推 kicked_by_new_login 写审计 然后 return"]
    F -->|"notify 且存在其他设备"| H["推 new_device_login"]
    F --> I["allow 或 notify 下逐台淘汰最久未活跃设备 回收私密会话 删行 失效缓存 推 device:removed 写审计"]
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
    N --> P0["删设备行 令牌立即失效"]
    P0 --> T["endByDevice 结束该设备通话 reason=peer_offline"]
    T --> O["closeSecretChatsBoundTo 尽力而为 删设备公钥"]
    O --> P["失效设备缓存 推 device:removed 写审计"]
    P --> R
    G --> Z["被删设备 私密会话已回收 设备公钥残留 普通会话通话等 45s 超时或 4h 兜底"]
    I --> Z
```

上图把登录、策略处置、守卫判定与各条终止路径串起来：所有终止路径最终都收敛到「设备行不存在 → 401」；私密会话在这四条回收路径上**都会被立即回收**，差别只剩设备级公钥与普通会话里的通话（只有 `removeDevice` / `logout` 会立即结束它们）。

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

与终止路径相关、但由通话 / 私密会话模块读取的三个变量：`CALL_RING_TIMEOUT_SECONDS`（默认 45）与 `CALL_MAX_HOURS`（默认 4）决定「被踢设备的**非私密会话**通话多久后自然消失」，`E2E_DEVICE_GONE_DAYS`（默认 7）决定「漏网僵尸私密会话何时被每小时兜底扫到」，口径见 [通话信令与状态机](call-signaling.md) 与 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)。配置口径的完整清单见 [配置](../operations/configuration.md)。

账号锁定阈值（5 次 / 15 分钟）与登录限流（5 次 / 分钟 / IP）写死在代码里，没有配置开关。部署时这些变量必须真的进到容器里——只改 `.env` 对 compose 无效，核对方式见 [部署](../operations/deployment.md)。

## 测试落点

| 测试文件 | 覆盖的命题 |
|---|---|
| `test/auth/token.service.spec.ts` | access/refresh 往返、`type=refresh` 标记、两个密钥互不通用、伪造令牌抛错 |
| `test/modules/auth/session-policy.spec.ts` | `notify` 只推其他设备且不删行、`single` 逐台 `closeSecretChatsBoundTo(id,'device_removed')` + 删行 + 失效缓存 + 推 `kicked_by_new_login` + 写审计、`allow` 不发事件、单设备不发冲突、`MAX_DEVICES_PER_USER` 只淘汰最久未活跃那台且同步回收其私密会话、`0` 不限制、非法策略按 `notify` 兜底 |
| `test/modules/secret-chat/device-cleanup.spec.ts` | 三条管理路径（`forceOfflineDevice`、停用账号、注销账号）都先 `closeSecretChatsBoundTo` 再删设备行，并用 `invocationCallOrder` 钉住顺序；启用账号不回收会话、不删设备 |
| `test/modules/auth/auth.service.spec.ts` | 首台登录不推 `device:added`、`device_id` 命中复用行不新建、未命中按客户端指纹新建、`topic` 偏好随登录返回 |
| `test/modules/auth/burn-preference.spec.ts` | `default_burn_ttl_seconds` 三态写入（设置 / 清空 / 不动）、登录与 profile 出口、存量行归一化为 `null`、DTO 上下界 |
| `test/common/auth-cache-invalidation.spec.ts` | `changePassword` → `invalidate(userId)`、`removeDevice` → `invalidate(userId, deviceId)`、停用/启用/重置密码的账号级失效 |
| `test/modules/secret-chat/logout.spec.ts` | `closeSecretChatsBoundTo(id,'logout')` 被调 + 设备行被删 + 写 `logout` 审计、无会话退出（`closed_secret_chats=0`）、关会话抛错不阻塞、空 `deviceId` 直接返回 0 |
| `test/modules/call/call.service.spec.ts` | `endByDevice` 结束该设备参与的通话并推 `call:ended`（`reason=peer_offline`）、`endByConversation` 用 `session_closed` |

上表五个 Auth 相关 spec（`auth.service`、`session-policy`、`burn-preference`、`auth-cache-invalidation`、`logout`）都必须传满 8 个位置参数，末位是 `endByDevice` 替身。其中只有 `logout.spec.ts` 的替身会真的被调到（`logout` → `removeDevice` → `endByDevice`），但**没有任何测试断言它被调用**；其余四份纯属「为了构造成功」。`device-cleanup.spec.ts` 构造的是 `AdminMessageService` 与 `AccountService`，与登录链路无关，但同样依赖 `e2eService.closeSecretChatsBoundTo` 桩。

明确的测试空白：

- **登录锁定（失败计数与 `locked_until`）、`refresh`、`heartbeat` 没有专门单测**——现有替身里 `locked_until` 恒为 `null`、`argon2.verify` 恒返回 `true`。
- **`removeDevice` → `endByDevice` 这条新增链路没有任何断言**：`test/common/auth-cache-invalidation.spec.ts` 只断言 `invalidate` 被调到，`endByDevice` 替身从头到尾没被检查；`logout.spec.ts` 同理。改动这段顺序或异常处理时，回归测试不会告警。
- **`logout` 路径里的收尾顺序没有断言**：`logout.spec.ts` 只检查了 `closeSecretChatsBoundTo(dev-1,'logout')` 被调用、设备行被删、`logout` 审计被写，没有用 `invocationCallOrder` 钉住先后（真正的顺序断言只在 `device-cleanup.spec.ts` 的管理端三条路径里）。
- **`getDevices` 的 `ua_display` 拼装没有单测**（`docs/DEVICE_UA.md` 只给了示例与前端回退约定）。
- **管理端强制下线不失效鉴权缓存、也不结束通话**这一现状没有任何测试断言（`device-cleanup.spec.ts` 只校验了私密会话回收与顺序），改动 `forceOfflineDevice` 时不要指望它拦住回归。

整体分层原则见 [测试策略](../testing/test-strategy.md)。

## 相关页面

- [请求管道](../architecture/request-pipeline.md) — 全局守卫、`AuthCacheService` 的 30 秒窗口与主动失效清单
- [设备与在线状态](../concepts/devices-and-presence.md) — `devices` 行的身份语义、UA 解析、`is_online` 的三方维护
- [私密会话与设备绑定](../concepts/secret-chat-device-binding.md) — `closeSecretChatsBoundTo` 的会话状态与通知对方设备的细节
- [通话信令与状态机](call-signaling.md) — `endByDevice` / `endByConversation` 的状态迁移、`call:ended` 与通话记录消息
- [初始化与管理员运维](../operations/bootstrap-and-admin.md) — 初始管理员 seed、停用/删除账号的吊销链
- [测试策略](../testing/test-strategy.md) — 单测与 e2e 的分层与替身原则
