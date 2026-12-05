---
type: concept
title: 私密会话与设备绑定 — 可见性、僵尸会话与「设备消失即回收」不变量
description: 一条私密会话就是 conversations 行上绑定的一对 devices.id：pending 对双方所有设备可见但不可用，active 只对两台绑定设备可见，因此设备行一旦消失，会话必然变成谁也看不见、却仍占着 uk_e2e_pair 的僵尸行；本页给出五个回收调用点与六种 trigger 的唯一矩阵、各自的顺序与失败语义，以及「关闭 = 物理删除」的删除顺序与残余痕迹。
tags: [secret-chat, e2e, device-binding, conversation-visibility, physical-delete, device-removal, zombie-session]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-05T16:47:42.423Z
sources:
  - id: openwiki-source-ed9b407405655e68c13269bd
    resource: repo://src/database/migrations/1768200000000-AddSecretChatFields.ts
  - id: openwiki-source-9f991ebb83807504634c9aa6
    resource: repo://src/entities/conversation.entity.ts
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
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
  - id: openwiki-source-edf6bb1282a7491be8dce4cc
    resource: repo://test/modules/secret-chat/device-cleanup.spec.ts
  - id: openwiki-source-9650c0c37ad5cdcf1438bc12
    resource: repo://test/modules/secret-chat/e2e.service.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-05T16:47:42.423Z" }
---

# 私密会话与设备绑定 — 可见性、僵尸会话与「设备消失即回收」不变量

私密会话（Secret Chat）不是「加密的私聊」，而是**绑定到两台具体设备**的会话：发起设备 `A1` ↔ 接受设备 `B2`。绑定关系不是独立实体，而是 `conversations` 行上的几列（字段定义见 [conversation.entity.ts](../../src/entities/conversation.entity.ts#L55-L85)，列由迁移 [1768200000000-AddSecretChatFields.ts](../../src/database/migrations/1768200000000-AddSecretChatFields.ts) 加入）。

这套「一对设备」的设计推出一条必须被守住的不变量：

> **设备行的存在是这条会话可见性的前提，因此任何让设备行消失的路径都必须同时回收它绑定的会话。**

设备一删、会话还在，就得到一个谁也看不见、却仍然占着 `uk_e2e_pair` 唯一键的**僵尸行**（见下文「僵尸会话」）。本页的核心就是把这条不变量写全：五个回收调用点、六种触发原因、各自的执行顺序与失败语义，以及「关闭 = 物理删除」的删除顺序。这是这些路径的**唯一汇总处**，其它页面引用本页而不复制矩阵。

范围之外的东西各有归属：接口时序、WS 事件与并发语义在 [私密会话生命周期](../workflows/secret-chat-e2e.md)；设备自身的身份与在线态在 [设备与在线状态](./devices-and-presence.md)；会话列表的其它字段与固定 SQL 条数在 [会话、群组与频道](../architecture/conversations-groups-channels.md)；账号停用/注销的整体顺序在 [请求管道](../architecture/request-pipeline.md)；私密会话在通话子系统里的设备准入在 [通话信令](../workflows/call-signaling.md)。

## 绑定的数据形状

| 列 | 含义 |
|---|---|
| `e2e_mode` | `1` = 设备配对私密会话；`0` = 普通会话（全部成员的所有设备可见） |
| `e2e_state` | `1` = pending（待接受，双方**所有**设备可见，当作一条「请求」）；`2` = active（只有两台绑定设备可见）；`0` = 非私密。**终止即删行，没有 closed / rejected / expired 值** |
| `e2e_device_a` | 发起设备 `devices.id`，建行时即写入 |
| `e2e_device_b` | 接受设备 `devices.id`，**pending 时为 `NULL`**，接受那一刻写入当前设备 |
| `user_a` / `user_b` | 两名参与者，固定按 `user_id` 字典序存放（供唯一约束使用） |
| `e2e_pair_key` | STORED 生成列 `LEAST(user_a,user_b):GREATEST(...)`，**仅当** `e2e_mode=1 AND e2e_state IN (1,2)` 时取值，否则 `NULL` |

```mermaid
stateDiagram-v2
    [*] --> PENDING: 发起设备调用 e2e-request
    PENDING --> ACTIVE: 被邀请方任一设备 e2e-accept 写入 e2e_device_b
    PENDING --> [*]: 拒绝 撤回 或 7 天过期 都是删行
    ACTIVE --> [*]: 关闭 绑定设备消失 僵尸扫描 或 管理员 都是删行
```

图注：状态只有 pending 与 active 两个，「结束」不是状态而是**行不存在**。

`e2e_pair_key` 上的唯一索引 `uk_e2e_pair` 是「同一对用户同一时间只允许一条进行中私密会话」的唯一实现方式：`NULL` 不参与唯一性，因此普通会话与已结束（已删除）的会话不受约束。因为唯一性挂在**行**上而不是状态上，物理删除行就等于释放约束——「关闭后可立即重新发起」是索引语义的副产品，不是额外业务规则。

业务侧只在两处与这条约束交互：`requestSecretChat` 先用 `findActiveOrPending` 做友好预检并抛 409 `E2E_PAIR_EXISTS`；并发穿透预检时 `acceptSecretChat` 的 `UPDATE` 撞上 errno 1062 也翻译成同一个 409。另有 `idx_e2e_state (e2e_mode, e2e_state)`（列表过滤用）与 `idx_e2e_devices (e2e_device_a, e2e_device_b)`（按设备反查用）。

## 可见性：pending 是「请求」，active 是「两台设备」

规则只有一条：`e2e_mode=1` 时，pending 对双方**所有**设备可见但不可使用，active 只对 `e2e_device_a` / `e2e_device_b` 可见。它不靠一个中间件统一拦截，而是分散在若干必须同步的判定点：

| 出口 | 位置 | pending | active |
|---|---|---|---|
| 会话列表 | [conversation.service.ts](../../src/modules/conversation/conversation.service.ts#L100-L110) `listMyConversations` | `:uid IN (user_a,user_b)` 放行 | `:deviceId IN (e2e_device_a,e2e_device_b)` 放行 |
| 单个会话 | 同上 `getConversation`（#L240-L262） | 参与者放行 | 非绑定设备 → 403 |
| 消息读写 | [message.service.ts](../../src/modules/message/message.service.ts#L119-L141) `assertDeviceAccess`、`sendMessage`（#L249-L264） | 403 `E2E_STATE_INVALID` | 非绑定设备 → 403 `E2E_NOT_BOUND_DEVICE` |
| 销毁确认 | [destroy.service.ts](../../src/modules/message/destroy.service.ts#L73-L84) `assertDeviceVisible` | 403（与「非绑定」合并判为一个错误） | 非绑定设备 → 403 |
| 实时广播 | `message.service.ts` `emitConversationEvent`（#L150-L172） | `emitToUsers`（全部设备） | `emitToDevices([a,b])` |
| 全局搜索 | `message.service.ts` `searchGlobal`（#L1284） | `NOT EXISTS (... e2e_mode = 1)` 排除 | 同左（密文不可搜，命中本身也泄露存在性） |
| 离线推送 | `message.service.ts` `sendMessage`（#L373-L380） | 整条跳过（推送按 alias=userId 会到达所有设备） | 整条跳过 |
| 设备公钥 | [keys.service.ts](../../src/modules/keys/keys.service.ts#L94-L132) `getPeerDeviceKey` | 404「尚未建立」 | 非绑定设备 → 403 |

几条容易踩的细节：

- **fail-closed 的 `deviceId` 入参**。所有判定都写成 `!!deviceId && (…)`，漏传参数不是放行而是拒绝；`deviceId` 只从 JWT 取（`AuthPayload.deviceId`），控制器用 `@CurrentUser()` 注入，请求体永远不能指定绑定设备。`listMyConversations` 里缺失时用 `deviceId ?? ''` 参与 SQL 比较，同样落到「看不见」。
- **pending 可见 ≠ pending 可用**。pending 阶段双方任意设备都能看到请求、能接受、能拒绝，但**不能读写消息**（`assertDeviceAccess` 先判 `e2e_state !== 2` → 403 `E2E_STATE_INVALID`），而 `e2e_device_b` 直到接受那一刻才写入——所以「谁接受谁绑定」。通话侧的准入顺序见 [通话信令](../workflows/call-signaling.md)。
- **列表返回的辅助字段是判定结果的一部分**：`is_bound_device`（当前设备是否绑定）、`peer_device_id`（对端绑定的那台）、以及 pending 才有的 `e2e_expires_at`（`pendingExpiresAt(created_at)`，即 `created_at + PENDING_TTL_DAYS`）。服务端把它们放在同一份响应里，正是为了避免客户端写出第二套规则。
- **推送必须整条跳过**：推送按 `alias = userId` 分发，一条推送会到达该用户**所有**设备，等于告诉未绑定设备「存在一条加密消息」，因此私密会话根本不在推送链路上（见 [离线推送 — 极光](../integrations/push-jpush.md)）。
- **常量集中在一处**。`E2E_STATE` / `PENDING_TTL_DAYS` / `pendingExpiresAt()` 定义在 [e2e.constants.ts](../../src/modules/e2e/e2e.constants.ts#L1-L24)，供 conversation / message / e2e 三个模块共用，避免「服务端 7 天、列表里算出 3 天」这种口径不一致。

### `e2e_other_device`：对可见性缺口的补偿

active 会话只在两台绑定设备上可见，所以在**当前设备**上，那条会话压根不在列表里——前端没有任何字段可以提示用户「你在旧手机上还有一条和这个人的加密聊天」。V7.2 因此把这份提示挂在**对端用户**维度上，而不是挂在会话行上。

`loadOtherDeviceSecretChats`（[conversation.service.ts](../../src/modules/conversation/conversation.service.ts#L191-L238)）一次批量查询解决：条件为 `e2e_mode=1 AND e2e_state=2`、我参与且对端在本页 `peerIds` 内，并**排除当前设备绑定的那条**（`e2e_device_a <> :deviceId AND e2e_device_b <> :deviceId`）；随后一次 `devices` 批量查询补设备名。查询次数与会话数无关（固定「会话 + 设备」两次）。返回 `OtherDeviceSecretChat`：

| 字段 | 含义 |
|---|---|
| `conversation_id` | 那条会话，可直接 `POST /conversations/{id}/e2e-close` |
| `device_id` / `device_name` / `device_type` | **我这一侧**的绑定设备（不是对端的设备） |
| `online` / `last_seen_at` | 该设备的在线态与最后活跃时间（`last_active_at ?? online_at`） |

三条边界必须守住：

1. **它是补偿，不是访问权**。拿到 `conversation_id` 也读不到任何消息，读写仍由 `assertDeviceAccess` / `getConversation` 的 403 决定。
2. **只暴露「我的另一台设备上还有一条进行中的加密会话」这个事实**，加上可关闭的 id 和我自己设备的名字/在线态；不暴露对端设备、不暴露内容、不透露会话里发生过什么。
3. 群会话没有对端 `user`，该字段恒为 `null`；没有其他设备会话时也是 `null`。

所以前端可以放心地在私聊行上渲染「该用户在你其他设备上有加密聊天」+ 一键结束：`user` trigger 允许参与者的任意设备关闭，这条自助路径在任何设备上都成立。

## 僵尸会话：这条不变量在防什么

把上面的可见性规则与唯一约束叠在一起，就能看到设备消失后的具体危害：

1. **会话对谁都不可见。** active 的判定是 `:deviceId IN (e2e_device_a, e2e_device_b)`。设备行删掉后，这两个 id 再也不会出现在任何 JWT 里，这条会话在双方所有设备的列表里都不出现。
2. **但它仍然占着这对用户。** 行还在，生成列 `e2e_pair_key` 仍取非空值，`uk_e2e_pair` 继续挡住同一对用户。
3. **再发起会得到误导性的 409。** `requestSecretChat` 的预检命中它 → 409 `E2E_PAIR_EXISTS`，响应体里的 `bound_device_id` / `bound_device_name` / `bound_device_online` 指向一台已经不存在的设备（查不到设备行 → 名称与在线态为 `null`），前端只能提示「你已在【空】有一条加密聊天」。而这条会话既不在会话列表里，也不是用户主动创建的可见对象。
4. **自助入口很窄。** `GET /conversations/e2e-mine`（`listMine`）按 `user_id` 而非设备查，所以还能列出它，`e2e-close` 的 `user` trigger 也允许参与者任意设备关闭——技术上关得掉，但用户并不知道它存在。真正需要的是**平台自动回收**，否则每次只能运维手工进库删 `conversations` 行，连带 `message_receipts`、`messages`（含密文）、`message_tombstones` 与 OSS 对象一起清，且删漏一处就留下不可回收的附件垃圾。

这就是「每一条删设备路径都必须调 `closeSecretChatsBoundTo`」以及 `closeGoneDeviceChats` 这个每小时兜底任务存在的正当性——不是为了「整齐」，而是不让唯一约束被一条看不见的行长期占据。

## 设备消失 → 必须回收：唯一权威矩阵

### `closeSecretChatsBoundTo` 做什么

[e2e.service.ts](../../src/modules/e2e/e2e.service.ts#L511-L527)：`deviceId` 为空直接返回 `0`；否则查 `e2e_mode=1 AND e2e_state IN (1,2) AND (e2e_device_a = :d OR e2e_device_b = :d)`（只 `select` `id` / `user_a` / `user_b`），逐条 `closeSecretChat(c.id, c.user_a ?? '', deviceId, trigger)`，最后返回**命中的行数**。

两条实现细节决定了失败语义，改代码前必须知道：

- **内部没有逐条 `try/catch`。** 某一条 `closeSecretChat` 抛错会中断这台设备剩余的行，并把异常整体抛给调用方；恢复靠调用方自己的 `try/catch`（只告警）或下一轮的 `closeGoneDeviceChats`。
- **返回值是命中行数，不是成功条数。** 全部成功时二者相等；一旦中途抛出，调用方拿到的是异常而不是数字——这也是 `logout` 的 `closed_secret_chats` 在出错时保守报 `0` 的原因。

### 触发原因词汇表

`SecretChatTrigger`（[e2e.service.ts](../../src/modules/e2e/e2e.service.ts#L32-L48)）是六个值的联合类型，`closeSecretChat` 按它决定「谁有权关闭」：

| trigger | 语义 | 谁能给出 | 允许的操作者 |
|---|---|---|---|
| `user` | 用户在自己设备上主动关闭 / 撤回 | 客户端（`:id/e2e-close` 固定传它，`e2e-close-all` 的 `reason` 白名单含它） | 参与者（`user_a` 或 `user_b`）的**任意设备** |
| `logout` | 退出登录时批量结束 | 客户端（`e2e-close-all`）与服务端 `logout` | 参与者的任意设备 |
| `device_change` | 换设备后在新设备上结束旧会话 | 客户端（`e2e-close-all` + `only_other_devices`） | 参与者的任意设备 |
| `device_removed` | 设备行被删除（下线 / 踢人 / 强制下线 / 停用 / 注销） | **仅服务端** | 参与者**或**绑定设备 |
| `device_gone` | 僵尸清理：绑定设备记录已不存在，或超期未活跃 | **仅服务端** | 参与者或绑定设备 |
| `admin` | pending 过期清理（以及管理端强制场景） | **仅服务端** | 不限 |

`device_removed` / `device_gone` / `admin` 客户端传不进来：[close-all.dto.ts](../../src/modules/e2e/dto/close-all.dto.ts#L1-L26) 的 `@IsIn` 只放行 `user` / `logout` / `device_change`。放宽的理由写在代码注释里：**关闭 ≠ 读取**——关闭只做物理删除与通知，不泄露任何密文，而旧设备可能已经丢失，不给用户出口才是真正的死锁。非参与者调用仍然是 403 `E2E_NOT_BOUND_DEVICE`。

### 五个调用方（顺序与失败处理逐项）

```mermaid
flowchart TD
    A["设备行即将消失"] --> B{"是哪个入口"}
    B -- "退出登录" --> C["AuthService.logout 先 closeSecretChatsBoundTo logout 再 removeDevice"]
    B -- "下线或移除某台设备" --> D["AuthService.removeDevice 先删设备行 再 device_removed"]
    B -- "单点登录踢人 或 设备数超限" --> E["AuthService.applySessionPolicy 逐台 device_removed 再删设备"]
    B -- "管理员强制下线" --> F["AdminMessageService.forceOfflineDevice device_removed 再删设备"]
    B -- "停用 或 注销账号" --> G["AccountService.closeSecretChatsOfUser 逐台 device_removed 再批量删设备"]
    C --> H["closeSecretChatsBoundTo 按 device id 捞 e2e_mode=1 且 state IN 1,2 的行"]
    D --> H
    E --> H
    F --> H
    G --> H
    H --> I["逐条 closeSecretChat 按 trigger 判权限"]
    I --> J["hardDelete 物理删除会话行与全部消息"]
    J --> K["e2e:closed 或 e2e:request_gone 只推原绑定设备"]
    I -. "某条抛错" .-> L["中断该设备剩余行并整体抛出"]
    L -. "调用方" .-> M["try catch 只 warn 主流程继续"]
```

图注：所有「设备消失」路径最终收敛到一个回收方法，差别只在顺序、trigger 与失败兜底。

| # | 调用方 | 位置 | 顺序 | trigger | 失败处理 |
|---|---|---|---|---|---|
| 1 | `AuthService.removeDevice`（用户自助下线 / 被移除的设备） | [auth.service.ts](../../src/modules/auth/auth.service.ts#L296-L330) | **先删设备行** → `endByDevice(deviceId)` → `closeSecretChatsBoundTo(deviceId,'device_removed')` → `deleteDeviceKeyByDeviceId` → 失效缓存 / 广播 `DEVICE_REMOVED` / 写审计 | `device_removed` | 会话与公钥在同一个 `try/catch` 里，失败只 `console.warn`，仍继续失效缓存与广播 |
| 2 | `AuthService.logout` | 同上 #L332-L352 | **先** `closeSecretChatsBoundTo(deviceId,'logout')`，**再** `removeDevice`（内部又以 `device_removed` 跑一遍，此时已无行可关）→ 返回 `closed_secret_chats` | `logout`（随后 `device_removed`） | 两处各自 `try/catch` 只 `warn`；关闭失败时 `closed` 保持 `0`，退出照常完成 |
| 3 | `AuthService.applySessionPolicy`（经私有 `closeSecretChatsOf`，单点登录踢人 / `MAX_DEVICES_PER_USER` 淘汰） | 同上 #L44-L56、#L407-L470 | 每台待踢设备：`closeSecretChatsOf(d.id)` → `deviceRepo.delete` → 失效缓存 → 推送 / 审计 | `device_removed` | 私有方法内 `try/catch` 只 `logger.warn` |
| 4 | `AdminMessageService.forceOfflineDevice`（管理员强制下线） | [admin-message.service.ts](../../src/modules/admin/admin-message.service.ts#L522-L560) | **先** `closeSecretChatsBoundTo(deviceRecordId,'device_removed')`，**再**删设备行 → 推 `DEVICE_REMOVED` → 写审计 | `device_removed` | `try/catch` 只 `logger.warn`，设备照删、审计照写 |
| 5 | `AccountService.closeSecretChatsOfUser`（停用 / 注销账号，由 `toggleAccountStatus('disabled')` 与 `softDeleteAccount` 调用） | [account.service.ts](../../src/modules/account/account.service.ts#L40-L59)、#L194-L240 | 先查出该用户全部设备行 → **逐台** `closeSecretChatsBoundTo(d.id,'device_removed')` → 之后再 `Device.delete({ user_id })` 一次性删全部；注销时随后仍会级联解散其群 | `device_removed` | 单台失败只 `logger.warn` 并继续其余设备（因此需要逐台的 `try/catch`） |

**顺序不是统一的，这一点必须记住。** 除 `removeDevice` 之外的四个调用点（#2 ~ #5）都是**先回收再删设备行**，[device-cleanup.spec.ts](../../test/modules/secret-chat/device-cleanup.spec.ts#L30-L47) 用 `invocationCallOrder` 把「先关会话、再删设备」锁成断言；只有 `removeDevice` 是**先删设备行再回收**——因为删设备行是「立即吊销 token」的手段（JWT 守卫每请求校验设备存在性），安全优先。代价是这条路径上存在一个短暂窗口：设备行已删、会话还没关。窗口内进程崩溃就会留下僵尸行，兜底只能等 `closeGoneDeviceChats`（见下），而它受 `created_at < cutoff` 预筛限制。

**但只有 `removeDevice` 做全套清理。** 它除了回收会话，还 `callService.endByDevice(deviceId)`（reason `peer_offline`，结束该设备参与的通话）并 `deleteDeviceKeyByDeviceId(deviceId)`（作废该设备的加密身份）。另外三个调用点（#3 `applySessionPolicy`、#4 `forceOfflineDevice`、#5 停用 / 注销账号）只做「回收会话 + 删设备行」：`device_keys` 会留下按 `device_id` 的孤儿行（`getPeerDeviceKey` 只按会话绑定设备反查，而会话已回收，因此不可达但残留），其上进行中的通话也不会被立即结束，只能等通话自己的 `sweepTimeouts` 兜底（见 [通话信令](../workflows/call-signaling.md)）。`logout` 例外地得到全套清理，因为它委托给 `removeDevice`。注意 [keys.service.ts](../../src/modules/keys/keys.service.ts#L140-L146) 的注释把 `deleteDeviceKeyByDeviceId` 描述成「用于管理员强制下线 / 会话策略踢人」，而实际调用点只有 `removeDevice`——注释与调用点不一致，改这一段时按调用点为准。

### 服务端兜底与用户自助

| 出口 | 入口 | trigger | 单轮规模 / 失败语义 |
|---|---|---|---|
| 单条关闭 | `POST /conversations/:id/e2e-close` | `user` | 幂等：行不存在直接返回 `deleted:true` / `0`，不开事务 |
| 批量结束 | `POST /conversations/e2e-close-all`（`reason` + `only_other_devices`） | `user` / `logout` / `device_change` | 逐条 `try/catch`，单条失败只 `warn`，失败项不出现在 `conversation_ids` 里 |
| 跨设备查看 | `GET /conversations/e2e-mine`（`listMine`） | — | 不按当前设备过滤，`limit 200`，`bound_device=all\|this\|other`，带服务端时间 `as_of` |
| 僵尸清理 | `@Cron('0 * * * *')` `closeGoneDeviceChats` | `device_gone` | `limit 200`，逐条 `try/catch` 只 `warn`，不中断整批 |
| pending 过期 | `@Cron('*/10 * * * *')` `expirePendingRequests` | `admin` | `limit 200`，**没有**逐条捕获，一条抛错会中断本轮剩余条目（行还在，下一轮会再捞到） |

僵尸判定（[e2e.service.ts](../../src/modules/e2e/e2e.service.ts#L465-L509)）分两步：SQL 预筛 `e2e_mode=1 AND e2e_state IN (1,2) AND created_at < now - E2E_DEVICE_GONE_DAYS`（默认 7 天，`E2E_DEVICE_GONE_DAYS` 非法值回落到 7），再在内存里对每台的绑定设备（`e2e_device_a` 与 `e2e_device_b` 中存在的那些）判定：设备行在 `devices` 表里查不到 → 僵尸；否则 `last_active_at ?? online_at ?? created_at` 早于 cutoff → 僵尸。任一命中即以 `device_gone` 删行。

**预筛条件挂在 `created_at` 上**，所以一条「刚创建、但发起设备行已被删」的会话要等到超过天数阈值才会被这一步捞到；中间的兜底只有「删设备时同步回收」与用户自助。改这个预筛条件（例如改成按 `updated_at`）会改变僵尸清理的时延语义，属于行为变更而非重构。

## 关闭 = 物理删除（这是隐私属性，不是性能优化）

`hardDelete`（[e2e.service.ts](../../src/modules/e2e/e2e.service.ts#L618-L678)）按固定顺序清空七类对象，每一步的顺序都有原因：

0. `callService.endByConversation(conversationId, 'session_closed')`：`active` 置 `ended`、`ringing` 置 `missed`，失败只 `logger.warn`。必须**在删行之前**，否则通话会继续响在一通已被删除的会话上，双方也收不到 `call:ended`（`calls` 本身是留存表，不会被删）。
1. 事务外、按消息行的 `file_url` / `file_original_url` 逐条 `OssService.deleteByUrl`：附件地址只存在于消息行上，行一删就永远拿不到 URL，对象变成无法回收的垃圾（`deleteByUrl` 内部已 `try/catch`）。
2. 事务内删 `message_receipts`（用第 1 步取到的消息 id 列表，必须在删消息之前，否则子查询无结果）。
3. 删 `message_tombstones`。
4. 删 `messages`（密文随之物理消失）。
5. 删会话级 `burn_settings`（`scope_type='conversation'`）。
6. 删 `conversation_members`。
7. 删 `conversations` 行（唯一约束随行删除释放）。

通知在事务提交后由 `closeSecretChat` 发出，且只推原绑定设备：pending 撤回推 `e2e:request_gone`（`trigger === 'admin'` 用 `reason: 'expired'`，否则 `'cancelled'`），active 关闭推 `e2e:closed`（带 `trigger`）。

关于「零痕迹」，必须如实写清两层：

- **业务表里确实零残留**：不写 `audit_logs`、不写 `destroy_reason`（`hardDelete` 收到 `trigger` 后只 `void trigger`）。审计表同样能反推出「某天有人开过私密会话」，本方案刻意放弃这份可观测性。
- **进程日志不是零痕迹**：`requestSecretChat` / `acceptSecretChat` / `closeSecretChat` / 批量结束 / 僵尸清理成功与失败分支都会打印带 `conversation` id 的记录（例如 `secret chat closed conversation=<uuid> messages=<n>`）。要真正收敛这一层得改日志策略（只打计数、不打 id），而不是继续在业务表上加删除语句。数据库之外的 MySQL binlog、备份、InnoDB 物理块、Nginx 访问日志、客户端本地缓存同理不在服务端控制范围内——文档里禁止承诺「绝对无痕」。

幂等也是这条语义的一部分：`closeSecretChat` 先 `loadConversation`，拿不到行就直接返回 `deleted: true, deleted_messages: 0`，连事务都不开；双方同时关闭时一方成功、一方幂等成功，都不报错。与之相对，`accept` / `reject` 用 `requireConversation`，对不存在的 id 返回 404 `E2E_SESSION_GONE` 而不是 500，前端据此区分「已处理」与「出错」。

## 加密身份也按设备

私密会话之所以能用「设备」做配对锚点，前提是密钥也按设备存：旧的 `user_keys`（一用户一行、后登录覆盖）已整张删除，改为 `device_keys`，唯一键 `(user_id, device_id)`。对本页只需记住三件与绑定强耦合的事：

1. **取对方公钥的路径参数是 `conversationId`，不是对方的 `userId` / `deviceId`**。`getPeerDeviceKey` 由服务端按会话绑定关系反查对方设备：非私密会话 400、pending（无 `e2e_device_b`）404「尚未建立」、调用方不是绑定设备 403。这样 URL 里不会暴露对方设备 ID。
2. **公钥编码在服务端归一化**（去掉 base64 尾部 `=`、按 43 位存储），否则同一把钥匙的 padding 差异会被前端 TOFU 逻辑误判成「密钥轮换」。这条归一化不能搬到通信号令上，见 [通话加密边界](./call-encryption-boundary.md)。
3. **设备消失意味着加密身份消失**。`removeDevice` 删设备行后调 `deleteDeviceKeyByDeviceId`，即使客户端还留着本地私钥也拿不到新消息的可解密材料——这是本页不变量的第二层含义，也是它与 [设备公钥服务](../clients/keys-service.md) 的接缝。另外三条管理路径目前**不做**这一步（见上文顺序表后的说明）。

## 错误契约（本页相关）

| 场景 | 响应 |
|---|---|
| `accept` / `reject` 传入不存在的 id | 404 `E2E_SESSION_GONE`（不是 500，也不是幂等成功） |
| `close` 传入不存在的 id | 200 幂等成功（`deleted: true`, `deleted_messages: 0`） |
| 状态不是 pending 时调 accept / reject | 409 `E2E_STATE_INVALID` |
| pending 已超 7 天，此时 accept | 先删行，再抛 410 `E2E_EXPIRED` |
| 发起方调 reject | 400（应改用 `e2e-close` 撤回） |
| 已有 pending / active 时再发起 | 409 `E2E_PAIR_EXISTS`（带 `conversation_id`、`e2e_state` 与我方 `bound_device_*`） |
| 并发引起的唯一键冲突（errno 1062） | 409 `E2E_PAIR_EXISTS` |
| 非参与者调 accept / reject | 403 `E2E_NOT_MEMBER` |
| 非参与者关闭 / 非绑定设备关闭 | 403 `E2E_NOT_BOUND_DEVICE` |
| pending 会话里读写消息 / 销毁确认 | 403 `E2E_STATE_INVALID`（销毁侧合并为 `E2E_NOT_BOUND_DEVICE`） |
| 非绑定设备读会话 / 读写消息 | 403 |

## 修改相关代码时必须守住的约束

- **任何让设备行消失的新路径，都必须在同一个入口里调 `closeSecretChatsBoundTo`**，并明确顺序（先回收再删，或接受窗口期）与失败兜底。漏掉一条就是一条僵尸会话。
- **新增终止触发方要同时改两处**：`SecretChatTrigger` 联合类型与 `closeSecretChat` 的权限矩阵；如果客户端能给，还要同步 `CloseAllSecretChatsDto` 的 `@IsIn` 白名单——服务端内部词汇（`device_removed` / `device_gone` / `admin`）不应从 HTTP 进来。
- **不要为了「历史可查」引入 `closed` / `rejected` / `expired` 状态**，也不要给 `conversations` 加 `e2e_closed_at` / `close_reason`。一旦有终态行，关闭就不再等于删行，唯一约束不会释放，「重新发起」与「零残留」两个承诺同时失效。
- **不要给 `closeSecretChatsBoundTo` 内部加宽泛的 `try/catch` 吞异常**：现在「整体抛出、调用方告警」让失败可见；吞掉会静默留下僵尸行。要改就让失败进入可观测指标，而不是无声跳过。
- **新增「按用户列会话 / 取消息」的查询必须先过可见性判定**，新增广播路径必须走 `emitConversationEvent`（消息）或对应的设备级投递方法，不要直接 `emitToUsers`；新增消息旁路（导出、搜索、管理端）要显式排除 `e2e_mode=1`。
- **不要给 `e2e_other_device` 加内容字段**：它的价值在于「只暴露存在性与可关闭的 id」。加一条消息摘要就把它变成越权通道。
- **改僵尸扫描的预筛条件前先想清楚时延**：`created_at < cutoff` 是目前唯一的时间过滤，改它就改了「设备已删但会话还在」的存活时长。
- **要减少痕迹，改日志而不是加删除语句**：当前仍会打印带 `conversation` id 的日志。

## 相关测试

- [conversation-list.spec.ts](../../test/modules/secret-chat/conversation-list.spec.ts) — pending 返回 `e2e_expires_at = created_at + 7 天`，active 返回 `null` 但带 `is_bound_device` / `peer_device_id`，非绑定设备视角的取值；`e2e_other_device` 在有旧设备会话时给出 `conversation_id` + 设备字段、无会话时为 `null`、群会话恒为 `null`；以及「两个私聊也只查一次成员、一次用户」（`userRepo.findOne` 零调用）的 N+1 回归保护。注意它**不**验证 SQL 层的设备过滤（替身的 `andWhere` 是空实现），那层只能靠集成测试。
- [device-cleanup.spec.ts](../../test/modules/secret-chat/device-cleanup.spec.ts) — 管理员强制下线 / 停用账号 / 注销账号三条管理路径：先回收会话再删设备行（含 `invocationCallOrder` 顺序断言）、停用按该用户全部设备逐一回收、启用账号不回收也不删设备。
- [e2e.service.spec.ts](../../test/modules/secret-chat/e2e.service.spec.ts) — 设备下线联动（`closeSecretChatsBoundTo` 连关两条 → 两次事务）、pending 超期删行、`listMine` 的 `bound_device` 三档、批量结束的 `onlyOtherDevices`、僵尸清理三例（设备记录缺失 / 8 天未上线 / 最近活跃不动）、以及关闭路径的幂等、非参与者 403、非绑定设备也能关闭、删除顺序含「先删 OSS」。
- [logout.spec.ts](../../test/modules/secret-chat/logout.spec.ts) — 先结束会话再删设备并返回数量、无会话时 `closed=0`、关闭抛错不阻塞退出、`deviceId` 为空时不做任何操作。
- [session-policy.spec.ts](../../test/modules/auth/session-policy.spec.ts) — 单点登录踢掉两台旧设备时逐台以 `device_removed` 回收、`MAX_DEVICES_PER_USER` 淘汰的那台同步回收（与设备删除的顺序断言）。

加密与解密流程本身（密钥交换、TOFU 比对、客户端加解密）不在本页范围内，见 [设备公钥服务](../clients/keys-service.md) 与 [通话加密边界](./call-encryption-boundary.md)。
