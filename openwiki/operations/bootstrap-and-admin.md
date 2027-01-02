---
type: operations-guide
title: 首次启动与管理端能力 — 初始管理员、账号管理与数据总览
description: 运维视角的启动与管理端手册：SeedService 如何创建唯一入口管理员并强制改密、带外脚本 reset-admin-password.js 的副作用，管理员如何开通/导入/停用/软删除账号（含群主级联解散与设备绑定加密会话回收）、检索消息与焚毁记录、监控在线并强制下线，以及每个管理动作真正删了哪些行、结束了哪些会话、失效了哪些缓存、写了哪条审计。
tags: [operations, bootstrap, admin, seed, account-management, audit, presence, destroy-records, retention, release]
verified:
  - by: openwiki/0.9.0
    at: 2027-01-02T15:02:25.881Z
sources:
  - id: openwiki-source-f097fd380ba6c2581517a6a9
    resource: repo://docs/ENGINEERING_ADMIN.md
  - id: openwiki-source-f89c04f6aa0e05ef24b8c2be
    resource: repo://reset-admin-password.js
  - id: openwiki-source-8f7fe5967c33ec70065500a4
    resource: repo://src/app.module.ts
  - id: openwiki-source-37acd8738c6661ad8c100703
    resource: repo://src/common/cache/auth-cache.module.ts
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
  - id: openwiki-source-9cb596f0299e99da5d66dddb
    resource: repo://src/modules/audit/audit.service.ts
  - id: openwiki-source-76b180792080282088b51d99
    resource: repo://src/modules/auth/presence.scheduler.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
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
generated: { by: "openwiki/0.9.0", at: "2027-01-02T15:02:25.881Z" }
---

# 首次启动与管理端能力

管理后台是一个独立前端，对接 `http://<host>:9091/api/v1` 下的管理接口，其中 `/admin/*` 由 V6.0 的独立 `AdminModule` 提供，其余（账号、群组、公告、反馈、版本、审计、统计）散落在各自业务模块里。本页按**运维意图**组织：先讲怎么拿到第一个管理员，再按「开通用户 / 查消息与焚毁 / 看在线并踢人 / 广播与发版 / 看指标与审计」逐项说明，最后统一说明 admin 鉴权面与几条必须记住的不变量。

设计文档 [`docs/ENGINEERING_ADMIN.md`](../../docs/ENGINEERING_ADMIN.md) 记录了原始接口契约与实测结果，本页以源码为准；文档与实现的差异单独在 [与设计文档的差异](#与设计文档的差异) 列出。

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
- **手机号已被占用时走「提升」而非「新建」**：`INITIAL_ADMIN_PHONE` 若命中一个普通用户，Seed 只更新 `role`，**不会重置密码、也不改 `force_change_pwd`**，日志输出「已将已有账号 xxx 提升为 admin」。此时没有任何密码被打印出来：要么该账号本人用自己已知的密码登录（若其 `force_change_pwd` 为 false，提升后立刻拥有 admin 权限），要么走下面的带外脚本重置。
- **随机密码只打印一次**（`Logger('Seed')`，context 为 `Seed`）。没有配 `INITIAL_ADMIN_PASSWORD` 又错过了启动日志，就只能走带外重置路径。
- **创建出来的管理员带 `force_change_pwd = true`**，与所有新建账号一致。这意味着它登录后除白名单路由外全部 403（见下文「强制改密门」）。

`SeedService` 是根模块 `providers` 里唯一直接列出的业务类，不挂在任何 feature module 下；它只依赖 `DataSource`，因此不受各业务模块初始化顺序影响。

### 带外应急脚本 `reset-admin-password.js`

被锁在后台外面时（提升到未知密码的账号、或忘了改过的密码），仓库根部提供了一个**不经过应用**的临时脚本：`node reset-admin-password.js`。

它做三件事，全程用 `execSync` 调本地 `mysql.exe`：

1. 用 `argon2`（argon2id）把硬编码的新密码 `Test@123456` 哈希；
2. 执行 `UPDATE app_users SET password_hash='<hash>', force_change_pwd=0 WHERE phone='13800000000'`（库名 `burnmsg`，连接参数 `-uroot -proot`，可执行文件路径写死为 `C:\mysql8\bin\mysql.exe`）；
3. 回查 `phone / status / force_change_pwd / hash 前缀` 做自检，并打印「Now login with phone=13800000000 password=Test@123456」。

运维必须记住的副作用：

- **它是绕过强制改密门的**：管理端重置密码（`POST /accounts/:id/reset-password`）写的是 `force_change_pwd = true`，而这个脚本写 `0`。跑完之后该账号不会被迫改密，等于直接放行。
- **不写任何审计**：脚本连库直改，`audit_logs` 里不会出现任何记录（对比之下，所有 API 侧重置都会落 `reset_password`）。
- **不失效鉴权缓存**：脚本不调 `AuthCacheService.invalidate()`。已缓存的判权上下文（含 `force_change_pwd`）最长还会被守卫沿用 `AUTH_CACHE_TTL_MS`（默认 30000ms，即 30s）；要立即生效请重启进程。
- **不等于踢下线**：它不动 `devices` 表，已签发的 JWT 仍然可用 —— 吊销 token 的机制是删设备行，只有停用/软删或设备侧下线才会触发。
- **硬编码清单**：目标手机号、新密码、DB root 口令与 Windows 版 `mysql.exe` 路径都写死在脚本里。它是仓库内的应急工具而不是运维流程，用完应立刻用正常密码重新登录并改密，再删掉脚本；换环境（Linux/容器）必须先改路径与凭据。

相关环境变量与其它启动旋钮（`DB_SYNC`、`UPLOAD_DIR`、`SWAGGER_ENABLED`、`PORT` 等）见 [配置](configuration.md)。

## 管理端鉴权面：三道全局守卫 + 一层模块内角色

所有管理接口都跑在同一条全局管道上（顺序在 `AppModule` 的 `providers` 里固定）：`ThrottlerGuard`（每 IP 每分钟 300 次）→ `JwtAuthGuard` → `RolesGuard`。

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
    J->>J: 验签 → AuthCache 命中?(30s TTL)\n否则查 users + devices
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

要点：

- `RolesGuard` 用 `getAllAndOverride([handler, class])` 读 `@Roles`，**没有装饰器或装饰器为空数组即放行**（测试里有对应用例）。所以「管理端不泄露」完全依赖每个 controller/method 上真的写了 `@Roles('admin')` —— 新增管理接口时漏写不会有任何告警。
- `AdminModule` 的三个 controller 把 `@Roles('admin')` 写在**类**上，因此整类接口一次性受保护；账号、群组 admin、公告 manage 等则写在**方法**上（同一个 controller 里混着用户端接口，例如 `announcements` 的 `POST /:id/read` 是用户端）。
- **强制改密门**：`JwtAuthGuard` 在缓存/DB 里拿到 `force_change_pwd === true` 时，只放行 `POST /auth/change-password`、`GET/PUT /auth/profile`、`GET /auth/devices`、`POST /auth/devices/:id/offline`、`GET /`。**新管理员改密前调不了任何管理接口**，管理台应把 `FORCE_CHANGE_PASSWORD` 错误码引导到改密页。
- 鉴权缓存只缓存判权最小集（`id/phone/role/status/force_change_pwd/deleted_at` + 设备主键），TTL 30s（`AUTH_CACHE_TTL_MS`，0 表示关闭）。因此所有「让权限立刻生效」的管理操作都必须在写库后**主动 `authCache.invalidate()`**：仓库里重置密码、停用/启用、软删除三处都这么做了（`invalidate(userId)` 清该用户全部设备条目）。**但管理端强制下线是唯一的例外** —— `AdminMessageService` 没有注入 `AuthCacheService`，删完 `devices` 行后没有失效缓存（尽管 `admin-presence.controller.ts` 的注释写着「失效鉴权缓存」），因此该路径会留下完整的 30s 盲区；绕过应用直接改库（例如 `reset-admin-password.js`）同样有盲区。细节见 [认证与设备会话](../workflows/auth-and-device-sessions.md) 与 [请求管道](../architecture/request-pipeline.md)。

## 按意图一：开通与治理账号

账号接口在 `AccountController`（`@Controller('accounts')`，类级 `@Roles('admin')`），写操作全部落审计。所有新账号的 `role` 固定为 `user`、`status` 固定为 `active`、`force_change_pwd` 固定为 `true` —— **没有任何接口能把普通账号提升为管理员**，管理员的增减只能通过 Seed（首次部署）或直接改库。

| 运维意图 | 接口 | 关键行为 |
|---|---|---|
| 开通单账号 | `POST /accounts` | 手机号重复 → `ConflictException`；密码留空则 `generateRandomPassword(12)`；响应里回带 `initial_password`（仅此一次） |
| 批量开通 | `POST /accounts/batch` | 1~500 条；**逐条 try/catch，单条失败不中断**，结果数组里每条带 `success` / `error` / 初始密码 |
| Excel 导入 | `POST /accounts/import` | multipart，5MB 上限；列名接受 `phone/手机号`、`display_name/姓名`、`department/部门`；正则 `^1\d{10}$` 过滤无效行；有效行为 0 直接报错 |
| 重置密码 | `POST /accounts/:id/reset-password` | 生成或使用指定新密码，**把 `force_change_pwd` 翻回 `true`**，`invalidate(userId)` 清该用户所有设备缓存，落 `reset_password` 审计；**不删设备、不碰加密会话**（已登录的 token 仍可用，只是除白名单路由外全 403） |
| 停用 / 启用 | `POST /accounts/:id/toggle-status` | 停用会：**先逐台回收该用户设备绑定的加密会话**，再**物理删除该用户全部 `devices` 行**（JWT 守卫每请求校验设备存在性 → 立即吊销所有 token），再 `invalidate(userId)`；启用只改 `status` 并 `invalidate`，不删设备、不动加密会话 |
| 软删除 | `DELETE /accounts/:id` | 写 `deleted_at` + `status='disabled'` + **回收该用户全部加密会话** + 删全部设备行 + `invalidate(userId)` + **级联解散其为群主的全部群** |
| 列表 / 详情 / 部门 | `GET /accounts`、`GET /accounts/:id`、`GET /accounts/departments` | 列表默认过滤 `deleted_at IS NULL`，`show_deleted=true` 时只返回已删除的（回收站视图）；输出走 `SAFE_USER_FIELDS` 白名单 |

```mermaid
flowchart LR
    subgraph 软删除级联["DELETE /accounts/:id"]
      A["校验：\n非自己 / 非 admin /\n未删除"] --> B["users: deleted_at=NOW(), status=disabled"]
      B --> B2["closeSecretChatsOfUser：\n逐台 closeSecretChatsBoundTo(deviceId,'device_removed')"]
      B2 --> C["删除该用户全部 devices 行\n（token 立即失效）"]
      C --> D["authCache.invalidate(userId)"]
      D --> E["GroupService.dissolveGroupsOnAccountDelete\n逐个 owned group：dissolved_at + messages.destroy_at=解散时刻"]
      E --> F["每群独立事务 + 独立审计\n单群失败只吞掉，继续下一个"]
      F --> G["audit: delete_account\n(detail 里带 cascade-dissolved x/y)"]
    end
```

### 删设备前先回收设备绑定的加密会话

停用与软删除都会批量删设备行，但**私密会话（`e2e_mode = 1`）只对绑定设备可见**：设备行一删，会话在客户端再也拿不到，而只要会话行还在，同一对用户再次发起时就会撞上 `E2E_PAIR_EXISTS` —— 变成谁也看不见又阻断新会话的僵尸记录。因此 `AccountService.closeSecretChatsOfUser()` 在删设备**之前**枚举该用户所有 `devices`（只取 `id`），逐台调用 `E2eService.closeSecretChatsBoundTo(deviceId, 'device_removed')`：

- 命中条件是 `e2e_mode = 1 AND e2e_state IN (pending, active)` 且 `e2e_device_a` 或 `e2e_device_b` 等于该设备 id；
- 每个命中会话走 `closeSecretChat(..., 'device_removed')` → `hardDelete`：删 OSS 附件 → 回执 → 墓碑 → 消息行 → 会话级焚毁设置 → 成员 → 会话行，并先结束其上进行中的通话；随后对两台绑定设备推 `e2e:closed`（pending 会话推 `e2e:request_gone`）；
- **逐台 `try/catch`，单台失败只 `logger.warn`**，不会回滚账号操作，其余设备继续处理 —— 也就是说这是尽力而为的清理，失败会留下僵尸会话，排障时要搜 `close secret chats failed device=` 日志；
- **不写审计**：`E2eService` 完全不引 `AuditService`，回收会话在 `audit_logs` 里没有独立记录，只能从账号侧那条 `disable_account` / `delete_account` 反推它发生过。

> 因为 `hardDelete` 是物理删除，**停用一个账号或注销它会永久销毁其设备绑定的私密会话（含消息与附件），对端也一并失去历史**。这是不可恢复操作，执行前必须确认。

`toggleAccountStatus('active')`（启用）不回收会话也不删设备（测试里显式锁住了这一点）：被停用期间这些会话已经随设备行删除而销毁，重新启用只恢复账号状态，设备与 token 都要重新登录获取。

关于级联解散有两点容易被忽略：

1. **它不是「改成管理员版解散」**。`dissolveGroupsOnAccountDelete` 走的是与**群主自行解散**相同的「解散即焚」链路（把消息 `destroy_at` 置为解散时刻，交给 `BurnScheduler` 物理清除），而不是管理员强制解散那种「保留消息供审计」的软解散。所以运维「删掉一个群主账号」会**焚毁其所有群的聊天记录**，删除前必须确认。
2. **普通成员身份不受影响**：只解散 `owner_id = 目标用户` 的群；他作为普通成员所在的群保留，仅仅是成员列表按规则过滤掉该账号。

`GET /accounts/departments` 必须声明在 `GET /accounts/:id` 之前，否则会被 `:id` 抢占 —— controller 里为此留了注释，任何重排路由的改动都要保持这个顺序。

## 按意图二：检索消息、追溯焚毁

V6.0 把「消息 / 焚毁记录 / 已读统计 / 在线监控 / 保留策略」单独拆进 `AdminModule`，理由是这些接口全部 `@Roles('admin')` 且以只读聚合查询为主，独立成模块便于整体审计「管理端暴露面」，也避免管理端字段污染业务模块。整个模块只有三个 controller（`AdminMessageController`、`AdminPresenceController`、`AdminSettingsController`，三个都写在**类**上的 `@Roles('admin')`）和一个 service（`admin-message.service.ts`）。

`AdminModule` 只 `imports` 两个模块：`AuditModule`（写操作落审计）与 `E2eModule`（强制下线前回收设备绑定的加密会话）。`AdminMessageService` 的构造依赖是 `DataSource / EventsGateway / AuditService / E2eService` —— **没有 `AuthCacheService`**。而 `AuthCacheModule` 是 `@Global()` 且在 `AppModule` 里注册，在别的服务（如 `AccountService`）里直接注入即可，不需要额外 imports；所以强制下线后没有失效鉴权缓存是这条路径上的实现缺口，而不是模块边界限制。

### 内容最小暴露

管理端**不是**内容后门。`toMessageView()` 对每条消息只做一件事：决定能不能出内容。

- 已焚毁 → `content_snippet = '[已焚毁]'`，`file_name` 置 null；
- 已撤回 → `'[已撤回]'`；
- 加密消息 → `'[加密消息]'`；
- 其余 → 明文**截断到 80 字符**（`SNIPPET` 常量）。

`has_attachment` 只表示「有附件」，不回传 URL。`keyword` 检索是 `content LIKE '%kw%'`，因此**只能命中未焚毁的明文**；加密消息的内容永不进入管理端。这条约束的副作用很关键：想在焚毁之后反查某条消息，只能靠 `message_tombstones` 里的元数据（`id` / `conversation_id` / `sender_id` / `type` / 时间 / 原因），墓碑表刻意不含任何内容列。

### 检索与详情

`GET /admin/messages` 支持 `conversation_id`、`sender_id`、`type`、`burn_only`、`is_destroyed`、`keyword`、`start_time`/`end_time`，分页 `page`/`pageSize`（1~100）。`burn_only=true` 等价于 `burn_ttl_seconds IS NOT NULL`，`is_destroyed` 与它正交，可以组合成「只看已焚毁的焚毁消息」。

`GET /admin/messages/:id` 返回三块：

- `message`：同上的 `toMessageView`；
- `receipts`：该消息每条回执的 `is_read` / `read_at` / `revealed_at` / `burn_at`，并标注 `is_sender`；
- `acked_count`（已确认可以真删的人数）与 `tombstone`（若已真删，墓碑行）。

### 手动焚毁：只做阶段①

`POST /admin/messages/:id/destroy` 是管理端唯一的**写**操作，它刻意做得很小：

```ts
if (msg.is_destroyed) return { success: true, already: true, ... };   // 幂等
await repo.update(id, { is_destroyed: true, destroyed_at: now, destroy_reason: 'manual' });
// 推 WS message:destroyed 给会话全体成员
// 审计 admin_manual_destroy_message
```

它**绝不删除行、绝不删附件**。整个系统只有一条物理删除路径：`DestroyService.purge()`（写墓碑 → 删确认/回执 → 断 `reply_to` 引用 → 删消息行 → 事务外删附件）。手动焚毁产生的 `manual` 消息随后与自然焚毁的消息走完全相同的确认/超期流程，由 `purgeConfirmedOrExpired()` 推进。这条不变量是「可审计」的前提：如果管理端能直接物理删除，就会出现第二条无墓碑、无回执清理的删除路径。生命周期细节见 [焚毁销毁生命周期](../workflows/burn-destruction-lifecycle.md)。

另外要注意：这里的 `reason` 是 `'manual'`，而 DTO 允许筛选的枚举里还有 `owner_dissolve` / `admin_dissolve` —— 这两个值在当前源码中**没有任何写入方**（`BurnScheduler` 只写 `fallback_expired` / `all_read`，管理员解散群只写 `dissolved_at` 而不改写消息的 `destroy_reason`），所以按它们筛选会恒为空。

### 焚毁记录 = 两阶段合并视图

`GET /admin/destroy-records?stage=pending_purge|purged|all` 把两张表拼成一个列表：

| stage | 数据源 | 说明 |
|---|---|---|
| `pending_purge` | `messages WHERE is_destroyed = 1` | 已标记、行与附件还在；额外算 `acked_count`、`members_need`、`will_purge_at` |
| `purged` | `message_tombstones` | 已物理删除，只剩元数据；`acked_count`/`members_need`/`will_purge_at` 恒为 null |
| `all` | 两者合并 | 按 `destroyed_at` 倒序，分页 |

两种 stage 的行结构刻意对齐（`stage` / `message_id` / `conversation_id` / `conversation_name` / `conversation_type` / `sender_id` / `sender_name` / `type` / `created_at` / `destroyed_at` / `destroy_reason` / `alive_seconds` 加那三个 pending 专属列），因此前端可以用一套列表渲染两个阶段。`conversation_name`、`sender_name` 由 `LEFT JOIN` 取，会话已解散或发送者已软删除时为 null；`alive_seconds` 是 `destroyed_at - created_at` 的取整秒数，缺失或在未来则为 null。`reason` / `conversation_id` / `start_time` / `end_time` 四个筛选对两个来源分别生效（都按 `destroyed_at` 比较），注意 `reason` 枚举里的 `owner_dissolve` / `admin_dissolve` 在源码中没有任何写入方，按它们筛选恒为空。

`pending_purge` 是排障的核心视图：它回答「消息已经‘焚毁’了，为什么库里/磁盘上还有」。其中 `members_need` 的计算是 **`conversation.type === 'private' ? 1 : max(1, member_count - 1)`**（群聊排除发送方），`will_purge_at = destroyed_at + ACK_FALLBACK_DAYS`（days 为 0 时为 null，即永不自动真删）。

**分页是内存分页**：两个来源各 `LIMIT 500`，合并排序后再切片，`total` 是合并后的长度而非数据库总数。数据量变大时这会先截断再分页 —— 真实命中超过 500 条的旧记录看不见。这是已知的实现取舍（`ENGINEERING_ADMIN.md` §0 记录了「后续可改为 `UNION ALL` 数据库侧分页」）。

### 已读统计

- `GET /admin/read-stats/conversations/:id`：逐成员的 `read_count` / `unread_count` / `read_rate`、`last_read_message_id`，外加会话 `message_total`。**已焚毁消息被排除**（`m.is_destroyed = 0`），否则焚毁后已读率会失真。
- `GET /admin/read-stats/messages/:id`：在消息详情基础上只统计**非发送方**的 `total` / `read` / `revealed`，`readers` 仍返回全量回执（含发送方自己的）。

## 按意图三：观察在线、强制下线

数据源与用户端完全一致：`devices.is_online`。它由 WS 连接数与心跳共同维护，`PresenceScheduler` 每分钟兜底清扫（`socket_count <= 0` 且 `last_active_at` 超过 `ONLINE_TTL_SECONDS` 才置离线）。管理端只是这个事实的一个**更宽的读视图**：

- `GET /admin/presence/overview`：`online_users`（`COUNT(DISTINCT user_id)`）、`online_devices`、`total_devices`、按 `device_type` 分组、`online_ttl_seconds`，以及 `stale_online_devices` —— 后者统计「标着在线但 `socket_count <= 0` 且心跳已过期」的设备数，**正常情况下必须是 0**，非 0 说明清扫任务没跑（或 `ONLINE_TTL_SECONDS` 与心跳周期不匹配）。
- `GET /admin/presence/devices`：分页的设备明细，暴露 `device_fingerprint`（`devices.device_id`）、`socket_count`、`online_at` / `offline_at` / `last_active_at`、所属人姓名与手机号。这正是用户端 `GET /presence/*` **刻意不暴露**的字段集合。
- `POST /admin/devices/:deviceId/offline`：**删除整行设备记录**，而不是置 `is_online = false`。`JwtAuthGuard` 在缓存 miss 时会校验 `devices.id + user_id` 是否存在，删行后该设备的下一次 DB 校验必然 401。
  **但「立即」有上限：`forceOfflineDevice` 删行后并没有调用 `authCache.invalidate()`**（`AuthCacheService` 的注释与停用/软删除路径都这么要求，见上文模块依赖说明）。缓存命中时守卫直接使用缓存的 `device` 对象、不再查库，因此一台刚被踢的设备最长还能用旧 token 继续请求 `AUTH_CACHE_TTL_MS`（默认 30s），直到条目过期。要压到 0 延迟就必须在删行后补 `invalidate(userId, deviceId)`；在此之前，排障时看到「已踢下线但仍有一个请求成功」属于预期窗口，而不是审计或鉴权失效。另外注意 `admin-presence.controller.ts` 里这个接口的注释写着「删设备记录 + 失效鉴权缓存 + WS 通知 + 审计」，其中「失效鉴权缓存」与实现不符，别据此排障。

`forceOfflineDevice` 的完整副作用顺序（也是运维评估影响范围的清单）：

```mermaid
sequenceDiagram
    participant A as 管理员
    participant S as AdminMessageService
    participant E as E2eService
    participant D as devices 表
    participant C as AuthCache(未触碰)
    participant W as WS
    participant L as audit_logs
    A->>S: POST /admin/devices/:deviceId/offline
    S->>S: findOne(devices.id) → 不存在则 404
    S->>E: closeSecretChatsBoundTo(deviceId,'device_removed')
    E->>E: 逐会话 hardDelete（附件/回执/墓碑/消息/成员/会话行）\n+ emit e2e:closed / e2e:request_gone
    Note over E: 失败只 logger.warn，\n不影响后续删设备
    S->>D: delete({ id: deviceId })
    S->>W: emitToUsers(device:removed, [user_id], {device_id: 设备表主键})
    S->>L: audit admin_force_offline_device (target=device)
    S-->>A: { success, device_id, user_id }
    Note over C: 没有任何 invalidate →\n旧 token 最长还能再用 30s
```

需要特别注意的两点副作用：

1. **会永久销毁这台设备绑定的私密会话**（`e2e_mode = 1` 且 `e2e_state` 为 pending/active）：`hardDelete` 会删消息、回执、墓碑、成员、会话行与 OSS 附件，**对端也一并失去历史**，不可恢复且**不写审计**。只想让某台设备下线而不想动加密会话时，应先评估影响；这也意味着「强制下线」不等价于温和的会话失效。
2. **只删这一行设备**：该用户**其他**设备的行与鉴权缓存都保持原样（缓存 key 是 `userId:deviceId`，逐设备隔离），这符合预期；但该用户此后的离线推送判定会因为「已在线设备少了一台」而变化。设备生命周期见 [设备与在线状态](../concepts/devices-and-presence.md)，加密会话侧的绑定规则见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)。

> 注意 `:deviceId` 是**设备表主键**（`devices.id`，UUID），不是客户端上报的 `device_id` 指纹。列表接口里前者叫 `id`、后者叫 `device_fingerprint`，管理台取值时不要混；推送 `device:removed` 里的 `device_id` 也是设备表主键。

## 按意图四：广播公告与发布 App

### 公告（`/announcements`）

`POST /announcements` 收 `priority: normal|urgent` 与 `target_type: all|department`。

- `department` 目标时 `target_departments` 必填，否则 400；存库是 **JSON 字符串**，读的时候 `parseDepartments()` 解析，解析失败按空数组处理（该公告只有全员可见时才可见）。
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

用户端 `GET /app-versions/latest?platform=&current_code=` 是 `@Public()` + 限流 30 次/分的接口（App 启动时可能还没登录），`current_code >= 最新 version_code` 时返回 `null` 而不是"无更新"对象 —— 客户端据此不弹提示。发布接口本身限流 5 次/分。

## 按意图五：看指标与审日志

### 数据总览 `GET /stats/overview`

`StatsService.getOverview()` 一次 `Promise.all` 并发 11 条统计，再补两次原生 SQL：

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

`GET /admin/stats/burn-overview` 是焚毁专项：`today_destroyed`、`destroy_reason_today`（按原因分组）、`avg_alive_seconds_today`（`AVG(TIMESTAMPDIFF(SECOND, created_at, destroyed_at))`）、`active_burn_messages`（`burn_ttl_seconds IS NOT NULL AND is_destroyed = 0`）、`pending_purge`、`purged_total`（墓碑行数）。把它与待真删队列对读，就能判断「今日焚毁数 = 焚毁记录今日条数」这条验收标准是否成立。

### 审计日志 `GET /audit-logs`

`AuditService.log()` 和 `listLogs()` 是同一个服务的两面，**写路径有一条明确的非阻断契约**：

```ts
async log(params): Promise<void> {
  try { await repo.save({...}); }
  catch (err) { this.logger.error('Failed to create audit log', err as Error); }
}
```

即：**审计写入失败绝不阻断业务操作**，只留下一条 error 级日志。这条契约让审计表可以安全地在事务外写入（事实也确实如此：`softDeleteAccount`、`manualDestroy`、`forceOfflineDevice` 等都是先完成主操作再 `await this.audit.log(...)`）。代价是审计**不是**严格一致性日志 —— 审计表不可用期间会静默丢记录，事后无法从业务数据反推。需要合规级保证时要额外接外部日志管道，而不是指望这张表。

查询侧的 `listLogs` 支持 `user_id` / `action` / `target_type` / `start_time` / `end_time` / `keyword`（匹配 `detail`）分页，`start_time`/`end_time` 格式非法直接 400；操作人姓名与手机号用一次 `IN` 查询批量补齐（避免 N+1），补不到的显示 null（操作人可能已软删除）。

仓库里出现过的主要审计 action：

| 域名 | action |
|---|---|
| 账号 | `create_account`、`batch_import_accounts`、`reset_password`、`enable_account`、`disable_account`、`delete_account`、`dissolve_group_on_account_delete`（每群一条） |
| 消息 / 设备 | `admin_manual_destroy_message`、`admin_force_offline_device` |
| 群组 | `dissolve_group`、`dissolve_group_by_owner`、`transfer_ownership` |
| 内容运营 | `publish_announcement`、`delete_announcement`、`reply_feedback`、`submit_feedback`、`publish_app_version`、`update_app_version`、`delete_app_version` |
| 自身 | `change_password` |

> **审计 action 名称以源码为准，不要照抄设计文档**：`ENGINEERING_ADMIN.md` §6 写的是 `admin_destroy_message` / `force_offline_device`，实际落库的是 `admin_manual_destroy_message` / `admin_force_offline_device`。按设计文档里的字符串做 `action` 筛选会查不到任何记录。

还有一类**没有审计**的破坏性副作用：删设备/停用/注销前触发的加密会话回收（`E2eService.closeSecretChatsBoundTo` → `closeSecretChat` + `hardDelete`）不引 `AuditService`，`audit_logs` 里没有任何记录；能查到的只有触发它的那条账号/设备审计。`reset-admin-password.js` 直接连库改密码同样零审计。做合规追溯时这两处必须靠外部日志补。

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

[`docs/ENGINEERING_ADMIN.md`](../../docs/ENGINEERING_ADMIN.md) 是设计与验收记录，实现落地时有下表差异，运维与后续开发者以此为准：

| 设计文档 | 实现 |
|---|---|
| `PUT /admin/settings/retention` (§3.5) | **未实现**，只有 GET，理由见上节 |
| 手动焚毁 `reason = 'admin_manual'` (§3.1) | 实际写 `'manual'`，WS 事件的 `reason` 也是 `'manual'` |
| 审计 `admin_destroy_message` / `force_offline_device` (§6) | 实际 `admin_manual_destroy_message` / `admin_force_offline_device` |
| `GET /admin/messages/:id` 返回 `receipts: {total, read, revealed, burned}` + `destroy_record` (§3.1) | 实际返回 `receipts[]` 数组 + `acked_count` + `tombstone`；聚合计数在 `read-stats/messages/:id` |
| `conversation_name` 等"列表批量补名" | 通过 `LEFT JOIN` 在查询里取，非空字符串兜底为 null |
| 焚毁原因含 `admin_dissolve` | 该值无任何写入路径 |
| 强制下线 | 删 `devices` 行（而非置 `is_online=false`），靠 JWT 设备存在性校验生效；删行前会先回收该设备绑定的加密会话（设计文档未提这一副作用）；该路径未调用 `authCache.invalidate()`，实际最长有 `AUTH_CACHE_TTL_MS`（默认 30s）的延迟 |
| 删设备的三条管理路径（强制下线 / 停用账号 / 注销账号） | 都会先 `closeSecretChatsBoundTo(..., 'device_removed')` 再删设备行，逐台尽力而为、失败仅告警 |

## 运维检查清单

1. **首次部署**：先确认 `INITIAL_ADMIN_PHONE` 没有对应普通账号（否则会被"提升"而非新建），日志里抓到初始密码后**立即登录改密** —— 改密前所有业务接口都是 403。
2. **不要删最后一个管理员**：软删除接口本来就拒绝 admin；直接改库降级会让 Seed 在下次启动时重建一个默认手机号 `13800000000` 的新管理员。
3. **`stale_online_devices > 0`** 说明在线清扫失效，先查 `PresenceScheduler` 日志里是否有 `Presence sweep failed`，再核对 `ONLINE_TTL_SECONDS` 与客户端心跳周期（默认 45~60s，TTL 150s 留 2~3 个周期）。
4. **`pending_purge` 持续上涨**：说明客户端长期不打开会话且 `ACK_FALLBACK_DAYS` 被设成了 0（永不真删），磁盘会随附件无限增长。
5. **删/停用账号前确认级联影响**：软删除会解散其为群主的全部群，且按"解散即焚"焚毁这些群的消息，不是保留审计的软解散；同时停用与软删除都会**物理销毁该用户各设备绑定的私密会话（含消息与 OSS 附件，对端也一并失去）**，不可恢复且不留审计。
6. **抽查僵尸私密会话**：回收是逐台 `try/catch`、失败只告警的尽力而为路径。若日志里出现 `close secret chats failed device=`，说明该设备上仍有残留会话行，会在同一对用户下次发起加密会话时撞上 `E2E_PAIR_EXISTS` —— 需要按 `e2e_device_a/b = 该设备 id` 手工清理。
7. **审计查不到记录**：先核对 action 名称（见上表），再确认那段时间没有 `Failed to create audit log` —— 审计失败不阻断业务，所以业务成功不代表审计存在。加密会话回收与 `reset-admin-password.js` 本来就零审计，别在这两处找记录。
8. **发版被拒绝**：检查 `version_code` 是否大于该平台历史最大值（含撤回记录）、扩展名是否 `.apk`、体积是否 ≤ 50MB。
9. **踢下线不是 0 延迟**：`POST /admin/devices/:deviceId/offline` 删行后没有失效鉴权缓存，旧 token 最多还能用 30s（`AUTH_CACHE_TTL_MS`）。应急处置时若必须立刻断开，可临时把 `AUTH_CACHE_TTL_MS` 设为 0 重启，或直接按 `userId` 清缓存；同时核对返回的 `device_id` 是设备表主键。**另外先想清楚：这个操作会连带把该设备的私密会话硬删掉。**
10. **被锁在后台外面**：`reset-admin-password.js` 只改库、不写审计、不失效缓存，还把 `force_change_pwd` 置为 0（绕过强制改密门）。跑完要重启进程让判定立刻生效，然后立刻用正常流程改密并删除脚本。

## 聚焦测试

- `test/common/roles.guard.spec.ts`：`@Roles` 缺失/空数组放行、单角色匹配、多角色其一即放行、未登录抛 `ForbiddenException` —— 这是管理端权限的唯一自动化保障点。
- `test/modules/app-version/app-version.service.spec.ts`：`latest` 比对（已最新返回 null）、发版校验（扩展名、`version_code` 递增、失败清理临时文件）、WS 广播时机（发布 / 恢复发布 / 强更翻转会广播，纯改 `notes` 不广播）、删除留痕且保留磁盘文件。
- `test/common/auth-cache-invalidation.spec.ts`：`toggleAccountStatus('disabled'/'active')`、`resetPassword`、`AuthService.changePassword`、`AuthService.removeDevice` 之后 `invalidate` 一定被调用（对应"立即生效"语义）；注意**软删除路径与强制下线路径都没有被该用例覆盖**。
- `test/modules/secret-chat/device-cleanup.spec.ts`：锁定三条删设备的管理路径（强制下线、停用账号、注销账号）必须先 `closeSecretChatsBoundTo(deviceId, 'device_removed')` 再 `delete` 设备行（用 `invocationCallOrder` 断言顺序），停用要按该用户每台设备各调一次，启用账号则不回收、不删设备。
- 手动焚毁、焚毁记录合并视图、`presence/overview` 目前**没有单元测试**，只有 `ENGINEERING_ADMIN.md` §0 记录的一次 13 项手工联调结果（含"普通用户访问 5 个管理端接口全部 403"）。改动这块时应至少补上 `manualDestroy` 的幂等分支与 `pending_purge` 的 `members_need` 计算。

相关页面：[会话、群组与频道](../architecture/conversations-groups-channels.md) · [配置](configuration.md) · [认证与设备会话](../workflows/auth-and-device-sessions.md) · [焚毁销毁生命周期](../workflows/burn-destruction-lifecycle.md) · [焚毁语义](../concepts/burn-semantics.md) · [设备与在线状态](../concepts/devices-and-presence.md) · [私密会话与设备绑定](../concepts/secret-chat-device-binding.md) · [私密会话端到端流程](../workflows/secret-chat-e2e.md)
