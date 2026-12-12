---
type: integration
title: 离线推送 —— 极光 JPush
description: 后端如何通过极光 REST 直连给离线用户发 Android 通知：开关与配置面、前后端必须逐字一致的 alias 清洗、基于 devices.is_online 的离线筛选、焚毁/加密/私密会话的内容红线、推送失败绝不影响发消息的非阻塞契约，以及删除 devices 行即失去推送目标这一设计后果。
tags: [push-notification, jpush, android, alias, presence, content-masking, burn-messages, device-lifecycle]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-12T01:08:11.422Z
sources:
  - id: openwiki-source-5f5b95b3d6a215fa02ceb945
    resource: repo://.env.example
  - id: openwiki-source-b79fbbd921df689b4bbdc82f
    resource: repo://docker-compose.yml
  - id: openwiki-source-ae17c3d5080735531deaaf44
    resource: repo://docs/PUSH_JPUSH_BACKEND_REPLY.md
  - id: openwiki-source-33aa0746cce4ff69ee8b6b8b
    resource: repo://docs/PUSH_JPUSH.md
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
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
  - id: openwiki-source-f55ff3f828dfcc2dffff7c57
    resource: repo://test/modules/push/push.service.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-12T01:08:11.422Z" }
---

# 离线推送 —— 极光 JPush

这个系统有两条送达通道，职责互补：WebSocket 负责「在线实时」，极光推送负责「离线唤醒」。推送这条链路的设计约束全部来自同一个事实——**通知内容会显示在锁屏上、并经过第三方服务器**，所以「推给谁」「推什么」都必须比 WS 广播更保守。

整个后端推送模块只有两个 provider 级组件（`JpushProvider` 负责协议与投递，`PushService` 负责编排），由 `PushModule` 组装并导出 `PushService`，`MessageModule` 导入它；全仓库唯一的调用点是 `MessageService.sendMessage` 落库与 WS 广播之后（[message.service.ts](../../src/modules/message/message.service.ts#L364-L378)）。`PushService` 自己再依赖 `DataSource` 去查 `devices` / `conversations` / `app_users` 三张表，因此它是推送链路里唯一读业务数据的地方。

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
2. `PushService.notifyNewMessage` 内部把整个编排包在 `try/catch` 里，失败只记 `logger.error`（日志名 `Push`）；
3. `JpushProvider.pushToUsers` 在非 2xx 与 `fetch` 抛错时都返回 `false` 而不抛出（日志名 `JPush`）。

调用点外面那层 `.catch` 是防御性的——`PushService` 已兜底，这层用于防止将来改动后异常被静默吞掉。发消息主流程本身的校验、回执与广播见 [消息发送与焚毁](../workflows/message-send-and-burn.md)。

**私密会话（`e2e_mode === 1`）整条推送被跳过**，不是在内容层脱敏，而是根本不调用。原因在于投递方式是 `alias = 清洗后的 userId`，一个 alias 覆盖该用户的**所有**设备，推一条就等于告诉未绑定设备「存在一条加密消息」，违反私密会话的设备级隔离（见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)）。注意这个判断在**调用方**，`PushService` 内部并不认识 `e2e_mode`——新增推送调用点时这一条要自己复制。

## 决策链

```mermaid
flowchart TD
    A["sendMessage 落库 + WS 广播完成"] --> B{"MessageService：conv.e2e_mode === 1 ?"}
    B -- "是：私密会话" --> Z["完全不推送"]
    B -- "否" --> C{"JpushProvider.enabled：JPUSH_ENABLED=true 且 AppKey 与 MasterSecret 齐备 ?"}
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
    K -- "否" --> L["POST JPUSH_ENDPOINT 带 Basic Auth"]
    L --> M["成功记 push ok 失败记 push failed 均不影响响应"]
```

图注：一条消息从落库到是否发出极光请求的全部判定；每一层都是提前返回而不是降级发送。

图中每一层都是「提前返回」而不是「降级发送」：任何一环不满足就一条都不发。顺序也带来一个副作用——全员在线时连会话名与发送者昵称都不会查，`buildContent` 的两次查询只在真有离线收件人时才发生。

## 开关与配置面

一切开关判断都收敛到 `JpushProvider.enabled`，`PushService` 只读这一个 getter：

```ts
get enabled(): boolean {
  return (
    process.env.JPUSH_ENABLED === 'true' &&
    !!process.env.JPUSH_APP_KEY &&
    !!process.env.JPUSH_MASTER_SECRET
  );
}
```

三者缺一不可，且开关是**字符串严格比较**（`'true'` 之外一律视为关闭，包括空值与 `TRUE`）。其余配置全部按需读取并带代码内默认值，缺省也能工作（[jpush.provider.ts](../../src/modules/push/jpush.provider.ts#L37-L63)）：

| 变量 | 代码内默认 | 作用 |
|---|---|---|
| `JPUSH_ENABLED` | 关闭（非 `'true'` 即关） | 总开关；关闭时完全不发请求 |
| `JPUSH_APP_KEY` / `JPUSH_MASTER_SECRET` | 空 | Basic Auth 凭据，只能放服务端 |
| `JPUSH_CHANNEL_ID` | `messages` | 必须与 APK 创建的 `NotificationChannel` id 一致，否则 Android 8+ 不显示 |
| `JPUSH_TTL_SECONDS` | `3600` | 映射到 `options.time_to_live`；非法或非正数回落 3600 |
| `JPUSH_SMALL_ICON` | 空 | APK 的 drawable 资源名；为空时 payload 里**不出现** `small_icon` 字段 |
| `JPUSH_ENDPOINT` | `https://api.jpush.cn/v3/push` | 可指向本地 mock 做端到端验证，或走正向代理 |

`JPUSH_ENDPOINT` 与 `JPUSH_SMALL_ICON` 都是运行时读取的 getter。部署侧的现状是：`.env.example` 里七项都有条目（`JPUSH_SMALL_ICON=` 留空、`JPUSH_ENDPOINT` 以注释形式给出示例），但 `docker-compose.yml` 只把 `JPUSH_ENABLED` / `JPUSH_APP_KEY` / `JPUSH_MASTER_SECRET` / `JPUSH_CHANNEL_ID` / `JPUSH_TTL_SECONDS` 五项注进容器，所以走容器部署时 `JPUSH_SMALL_ICON` 与 `JPUSH_ENDPOINT` 属于「代码支持、默认不配」。`ONLINE_TTL_SECONDS`（代码默认 150 秒）不是推送变量，只被 `PresenceScheduler` 的兜底清扫读取，`pickOffline` 不看它。配置全貌见 [配置总览](../operations/configuration.md)。

### 启动自检

`PushService.onModuleInit()` 在进程启动时打印一行状态，解决「为什么没推」的第一层归因——确认运行中的进程到底有没有读到 env：

```
push enabled: channel=messages small_icon=(unset) ttl=3600s endpoint=api.jpush.cn
push disabled (no push will be sent): JPUSH_ENABLED!=true / JPUSH_APP_KEY empty
```

关闭分支会逐项列出**缺哪一项**。日志正文刻意保持纯 ASCII：生产日志会流经 docker / pm2 / 面板 / ELK，任一环节按 GBK 解码都会把中文变成乱码；且不打印任何密钥值。注意启用行里的 `endpoint=` 只打印原始 env 值（未配置时是 `api.jpush.cn` 这个短名），要确认真实地址请看代码默认或请求日志。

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

`pickOffline` 只问一次数据库：把 candidates 里**存在任一 `is_online = 1` 设备行**的用户剔除，剩下的就是离线收件人（[push.service.ts](../../src/modules/push/push.service.ts#L96-L113)）。

```sql
SELECT DISTINCT d.user_id FROM devices d
WHERE d.user_id IN (...) AND d.is_online = 1
```

两个容易被误读的语义：

- **判定单位是用户，不是设备**。一个用户只要有任意一台设备在线，就不推——哪怕他此刻在另一台设备上。
- **没有任何设备行的用户按离线处理**（不在 online 集合里），推了也不会报错。这条与「设备行被删即失去推送目标」是同一个机制的两面，见下一节。

`is_online` 的维护是推送能否及时发出的关键前置。原实现只由 `PresenceScheduler` 每分钟扫描、且要求 `last_active_at` 超过 `ONLINE_TTL_SECONDS`（默认 150s），所以 App 切后台断 WS 后最长约 210 秒仍被判在线，这段时间的消息完全不推——这正是历史故障「极光控制台能收到、业务消息收不到」的根因。现在 `EventsGateway.handleDisconnect` 在 `socket_count` 归零时**立即**置 `is_online = false` 并广播 `device:offline`，`PresenceScheduler` 退为兜底（覆盖进程被杀导致断连事件丢失）。`socket_count` 守卫确保多标签页/多设备下只有最后一个连接断开才置离线。维护机制与失败模式见 [设备与在线状态](../concepts/devices-and-presence.md)、[实时事件网关](../architecture/realtime-events.md)。

由此产生一条**跨端依赖**：前端切后台必须真正调用 `disconnect()`。若只是停止发心跳而连接仍在，`socket_count > 0`、`is_online` 仍为 1，后端就永远不推。用下面这条 SQL 一句话就能区分是「旧构建」还是「前端没断连」：

```sql
SELECT device_name, is_online, socket_count, last_active_at
FROM devices WHERE user_id = '<收件人 uuid>';
```

## 设备行被删 = 不再有推送目标

`devices` 行是推送链路上「目标」的唯一载体：`pickOffline` 只查这张表，`is_online` / `socket_count` / `last_active_at` 也只存在这张表上。而删行的入口不止一处——退出登录与「我的设备」下线（`AuthService.logout` → `removeDevice`）、会话策略的 `single` 踢人与超限淘汰、管理端强制下线（`AdminMessageService.forceOfflineDevice`）、停用账号与注销账号（`AccountService.toggleAccountStatus` / `softDeleteAccount`）都会直接 `delete` 掉 `devices` 行（完整清单与各路径的级联差异见 [设备与在线状态](../concepts/devices-and-presence.md)）。

**现状一句话：停用、注销、强下线会删除 `devices` 行，因此这些账号在服务端不再有任何可寻址的推送设备——这是「删除即吊销」的设计后果，不是 bug。** 行本身同时是鉴权锚点（JWT 守卫每请求校验设备存在）和在线状态的唯一数据源，删掉它既吊销了 token，也一并放弃了「他有几台设备、哪台在线」这份知识。

需要看清的是这条后果的**方向**，否则容易误判成另一个 bug：`pickOffline` 只把「有在线行」的用户从候选里剔除，所以删行之后该用户反而落进离线候选，`audience.alias` 仍会按清洗后的 `userId` 发一次。也就是说服务端手里已经没有判定依据，唯一残留的可达性来自极光侧的 alias 绑定——而后端**从不**调用极光的解绑接口，`deleteAlias` 是客户端在退出/被踢时该做的事。两条推论：

- 「已停用的账号还能收到通知」先查客户端有没有解绑，而不是找后端的推送逻辑；
- 若所有收件人的 alias 都已解绑，极光会整体拒单，日志表现为 `[JPush] push failed`（1011 找不到目标用户），同样属于预期。

## 内容脱敏：红线不可协商

`buildContent` 先查会话名与发送者展示名，再做类型分派（[push.service.ts](../../src/modules/push/push.service.ts#L115-L165)）。标题取会话名，回落到发送者名，最后回落到「焚信」；正文中的称呼取发送者展示名，回落到「对方」。发送者账号被删导致查不到昵称时，这一层回落就是最终防线。

| 消息类型 | 判定条件 | 正文 |
|---|---|---|
| 焚毁消息 | `burn_ttl_seconds != null` | `你有一条阅后即焚消息` |
| 加密消息 | `is_encrypted === true` | `你有一条加密消息` |
| 图片 / 语音 / 视频 / 文件 | `type` | `[图片] 张三` 等，**不带文件名** |
| 文本、通话摘要及其他 | 默认分支 | `${发送者}：${前 30 字}` |

为什么必须这样：通知显示在锁屏上，旁人可见；推送内容经过极光服务器；焚毁消息的价值就在「阅后不留」，一旦进了通知栏就等于留了副本。图片/附件类不带 `file_name` 是同一逻辑的延伸——`绝密合同.pdf` 这种文件名本身就是内容。

焚毁判定的顺序也重要：焚毁分支**先于** `is_encrypted` 分支，所以一条既加密又焚毁的消息推的是「你有一条阅后即焚消息」。焚毁语义本身见 [焚毁语义](../concepts/burn-semantics.md)。

一处容易忽略的例外：`type = 'call'` 的通话摘要复用普通发消息路径，因此**非私密会话里也会产生推送**，且走默认文本分支——正文是「发送者：语音通话 · 01:23」这种摘要原文。它不含通话内容，所以不算越过红线；但新增消息类型时要想清楚它落在哪个分支，别默认以为「系统消息不推送」。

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

`extras.conversation_id` 由 provider 依据 `PushPayload.conversationId` 写入，`message_id` / `type` 由 `PushService` 经 `extra` 透传。`title` / `alert` 由调用方脱敏后传入，provider **不做任何内容加工**——这个边界让「内容是否安全」只在 `PushService` 一处决定。整批 alias 放在同一个请求里发出，代码**没有分批**也没有按用户限速。

日志同理遵循「不落明文」：

```
[JPush] push ok users=1 resp={"sendno":"0","msg_id":"..."}
[JPush] push failed status=400 body=...
[JPush] push error: ...
```

成功分支只记收件人数与响应体（含 `msg_id`），**不记 alert 正文**。读这行日志时注意：`users=` 是**传给 provider 的离线 userId 数量**，不是最终 alias 数量（清洗会丢弃非法项、合并重复项），两者不一致时不要以为少推了人。这三类日志是分层归因的抓手：没有 `[JPush]` 行 → 后端根本没发（看启动自检、开关与 `pickOffline` 结果）；`push failed` → 极光拒绝（大概率 alias 未绑定）；`push ok` 但手机不弹 → 问题在极光侧（厂商通道 / 权限 / 电池优化）。

## 测试锁定的行为

`test/modules/push/push.service.spec.ts` 用假的 `DataSource`（query builder 桩）与假的 provider，把上面所有红线变成断言：

- 焚毁 / 加密消息的 payload `JSON.stringify` **不含**原始内容（`绝密内容ABC`、`密文不该泄露`）；
- 附件消息的 alert 恰为 `[文件] 张三`，且序列化结果不含 `绝密合同`；
- 文本 alert 长度不超过 `'张三：'.length + 30`，标题取会话名；
- 在线用户被剔除、全员在线时不调用 provider、发送者本人永不入选、成员只剩发送者时不发请求；
- `enabled=false`、provider 抛错时都不发请求且 `notifyNewMessage` 不抛；
- `enabled` 三条件缺一不可；payload 的 `platform` / `alias` / `channel_id` / `extras` / `time_to_live` 与 Basic Auth 头逐项断言；`JPUSH_SMALL_ICON` 未配置时 payload 中无该字段；
- 非 2xx、`fetch` 抛错、`userId` 列表为空都返回 `false` 且不抛；
- alias 清洗：UUID → 32 位无连字符、`a×50` → 40 位、`x-y-z` 与 `xyz` 去重、中文与空串被丢弃、整批清洗为空时 `fetch` 不被调用。

这些用例覆盖的是「编排正确性」，不覆盖真机到达率——后者只能靠极光控制台推送记录、厂商通道与设备端联调判断（见 `docs/PUSH_JPUSH.md` 的联调章节）。另需注意 `e2e_mode` 跳过逻辑不在本 spec 内：它属于 `MessageService` 的调用条件，改动时要连带检查发消息侧的测试。

## 已知边界与扩展点

- **不支持设备级投递**：alias 是用户级，一个用户所有已绑定设备都会收到。真要「只推某一台设备」需引入 `push_tokens` 表改用 `registration_id`，私密会话的推送才可能安全开启。
- **只有 Android**：payload 硬编码 `platform: ['android']`；iOS 需另配 APNs 证书，Web 端走 Web Push，均不在本模块范围。
- **服务端不管理 alias 生命周期**：登录绑定与退出/被踢解绑（`setAlias` / `deleteAlias` / `notificationOpened`）全在客户端，后端只保证 `extras` 键名稳定。退出登录不 `deleteAlias`，下一班用户就会收到上一个人的消息——服务端无法代偿，也无法从 `devices` 表看出这件事。
- **既无分批也无频率限制**：所有 alias 一次请求发出；`docs/PUSH_JPUSH.md` 建议的「同一用户每分钟最多 N 条」在代码里没有实现，属于可加但未加的保护。
- **无重试与队列**：一次 `fetch` 失败只记日志，消息落到离线历史里靠客户端上线拉取，推送本身不补偿。
