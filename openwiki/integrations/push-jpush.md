---
type: integration
title: 离线推送 — 极光集成、脱敏规则与离线判定
description: 后端如何通过极光 REST 直连给离线用户发 Android 通知：开关与配置、前后端必须逐字一致的 alias 清洗、基于 devices.is_online 的离线筛选（同一状态位也决定通话被叫设备）、焚毁/加密/私密会话的内容红线、通话记录落入默认分支的锁屏暴露面，以及推送失败绝不影响发消息的非阻塞契约。
tags: [push-notification, jpush, android, alias, presence, content-masking, burn-messages, e2e, calls]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-19T13:49:47.487Z
sources:
  - id: openwiki-source-ae17c3d5080735531deaaf44
    resource: repo://docs/PUSH_JPUSH_BACKEND_REPLY.md
  - id: openwiki-source-33aa0746cce4ff69ee8b6b8b
    resource: repo://docs/PUSH_JPUSH.md
  - id: openwiki-source-a3c579f281152974eebeb291
    resource: repo://src/entities/message.entity.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-76b180792080282088b51d99
    resource: repo://src/modules/auth/presence.scheduler.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-bfd70ba958cc4ad8a6a63901
    resource: repo://src/modules/events/events.gateway.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-75cd666c35a6c2eb7239a4d2
    resource: repo://src/modules/push/jpush.provider.ts
  - id: openwiki-source-dcb5a94ad206bb8854df37d2
    resource: repo://src/modules/push/push.module.ts
  - id: openwiki-source-487cd2a78830f7701ca3e29f
    resource: repo://src/modules/push/push.service.ts
  - id: openwiki-source-62d1e4c91f9ac93591b6e58c
    resource: repo://test/modules/call/call.service.spec.ts
  - id: openwiki-source-f55ff3f828dfcc2dffff7c57
    resource: repo://test/modules/push/push.service.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-19T13:49:47.487Z" }
---

# 离线推送 — 极光集成、脱敏规则与离线判定

这个系统有两条送达通道，职责互补：WebSocket 负责「在线实时」，极光推送负责「离线唤醒」。推送这条链路的设计约束全部来自同一个事实——**通知内容会显示在锁屏上、并经过第三方服务器**，所以「推给谁」「推什么」都必须比 WS 广播更保守。

整个后端推送模块只有两个 provider 级组件（`JpushProvider` 负责协议与投递，`PushService` 负责编排），由 `PushModule` 组装并导出 `PushService`，`MessageModule` 导入它，唯一调用点是 `MessageService.sendMessage` 落库之后。凡是最终落成一条 `messages` 记录的写入都会经过它——包括 `CallService.writeRecord` 写的通话摘要（`type='call'`），这一点直接决定了通话元数据会不会上锁屏。

## 调用契约：异步、不 await、永不抛错

发消息主流程与推送之间是**单向、非阻塞**的关系。`sendMessage` 在 WS 广播之后、`return savedMsg` 之前调用：

```ts
if (conv.e2e_mode !== 1) {
  void this.push
    .notifyNewMessage({ message: savedMsg, memberIds, senderId: params.senderId })
    .catch((err: any) => this.logger.warn(`[push] notify skipped: ${err?.message || err}`));
}
```

三层兜底共同保证「推送挂掉不能拖慢/影响发消息」：

1. `void` + 不 `await`：极光慢或超时不会延长 HTTP 响应；
2. `PushService.notifyNewMessage` 内部把整个编排包在 `try/catch` 里，失败只记 `logger.error`；
3. `JpushProvider.pushToUsers` 在非 2xx 与 `fetch` 抛错时都返回 `false` 而不抛出。

调用点外面那层 `.catch` 是防御性的——`PushService` 已兜底，这层用于防止将来改动后异常被静默吞掉。

**这条入口不止文本消息在用**：通话结束时 `CallService.writeRecord` 通过 `MessageService.sendMessage` 写一条 `type: 'call'` 的摘要消息（`语音通话 · 01:23` / `视频通话 · 未接听`），因此**通话记录也会被推送**，并与普通消息共用同一个 `e2e_mode` 门控（私密会话里同样整条跳过）。区别只在于 `buildContent` 没有 `call` 分支，它落入默认分支，见 [通话记录的锁屏暴露面](#通话记录的锁屏暴露面typecall)。

**私密会话（`e2e_mode === 1`）整条推送被跳过**，不是在内容层脱敏，而是根本不调用。原因在于投递方式是 `alias = 清洗后的 userId`，一个 alias 覆盖该用户的**所有**设备，推一条就等于告诉未绑定设备「存在一条加密消息」，违反私密会话的设备级隔离（见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)）。

## 决策链

```mermaid
flowchart TD
    A["sendMessage 落库完成"] --> B{"conv.e2e_mode === 1 ?"}
    B -- "是：私密会话" --> Z["完全不推送"]
    B -- "否" --> C{"JPUSH_ENABLED 且 AppKey 与 MasterSecret 齐备 ?"}
    C -- "否" --> Z
    C -- "是" --> D["candidates = memberIds 去掉 senderId"]
    D --> E{"candidates 为空 ?"}
    E -- "是" --> Z
    E -- "否" --> F["pickOffline：查 devices.is_online = 1"]
    F --> G{"存在离线成员 ?"}
    G -- "否：全部在线" --> Z
    G -- "是" --> H["buildContent：按类型脱敏"]
    H --> I{"content 为空 ?"}
    I -- "是" --> Z
    I -- "否" --> J["toAlias 清洗 去空 去重"]
    J --> K{"alias 列表为空 ?"}
    K -- "是" --> Z
    K -- "否" --> L["POST JPUSH_ENDPOINT 带上 Basic Auth"]
    L --> M["成功记 push ok，失败记 push failed"]
```

图中每一层都是「提前返回」而不是「降级发送」：任何一环不满足就一条都不发。

## 两个开关与配置面

`PushService` 的构造函数注入 `JpushProvider`，一切开关判断都收敛到 `JpushProvider.enabled`：

```ts
get enabled(): boolean {
  return (
    process.env.JPUSH_ENABLED === 'true' &&
    !!process.env.JPUSH_APP_KEY &&
    !!process.env.JPUSH_MASTER_SECRET
  );
}
```

三者缺一不可，且开关是**字符串严格比较**（`'true'` 之外一律视为关闭）。其余运行时配置都带默认值，缺省也能工作：

| 变量 | 默认 | 作用 |
|---|---|---|
| `JPUSH_ENABLED` | 关闭 | 总开关；关闭时完全不发请求 |
| `JPUSH_APP_KEY` / `JPUSH_MASTER_SECRET` | 空 | Basic Auth 凭据，服务端专有 |
| `JPUSH_CHANNEL_ID` | `messages` | 必须与 APK 创建的 `NotificationChannel` id 一致，否则 Android 8+ 不显示 |
| `JPUSH_TTL_SECONDS` | `3600` | 映射到 `options.time_to_live`；非正数或非法值回落 3600 |
| `JPUSH_SMALL_ICON` | 空 | APK 的 drawable 资源名；为空时 payload 里**不出现** `small_icon` 字段 |
| `JPUSH_ENDPOINT` | `https://api.jpush.cn/v3/push` | 可指向本地 mock 做端到端验证，或走正向代理 |

`JPUSH_ENDPOINT` 与 `JPUSH_SMALL_ICON` 都是运行时读取（getter），而 `docker-compose.yml` 只注入了前五个变量；`JPUSH_SMALL_ICON` / `JPUSH_ENDPOINT` / `ONLINE_TTL_SECONDS` 在当前部署文件里未配置，属于「代码支持、部署未开启」。配置全貌见 [配置总览](../operations/configuration.md)。

### 启动自检

`PushService.onModuleInit()` 在进程启动时打印一行状态，解决「为什么没推」的第一层归因——确认运行中的进程到底有没有读到 env：

```
push enabled: channel=messages small_icon=(unset) ttl=3600s endpoint=api.jpush.cn
push disabled (no push will be sent): JPUSH_ENABLED!=true / JPUSH_APP_KEY empty
```

关闭分支会逐项列出**缺哪一项**。日志正文刻意保持纯 ASCII：生产日志会流经 docker / pm2 / 面板 / ELK，任一环节按 GBK 解码都会把中文变成乱码；且不打印任何密钥值。

## alias 清洗：前后端必须逐字一致

投递用 `audience.alias`，**不维护 registration_id 表**。alias 的值是用户 id 经清洗后的结果，规则只有一行：

```ts
String(userId).replace(/[^A-Za-z0-9_]/g, '').slice(0, 40)
```

极光 alias 只允许字母 / 数字 / 下划线且不超过 40 字节，而本系统的 userId 是 UUID（`7bb01d5b-bd33-45e7-98d2-bbfe221d4490`，含 4 个连字符）。不清洗的后果是双向的：App 侧 `setAlias` 返回错误（绑定失败），服务端 `audience.alias` 匹配不到设备，极光返回 **1011「找不到目标用户」**。

| 输入 | 输出 | 说明 |
|---|---|---|
| UUID | 32 位十六进制 | 去掉 4 个连字符，不触发截断 |
| `abc_def` | `abc_def` | 下划线合法 |
| 50 个 `a` | 40 个 `a` | 超长截断 |
| `---` / 中文 | `''` | 清洗后为空 → 该用户跳过，记 warn |

允许字符全是 ASCII，因此「字符数 == 字节数」，`slice(0, 40)` 无需按 UTF-8 计算。

`pushToUsers` 对每个 userId 清洗后**去空、再去重**（`Set`），若整批清洗后为空则记 `alias 清洗后为空，跳过推送` 并返回 `false`，连请求都不发。去重在理论上是一一对应的防御，但确实会让 `x-y-z` 与 `xyz` 收敛成同一个 alias。

**这是全系统最脆弱的耦合点**：正则和截断长度在 App 端（`setAlias`）与服务端（`toAlias`）各有一份拷贝。任何一侧单独改动都会让 alias 对不上，且表现与「没绑过」完全一样。改动此规则必须双端同步发布。运维侧可用设备查询接口验证绑定是否生效：

```bash
curl -s -u "$JPUSH_APP_KEY:$JPUSH_MASTER_SECRET" \
  "https://device.jpush.cn/v3/aliases/7bb01d5bbd3345e798d2bbfe221d4490"
# 期望：{"registration_ids":["..."]}
```

## 离线判定：所有设备都不在线才算离线

`pickOffline` 只问一次数据库：把 candidates 里**存在任一 `is_online = 1` 设备行**的用户剔除，剩下的就是离线收件人。

```sql
SELECT DISTINCT d.user_id FROM devices d
WHERE d.user_id IN (...) AND d.is_online = 1
```

两个容易被误读的语义：

- **判定单位是用户，不是设备**。一个用户只要有任意一台设备在线，就不推——哪怕他此刻在另一台设备上。
- **没有任何设备行的用户按离线处理**（不在 online 集合里），推了也不会报错。

`is_online` 的维护是推送能否及时发出的关键前置。原实现只由 `PresenceScheduler` 每分钟扫描、且要求 `last_active_at` 超过 `ONLINE_TTL_SECONDS`（150s），所以 App 切后台断 WS 后最长约 210 秒仍被判在线，这段时间的消息完全不推——这正是历史故障「极光控制台能收到、业务消息收不到」的根因。现在 `EventsGateway.handleDisconnect` 在 `socket_count` 归零时**立即**置 `is_online = false` 并广播 `device:offline`，`PresenceScheduler` 退为兜底（覆盖进程被杀导致断连事件丢失）。`socket_count` 守卫确保多标签页/多设备下只有最后一个连接断开才置离线。细节见 [设备与在线状态](../concepts/devices-and-presence.md)。

由此产生一条**跨端依赖**：前端切后台必须真正调用 `disconnect()`。若只是停止发心跳而连接仍在，`socket_count > 0`、`is_online` 仍为 1，后端就永远不推。用下面这条 SQL 一句话就能区分是「旧构建」还是「前端没断连」：

```sql
SELECT device_name, is_online, socket_count, last_active_at
FROM devices WHERE user_id = '<收件人 uuid>';
```

反方向也有一个坑：`AuthService.heartbeat` 与登录本身都会把 `is_online` 置回 `true`（心跳是 HTTP 的，客户端可以只轮询心跳而不连 WS）。这种设备的 `socket_count = 0` 但 `is_online = 1`，`PresenceScheduler` 的清扫条件要求 `last_active_at` 已超过 `ONLINE_TTL_SECONDS`（150s），所以只要它还在打心跳就永远判在线——推送同样不会发。排查时把 `last_active_at` 是否被心跳持续刷新一并纳入判断。

### `is_online` 的第二个读方：通话被叫设备选择

`is_online` 不是推送专有的状态位。`CallService.pickCalleeDevice` 在发起通话时也用它选被叫设备：

- 普通会话未显式指定 `to_device_id` 时，按 `is_online = 1` 挑对端最近活跃（`last_active_at DESC`，空值排后）的那台设备，选不到就抛 409 `CALL_PEER_OFFLINE`（`对方当前不在线`）；
- 显式 `to_device_id` 与私密会话的绑定设备分支，同样各自用 `!dev.is_online` 拒绝，返回 `对方设备当前不在线`。

所以 `is_online` 判错的代价是双向的：**该在线却被置 false，消息不推、通话也直接被判 `CALL_PEER_OFFLINE`**；反之**残留的 `is_online = 1`（进程被杀、断连事件丢失、只打心跳不连 WS）会让主叫畅通无阻地打通一台根本收不到 `call:incoming` 的设备**。改在线状态维护逻辑时这两条链路要一起回归。通话侧语义见 [通话信令](../workflows/call-signaling.md)。

## 内容脱敏：红线不可协商

`buildContent` 先查会话名与发送者展示名，再做类型分派。标题取会话名，回落到发送者名，最后回落到「焚信」；正文中的称呼取发送者展示名，回落到「对方」。

| 消息类型 | 判定条件 | 正文 |
|---|---|---|
| 焚毁消息 | `burn_ttl_seconds != null` | `你有一条阅后即焚消息` |
| 加密消息 | `is_encrypted === true` | `你有一条加密消息` |
| 图片 / 语音 / 视频 / 文件 | `type` | `[图片] 张三` 等，**不带文件名** |
| 文本及其他（含 `type='call'`） | 默认分支 | `${发送者}：${前 30 字}` |

为什么必须这样：通知显示在锁屏上，旁人可见；推送内容经过极光服务器；焚毁消息的价值就在「阅后不留」，一旦进了通知栏就等于留了副本。图片/附件类不带 `file_name` 是同一逻辑的延伸——`绝密合同.pdf` 这种文件名本身就是内容。

焚毁判定的顺序也重要：焚毁分支**先于** `is_encrypted` 分支，所以一条既加密又焚毁的消息推的是「你有一条阅后即焚消息」。焚毁语义本身见 [焚毁语义](../concepts/burn-semantics.md)。

### 通话记录的锁屏暴露面（type=call）

`MessageType` 已经包含 `'call'`，但 `buildContent` 的 `switch` 只有 `image` / `voice` / `video` / `file` 四个分支——**通话记录没有专属分支，直接落进默认分支**。而通话摘要本身极短（`语音通话 · 01:23`、`视频通话 · 未接听`、`视频通话 · 已拒接`），30 字的截断对它完全没有约束力，于是整条摘要都会出现在锁屏上：

```
标题：产品评审群
正文：张三：语音通话 · 01:23
```

即「谁（主叫展示名）在哪个会话里发起了一通语音/视频通话、通了多久或被拒接/未接听」这组元数据全部外泄到通知栏，并经过极光服务器，且与焚毁/加密消息受到的待遇不同（通话摘要不属于焚毁消息，`burn_ttl_seconds` 为 `null`，也不会走 `is_encrypted`）。触发路径是 `CallService.finish` / `CallService.markRejected` → `writeRecord` → `MessageService.sendMessage` → 同一条推送链路，所以**非私密会话里每通电话结束都会给当时离线的对方推一条通知**（包括对方刚挂断切后台的场景）。

两点边界：

- **私密会话不受影响**：`e2e_mode === 1` 的会话在 `sendMessage` 里就被整条跳过推送（通话摘要在私密会话中虽豁免强制加密，仍被 `e2e_mode` 门控挡住）。
- 这是当前实现的一处收敛缺口：`docs/PUSH_JPUSH.md` §6 的正文规范表同样只列了文本 / 图片 / 文件 / 语音 / 视频 / 焚毁 / E2E，没有 `call` 行；要收紧只需在 `buildContent` 里补 `case 'call'` 返回固定文案（如「通话记录」），同时把该类型加进文档规范表与单测。

## 请求构造与日志

`pushToUsers` 用 `fetch` 直连极光 REST（不依赖任何 SDK），payload 固定为：

```jsonc
{
  "platform": ["android"],
  "audience": { "alias": ["<清洗后的 userId>"] },
  "notification": {                       // 一定是 notification，不是透传 message
    "android": {
      "alert": "...",
      "title": "...",
      "channel_id": "messages",
      "small_icon": "ic_stat_notify",     // 仅当配置了 JPUSH_SMALL_ICON
      "extras": {
        "conversation_id": "<会话 uuid>",  // 点通知跳转用，键名固定
        "message_id": "<消息 uuid>",
        "type": "text|image|voice|video|file|call"
      }
    }
  },
  "options": { "time_to_live": 3600 }
}
```

`extras.conversation_id` 由 provider 依据 `PushPayload.conversationId` 写入，`message_id` / `type` 由 `PushService` 经 `extra` 透传。`title` / `alert` 由调用方脱敏后传入，provider **不做任何内容加工**——这个边界让「内容是否安全」只在 `PushService` 一处决定。

日志同理遵循「不落明文」：

```
[JPush] push ok users=1 resp={"sendno":"0","msg_id":"..."}
[JPush] push failed status=400 body=...
[JPush] push error: ...
```

成功分支只记收件人数与响应体（含 `msg_id`），**不记 alert 正文**。这三类日志是分层归因的抓手：没有 `[JPush]` 行 → 后端根本没发（看启动自检与开关）；`push failed` → 极光拒绝（大概率 alias 未绑定）；`push ok` 但手机不弹 → 问题在极光侧（厂商通道 / 权限 / 电池优化）。

## 测试锁定的行为

`test/modules/push/push.service.spec.ts` 用假的 `DataSource`（query builder 桩）与假的 provider，把上面所有红线变成断言：

- 焚毁 / 加密消息的 payload `JSON.stringify` **不含**原始内容（`绝密内容ABC`、`密文不该泄露`）；
- 附件消息的 alert 恰为 `[文件] 张三`，且序列化结果不含 `绝密合同`；
- 文本 alert 长度不超过 `'张三：'.length + 30`，标题取会话名；
- 在线用户被剔除、全员在线时不调用 provider、发送者本人永不入选；
- `enabled=false`、provider 抛错、成员只剩发送者时都不发请求且 `notifyNewMessage` 不抛；
- `enabled` 三条件缺一不可；`JPUSH_SMALL_ICON` 未配置时 payload 中无该字段；非 2xx 与 `fetch` 抛错都返回 `false`；
- alias 清洗：UUID → 32 位无连字符、`a×50` → 40 位、`x-y-z` 与 `xyz` 去重、中文与空串被丢弃、整批清洗为空时 `fetch` 不被调用。

**未覆盖的一角**：这套脱敏用例只构造了文本、图片/文件、焚毁与加密消息，没有任何 `type: 'call'` 的用例——所以通话摘要落入默认分支、把「谁 + 通话时长/未接听」带进锁屏这件事不会被 CI 拦下。反过来，通话侧的 `test/modules/call/call.service.spec.ts` 覆盖了 `pickCalleeDevice` 的在线判定（对端设备 `is_online: false` → `CALL_PEER_OFFLINE`、私密会话按主叫设备反推另一台绑定设备、`to_device_id` 为非绑定设备时的回落），是 `is_online` 在两处语义上都被锁定的部分。

这些用例覆盖的是「编排正确性」，不覆盖真机到达率——后者只能靠极光控制台推送记录、厂商通道与设备端联调判断（见 `docs/PUSH_JPUSH.md` §7 的七步联调）。

## 已知边界与扩展点

- **不支持设备级投递**：alias 是用户级，一个用户所有已绑定设备都会收到。真要「只推某一台设备」需引入 `push_tokens` 表改用 `registration_id`，同时私密会话的推送才可能安全开启。
- **只有 Android**：payload 硬编码 `platform: ['android']`；iOS 需另配 APNs 证书，Web 端走 Web Push，均不在本模块范围。
- **iOS / 桌面端**、以及前端 alias 绑定与点击跳转（`setAlias` / `deleteAlias` / `notificationOpened`）属于客户端职责，后端只保证 `extras` 键名稳定。
- **退出登录必须 `deleteAlias`**，否则下一班用户会收到上一个人的消息——这是客户端侧的责任，服务端无法代偿。
- **无频率限制**：`docs/PUSH_JPUSH.md` §10 建议同用户每分钟不超过 3 条，代码中未实现，属于可加但未加的保护。
