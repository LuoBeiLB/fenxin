---
type: workflow
title: 认证与设备会话 — 登录四阶段、会话策略、设备上限与四条终止路径
description: 从 POST /auth/login 到令牌签发的四个阶段、SESSION_POLICY 三档与 MAX_DEVICES_PER_USER 的实际分支效果，以及一条跨模块顺序不变量——single 踢人与超限淘汰必须在删 devices 行之前调用 closeSecretChatsBoundTo，否则留下客户端看不见却仍占着配对的僵尸会话；同时给出 removeDevice / logout / 被策略踢掉 / 超限淘汰四种终止路径的清理内容矩阵与调用顺序。
tags: [authentication, jwt, login, session-policy, device-session, device-cleanup, token-refresh, heartbeat, logout, auth-cache, secret-chat, call-teardown]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-05T16:47:42.423Z
sources:
  - id: openwiki-source-26942ed0660d0a2a0f1b89b1
    resource: repo://docs/DEVICE_UA.md
  - id: openwiki-source-56553476987ea38dba389963
    resource: repo://docs/E2E_LIFECYCLE.md
  - id: openwiki-source-da98711f041c9085ed5ed1c7
    resource: repo://docs/E2E_SECRET_CHAT.md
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
generated: { by: "openwiki/0.9.0", at: "2026-12-05T16:47:42.423Z" }
---

# 认证与设备会话 — 登录四阶段、会话策略、设备上限与四条终止路径

本页把认证链路从头走到尾：一次 `POST /auth/login` 如何在同一个方法里完成「账号门禁 → 设备落库 → 会话策略处置 → 签发令牌」，之后的 `refresh`、强制改密门、心跳、设备列表，以及**四条终止路径**（用户自助下线、退出登录、被策略踢掉、设备超限淘汰）各自清理了什么、按什么顺序清理。设备的身份语义与在线状态机写在 [设备与在线态](../concepts/devices-and-presence.md)，请求管道的守卫细节写在 [请求管线](../architecture/request-pipeline.md)，私密会话与设备的绑定关系写在 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)，通话的状态机与信令写在 [通话信令工作流](call-signaling.md)——本页只讲这些机制在认证流程里的**时序与边界**。

两条贯穿全页的结论先说：

1. **设备下线不再只影响令牌**。V7.0 起 `removeDevice`（以及复用它实现的 `logout`）会结束该设备参与的所有进行中通话；V6.2 起它还会回收该设备绑定的私密会话并删除设备级公钥。这些副作用各自独立 `try/catch`、失败只 `console.warn`，绝不阻塞下线本身。
2. **删 `devices` 行之前必须先回收该设备绑定的私密会话**。这条不变量在 `AuthService` 内部被收成一个私有助手 `closeSecretChatsOf(deviceId)`，`single` 踢人与设备上限淘汰都通过它执行；漏掉它的后果不是「少清一点数据」，而是产生一条**客户端永远看不见、却让同一对用户再也发不起私密会话**的僵尸行（见下文「为什么必须先回收会话再删设备」）。

整个链路的入口都在同一个控制器上（[`auth.controller.ts`](../../src/modules/auth/auth.controller.ts)），全部业务判断集中在 `AuthService`：

| 路由 | 鉴权 | 限流 | 服务方法 |
|---|---|---|---|
| `POST /auth/login` | `@Public()` | 每 IP 5 次 / 分钟 | `login()` |
| `POST /auth/refresh-token` | `@Public()` | 30 次 / 分钟 | `refresh()` |
| `POST /auth/change-password` | 需 access token | 默认 | `changePassword()` |
| `GET` / `PUT /auth/profile` | 需 access token | 默认 | `getProfile()` / `updateProfile()` |
| `GET /auth/devices` | 需 access token | 默认 | `getDevices()`（含 `ua_display`） |
| `POST /auth/devices/:deviceId/offline` | 需 access token | 默认 | `removeDevice()`（结束通话 + 关私密会话 + 删设备公钥） |
| `POST /auth/devices/:deviceId/heartbeat` | 需 access token | 60 次 / 分钟 | `heartbeat()` |
| `POST /auth/logout` | 需 access token，`@HttpCode(200)` | 默认 | `logout()`（复用 `removeDevice`） |

登录被单独收紧到每分钟 5 次，是为了挡住手机号遍历与暴力破解——这与账号维度的锁定是**两套互不替代**的防线：限流按 IP 计数，锁定按账号计数。

## 服务骨架：`AuthService` 的依赖清单（位置参数）

`AuthService` 是这条链路唯一的业务实现，构造函数按**位置**注入 8 个依赖：

| # | 依赖 | 在认证链路里干什么 |
|---|---|---|
| 1 | `DataSource` | 取 `AppUser` / `Device` 仓库 |
| 2 | `AuditService` | `login` / `change_password` / `remove_device` / `logout` / `session_kicked_by_new_login` / `device_limit_exceeded` 留痕 |
| 3 | `TokenService` | `issueTokenPair` / `verifyRefreshToken` |
| 4 | `AuthCacheService` | 主动失效鉴权缓存（`invalidate(userId)` 与 `invalidate(userId, deviceId)` 两种粒度） |
| 5 | `EventsGateway` | `emitToUsers` / `emitToDevices` |
| 6 | `KeysService` | 设备下线时删设备级公钥（`deleteDeviceKeyByDeviceId`） |
| 7 | `E2eService` | `closeSecretChatsBoundTo` 回收设备绑定的私密会话；登录时 `listMine` 带回 `e2e_on_other_devices` |
| 8 | `CallService` | 设备下线 / 退出时 `endByDevice` 结束进行中的通话 |

`AuthModule` 因此 `imports: [E2eModule, KeysModule, CallModule]`，三者各自导出对应 service，且都不反向依赖 `AuthModule`（没有 `forwardRef`）。

这条清单是**改代码时会踩的坑**：`test/modules/auth/auth.service.spec.ts`、`test/modules/auth/session-policy.spec.ts`、`test/modules/auth/burn-preference.spec.ts`、`test/common/auth-cache-invalidation.spec.ts`、`test/modules/secret-chat/logout.spec.ts` 五个文件都用 `new AuthService(dataSource, audit, tokenService, authCache, events, keys, e2e, call)` 直接构造，并各自手写一份替身（末位是 `{ endByDevice: jest.fn(async () => 0) }`）。这些替身大多以 `as any` / `as unknown as X` 断言，**在构造函数中间插入或调换依赖不会引起编译错误，只会让替身错位**（错位的 `endByDevice` 变成别的依赖，直到某条断言找不到方法才炸）；追加到末尾则会先以「参数个数不匹配」暴露。新增依赖时请追加在末尾，并同步这五个文件的替身。

### 私有助手 `closeSecretChatsOf`

`AuthService` 里唯一直接触碰私密会话的地方是这个私有方法（`removeDevice` 与 `logout` 例外地直接调 `e2eService`，因为它们的 `try/catch` 覆盖范围不同）：

```ts
private async closeSecretChatsOf(deviceId: string): Promise<void> {
  try {
    await this.e2eService.closeSecretChatsBoundTo(deviceId, 'device_removed');
  } catch (err: any) {
    this.logger.warn(`close secret chats failed device=${deviceId} err=${err?.message || err}`);
  }
}
```

三个要点：**trigger 固定 `device_removed`**（不是 `logout`）、**吞掉异常只 warn**（所以调用方的删行不会因会话清理失败而中断）、**只回收会话，不删 `device_keys`**（设备公钥的删除只发生在 `removeDevice`）。设计理由写在源码注释里：会话只对绑定设备可见，设备记录一旦删除，会话在客户端就永远不可见，但只要行还在，同一对用户就无法再发起新的加密会话（`E2E_PAIR_EXISTS`）。

## 登录：一次调用里的四个阶段

`AuthService.login(phone, password, deviceInfo, meta)` 的四个阶段是**顺序敏感**的：设备落库与会话策略都排在签发令牌之前，`e2e_on_other_devices` 在最后且失败不阻塞登录。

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
        loop 每台其他设备
            AS->>E2E: closeSecretChatsOf d.id 即 closeSecretChatsBoundTo device_removed
            AS->>DB: DELETE 该设备行
            AS->>ACache: invalidate userId 与 d.id
            AS->>EG: emitToDevices session:conflict reason 为 kicked_by_new_login
        end
        AS->>DB: 写 session_kicked_by_new_login 审计
    else SESSION_POLICY 为 notify 且存在其他设备
        AS->>EG: emitToDevices session:conflict reason 为 new_device_login
    end
    AS->>AS: 超出 MAX_DEVICES_PER_USER 时逐台 先回收会话 再删行 失效缓存 推 device:removed
    AS->>AS: tokenService.issueTokenPair 生成 access 与 refresh
    AS->>DB: 写 action 为 login 的审计
    AS->>E2E: listMine boundDevice 为 other
    E2E-->>AS: 结果为 e2e_on_other_devices 失败则回退空数组
    AS-->>C: user 与令牌对 device force_change_pwd e2e_on_other_devices
```

图：`login()` 的完整时序——设备落库与会话策略都在签发令牌之前，每条被处置的设备都是「先回收私密会话、再删设备行」。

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

设备的唯一性锚点是 `(user_id, device_id)` 复合唯一索引，其中 `devices.device_id` 是**客户端生成并持久化**的指纹，不是主键（`devices.id` 才是主键，也是 JWT `deviceId` 的来源）：

- 客户端传了 `device_id` 且命中已有行 → 复用，**不新建**，刷新 `device_name`（客户端为准，空值不覆盖）、`device_type`、`user_agent`（截断 512 字符）、`browser/browser_version/os/os_version`，并置 `is_online = true`、`online_at = online_at ?? now`、`offline_at = null`、`last_active_at = now`。
- 未命中 → `INSERT`，`device_id` 缺省时用 `crypto.randomUUID()` 兜底。**没传指纹的旧客户端每次登录都会产生一条新设备行。**

UA 只在「客户端没给」时兜底：`device_name` 回退到 `ua.browser`（再退到 `'Unknown device'`），`device_type` 回退到 `ua.device_type`（再退到 `'unknown'`）。UA 解析规则与可信度边界见 [设备与在线态](../concepts/devices-and-presence.md)——一句话：**UA 只做展示，可被伪造，不能用于安全判定**。

`device:added` 的触发条件很窄：**只有真正新建了设备行、并且在插入之后该账号的设备行数大于 1** 时才推（推给该账号全部在线设备，含新设备自己，客户端按 `device_id` 自行忽略）。首台设备登录不打扰用户；同一设备重复登录走复用分支，同样不推——`test/modules/auth/auth.service.spec.ts` 把这两条都钉成了回归断言。

### 阶段三：会话策略与设备数上限（必须在落库之后、签发令牌之前）

代码把这条顺序约束写在了注释里，理由也写在注释里：

```ts
// V6.0 会话策略（SESSION_POLICY=allow|notify|single）+ 设备数上限
// 放在设备落库之后、签发 token 之前：single 模式下先踢旧设备再发 token，
// 避免"新设备登录失败导致两边都掉线"。
await this.applySessionPolicy(user.id, device, meta.ip);
```

`applySessionPolicy` 先用 `deviceRepo.find({ user_id })` 按 `last_active_at DESC` 取出该账号全部设备，再滤掉当前设备得到 `others`，然后按 `SESSION_POLICY` 分支（`sessionPolicy()` 先把值 `toLowerCase()`，只有 `allow` / `single` 原样通过，**其余一律回落 `notify`**，不会静默降级成更宽松的 `allow`）：

| 策略 | 行为 | 推送目标与 payload |
|---|---|---|
| `allow` | 不推任何冲突事件，不删任何设备 | — |
| `notify`（默认，非法值也按此兜底） | 多端并存，只提醒 | `emitToDevices('session:conflict', others.map(d => d.id), { reason: 'new_device_login', new_device: { id, name, ip, at }, at })` |
| `single` | 逐台处置其他设备：**先 `closeSecretChatsOf(d.id)` 回收私密会话**，再 `deviceRepo.delete({ id: d.id })`、`authCache.invalidate(userId, d.id)`、`emitToDevices('session:conflict', [d.id], { reason: 'kicked_by_new_login', new_device, at })`；循环结束后写一条 `session_kicked_by_new_login` 审计（`detail` 带 `policy=single kicked=N`）并**直接 `return`** | 每台单独推，新登录的这台不收 |

设备数上限在 `single` 之外的所有策略下都执行：`MAX_DEVICES_PER_USER` 默认 5，`parseInt` 后 `<= 0` 表示不限制；判定条件是 `max > 0 && others.length + 1 > max`，`others` 已按 `last_active_at DESC` 排序，超限时取 `others.slice(max - 1)` 淘汰最久未活跃的那批，**循环体与 `single` 同样先回收会话**：`closeSecretChatsOf(d.id)` → `deviceRepo.delete({ id: d.id })` → `authCache.invalidate(userId, d.id)` → `emitToDevices('device:removed', [d.id], { device_id: d.id })`；最后写一条 `device_limit_exceeded` 审计（`detail` 带 `max` 与 `evicted`）。因为当前设备刚以 `last_active_at = now` 落库，语义等价于「保留当前设备 + 最近活跃的 `max-1` 台其他设备」。

```mermaid
flowchart TD
    S["applySessionPolicy userId current ip"] --> O["find 全账号设备按 last_active_at 降序 再滤掉 current 得到 others"]
    O --> P{"sessionPolicy"}
    P -->|allow| M{"max 大于 0 且 others 加 1 大于 max"}
    P -->|notify| N["emitToDevices session:conflict new_device_login 仅 others"]
    N --> M
    P -->|single| K["for each other device"]
    K --> K1["closeSecretChatsOf d.id trigger device_removed"]
    K1 --> K2["deviceRepo.delete id 等于 d.id"]
    K2 --> K3["authCache.invalidate userId d.id"]
    K3 --> K4["emitToDevices session:conflict kicked_by_new_login"]
    K4 --> KA["审计 session_kicked_by_new_login"]
    KA --> R["return 跳过上限逻辑"]
    M -->|否| E["结束 返回登录主流程"]
    M -->|是| V["for each excess 即 others.slice max 减 1"]
    V --> V1["closeSecretChatsOf 再 delete 再 invalidate 再推 device:removed"]
    V1 --> VA["审计 device_limit_exceeded"]
    VA --> E
```

图：`applySessionPolicy` 的分支与控制流——两条删行路径都走同一个「先回收会话、再删行」的循环体。

#### 关键顺序不变量：先 `closeSecretChatsBoundTo`，再删 `devices` 行

`single` 踢人与 `MAX_DEVICES_PER_USER` 淘汰逐台执行的顺序在源码里是**固定**的：

1. `closeSecretChatsOf(d.id)` → `E2eService.closeSecretChatsBoundTo(deviceId, 'device_removed')`：把该设备参与的进行中私密会话**物理删除**，并向两台绑定设备推 `e2e:closed`（payload 带 `trigger`）。
2. `deviceRepo.delete({ id: d.id })`。
3. `authCache.invalidate(userId, d.id)`。
4. `emitToDevices(session:conflict …)` 或 `emitToDevices(device:removed …)`。

**为什么必须先回收会话再删设备**：私密会话只对 `e2e_device_a` / `e2e_device_b` 这两台绑定设备可见。设备行一删，这台设备在客户端就再也查不到这条会话——它变成「谁也看不见的行」；但 `conversations` 行仍在，`e2e_mode = 1 AND e2e_state IN (1, 2)` 的配对检查（`E2eService.findActiveOrPending`）仍会命中，于是**同一对用户再次发起私密会话时会被 409 `E2E_PAIR_EXISTS` 拦住**，而报错里带着的 `conversation_id` 指向一条用户根本打不开的会话。把顺序倒过来，就等于凭空造出一个不可恢复的僵局；先回收再删行，则「关闭 = 物理删除」这条设计原则（见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md) 与 [私密会话生命周期](secret-chat-e2e.md)）才能保住「关闭后可立即重新发起」。

**失败语义**：`closeSecretChatsOf` 内部 `try/catch`，只 `logger.warn`。也就是说回收失败**不会**阻塞登录（登录仍会拿到令牌），代价是这台设备留下一条僵尸会话，只能由 `E2eService.closeGoneDeviceChats()` 的每小时兜底（且要等 `created_at` 早于 `E2E_DEVICE_GONE_DAYS` 窗口）清掉。

**测试锚点**：`test/modules/auth/session-policy.spec.ts` 用调用次数与参数锁住「回收确实发生且只发生一次」——`single` 场景断言 `closeSecretChatsBoundTo` 被调用 **2 次**且分别是 `('d-old-1', 'device_removed')`、`('d-old-2', 'device_removed')`；`MAX_DEVICES_PER_USER=2` 场景断言只调用 **1 次**且参数是被淘汰的 `('d-old-2', 'device_removed')`。显式的**顺序**断言（`mock.invocationCallOrder` 比较 `closeSecretChatsBoundTo` 与 `deviceRepo.delete`）写在 `test/modules/secret-chat/device-cleanup.spec.ts`，覆盖的是管理员强制下线与注销账号两条删除路径——同一不变量的类比锚点，`applySessionPolicy` 自身的顺序只能回到源码确认。

#### 三个容易踩的细节

- **推送用 `emitToDevices` 而不是 `emitToUsers`**：冲突提示只进其他设备的 `device:{id}` 房间，新登录的这台不会收到一次「账号在另一台设备登录」的无用弹窗。`notify` 一次推给 `others` 全部；`single` 与淘汰是**逐台**推，每台一个独立事件。
- **`single` 分支 `return` 掉了设备数上限逻辑**：单点登录本来就把其他设备清空了，无需再淘汰。反过来说，若把 `single` 改成「保留部分设备」的语义，`return` 这行就会成为 bug。
- **`notify` 与上限是互相独立的两件事**：即使策略是「只提醒不踢人」，账号仍可能因为设备数超限被淘汰——被淘汰者收到的是 `device:removed` 而不是 `session:conflict`，前端要分别处理。

被删设备的令牌为什么立刻失效？因为 `JwtAuthGuard` 每次请求都要求 `devices` 行存在，而 `authCache.invalidate(userId, deviceId)` 又把 30 秒缓存窗口压到零（缓存与守卫的细节见 [请求管线](../architecture/request-pipeline.md)）。`test/modules/auth/session-policy.spec.ts` 覆盖三策略、单设备场景、超限淘汰顺序、`MAX_DEVICES_PER_USER=0` 不限制与非法值兜底，并断言 `notify` / `allow` 场景下 `deviceRepo.delete` 与 `authCache.invalidate` **从未被调用**。

> 注意文档与代码的一处偏差：[`docs/E2E_SECRET_CHAT.md`](../../docs/E2E_SECRET_CHAT.md) §7.3 把「会话策略 `single`/**`notify`** 踢人」都列为 `closeSecretChatsBoundTo` 的触发点，但 `notify` 分支并不删设备、也不回收会话。按代码为准：策略侧的回收只发生在 `single` 与超限淘汰。

### 阶段四：签发令牌

`TokenService.issueTokenPair(payload)` 返回 `{ access_token, refresh_token, expires_in }`，payload 是 `AuthPayload = { userId, phone, role, deviceId }`，其中 `deviceId` 是**设备行主键** `devices.id`（不是客户端指纹）。

两套密钥刻意分开：

| 令牌 | 密钥 env | 有效期 env（默认） | 额外 claim |
|---|---|---|---|
| access | `JWT_SECRET` | `ACCESS_TOKEN_TTL`（7200 秒 = 2h） | — |
| refresh | `JWT_REFRESH_SECRET` | `REFRESH_TOKEN_TTL`（2592000 秒 = 30d） | `type: 'refresh'` |

`verifyRefreshToken` 除了验签还要求 `type === 'refresh'`，因此两个密钥互不通用；`test/auth/token.service.spec.ts` 用「access secret 校验 refresh token 必须失败」和反向断言守住这条边界。四个变量在 `token.service.ts` 里是工厂函数、每次签发重读，运维口径见 [配置与环境变量](../operations/configuration.md)。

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

改密成功后 `changePassword` 必须调 `authCache.invalidate(userId)`——否则缓存里的 `force_change_pwd` 仍是 `true`，用户会在 30 秒 TTL 内继续被 403 拦在业务接口之外。这是「缓存里的判定字段改了就必须主动失效」这条规律最典型的一例；同一条规律还覆盖 `resetPassword`（把 `force_change_pwd` 翻回 `true` 后 `invalidate(targetUserId)`）与停用 / 启用 / 软删除账号（`invalidate` + 停用与软删除还删该账号全部设备行），完整清单见 [请求管线](../architecture/request-pipeline.md) 与 [初始化与管理后台](../operations/bootstrap-and-admin.md)。

`changePassword` 本身是 `old_password` 校验 + `argon2.hash` 写库 + `force_change_pwd: false`，旧密码错返回 **400** `Current password is incorrect`（不是 401），并写 `change_password` 审计。

## 心跳：维护真实在线态

`POST /auth/devices/:deviceId/heartbeat`（60 次/分钟限流）是客户端每 45~60 秒调一次的后台请求：

- 设备行不属于当前用户 → **404** `设备已下线，请重新登录`（与守卫的 401 区分：走到这里说明设备行在守卫查询之后、本次查询之前被删了，或者路径参数与令牌里的 `deviceId` 不一致）。
- 命中 → `last_active_at = now`、`is_online = true`、`online_at = online_at ?? now`（已在线不重置，保证在线时长统计不被心跳拉长）、`offline_at = null`，返回 `{ server_time, online_ttl }`。

`online_ttl` 与 `PresenceScheduler` 读同一个 `ONLINE_TTL_SECONDS`（默认 150 秒，非法或非正数回退到 150），客户端可以据此校准本地时钟与心跳节奏。为什么心跳不能省：移动端切后台/弱网会静默断连且不触发 `disconnect`，也可能根本不连 WS，心跳是「人还在用」最可靠的信号。清扫任务的三方判定与离线推送的因果链见 [设备与在线态](../concepts/devices-and-presence.md)。

## 设备列表：`ua_display` 由服务端拼装

`GET /auth/devices` → `getDevices(userId)` 按 `created_at DESC` 返回该账号所有设备行，并在原始字段之外补一个 `ua_display`：

- 有 `browser` → 拼 `浏览器 主版本号`（`browser_version` 只取第一段，如 `Chrome 129`）；
- 有 `os` → 拼 `os 版本`（版本原样，如 `Windows 10/11`）；
- 两者用 ` · ` 连接，得到 `Chrome 129 · Windows 10/11`；**两端都解析不出来时值为 `null`**（老设备或空 UA），前端应回退到 `device_name`。

`ua_display` 只是展示层派生字段，不写库，也不改变 `browser/browser_version/os/os_version` 的存储口径；字段语义与 UA 可信度边界见 [设备与在线态](../concepts/devices-and-presence.md)。

## 四条终止路径：清理内容与顺序

四条路径最终都落到「删 `devices` 行」这一原语上，差别在**谁会顺带结束通话、谁回收私密会话、谁删设备公钥、写哪个审计**：

| 路径 | 入口 | 通话 | 私密会话（trigger） | `device_keys` | 缓存 | WS 事件 | 审计 action |
|---|---|---|---|---|---|---|---|
| `removeDevice` 自助下线 | `POST /auth/devices/:deviceId/offline` | `endByDevice(deviceId)` → 全部 live 通话 `peer_offline` | `closeSecretChatsBoundTo(deviceId, 'device_removed')` | `deleteDeviceKeyByDeviceId(deviceId)` | `invalidate(userId, deviceId)` | `emitToUsers(device:removed, [userId], { device_id })` | `remove_device`（`targetId = deviceId`） |
| `logout` 退出本设备 | `POST /auth/logout` | 私密会话内的通话 `session_closed`，其余 `peer_offline` | **先** `closeSecretChatsBoundTo(deviceId, 'logout')`，再由 `removeDevice` 补一次 `device_removed`（此时通常已是空操作） | 删除（经 `removeDevice`） | `invalidate(userId, deviceId)`（经 `removeDevice`） | 同 `removeDevice` | `remove_device` + `logout`（各一条） |
| 被 `SESSION_POLICY=single` 踢掉 | `login()` → `applySessionPolicy` | **不调 `endByDevice`**：私密会话内的通话由会话关闭带走（`session_closed`），普通会话内的通话等超时兜底 | `closeSecretChatsOf(d.id)` → `'device_removed'` | **不删** | `invalidate(userId, d.id)` | 逐台 `emitToDevices(session:conflict, [d.id], { reason: 'kicked_by_new_login' })` | `session_kicked_by_new_login`（整批一条，`detail` 带 `kicked=N`） |
| 设备超限淘汰 | `login()` → `applySessionPolicy` 的 `MAX_DEVICES_PER_USER` 分支 | 同上（无 `endByDevice`） | `closeSecretChatsOf(d.id)` → `'device_removed'` | **不删** | `invalidate(userId, d.id)` | 逐台 `emitToDevices(device:removed, [d.id], { device_id })`（只推被淘汰那台） | `device_limit_exceeded`（整批一条，`detail` 带 `max` 与 `evicted`） |

```mermaid
sequenceDiagram
    autonumber
    participant CALL as CallService
    participant AS as AuthService
    participant DB as devices 表
    participant E2E as E2eService
    participant KEYS as KeysService
    participant AC as AuthCacheService
    participant EG as EventsGateway
    participant AUD as AuditService

    Note over CALL,AUD: 路径 A removeDevice 先删行
    AS->>DB: delete id=deviceId 且 user_id=userId
    AS->>CALL: endByDevice deviceId 结束 reason 为 peer_offline
    AS->>E2E: closeSecretChatsBoundTo deviceId 且 trigger 为 device_removed
    AS->>KEYS: deleteDeviceKeyByDeviceId deviceId
    AS->>AC: invalidate userId 与 deviceId
    AS->>EG: emitToUsers device:removed 推该用户全部设备
    AS->>AUD: log 其 action 为 remove_device

    Note over CALL,AUD: 路径 B logout 先关会话
    AS->>E2E: closeSecretChatsBoundTo deviceId 且 trigger 为 logout
    E2E-->>AS: 返回 closed_secret_chats
    AS->>AS: 委托 removeDevice 走完路径 A 全部步骤
    AS->>AUD: log 其 action 为 logout

    Note over CALL,AUD: 路径 C single 踢人与路径 D 超限淘汰 逐台处理
    loop 每台被处置设备
        AS->>E2E: closeSecretChatsOf d.id 即 trigger 为 device_removed
        AS->>DB: delete id 等于 d.id
        AS->>AC: invalidate userId 与 d.id
        AS->>EG: emitToDevices conflict 或 device:removed 只推该设备
    end
    AS->>AUD: log 其 action 为 session_kicked_by_new_login 或 device_limit_exceeded
```

图：四条终止路径的调用顺序——只有 A / B 调 `endByDevice` 与删设备公钥，C / D 是「先回收会话、再删行」的轻量版本。

### `removeDevice`：用户自助下线任意设备

`POST /auth/devices/:deviceId/offline` → `removeDevice(userId, deviceId)`，顺序固定：

1. `deviceRepo.delete({ id: deviceId, user_id: userId })` —— 删行即吊销（守卫的每请求校验 + 30 秒缓存会被第 4 步清掉）。
2. **通话收尾（独立 `try/catch`）**：`callService.endByDevice(deviceId)` 结束该设备参与的全部进行中通话——`ringing` → `missed`、`active` → `ended`，`end_reason = 'peer_offline'`——并向双方设备推 `call:ended`、写一条通话摘要消息。失败只 `console.warn`，不阻塞下线；`endByDevice` 返回的通话数被丢弃（既不下发也不审计）。
3. **设备强绑定清理（另一个 `try/catch`）**：`e2eService.closeSecretChatsBoundTo(deviceId, 'device_removed')` 关闭该设备绑定的全部私密会话（物理删除并通知对方 `e2e:closed`），紧接着 `keysService.deleteDeviceKeyByDeviceId(deviceId)` 删除设备级公钥，防止已下线设备继续被当作加密目标。两者共用同一个 `try/catch`——会话清理抛错会连带跳过公钥删除。
4. `authCache.invalidate(userId, deviceId)` —— 单条精准清除，不影响该账号其它在线设备。
5. `emitToUsers(DEVICE_REMOVED, [userId], { device_id })` —— 推给该账号**全部**设备（含被删的那台，用于立即跳转登录页）。
6. 写 `remove_device` 审计（`targetId = deviceId`）。

第 2 步排在第 3 步**之前**是有后果的：私密会话关闭时 `hardDelete` 的第 ⓪ 步还会调一次 `callService.endByConversation(conversationId, 'session_closed')`，但那时该设备参与的通话已被 `endByDevice` 结束、不再是 live 状态，因此**下线设备路径上通话的 `end_reason` 恒为 `peer_offline`**。把这两步的顺序调换，私密会话里的通话就会记成 `session_closed`。

注意 `removeDevice` **不经过** `closeSecretChatsOf` 助手：它直接调 `e2eService` 并在同一个 `try/catch` 里带上市设备公钥删除。这个差异是刻意的（助手只管会话），但也意味着新增「删设备」路径时不能假设助手会顺带删公钥。

### `logout`：幂等，先兜底关会话，再复用 `removeDevice`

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

`closed_secret_chats` 的语义是「因为这次退出而被结束的加密会话数」，前端可提示「已结束 N 个加密聊天」。注意它统计的是**本设备**绑定的会话（`e2e_device_a = d OR e2e_device_b = d` 且 `e2e_state IN (1, 2)`），不是该用户名下全部会话——批量结束其它设备的会话走 `POST /conversations/e2e-close-all`。四类场景由 `test/modules/secret-chat/logout.spec.ts` 逐一固定（含「抛错不阻塞退出」），其断言 `closeSecretChatsBoundTo` 的调用参数是 `('dev-1', 'logout')`、删行参数是 `{ id: 'dev-1', user_id: 'u-1' }`、审计里出现 `logout`。

一次 `logout` 会写**两条**审计：`removeDevice` 里的 `remove_device` 与外层的 `logout`。返回值里没有通话数量——前端只能拿到 `closed_secret_chats`，通话结束只能通过 `call:ended` 事件与通话记录观察。

与 `removeDevice` 相反，`logout` 里私密会话清理排在删行之前，所以顺序效应是反的：该设备**私密会话中**的通话先被 `closeSecretChatsBoundTo → hardDelete → endByConversation` 以 `session_closed` 结束（`removeDevice` 里那次 `closeSecretChatsBoundTo(..., 'device_removed')` 此时已没有可关的会话，公钥删除照常执行）；随后 `removeDevice` 的 `endByDevice` 只能覆盖其余通话（普通/群会话里的通话），它们记为 `peer_offline`。同一个退出动作因此可能产生两种 `end_reason`。

### 被策略踢掉与超限淘汰：轻量清理，但不再漏会话

两条路径都由 `applySessionPolicy` 在登录过程中完成，逐台动作是「先回收会话 → 删行 → 失效缓存 → 推事件 → 整批写一条审计」。它们**不经过** `logout` / `removeDevice`，所以缺两个动作，形成两处真实差异：

- **不删设备公钥**：`keysService.deleteDeviceKeyByDeviceId` 不会被调用，被踢设备的 `device_keys` 行变成按 `device_id` 的孤儿行。它已不可达（会话都被回收了，`getPeerDeviceKey` 只按会话绑定设备反查），但残留在表里。改这段时不要相信 `keys.service.ts` 里「用于管理员强制下线 / 会话策略踢人」的注释——按调用点为准，详见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md) 与 [设备公钥服务](../clients/keys-service.md)。
- **不调 `endByDevice`**：进行中通话不会被这一步直接结束。被踢设备自己已经拿不到令牌（守卫按设备行校验 → 401），既不能接听也不能挂断。于是：
  - **私密会话内的通话**：因为会话在删行前就被关闭，`hardDelete` 的第 ⓪ 步会立刻 `endByConversation(conversationId, 'session_closed')` 结束它们。
  - **普通 / 群会话内的通话**：无人立即收尾——`ringing` 的等 `CALL_RING_TIMEOUT_SECONDS`（默认 45 秒）超时判 `missed`（`end_reason = 'timeout'`），`active` 的等对方挂断，或等 `CallService.sweepTimeouts` 在超过 `CALL_MAX_HOURS`（默认 4 小时）时以 `timeout` 兜底结束。

这就是「用户主动退出」与「被服务端踢」之间的真实差异：**两者现在都会回收私密会话，但只有前者会立刻结束非私密会话里的通话。** 排查「旧设备上的加密会话还在」时应先看是不是回收步骤抛了异常（只 warn 不阻塞，僵尸会话交给 `closeGoneDeviceChats` 的每小时兜底，扫描条件是 `e2e_mode = 1 AND e2e_state IN (1, 2) AND created_at < now - E2E_DEVICE_GONE_DAYS`，默认 7 天，因此近期新建的会话要等 `created_at` 超出窗口才会被扫到）；排查「电话一直显示通话中/振铃中」则要确认它是不是发生在普通会话里。若要让四条路径语义完全一致，改动点都集中在 `applySessionPolicy` 的两个删行循环（补 `endByDevice` 与 `deleteDeviceKeyByDeviceId`），代价是把登录链路与通话/密钥模块的失败面进一步耦合。

```mermaid
flowchart TD
    A["POST /auth/login"] --> B{"账号门禁 通过"}
    B -->|"手机号不存在 密码错 已锁定 已停用"| X["401 登录失败"]
    X -->|"密码错且累计到 5 次"| Y["locked_until 写入 15 分钟 计数清零"]
    B -->|"通过"| D["设备行 upsert 复用或新建"]
    D -->|"新建且账号设备数大于 1"| E["推 device:added"]
    D --> F["applySessionPolicy"]
    F -->|"single 存在其他设备"| G["逐台 回收会话 删行 失效缓存 推 kicked_by_new_login"]
    F -->|"notify 存在其他设备"| H["推 new_device_login"]
    G --> R2["审计 session_kicked_by_new_login 并 return"]
    F --> I["超出 MAX_DEVICES_PER_USER 时逐台 回收会话 删行 失效缓存 推 device:removed"]
    R2 --> J["issueTokenPair"]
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
    T --> O["closeSecretChatsBoundTo 尽力而为 并删设备公钥"]
    O --> P["失效设备缓存 推 device:removed 写审计"]
    P --> R
    G -->|"不调 endByDevice 与 deleteDeviceKey"| Z["非私密通话等 45s 至 4h 兜底 会话已在删行前关闭"]
    I -->|"不调 endByDevice 与 deleteDeviceKey"| Z
```

图：登录、策略处置、守卫判定与四条终止路径的全景——所有路径都收敛到「设备行不存在 → 401」，但只有 `removeDevice` / `logout` 会立刻结束非私密会话里的通话，且只有它们删设备公钥。

## 测试锚点与覆盖缺口

`AuthService` 的行为由五个手写替身的单测文件共同固定：

| 文件 | 钉住的语义 |
|---|---|
| `test/modules/auth/session-policy.spec.ts` | `notify` 只推不删（并断言 `delete` / `invalidate` 未被调用）、`single` 删行 + 失效缓存 + 逐台 `kicked_by_new_login` + **每台一次 `closeSecretChatsBoundTo(..., 'device_removed')`** + `session_kicked_by_new_login` 审计、`allow` 不发冲突事件、单设备不发事件、`MAX_DEVICES_PER_USER=2` 只淘汰 `d-old-2` 且只回收 1 次、上限 0 不限制、非法策略值回落 `notify` |
| `test/modules/secret-chat/logout.spec.ts` | `logout` 先关会话（`('dev-1','logout')`）再删行、返回 `closed_secret_chats`、抛错不阻塞退出、空 `deviceId` 不做任何操作 |
| `test/modules/auth/auth.service.spec.ts` | 登录响应带 `topic` / `default_burn_ttl_seconds`、首台登录不推 `device:added`、重复登录复用行不新建不推送 |
| `test/modules/auth/burn-preference.spec.ts` | 焚毁偏好经登录 / profile 出口的三态语义 |
| `test/common/auth-cache-invalidation.spec.ts` | 改密后 `invalidate(userId)`、下线后 `invalidate(userId, deviceId)` 单条清除；`AccountService.resetPassword` / `toggleAccountStatus` / `softDeleteAccount` 的失效 |
| `test/modules/secret-chat/device-cleanup.spec.ts` | 管理员强制下线与注销账号「先关会话、再删设备」的 `invocationCallOrder` 断言，停用账号逐台回收 |

仍**没有**专门单测的部分：登录失败计数与账号锁定、`refresh`、`heartbeat`、`getDevices` 的 `ua_display` 拼装，以及 `removeDevice` 是否真的调用了 `endByDevice`（替身 `{ endByDevice: jest.fn(async () => 0) }` 只是占位，从未被断言；`CallService.endByDevice` 自身的行为由 `test/modules/call/call.service.spec.ts` 覆盖到 `reason=peer_offline`），`removeDevice` 是否真的删了设备公钥同样只有 keys 服务自身的单测、没有调用点断言。替身里 `locked_until` 恒为 `null`、`argon2.verify` 恒为真，所以门禁的前三个分支在 `AuthService` 层面实际未被触达。测试分层约定见 [测试策略](../testing/test-strategy.md)。

## 配置项

`auth.service.ts` 自己只读三个环境变量，全部在**每次调用时重读**（因此单测可中途改 `process.env`），默认值与回退规则以代码为准：

| env | 读取处 | 默认 | 非法值/边界 | 行为后果 |
|---|---|---|---|---|
| `SESSION_POLICY` | `sessionPolicy()` | `notify` | 先 `toLowerCase()`，只有 `allow` / `single` 通过，其余一律 `notify` | 非法值**不会**静默变宽松成 `allow` |
| `MAX_DEVICES_PER_USER` | `maxDevicesPerUser()` | `5` | `parseInt` + `Number.isFinite`，非数字回落 5；`<= 0` 表示不限制（`max > 0` 才进淘汰分支） | 超限时淘汰最久未活跃设备，**并顺带回收它们的私密会话**——把上限从 5 调到 2 不只是少留几台设备 |
| `ONLINE_TTL_SECONDS` | `onlineTtlSeconds()` | `150` | `parseInt` 后要求 `Number.isFinite(n) && n > 0`，否则回落 150 | 心跳响应回填的 `online_ttl`，与 `PresenceScheduler` 的清扫阈值同源 |

令牌侧的 `JWT_SECRET` / `JWT_REFRESH_SECRET` / `ACCESS_TOKEN_TTL` / `REFRESH_TOKEN_TTL` 读在 `token.service.ts`，不在此文件；`CALL_RING_TIMEOUT_SECONDS` / `CALL_MAX_HOURS`（被踢设备的通话兜底）读在 `call.constants.ts`；`E2E_DEVICE_GONE_DAYS`（僵尸会话兜底）读在 `e2e.service.ts`。全部变量的默认值、注入层偏差（`SESSION_POLICY` / `MAX_DEVICES_PER_USER` / `ONLINE_TTL_SECONDS` 都不在 compose 白名单里，容器内恒取代码默认值）与改动影响见 [配置与环境变量](../operations/configuration.md)。
