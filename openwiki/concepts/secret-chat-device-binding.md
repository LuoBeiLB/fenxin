---
type: concept
title: 私密会话（Secret Chat）— 设备配对、可见性与关闭即物理删除
description: 私密会话把一条 chat 绑定到「发起设备 ↔ 接受设备」这一对 devices.id 上：e2e_mode=1 + e2e_state（1 pending / 2 active）决定谁看得见，终止动作一律是物理删除行而非改状态，因此系统里根本不存在 closed/rejected/expired 这类墓碑状态。
tags: [secret-chat, e2e, device-binding, conversation-visibility, physical-delete, state-machine, device-keys, across-device]
verified:
  - by: openwiki/0.9.0
    at: 2026-11-10T06:51:51.918Z
sources:
  - id: openwiki-source-ed9b407405655e68c13269bd
    resource: repo://src/database/migrations/1768200000000-AddSecretChatFields.ts
  - id: openwiki-source-9f991ebb83807504634c9aa6
    resource: repo://src/entities/conversation.entity.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-a7de1fad895495e358b88462
    resource: repo://src/modules/conversation/conversation.service.ts
  - id: openwiki-source-13db5825060476e47f46223e
    resource: repo://src/modules/e2e/e2e.constants.ts
  - id: openwiki-source-ea10549cefe90ee13bd7f4bc
    resource: repo://src/modules/e2e/e2e.controller.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-b22936119c2d1b66a59a14b9
    resource: repo://src/modules/keys/keys.service.ts
  - id: openwiki-source-7cd0ae86db11d0b3c3dd8376
    resource: repo://src/modules/message/destroy.service.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-a3cd4796809f2b6b54a28510
    resource: repo://test/modules/secret-chat/conversation-list.spec.ts
  - id: openwiki-source-9650c0c37ad5cdcf1438bc12
    resource: repo://test/modules/secret-chat/e2e.service.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-11-10T06:51:51.918Z" }
---

# 私密会话（Secret Chat）— 设备配对、可见性与关闭即物理删除

私密会话（Secret Chat）不是「加密的私聊」，而是**绑定到两台具体设备**的会话：一条私密会话 = 发起设备 `A1` ↔ 接受设备 `B2`，两端各自的其余设备连会话行都查不到。这个约束由 `conversations` 上的四个字段表达（`e2e_mode` / `e2e_state` / `e2e_device_a` / `e2e_device_b`），而不是由单独的实体表表达——私密会话就是 `conversations` 里的一行，只是带了封印。

本页讲清四件事：状态机为什么只有两个状态、可见性在哪几个出口被强制、关闭为什么必须是「物理删除」、以及为了解开「换设备后旧会话关不掉」这个死锁，系统在 V6.2.1 上放宽了哪些权限。

## 只有两个状态的模型

状态定义集中在 [e2e.constants.ts](../../src/modules/e2e/e2e.constants.ts)（`E2E_STATE`），实体定义在 [conversation.entity.ts](../../src/entities/conversation.entity.ts)：

| 值 | 含义 | 谁可见 | 是否占用唯一约束 |
|---|---|---|---|
| `0`（NONE） | 普通会话 | 全部成员的所有设备 | — |
| `1`（PENDING） | 待接受，7 天有效期 | **双方所有设备**（当作一条「请求」） | ✅ |
| `2`（ACTIVE） | 已激活，两台设备已配对 | **仅 `e2e_device_a` / `e2e_device_b`** | ✅ |

`user_a` / `user_b` 固定按 `user_id` 字典序存放，配合数据库生成列 `e2e_pair_key`（`LEAST:GREATEST`）上的唯一索引 `uk_e2e_pair`，实现「同一对用户同一时间只允许一条 pending/active」。因为唯一性挂在**行**上而不是状态上，行被删除后约束自动释放——「关闭后可立即重新发起」不是一条业务规则，而是索引语义的副产品。

```mermaid
stateDiagram-v2
    [*] --> PENDING: A 设备发起 e2e-request
    PENDING --> ACTIVE: B 设备 e2e-accept，绑定当前设备为 e2e_device_b
    PENDING --> [*]: 拒绝（删除行）/ 发起方撤回（删除行）/ 7 天过期（定时任务删除行）
    ACTIVE --> [*]: 任一方关闭 / 绑定设备移除 / 僵尸清理 / 管理员强制（全部删除行）
```

注意图中**没有** `closed`、`rejected`、`expired` 这些终态节点：所有终止动作都汇入「无（库里没有这一行）」。这是一条刻意坚持的设计约束，理由见下文「关闭即物理删除」。

## 可见性：四个必须一致的出口

「谁能看见这条会话」不是靠一个中间件拦住的，而是分散在四个必须保持同步的判定点。它们共用同一套规则，任何一处漏改都会泄露「某人和某人有过私密会话」这一元数据。

| 出口 | 位置 | 行为 |
|---|---|---|
| 会话列表 | [conversation.service.ts](../../src/modules/conversation/conversation.service.ts) `listMyConversations` | SQL 层三段 `OR`：普通会话放行 / pending 双方可见 / active 仅绑定设备可见 |
| 单个会话 | 同上 `getConversation` | active 且当前 `deviceId` 不是绑定设备 → 403 |
| 消息读写 | [message.service.ts](../../src/modules/message/message.service.ts) `assertDeviceAccess` / `sendMessage` | pending → `E2E_STATE_INVALID`；非绑定设备 → `E2E_NOT_BOUND_DEVICE`；**`deviceId` 缺失时 fail-closed** |
| 发送链路之外的旁路 | 同上 `emitConversationEvent`、全局搜索、推送、[destroy.service.ts](../../src/modules/message/destroy.service.ts) `assertDeviceVisible` | 见下 |

几个容易忽略但有实质影响的点：

- **fail-closed 的 `deviceId` 入参**。所有判定都是 `!!deviceId && (…)`，忘传参数不是「放行」而是拒绝。`deviceId` 本身只从 JWT 取（`AuthPayload.deviceId`），控制器层的 `@CurrentUser()` 负责注入，请求体永远不能指定绑定设备。
- **广播走 device room 而不是 user room**。`emitConversationEvent` 先查 `e2e_mode`，私密会话用 `emitToDevices([e2e_device_a, e2e_device_b], …)`，普通会话才回落 `emitToUsers`。如果沿用 user room，该用户的其它设备会收到 `message:new`，等于告诉未绑定设备「存在一条加密消息」。事件定义见 [events.types.ts](../../src/modules/events/events.types.ts)，投递通道细节见 [实时事件](../architecture/realtime-events.md)。
- **离线推送被跳过**。`sendMessage` 里 `conv.e2e_mode !== 1` 才调用 `push.notifyNewMessage`——当前推送按 alias=userId 分发，会把通知发到该用户所有设备。
- **全局搜索排除私密会话**。密文不可搜，而且命中本身就会泄露存在性。
- **发送强制加密**。私密会话里没有完整加密三件套（`sender_ephemeral_pubkey` / `cipher_nonce` / `cipher_text`）直接 400 `E2E_ENCRYPTION_REQUIRED`；`content` 落库时被强制占位为 `[加密消息]`，服务端不接触明文。

## 关闭 = 物理删除（这是隐私属性，不是性能优化）

`hardDelete` 在 [e2e.service.ts](../../src/modules/e2e/e2e.service.ts) 里按固定顺序清空七类对象：

```mermaid
flowchart TD
    A["读取 messages 取出 file_url / file_original_url"] --> B["逐条 OSS deleteByUrl"]
    B --> C["事务开始"]
    C --> D["删 message_receipts"]
    D --> E["删 message_tombstones"]
    E --> F["删 messages"]
    F --> G["删会话级 burn_settings"]
    G --> H["删 conversation_members"]
    H --> I["删 conversations 行"]
    I --> J["事务提交"]
    J --> K["emitToDevices 通知绑定设备"]
```

顺序是硬约束，不是风格问题：

- **附件必须在删行之前删**，因为 OSS 对象地址只存在于消息行上，行一删就永远拿不到 URL，对象变成无法回收的垃圾。附件删除在事务外进行（`OssService.deleteByUrl` 内部已 try-catch）。
- **回执要用消息 id 列表删**，且必须在删消息之前，否则子查询无结果。
- **通知必须在事务提交后发**，否则回滚时已经把「会话已结束」推给了对方。
- **不写 `audit_logs`、不写 `destroy_reason`、不打带会话/用户 id 的日志**。审计表同样能反推出「某天有人开过私密会话」，本方案刻意放弃这份可观测性。

由此推出一条对使用者很重要的语义：**关闭是幂等的，而且第二次调用连事务都不会开**。`closeSecretChat` 先 `loadConversation`，拿不到行就直接返回 `deleted: true, deleted_messages: 0`。双方同时关闭时一方成功、一方幂等成功，都不报错。

同时也必须如实说明边界：业务表可以做到零残留，但 MySQL binlog、数据库备份、InnoDB 物理块、Nginx 访问日志、客户端本地缓存都不在服务端控制之内。这类「物理世界残留」只能靠运维策略（缩短 binlog 保留期、备份加密、日志脱敏）处理，文档里明确禁止承诺「绝对无痕」。

## 跨设备治理：解开死锁的三条出口

私密会话按设备可见，天然带来一个死锁：用户换了新设备后，旧设备上的会话**新设备看不见**、**重新发起被唯一约束 409 挡住**、而旧设备可能已经丢失或重装，永远给不出「关闭」这个动作。V6.2.1 的解法是给出三条服务端兜底的出口，并把关闭权限从「只有绑定设备」放宽到「参与者即可」：

| 出口 | 入口 | trigger | 实现 |
|---|---|---|---|
| 退出登录 | `POST /auth/logout` | `logout` | [auth.service.ts](../../src/modules/auth/auth.service.ts) 先 `closeSecretChatsBoundTo(deviceId)` 再 `removeDevice`，返回 `closed_secret_chats` 计数 |
| 新设备批量结束 | `POST /conversations/e2e-close-all` | `logout` / `device_change` / `user` | `closeAll()`，支持 `only_other_devices` 只清旧设备 |
| 僵尸清理 | `@Cron('0 * * * *')` `closeGoneDeviceChats()` | `device_gone` | 绑定设备行已不存在，或最后活跃时间超过 `E2E_DEVICE_GONE_DAYS`（默认 7 天） |

放宽权限的论证写在代码注释里：**关闭 ≠ 读取**。关闭只做物理删除 + 通知对方，不泄露任何密文；而旧设备可能已经丢失，不给用户出口才是真正的死锁。于是 `closeSecretChat` 的权限矩阵是：

| trigger | 允许的操作者 |
|---|---|
| `user` / `logout` / `device_change` | 会话参与者（`user_a` 或 `user_b`）的**任意设备** |
| `device_removed` / `device_gone` | 参与者**或**绑定设备（服务端按设备维度清理） |
| `admin` | 不限（管理员强制 / pending 过期清理） |

非参与者调用仍然是 403 `E2E_NOT_BOUND_DEVICE`。

配套的「让用户看得见自己的旧会话」能力由 `GET /conversations/e2e-mine` 提供（`listMine`）：它**不按当前设备过滤**，而是列出该用户名下全部 `e2e_mode=1 AND e2e_state IN (1,2)` 的会话，并按 `bound_device=all|this|other` 二次筛选。每条返回 `bound_device_name` / `bound_device_online` / `bound_device_last_seen_at` / `is_bound_device`，以及服务端时间戳 `as_of`（前端算「几天前」必须用它，不能信本机时钟）。同一份数据被复用在三处：登录响应里的 `e2e_on_other_devices`（查询失败返回 `[]`，绝不阻塞登录）、锁面板、以及退出登录前的二次确认。

409 撞车也带上了同样的信息：`requestSecretChat` 在 `E2E_PAIR_EXISTS` 响应体里给出 `conversation_id` / `e2e_state` / `bound_device_name` / `bound_device_online` / `bound_device_last_seen_at`，让前端能提示「你已在【电脑A】有一条与该用户的加密聊天」。

```mermaid
sequenceDiagram
    participant Client as 新设备
    participant Auth as AuthService
    participant E2E as E2eService
    participant Peers as 对方绑定设备
    Client->>Auth: POST /auth/login
    Auth->>E2E: listMine(boundDevice=other)
    E2E-->>Auth: 绑在其它设备的会话列表
    Auth-->>Client: 登录响应 + e2e_on_other_devices
    Client->>E2E: POST /conversations/e2e-close-all only_other_devices=true
    E2E->>E2E: closeAll 逐条 hardDelete（单条失败不阻塞）
    E2E->>Peers: e2e:closed trigger=device_change
    E2E-->>Client: closed / conversation_ids / deleted_messages
```

## 设备公钥：设备维度的加密身份

私密会话之所以能用「设备」做配对锚点，前提是密钥也按设备存。旧的 `user_keys`（一用户一行、后登录覆盖）已整张表删除，改为 `device_keys` 表，唯一键 `(user_id, device_id)`。相关实现集中在 [keys.service.ts](../../src/modules/keys/keys.service.ts)，细节见 [设备级密钥服务](../clients/keys-service.md)。

对本页而言只需记住三条与绑定关系强耦合的规则：

1. **取对方公钥的路径参数是 `conversationId`，不是对方的 `userId`/`deviceId`**。服务端按会话的绑定关系反查对方设备 (`getPeerDeviceKey`)，调用方必须本身就是绑定设备之一，否则 403。这样客户端不需要知道对方设备 ID，URL 里也不会暴露。pending 会话没有对方设备，直接 404。
2. **公钥编码在服务端归一化**。`normalizePubkey` 去掉尾部 `=`，按 43 位无填充存储；否则同一把钥匙的 padding 差异会被前端 TOFU 逻辑误判为「密钥轮换」，弹出「对方安全密钥已变更」告警。
3. **设备下线即密钥失效**。`AuthService.removeDevice` 在 `try/catch` 里依次调用 `closeSecretChatsBoundTo(deviceId, 'device_removed')` 与 `deleteDeviceKeyByDeviceId(deviceId)`，清理失败不阻塞设备下线主流程。这条链路的意义是：删除设备行同时终止了它的私密会话与加密身份，即使客户端还留着本地私钥也无法再解密新消息。设备吊销本身的语义见 [设备与在线状态](devices-and-presence.md)。

## 状态迁移的错误契约

私密会话的接口把「状态不允许」与「对象已经不存在」严格分开，因为前端要靠这个区分决定是弹错误还是静默把条目从列表移除：

| 场景 | 响应 |
|---|---|
| `accept` / `reject` 传入不存在的 id | **404 `E2E_SESSION_GONE`**（不是 500，也不是幂等成功） |
| `close` 传入不存在的 id | **200 幂等成功**（`deleted: true`, `deleted_messages: 0`） |
| 状态不是 pending 时调 accept/reject | 409 `E2E_STATE_INVALID` |
| pending 已超 7 天，此时 accept | 先删行，再抛 410 `E2E_EXPIRED` |
| 发起方调 reject | 400（应改用 `e2e-close` 撤回） |
| 已有 pending/active 时再发起 | 409 `E2E_PAIR_EXISTS`（带绑定设备信息） |
| 并发引起的唯一键冲突（errno 1062） | 409 `E2E_PAIR_EXISTS` |

两个内部方法的差异是刻意保留的：`requireConversation`（抛 404）给 accept/reject 用，`loadConversation`（返回 `null`）给 close 用。历史上 accept 传错 id 曾返回 500，就是因为把可空读取直接用在了非幂等路径上。

## 定时任务与配置

| 任务 | 调度 | 作用 |
|---|---|---|
| `expirePendingRequests` | `@Cron('*/10 * * * *')` | pending 超过 `PENDING_TTL_DAYS`（7 天）→ 以 `admin` trigger 删行 |
| `closeGoneDeviceChats` | `@Cron('0 * * * *')` | 绑定设备消失或超过 `E2E_DEVICE_GONE_DAYS` 未活跃 → 以 `device_gone` 删行 |

两个任务都 `limit(200)` 控制单轮批量，避免长事务；单条失败只 `logger.warn`，不影响其余。`closeGoneDeviceChats` 的 SQL 预筛条件是 `created_at < now - days`（保守地先排除新建会话），再在内存里按 `last_active_at ?? online_at ?? created_at` 逐台判定——因此一个刚创建、但绑定设备记录已被删除的会话要等到超过天数阈值才会被这一步捞出，期间的兜底是设备下线联动与用户主动关闭。

配置项：

| 环境变量 | 默认 | 说明 |
|---|---|---|
| `E2E_DEVICE_GONE_DAYS` | `7` | 绑定设备多久未活跃后自动结束会话；非法值回落到 7 |
| `PENDING_TTL_DAYS`（常量，非 env） | `7` | pending 有效期，见 `e2e.constants.ts` |
| `ONLINE_TTL_SECONDS` | `150` | 在线判定 TTL，与 `PresenceScheduler` 共用 |

`E2E_STATE` / `PENDING_TTL_DAYS` / `pendingExpiresAt()` 被抽到编译期常量文件里，就是为了让 conversation / message / e2e 三个模块说同一句话，避免「服务端 7 天、列表里算出 3 天」这种不一致。

## 扩展与修改时必须守住的约束

- **新增任何「按用户列会话/取消息」的查询，都必须先过可见性判定**。规则只有一条但有两个出口（会话级 SQL 过滤、消息级 guard），任何绕过它的新查询都是元数据泄露。
- **不要为了「历史可查」而引入 `closed` / `rejected` / `expired` 状态**，也不要给 `conversations` 加 `e2e_closed_at` / `close_reason`。一旦有终态行，关闭就不再等于删行，唯一约束不会释放，「重新发起」和「零残留」两个承诺同时失效。
- **新增广播路径时必须走 `emitConversationEvent`**，不要直接 `emitToUsers`；同理，新增消息旁路（导出、搜索、管理端）要显式排除 `e2e_mode=1`。
- **新增终止触发方需要同时更新两处**：`SecretChatTrigger` 联合类型与 `closeSecretChat` 里的权限矩阵；`POST /conversations/e2e-close-all` 的 `reason` 另有 DTO 白名单（`user` / `logout` / `device_change`），服务端内部的 `device_removed` / `device_gone` / `admin` 不允许客户端显式传入。

## 相关测试

`test/modules/secret-chat/` 下三个 spec 覆盖了本页的大部分命题，且都用替身 repository 而非真实数据库：

- [e2e.service.spec.ts](../../test/modules/secret-chat/e2e.service.spec.ts) — 发起（自聊 400 / 无共同会话 403 / 404 而非 500 / 409 带绑定设备信息）、接受（410 且删行）、拒绝、关闭（幂等成功、非参与者 403、**非绑定设备也能关闭**、删除顺序含 OSS 先删、pending 撤回推 `request_gone` 而非 `closed`）、设备下线联动、批量结束的 `onlyOtherDevices`、僵尸清理（设备记录缺失 / 8 天未上线 / 最近活跃不动）。
- [logout.spec.ts](../../test/modules/secret-chat/logout.spec.ts) — 先结束会话再删设备、无会话时 `closed=0`、关闭抛错不阻塞退出、`deviceId` 为空时不做任何操作。
- [conversation-list.spec.ts](../../test/modules/secret-chat/conversation-list.spec.ts) — pending 返回 `e2e_expires_at`，active 返回 `null` 但带 `is_bound_device` / `peer_device_id`。

加密与解密流程本身（密钥交换、TOFU 比对、客户端加解密）不在本页范围内。
