---
type: operations-guide
title: 初始化与管理后台 — 种子管理员、账号生命周期、强制下线与审计
description: 运维视角的启动与管理端手册：SeedService 如何在首次部署时产出唯一入口管理员并强制改密；开通/重置/停用/注销账号的实际副作用顺序（先回收设备绑定的私密会话、再批量删设备行吊销令牌、再失效鉴权缓存、最后落审计，注销还级联解散群主群）；管理端强制下线设备的完整链路与它和用户自助下线的差异；AdminModule/AccountModule 的模块边界与暴露面，以及审计非阻断契约和设计文档与实现的偏差。
tags: [operations, bootstrap, seed, admin, account-lifecycle, force-offline, secret-chat-cleanup, audit, presence, retention]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-05T16:47:42.423Z
sources:
  - id: openwiki-source-f097fd380ba6c2581517a6a9
    resource: repo://docs/ENGINEERING_ADMIN.md
  - id: openwiki-source-8f7fe5967c33ec70065500a4
    resource: repo://src/app.module.ts
  - id: openwiki-source-cae0868f8b7258675a4a2ca7
    resource: repo://src/common/cache/auth-cache.service.ts
  - id: openwiki-source-d4f8dbe121d780150a27545e
    resource: repo://src/common/decorators/roles.decorator.ts
  - id: openwiki-source-8702013a1a0b1ec8366508d7
    resource: repo://src/common/guards/jwt-auth.guard.ts
  - id: openwiki-source-0128696b763875bbf5a4ccaf
    resource: repo://src/common/guards/roles.guard.ts
  - id: openwiki-source-2e4610ffd048ccb2daf1ff3a
    resource: repo://src/common/utils/password.util.ts
  - id: openwiki-source-dfce0906732bec6aeb0eece9
    resource: repo://src/database/seed.service.ts
  - id: openwiki-source-98738a4e7763b1293cd34998
    resource: repo://src/modules/account/account.controller.ts
  - id: openwiki-source-c5063c27a89dd22a097675d9
    resource: repo://src/modules/account/account.module.ts
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-f238e9f79beea823ffc289ff
    resource: repo://src/modules/account/dto/index.ts
  - id: openwiki-source-420f323c7381b56bffec2b06
    resource: repo://src/modules/admin/admin-message.controller.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-dca8032cff00afa199d061e5
    resource: repo://src/modules/admin/admin-presence.controller.ts
  - id: openwiki-source-62cfa5c0afb9ce29090f99b5
    resource: repo://src/modules/admin/admin-settings.controller.ts
  - id: openwiki-source-7a1379ffda8f093e137193cb
    resource: repo://src/modules/admin/admin.module.ts
  - id: openwiki-source-8f7cbcb8d17bf9a484e2edad
    resource: repo://src/modules/admin/dto/index.ts
  - id: openwiki-source-f4b7a9764859bd010b9f06c1
    resource: repo://src/modules/announcement/announcement.controller.ts
  - id: openwiki-source-f0c61a5db4b027b4b39f78b1
    resource: repo://src/modules/announcement/announcement.service.ts
  - id: openwiki-source-7e3f35d5874be17192d2fa26
    resource: repo://src/modules/app-version/app-version.service.ts
  - id: openwiki-source-3ea54cc858f8dacff1bd78bd
    resource: repo://src/modules/audit/audit.controller.ts
  - id: openwiki-source-e2d5e36cc8c6759dea8fd851
    resource: repo://src/modules/audit/audit.module.ts
  - id: openwiki-source-9cb596f0299e99da5d66dddb
    resource: repo://src/modules/audit/audit.service.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-76b180792080282088b51d99
    resource: repo://src/modules/auth/presence.scheduler.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-857b65c2b7aea3d1190fe0a9
    resource: repo://src/modules/group/group.module.ts
  - id: openwiki-source-bb4012f260543f261bd37552
    resource: repo://src/modules/group/group.service.ts
  - id: openwiki-source-287e86deb9630ba278195d56
    resource: repo://src/modules/message/burn.scheduler.ts
  - id: openwiki-source-7cd0ae86db11d0b3c3dd8376
    resource: repo://src/modules/message/destroy.service.ts
  - id: openwiki-source-54aed61a5761c0b03ba9d562
    resource: repo://src/modules/stats/stats.controller.ts
  - id: openwiki-source-45362568a8488c3a8ddd0aec
    resource: repo://src/modules/stats/stats.service.ts
  - id: openwiki-source-6f310ef2539c2805ae18251e
    resource: repo://test/common/auth-cache-invalidation.spec.ts
  - id: openwiki-source-79fa126687a9be03b713dc12
    resource: repo://test/common/roles.guard.spec.ts
  - id: openwiki-source-4d0601de0271784ae3346bd4
    resource: repo://test/modules/app-version/app-version.service.spec.ts
  - id: openwiki-source-edf6bb1282a7491be8dce4cc
    resource: repo://test/modules/secret-chat/device-cleanup.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-05T16:47:42.423Z" }
---

# 初始化与管理后台

管理后台是一个独立前端，对接 `http://<host>:9091/api/v1` 下的管理接口。其中 `/admin/*` 由独立的 `AdminModule` 提供，其余（账号、群组、公告、反馈、版本、审计、统计）散落在各自业务模块里。本页按**运维意图**组织：先界定管理端的暴露面与模块边界，再讲怎么拿到第一个管理员，然后逐项说明账号生命周期各操作的副作用顺序、管理端强制下线设备、消息/焚毁/已读/在线这些只读视图，最后统一说明审计留痕、保留策略只读的原因和运维检查清单。

设计文档 [`docs/ENGINEERING_ADMIN.md`](../../docs/ENGINEERING_ADMIN.md) 记录了原始接口契约与实测结果，本页以源码为准；文档与实现的差异单独在 [与设计文档的差异](#与设计文档的差异) 列出。

## 模块边界与管理端暴露面

管理端能力不是集中在一个模块里，而是分两层：

```mermaid
flowchart TD
    subgraph AdminModule["AdminModule（admin 前缀）"]
        MC["AdminMessageController\n消息 / 焚毁记录 / 已读 / 焚毁概览"]
        PC["AdminPresenceController\n在线概览 / 设备列表 / 强制下线"]
        SC["AdminSettingsController\n保留策略（只读）"]
        MS["AdminMessageService"]
        MC --> MS
        PC --> MS
        SC --> MS
    end
    MS --> AU["AuditModule（@Global，导出 AuditService）"]
    MS --> E2["E2eModule（导出 E2eService）"]
    subgraph AccountModule["AccountModule（accounts 前缀）"]
        AC["AccountController"]
        AS["AccountService"]
        AC --> AS
    end
    AS --> GM["GroupModule（导出 GroupService）"]
    AS --> E2
```

- **`AdminModule` 只 `imports: [AuditModule, E2eModule]`**，注册三个 controller（消息、在线、设置）与一个 `AdminMessageService`，并导出该 service。`AuditModule` 本身是 `@Global()`，这行 import 主要是显式声明依赖。
- **三个 controller 都把 `@Roles('admin')` 写在类上**，因此整类接口一次性受保护；账号、群组 admin 等则写在**方法**上 —— 同一个 controller 里可能混着用户端接口。
- **`AccountModule` `imports: [GroupModule, E2eModule]`**：`GroupService` 用于注销时级联解散群主群，`E2eService` 用于删设备前回收私密会话。`GroupModule` 没有任何反向依赖（它只注册自己的 controller/service 并导出 `GroupService`），所以不构成循环依赖。
- 独立成模块的理由写在 `admin.module.ts` 的注释里：① 这些接口全部带 `@Roles('admin')`，独立模块便于整体审计「管理端暴露面」；② 依赖的是只读聚合查询，与业务写路径无关，拆开后业务模块不被管理端字段污染。

依赖注入层面有两处容易被旧版本代码记忆带偏：

| 服务 | 构造参数（按位置） |
|---|---|
| `AdminMessageService` | `dataSource` → `events` → `audit` → **`e2eService`（第 4 个参数）** |
| `AccountService` | `dataSource` → `audit` → `authCache` → **`groupService`** → **`e2eService`（第 5 个参数）** |

即 `E2eService` 是两者共同的最后一个依赖：管理端强制下线与账号停用/注销都要在删设备前关闭设备绑定的私密会话。测试里新建这两个服务时也必须按这个顺序补齐参数（详见 [聚焦测试](#聚焦测试)），漏一个参数不会编译失败（都是 `any` mock）但会让回收逻辑拿到 `undefined`。

### 三道全局守卫 + 强制改密门

所有管理接口都跑在同一条全局管道上，顺序固定在 `AppModule` 的 `providers` 里：`ThrottlerGuard`（每 IP 每分钟 300 次）→ `JwtAuthGuard` → `RolesGuard`。

```mermaid
sequenceDiagram
    participant C as 管理后台
    participant T as ThrottlerGuard
    participant J as JwtAuthGuard
    participant R as RolesGuard
    participant H as Controller
    C->>T: Bearer token
    alt 超限
        T-->>C: 429
    end
    T->>J: 通过
    J->>J: 验签 → AuthCache 命中(30s TTL)否则查 users + devices
    alt 账号停用/软删/设备行不存在
        J-->>C: 401
    end
    alt force_change_pwd = true 且路径不在白名单
        J-->>C: 403 FORCE_CHANGE_PASSWORD
    end
    J->>R: req.user = payload
    alt 缺 @Roles 或角色不匹配
        R-->>C: 403 "Admin access required"
    end
    R->>H: 放行
```

- `RolesGuard` 用 `getAllAndOverride([handler, class])` 读 `@Roles`，**没有装饰器或装饰器为空数组即放行**（`test/common/roles.guard.spec.ts` 有对应用例）。所以「管理端不泄露」完全依赖每个 controller/method 上真的写了 `@Roles('admin')` —— 新增管理接口时漏写不会有任何告警。
- **强制改密门**：`JwtAuthGuard` 拿到 `force_change_pwd === true` 时只放行 `POST /auth/change-password`、`GET/PUT /auth/profile`、`GET /auth/devices`、`POST /auth/devices/:id/offline`、`GET /`。**新管理员改密前调不了任何管理接口**，管理台应把 `FORCE_CHANGE_PASSWORD` 错误码引导到改密页。
- 鉴权缓存只缓存判权最小集（`id/phone/role/status/force_change_pwd/deleted_at` + 设备主键），TTL 30s（`AUTH_CACHE_TTL_MS`）。因此所有「让权限立刻生效」的管理操作都必须在写库后**主动 `authCache.invalidate()`**：重置密码、停用/启用、软删除三处都这么做了；绕过该服务直接改库、或像管理端强制下线那样只删 `devices` 行，会留下完整的 30s 盲区。细节见 [认证与设备会话](../workflows/auth-and-device-sessions.md) 与 [请求管道](../architecture/request-pipeline.md)。

## 首次启动：唯一入口是 SeedService

系统没有注册接口，也没有「默认密码」，第一个管理员只有一条来路：`SeedService` 在 `onApplicationBootstrap` 里按环境变量创建。

```mermaid
flowchart TD
    Boot["应用 bootstrap 开始"] --> Count{"users 表里\n已存在 role='admin' ?"}
    Count -->|"是"| Skip["直接 return\n（幂等，不会覆盖现有管理员）"]
    Count -->|"否"| Env["读取 INITIAL_ADMIN_PHONE\n（缺省 13800000000）\nINITIAL_ADMIN_PASSWORD\n（留空则 generateRandomPassword(14)）"]
    Env --> Phone{"该手机号已有账号?"}
    Phone -->|"是"| Promote["只把 role 改成 admin\n密码保持不变"]
    Phone -->|"否"| Create["创建用户：\nrole='admin', status='active',\nargon2 哈希, force_change_pwd=true"]
    Create --> Log["启动日志打印 phone + 初始密码\n（仅此一次）"]
```

几条必须知道的行为：

- **判据是「系统里一个 admin 都没有」**，不是「这个手机号不存在」。只要还有任何一个 `role='admin'` 的账号，Seed 就直接返回 —— 即使 `INITIAL_ADMIN_PHONE` 换了也不会再建。因此**降级/删除最后一个管理员等于锁死后台**，因为 `DELETE /accounts/:id` 明确禁止删除管理员账号。
- **手机号已被占用时走「提升」而非「新建」**：`INITIAL_ADMIN_PHONE` 若命中一个普通用户，Seed 只更新 `role`，**不会重置密码**，日志输出「已将已有账号 xxx 提升为 admin」。此时初始密码无从得知，需要用 `reset-admin-password.js` 之类的一次性脚本处理，或先登录该账号再改密。
- **随机密码只打印一次**（`Logger('Seed')`）。没有配 `INITIAL_ADMIN_PASSWORD` 又错过了启动日志，就只能走重置路径。
- **创建出来的管理员带 `force_change_pwd = true`**，与所有新建账号一致，因此登录后除白名单路由外全部 403。

`SeedService` 是根模块 `providers` 里唯一直接列出的业务类，不挂在任何 feature module 下；它只依赖 `DataSource`，因此不受各业务模块初始化顺序影响。

相关环境变量与其它启动旋钮（`DB_SYNC`、`UPLOAD_DIR`、`SWAGGER_ENABLED`、`PORT` 等）见 [配置](configuration.md)。

## 账号生命周期：开通 → 重置 → 停用/启用 → 注销

账号接口在 `AccountController`（`@Controller('accounts')`，类级 `@Roles('admin')`），写操作全部落审计。所有新账号的 `role` 固定为 `user`、`status` 固定为 `active`、`force_change_pwd` 固定为 `true` —— **没有任何接口能把普通账号提升为管理员**，管理员的增减只能通过 Seed（首次部署）或直接改库。

| 运维意图 | 接口 | 关键行为 |
|---|---|---|
| 开通单账号 | `POST /accounts` | 手机号重复 → `ConflictException`；密码留空则 `generateRandomPassword(12)`；响应里回带 `initial_password`（仅此一次） |
| 批量开通 | `POST /accounts/batch` | 1~500 条；**逐条 try/catch，单条失败不中断**，结果数组里每条带 `success` / `error` / 初始密码 |
| Excel 导入 | `POST /accounts/import` | multipart，5MB 上限；列名接受 `phone/手机号`、`display_name/姓名`、`department/部门`；正则 `^1\d{10}$` 过滤无效行；有效行为 0 直接报错 |
| 重置密码 | `POST /accounts/:id/reset-password` | 生成或使用指定新密码，**把 `force_change_pwd` 翻回 `true`**，并 `invalidate` 该用户所有设备缓存 |
| 停用 / 启用 | `POST /accounts/:id/toggle-status` | 停用会回收私密会话 + 物理删除该用户全部 `devices` 行 + `invalidate`；启用只改状态 + `invalidate` |
| 软删除（注销） | `DELETE /accounts/:id` | 写 `deleted_at` + `status='disabled'` + 回收会话 + 删设备行 + `invalidate` + **级联解散其为群主的全部群** |
| 列表 / 详情 / 部门 | `GET /accounts`、`GET /accounts/:id`、`GET /accounts/departments` | 列表默认过滤 `deleted_at IS NULL`，`show_deleted=true` 时只返回已删除的（回收站视图）；输出走 `SAFE_USER_FIELDS` 白名单 |

### 停用与注销：副作用的固定顺序

这是本页最需要记牢的部分。停用和注销都执行同一组动作，**顺序不能改**：

```mermaid
flowchart TD
    subgraph Disable["停用：toggle-status 且 status=disabled"]
        D1["users: status='disabled'"] --> D2["closeSecretChatsOfUser(userId)\n（逐台设备回收私密会话）"]
        D2 --> D3["DELETE FROM devices WHERE user_id=?\n（令牌立即失效）"]
        D3 --> D4["authCache.invalidate(userId)\n（清掉 30s 缓存盲区）"]
        D4 --> D5["audit: disable_account"]
    end
    subgraph Delete["注销：DELETE accounts 后软删除"]
        S1["校验：非自己 / 非 admin / 未重复删除"] --> S2["users: deleted_at=NOW(), status='disabled'"]
        S2 --> S3["closeSecretChatsOfUser(userId)"]
        S3 --> S4["DELETE FROM devices WHERE user_id=?"]
        S4 --> S5["authCache.invalidate(userId)"]
        S5 --> S6["GroupService.dissolveGroupsOnAccountDelete\n（解散即焚，逐群独立事务 + 独立审计）"]
        S6 --> S7["audit: delete_account\n（detail 带 cascade-dissolved x/y）"]
    end
```

1. **先写 users 行**（`status='disabled'` 或 `deleted_at` + `status`）—— 这是判权的最终事实，即使后续清理失败，账号也已经不可登录。
2. **`closeSecretChatsOfUser(userId)` 回收私密会话**：先查出该用户全部设备 id，然后**按设备逐一**调用 `e2eService.closeSecretChatsBoundTo(d.id, 'device_removed')`。单台设备失败只 `logger.warn`（context `Account`）并继续处理其余设备 —— 会话清理不能阻断令牌吊销。
3. **批量删除 `devices` 行**（`DELETE FROM devices WHERE user_id = ?`）—— 这就是令牌吊销机制本身：JWT 是无状态的，`JwtAuthGuard` 在缓存 miss 时每请求都要校验 `devices.id + user_id` 是否存在，行被删掉后该设备下一次 DB 校验必然 401。
4. **`authCache.invalidate(userId)`**（不带 deviceId，清该用户全部设备）—— 否则缓存命中时守卫直接使用缓存的 `device` 对象、不再查库，被停用/注销的账号最长还能继续操作 `AUTH_CACHE_TTL_MS`（默认 30s）。
5. **落审计**：停用写 `disable_account`、启用写 `enable_account`；注销写 `delete_account`，`detail` 里带 `cascade-dissolved x/y`。

**为什么必须先回收会话再删设备**：私密会话行绑定在具体设备上（`e2e_device_a` / `e2e_device_b`）。设备行一删，这些会话在客户端永远不可见，但只要会话行还在，同一对用户再次发起加密会话就会撞上 `E2E_PAIR_EXISTS` —— 变成谁也看不见、又阻断新会话的僵尸记录。这条顺序契约由 `test/modules/secret-chat/device-cleanup.spec.ts` 用 `invocationCallOrder` 断言锁定（强制下线与注销两条路径都断言「close 的调用序 < delete 的调用序」），**任何把它改成「先删设备再回收」的重构都会直接测试失败**。私密会话与设备的绑定关系见 [私密会话设备绑定](../concepts/secret-chat-device-binding.md)。

**启用（`status='active'`）是唯一不做清理的分支**：只改状态并 `invalidate`，不回收会话、不删设备（同一份测试也断言了这两点）。因此「停用再启用」之后用户原来所有设备记录都已不存在，必须重新登录。

### 注销还会解散群主群

`softDeleteAccount` 在删设备之后调用 `GroupService.dissolveGroupsOnAccountDelete(targetUserId, operatorId, ip)`，有两点容易被忽略：

1. **它不是「改成管理员版解散」**。`dissolveGroupsOnAccountDelete` 走的是与**群主自行解散**相同的「解散即焚」链路：每群独立事务写 `dissolved_at` / `dissolved_by`，并把该群未焚毁消息的 `destroy_at` 置为解散时刻，交给 `BurnScheduler` 物理清除；同时推 `CONVERSATION_UPDATED`（`reason: 'dissolved'`）给全体成员，每群一条审计 `dissolve_group_on_account_delete`。**单群失败只被 `catch` 吞掉**，其余群与账号注销主流程不受影响（失败群保持原状，可人工处理）。所以运维「删掉一个群主账号」会**焚毁其所有群的聊天记录**，删除前必须确认。
2. **普通成员身份不受影响**：只处理 `owner_id = 目标用户 AND dissolved_at IS NULL` 的群；他作为普通成员所在的群保留，仅仅是成员列表按规则过滤掉该账号。

`GET /accounts/departments` 必须声明在 `GET /accounts/:id` 之前，否则会被 `:id` 抢占 —— controller 里为此留了注释，任何重排路由的改动都要保持这个顺序。

## 管理端强制下线设备

`POST /admin/devices/:deviceId/offline` 由 `AdminPresenceController` 暴露（类级 `@Roles('admin')`，参数走 `ParseUUIDPipe`），实现在 `AdminMessageService.forceOfflineDevice(deviceRecordId, operatorId, ip)`：

```mermaid
sequenceDiagram
    participant A as 管理后台
    participant S as AdminMessageService
    participant E as E2eService
    participant D as devices 表
    participant W as EventsGateway
    participant L as audit_logs
    A->>S: POST /admin/devices/:deviceId/offline
    S->>D: findOne(id = deviceRecordId)
    alt 设备不存在
        S-->>A: 404 设备不存在
    end
    S->>E: closeSecretChatsBoundTo(deviceRecordId, 'device_removed')
    Note over S,E: 失败只 logger.warn，继续吊销
    S->>D: DELETE WHERE id = deviceRecordId
    S->>W: emitToUsers(device:removed, 该用户, device_id)
    S->>L: audit admin_force_offline_device
    S-->>A: success + device_id + user_id
```

要点：

- **删的是整行设备记录，不是置 `is_online = false`**。令牌吊销完全依赖 `JwtAuthGuard` 的设备存在性校验（`devices.id + user_id`），删行后该设备下一次 DB 校验必然 401。把它「优化」成更新 `is_online` 会静默丢掉吊销能力。
- **`closeSecretChatsBoundTo(deviceRecordId, 'device_removed')` 在删行之前**，理由与账号停用相同（僵尸会话 + `E2E_PAIR_EXISTS`）；失败只告警不中断，因为「设备下线」比「会话干净」优先级更高。
- 之后推 `device:removed` 给该用户**全部设备**（payload 带 `device_id`），并写审计 `admin_force_offline_device`（`targetType: 'device'`，`detail` 里带 `user_id` 与设备名/类型）。返回 `{ success, device_id, user_id }`。
- **参数 `:deviceId` 是设备表主键**（`devices.id`，UUID），不是客户端上报的 `device_id` 指纹。设备列表接口里前者叫 `id`、后者叫 `device_fingerprint`，管理台取值时不要混。

### 「立即」有 30 秒上限

`forceOfflineDevice` **没有调用 `authCache.invalidate()`**（该 service 的构造参数里根本没有 `AuthCacheService`）。缓存命中时守卫直接使用缓存的 `device` 对象、不再查库，因此一台刚被踢的设备最长还能用旧 token 继续请求 `AUTH_CACHE_TTL_MS`（默认 30s），直到条目过期。

注意 `AdminPresenceController` 上该方法的 javadoc 写的是「删设备记录 + 失效鉴权缓存 + WS 通知 + 审计」——**注释比实现多了一步**，读代码时以 `forceOfflineDevice` 的函数体为准。要压到 0 延迟，需要在删行后补 `invalidate(device.user_id, deviceRecordId)`；在此之前，排障时看到「已踢下线但仍有一个请求成功」属于预期窗口，而不是审计或鉴权失效。该用户的**其他**设备缓存仍然有效（key 是 `userId:deviceId`，逐设备隔离），这符合预期。

### 与用户自助下线的对照

用户自己「下线设备 / 退出登录」走的是 `AuthService.removeDevice(userId, deviceId)`，语义完全相同（删 `devices` 行 → 令牌失效），但触发原因与善后动作不同：

| 维度 | 管理端强制下线 | 用户自助下线（`AuthService.removeDevice`） |
|---|---|---|
| 入口 | `POST /admin/devices/:deviceId/offline`（admin） | `POST /auth/devices/:id/offline`、`logout` |
| 删除条件 | `id = deviceRecordId` | `id = deviceId AND user_id = userId`（防止越权删他人设备） |
| 私密会话回收 | `closeSecretChatsBoundTo(id, 'device_removed')` | 同左，另外还删该设备的设备级公钥（`deleteDeviceKeyByDeviceId`） |
| 通话 | 不处理 | 结束该设备参与的通话（`callService.endByDevice`，推 `call:ended`） |
| 缓存 | **未失效**（最长 30s 窗口） | `invalidate(userId, deviceId)` 单条精准清除，0 延迟 |
| WS | `device:removed` 给该用户全部设备 | 同左 |
| 审计 action | `admin_force_offline_device` | `remove_device`（`logout` 额外一条） |

设备与会话状态的整体生命周期见 [设备与在线状态](../concepts/devices-and-presence.md)。

## 管理端只读视图：消息、焚毁记录、已读、在线

这三类聚合接口与「设置」一起被拆进 `AdminModule`，范围限定在 `admin-message.service.ts` 一个 service 里。

### 内容最小暴露

管理端**不是**内容后门。`toMessageView()` 对每条消息只做一件事：决定能不能出内容。

- 已焚毁 → `content_snippet = '[已焚毁]'`，`file_name` 置 null；
- 已撤回 → `'[已撤回]'`；
- 加密消息 → `'[加密消息]'`；
- 其余 → 明文**截断到 80 字符**（`SNIPPET` 常量）。

`has_attachment` 只表示「有附件」，不回传 URL。`keyword` 检索是 `content LIKE '%kw%'`，因此**只能命中未焚毁的明文**；加密消息的内容永不进入管理端。副作用很关键：想在焚毁之后反查某条消息，只能靠 `message_tombstones` 里的元数据（`id` / `conversation_id` / `sender_id` / `type` / 时间 / 原因），墓碑表刻意不含任何内容列。

### 检索与详情

`GET /admin/messages` 支持 `conversation_id`、`sender_id`、`type`、`burn_only`、`is_destroyed`、`keyword`、`start_time`/`end_time`，分页 `page`/`pageSize`（1~100）。`burn_only=true` 等价于 `burn_ttl_seconds IS NOT NULL`，`is_destroyed` 与它正交，可以组合成「只看已焚毁的焚毁消息」。

`GET /admin/messages/:id` 返回三块：

- `message`：同上的 `toMessageView`；
- `receipts`：该消息每条回执的 `is_read` / `read_at` / `revealed_at` / `burn_at`，并标注 `is_sender`；
- `acked_count`（已确认可以真删的人数）与 `tombstone`（若已真删，墓碑行）。

### 手动焚毁：只做阶段①

`POST /admin/messages/:id/destroy` 是管理端唯一的**写**操作（除强制下线外），它刻意做得很小：已焚毁则幂等返回 `already: true`；否则把 `is_destroyed` 置 true、`destroyed_at` 置当前时刻、`destroy_reason` 写 `'manual'`，向会话全体成员推 `message:destroyed`（`reason: 'manual'`），写审计 `admin_manual_destroy_message`。

它**绝不删除行、绝不删附件**。整个系统只有一条物理删除路径：`DestroyService.purge()`（写墓碑 → 删确认/回执 → 断 `reply_to` 引用 → 删消息行 → 事务外删附件）。手动焚毁产生的 `manual` 消息随后与自然焚毁的消息走完全相同的确认/超期流程，由 `purgeConfirmedOrExpired()` 推进。这条不变量是「可审计」的前提：如果管理端能直接物理删除，就会出现第二条无墓碑、无回执清理的删除路径。生命周期细节见 [焚毁销毁生命周期](../workflows/burn-destruction-lifecycle.md)。

另外：DTO 允许筛选的 `destroy_reason` 枚举里还有 `owner_dissolve` / `admin_dissolve`，这两个值在当前源码中**没有任何写入方**（`BurnScheduler` 只写 `fallback_expired` / `all_read`，管理员解散群只写 `dissolved_at`），所以按它们筛选恒为空。

### 焚毁记录 = 两阶段合并视图

`GET /admin/destroy-records?stage=pending_purge|purged|all` 把两张表拼成一个列表：

| stage | 数据源 | 说明 |
|---|---|---|
| `pending_purge` | `messages WHERE is_destroyed = 1` | 已标记、行与附件还在；额外算 `acked_count`、`members_need`、`will_purge_at` |
| `purged` | `message_tombstones` | 已物理删除，只剩元数据；`acked_count`/`members_need`/`will_purge_at` 恒为 null |
| `all` | 两者合并 | 按 `destroyed_at` 倒序，分页 |

两种 stage 的行结构刻意对齐（`stage` / `message_id` / `conversation_id` / `conversation_name` / `conversation_type` / `sender_id` / `sender_name` / `type` / `created_at` / `destroyed_at` / `destroy_reason` / `alive_seconds` 加那三个 pending 专属列），因此前端可以用一套列表渲染两个阶段。`conversation_name`、`sender_name` 由 `LEFT JOIN` 取，会话已解散或发送者已软删除时为 null；`alive_seconds` 是 `destroyed_at - created_at` 的取整秒数，缺失或在未来则为 null。

`pending_purge` 是排障的核心视图：它回答「消息已经‘焚毁’了，为什么库里/磁盘上还有」。`members_need` 的计算是 **`conversation.type === 'private' ? 1 : max(1, member_count - 1)`**（群聊排除发送方），`will_purge_at = destroyed_at + ACK_FALLBACK_DAYS`（days 为 0 时为 null，即永不自动真删）。

**分页是内存分页**：两个来源各 `LIMIT 500`，合并排序后再切片，`total` 是合并后的长度而非数据库总数。数据量变大时会先截断再分页 —— 真实命中超过 500 条的旧记录看不见。这是已知的实现取舍（`ENGINEERING_ADMIN.md` §0 记录了「后续可改为 `UNION ALL` 数据库侧分页」）。

### 已读统计

- `GET /admin/read-stats/conversations/:id`：逐成员的 `read_count` / `unread_count` / `read_rate`、`last_read_message_id`，外加会话 `message_total`。**已焚毁消息被排除**（`m.is_destroyed = 0`），否则焚毁后已读率会失真。
- `GET /admin/read-stats/messages/:id`：在消息详情基础上只统计**非发送方**的 `total` / `read` / `revealed`，`readers` 仍返回全量回执（含发送方自己的）。

### 在线概览

数据源与用户端完全一致：`devices.is_online`。它由 WS 连接数与心跳共同维护，`PresenceScheduler` 每分钟兜底清扫。管理端只是这个事实的一个**更宽的读视图**：

- `GET /admin/presence/overview`：`online_users`（`COUNT(DISTINCT user_id)`）、`online_devices`、`total_devices`、按 `device_type` 分组、`online_ttl_seconds`，以及 `stale_online_devices` —— 后者统计「标着在线但 `socket_count <= 0` 且心跳已过期」的设备数，**正常情况下必须是 0**，非 0 说明清扫任务没跑（或 `ONLINE_TTL_SECONDS` 与心跳周期不匹配）。
- `GET /admin/presence/devices`：分页的设备明细，暴露 `device_fingerprint`（`devices.device_id`）、`socket_count`、`online_at` / `offline_at` / `last_active_at`、所属人姓名与手机号、`is_online`。这正是用户端 `GET /presence/*` **刻意不暴露**的字段集合。

## 广播公告与发布 App

### 公告（`/announcements`）

`POST /announcements` 收 `priority: normal|urgent` 与 `target_type: all|department`。

- `department` 目标时 `target_departments` 必填，否则 400；存库是 **JSON 字符串**，读的时候 `parseDepartments()` 解析，解析失败按空数组处理。
- **只有 `urgent` 会走 WS**：`resolveTargetUserIds()` 选出 `deleted_at IS NULL AND status = 'active'` 的目标用户（部门定向时加 `department IN (...)`），然后 `emitToUsers(ANNOUNCEMENT_NEW)`。`normal` 公告不推 WS，只进 App 公告中心。
- 用户端可见性在**内存里过滤后分页**（`listMyAnnouncements` 先查全部再 `filter`），因为部门定向存的是 JSON 数组、不适合写进 SQL。公告量级大时这是已知的 O(n) 路径。
- `GET /announcements/manage` 附带每条公告的 `read_count`；`DELETE /announcements/:id` 会先删 `announcement_reads` 再删公告，写审计 `delete_announcement`（**不可恢复**）。

### App 版本（`/app-versions`）

发版链路：上传 APK → 校验 → 落到 `UPLOAD_DIR/app/` → 落库（`published=true`）→ WS 广播 `app:update` → 审计。

关键约束（每一条都是拒绝发版的理由，且会清理已落盘文件）：

1. 必须是 `.apk` 扩展名（**不看 mimetype**，APK 的 mimetype 不可靠），体积 ≤ 50MB；
2. `version_code` 必须**大于该平台当前最大值**，最大值取自**所有记录**（含已撤回/未发布的），即同平台内 versionCode 全局单调递增；
3. 落盘用 `fenxin-<platform>-v<version_name>-<shortId>.apk`，删除记录时**保留磁盘文件**（已推给用户的下载链接不能立刻 404）。

`PATCH /app-versions/:id` 只能改 `force` / `notes` / `published`。只有两种情况会**重新广播**：`published` 从 false 变 true（恢复发布），或已发布版本的 `force` 翻转。纯改 `notes` 不打扰用户。

用户端 `GET /app-versions/latest?platform=&current_code=` 是 `@Public()` + 限流 30 次/分的接口（App 启动时可能还没登录），`current_code >= 最新 version_code` 时返回 `null` 而不是「无更新」对象 —— 客户端据此不弹提示。发布接口本身限流 5 次/分。

## 数据总览与审计留痕

### 数据总览 `GET /stats/overview`

`StatsService.getOverview()` 一次 `Promise.all` 并发统计，再补原生 SQL：

| 指标 | 口径 |
|---|---|
| `total_users` / `disabled_users` / `deleted_users` | `deleted_at IS NULL` 为基数，分别再按 `status='disabled'` / `deleted_at IS NOT NULL` 细分 |
| `today_active_users` | 原生 SQL：`devices.last_active_at >= 今日零点` ∪ `messages.sender_id`（今日发送）去重 |
| `today_messages` / `total_messages` | `messages` 表现存行数（**已真删的消息不在其中**） |
| `total_conversations` / `total_groups` | `dissolved_at IS NULL`；群组另加 `type='group'` |
| `online_devices` / `online_users` | `devices.is_online = 1`；与 `/admin/presence/overview` 同源同口径 |
| `today_destroyed` | `is_destroyed = 1 AND destroyed_at >= 今日零点`（阶段①标记数） |
| `pending_purge` | `is_destroyed = 1` 的总数（**阶段②积压**） |
| `storage` | 上传目录递归求和 + `information_schema` 里该库 `data_length + index_length` |

`storage` 的两段查询都做了容错：数据库占用查失败只 `logger.warn` 并记 0，目录遍历时单个文件 `statSync` 失败跳过 —— 统计接口不应该因为一个坏文件整个 500。

`GET /admin/stats/burn-overview` 是焚毁专项：`today_destroyed`、`destroy_reason_today`（数组，每项 `reason` + `count`）、`avg_alive_seconds_today`、`active_burn_messages`、`pending_purge`、`purged_total`（墓碑行数）。把它与待真删队列对读，就能判断「今日焚毁数 = 焚毁记录今日条数」这条验收标准是否成立。

### 审计日志：写路径的非阻断契约

`AuditService.log()` 和 `listLogs()` 是同一个服务的两面，**写路径有一条明确的契约**：

```ts
async log(params): Promise<void> {
  try { await repo.save({...}); }
  catch (err) { this.logger.error('Failed to create audit log', err as Error); }
}
```

即：**审计写入失败绝不阻断业务操作**，只留下一条 error 级日志。这让审计可以安全地在业务主操作之后调用（事实也确实如此：`toggleAccountStatus`、`softDeleteAccount`、`forceOfflineDevice`、`manualDestroy` 都是先完成主操作再 `await this.audit.log(...)`）。代价是审计**不是**严格一致性日志 —— 审计表不可用期间会静默丢记录，事后无法从业务数据反推；需要合规级保证时要额外接外部日志管道，而不是指望这张表。

查询侧 `GET /audit-logs` 支持 `user_id` / `action` / `target_type` / `start_time` / `end_time` / `keyword`（匹配 `detail`）分页，`start_time`/`end_time` 格式非法直接 400；操作人姓名与手机号用一次 `IN` 查询批量补齐（避免 N+1），补不到的显示 null（操作人可能已软删除）。

仓库里出现过的主要审计 action：

| 域名 | action |
|---|---|
| 账号 | `create_account`、`batch_import_accounts`、`reset_password`、`enable_account`、`disable_account`、`delete_account`、`dissolve_group_on_account_delete`（每群一条） |
| 消息 / 设备 | `admin_manual_destroy_message`、`admin_force_offline_device`、`remove_device`、`logout` |
| 群组 | `dissolve_group`、`dissolve_group_by_owner`、`transfer_ownership` |
| 内容运营 | `publish_announcement`、`delete_announcement`、`reply_feedback`、`submit_feedback`、`publish_app_version`、`update_app_version`、`delete_app_version` |
| 自身 | `change_password` |

> **审计 action 名称以源码为准，不要照抄设计文档**：`ENGINEERING_ADMIN.md` §6 写的是 `admin_destroy_message` / `force_offline_device`，实际落库的是 `admin_manual_destroy_message` / `admin_force_offline_device`。按设计文档里的字符串做 `action` 筛选会查不到任何记录。

## 保留策略为什么是只读的

`GET /admin/settings/retention` 返回当前生效的四项值并显式带 `editable: false` 与说明文案：

| 字段 | 环境变量 | 默认 / 语义 |
|---|---|---|
| `ack_fallback_days` | `ACK_FALLBACK_DAYS` | 7；阶段②真删除兜底天数，**0 或负数 = 永不自动真删**（此时 `will_purge_at` 为 null） |
| `purge_ack_threshold` | `PURGE_ACK_THRESHOLD` | 1；群聊真删除所需确认人数，**0 = 所有非发送方都要确认** |
| `burn_fallback_hours` | `BURN_FALLBACK_TTL_HOURS` | 24；`destroy_at = 发送 + max(此值, ttl)` 的兜底小时数 |
| `online_ttl_seconds` | `ONLINE_TTL_SECONDS` | 150；在线判定 TTL |

**没有 `PUT`/`PATCH` 是刻意的设计决定，而不是没做完**：这四个值直接决定「消息能被真删得多快」和「多久算离线」。运行期改动会让同一批数据一半按旧值、一半按新值处理，生命周期不可预测；因此保持 env-only，重启生效，管理台只负责展示生效值。`ACK_FALLBACK_DAYS` 与 `PURGE_ACK_THRESHOLD` 在 `AdminMessageService` 和 `DestroyService` 里各有一份解析函数，两处的默认值与「0 的特殊语义」必须同步修改，否则管理台会显示一个与实际执行不一致的值。

## 与设计文档的差异

[`docs/ENGINEERING_ADMIN.md`](../../docs/ENGINEERING_ADMIN.md) 是设计与验收记录，落地时有下表差异。**接口是否存在以 `src/modules/admin/*.controller.ts` 上的实际装饰器为准**（`AdminMessageController` / `AdminPresenceController` / `AdminSettingsController`）：

| 设计文档 | 实现 |
|---|---|
| `PUT /admin/settings/retention`（§3.5）、验收用例 9「修改保留策略为 30 天」（§7） | **未实现**：`AdminSettingsController` 上只有 `@Get('settings/retention')`，没有 `Put`/`Patch` 装饰器，理由见上节 |
| 手动焚毁 `reason = 'admin_manual'`（§3.1） | 实际写 `'manual'`，WS 事件的 `reason` 也是 `'manual'` |
| 审计 `admin_destroy_message` / `force_offline_device`（§6） | 实际 `admin_manual_destroy_message` / `admin_force_offline_device` |
| `GET /admin/messages/:id` 返回 `receipts: {total, read, revealed, burned}` + `destroy_record`（§3.1） | 实际返回 `receipts[]` 数组 + `acked_count` + `tombstone`；聚合计数在 `read-stats/messages/:id` |
| `conversation_name` 等「列表批量补名」 | 通过 `LEFT JOIN` 在查询里取，空字符串兜底为 null |
| 焚毁原因含 `admin_dissolve` | 该值无任何写入路径 |
| 强制下线「被踢设备立即 401」（§7 用例 8） | 删 `devices` 行（而非置 `is_online=false`）靠 JWT 设备存在性校验生效；但该路径未调用 `authCache.invalidate()`，实际最长有 `AUTH_CACHE_TTL_MS`（默认 30s）延迟 |
| 强制下线写审计即止 | 实现额外先回收该设备绑定的私密会话（V6.2 起），文档未记录 |

## 运维检查清单

1. **首次部署**：先确认 `INITIAL_ADMIN_PHONE` 没有对应普通账号（否则会被「提升」而非新建），日志里抓到初始密码后**立即登录改密** —— 改密前所有业务接口都是 403。
2. **不要删最后一个管理员**：软删除接口本来就拒绝 admin；直接改库降级会让 Seed 在下次启动时重建一个默认手机号 `13800000000` 的新管理员。
3. **操作「生效慢半拍」**：账号级操作（停用/启用/重置密码/注销）都走 `AccountService`，写库后会 `invalidate(userId)`，属于立即生效；只有**单台设备被管理端强制下线**存在最长 `AUTH_CACHE_TTL_MS`（默认 30s）的缓存窗口，需要 0 延迟就补 `invalidate(user_id, deviceId)` 或临时把该环境变量设为 0 重启。
4. **`stale_online_devices > 0`** 说明在线清扫失效，先查 `PresenceScheduler` 日志里是否有 `Presence sweep failed`，再核对 `ONLINE_TTL_SECONDS` 与客户端心跳周期（默认 45~60 秒，TTL 150s 留 2~3 个周期）。
5. **`pending_purge` 持续上涨**：说明客户端长期不打开会话且 `ACK_FALLBACK_DAYS` 被设成了 0（永不真删），磁盘会随附件无限增长。
6. **删群主账号前确认级联影响**：会解散其为群主的全部群，且按「解散即焚」焚毁这些群的消息，不是保留审计的软解散。
7. **私密会话相关异常**（对方收不到新会话、提示 `E2E_PAIR_EXISTS`）：检查是否有设备行被绕过 `closeSecretChatsBoundTo` 直接删除（例如手工改库、或旧脚本），这类残留会话只能人工关闭。
8. **审计查不到记录**：先核对 action 名称（见上表），再确认那段时间没有 `Failed to create audit log` —— 审计失败不阻断业务，所以业务成功不代表审计存在。
9. **发版被拒绝**：检查 `version_code` 是否大于该平台历史最大值（含撤回记录）、扩展名是否 `.apk`、体积是否 ≤ 50MB。
10. **踢下线返回值对不上**：`POST /admin/devices/:deviceId/offline` 的 `deviceId` 必须是设备表主键 `devices.id`（UUID），不是 `device_fingerprint`。

## 聚焦测试

- `test/modules/secret-chat/device-cleanup.spec.ts`：用 `invocationCallOrder` 断言**先回收私密会话、后删设备行**的顺序契约，覆盖三条路径 —— 管理员强制下线（`closeSecretChatsBoundTo('dev-1','device_removed')` 早于 `delete({ id: 'dev-1' })`）、停用账号（按该用户全部设备逐一回收，再 `delete({ user_id })`）、注销账号（同样 close 早于 delete）；另有「启用账号不回收、不删设备」的反向用例。新建 `AdminMessageService` 传 4 个参数、`AccountService` 传 5 个参数（末位是 `E2eService` mock），是这两个构造函数签名的可执行文档。
- `test/common/auth-cache-invalidation.spec.ts`：验证「业务状态变化 → 主动失效鉴权缓存」链路 —— `AuthService.changePassword` → `invalidate(userId)`、`AuthService.removeDevice` → `invalidate(userId, deviceId)`、`AccountService.toggleAccountStatus`（停用删设备 + `invalidate(userId)`；启用不删设备但同样 `invalidate`）、`AccountService.resetPassword` → `invalidate(targetUserId)`。**强制下线路径不在覆盖范围内**，这也是它的 30s 窗口没被测试发现的原因。
- `test/common/roles.guard.spec.ts`：`@Roles` 缺失/空数组放行、单角色匹配、多角色其一即放行、未登录抛 `ForbiddenException` —— 这是管理端权限的唯一自动化保障点。
- `test/modules/app-version/app-version.service.spec.ts`：`latest` 比对（已最新返回 null）、发版校验（扩展名、`version_code` 递增、失败清理临时文件）、WS 广播时机（发布 / 恢复发布 / 强更翻转会广播，纯改 `notes` 不广播）、删除留痕且保留磁盘文件。
- 手动焚毁、焚毁记录合并视图、`presence/overview` 目前**没有单元测试**，只有 `ENGINEERING_ADMIN.md` §0 记录的一次 13 项手工联调结果（含「普通用户访问 5 个管理端接口全部 403」）。改动这块时应至少补上 `manualDestroy` 的幂等分支、`pending_purge` 的 `members_need` 计算，以及强制下线后的缓存失效断言。

相关页面：[配置](configuration.md) · [认证与设备会话](../workflows/auth-and-device-sessions.md) · [请求管道](../architecture/request-pipeline.md) · [设备与在线状态](../concepts/devices-and-presence.md) · [私密会话设备绑定](../concepts/secret-chat-device-binding.md) · [焚毁销毁生命周期](../workflows/burn-destruction-lifecycle.md) · [焚毁语义](../concepts/burn-semantics.md) · [会话、群组与频道](../architecture/conversations-groups-channels.md)
