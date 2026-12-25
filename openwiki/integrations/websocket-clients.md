---
type: "参考"
title: "WebSocket 客户端契约 — 事件语义、payload 与客户端必须做的事"
openwiki_generated: true
verified:
  - by: openwiki/0.9.0
    at: 2026-12-25T15:27:17.537Z
sources:
  - id: openwiki-source-8037e2358a2c4f9b2c722a11
    resource: repo://AGENTS.md
  - id: openwiki-source-2be64ca4e7242cae35f193ce
    resource: repo://docs/CALL_FRONTEND_REFERENCE.md
  - id: openwiki-source-61e4a7ebebd58424d9453a8a
    resource: repo://docs/websocket-events.md
  - id: openwiki-source-2af3421ebc474ea55fea8a3b
    resource: repo://openapi.yaml
  - id: openwiki-source-ff9c6c05ccf26c7f5f7a899c
    resource: repo://src/common/filters/http-exception.filter.ts
  - id: openwiki-source-8702013a1a0b1ec8366508d7
    resource: repo://src/common/guards/jwt-auth.guard.ts
  - id: openwiki-source-1827e2697423fae2bbb94779
    resource: repo://src/common/interceptors/transform.interceptor.ts
  - id: openwiki-source-a3c579f281152974eebeb291
    resource: repo://src/entities/message.entity.ts
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-f0c61a5db4b027b4b39f78b1
    resource: repo://src/modules/announcement/announcement.service.ts
  - id: openwiki-source-3eede7090e4c6ad942b87c41
    resource: repo://src/modules/app-version/app-version.controller.ts
  - id: openwiki-source-7e3f35d5874be17192d2fa26
    resource: repo://src/modules/app-version/app-version.service.ts
  - id: openwiki-source-acd473c84f08cfc0d3ad8e46
    resource: repo://src/modules/auth/auth.controller.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-76b180792080282088b51d99
    resource: repo://src/modules/auth/presence.scheduler.ts
  - id: openwiki-source-3a6323d22114c3bcad743034
    resource: repo://src/modules/auth/token.service.ts
  - id: openwiki-source-e00680ea691cefc47e6be250
    resource: repo://src/modules/call/call.constants.ts
  - id: openwiki-source-e4cde3030979011109e061e9
    resource: repo://src/modules/call/call.controller.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-7885c0f92afb58f2ba92d465
    resource: repo://src/modules/call/dto/index.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-bfd70ba958cc4ad8a6a63901
    resource: repo://src/modules/events/events.gateway.ts
  - id: openwiki-source-eceed436240c2c225f21f376
    resource: repo://src/modules/events/events.types.ts
  - id: openwiki-source-32cb9e035201ed7213720657
    resource: repo://src/modules/keys/keys.controller.ts
  - id: openwiki-source-b22936119c2d1b66a59a14b9
    resource: repo://src/modules/keys/keys.service.ts
  - id: openwiki-source-287e86deb9630ba278195d56
    resource: repo://src/modules/message/burn.scheduler.ts
  - id: openwiki-source-bdeb678b9597ba2e24f3f85d
    resource: repo://src/modules/message/dto/index.ts
  - id: openwiki-source-84b4e934c1875b5c6425f125
    resource: repo://src/modules/message/message.controller.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-bc657f10a08e1b3990f1cbdd
    resource: repo://src/modules/presence/presence.controller.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-25T15:27:17.537Z" }
---


# WebSocket 客户端契约 — 事件语义、payload 与客户端必须做的事

这一页讲**服务端对客户端承诺的那一面**：怎么连、会收到哪些事件、payload 里哪些字段必须处理、投递范围是 `user:` 还是 `device:` 房间、以及收到之后客户端必须履行的幂等 / 乱序 / 清理义务。服务端内部为什么这么发（房间模型、注入点、推送失败隔离、在线状态机）不在本页展开，见 [实时事件网关](../architecture/realtime-events.md)、[设备与在线状态](../concepts/devices-and-presence.md) 与 [请求管线](../architecture/request-pipeline.md)。

有一条贯穿全页的前提：**这个仓库不做向后兼容**。前端与后端由同一团队同版本发版，接口结构可以直接改、旧接口可以直接删（`AGENTS.md` §2），唯一红线是「登录 → 设备注册 → 会话列表 → 发消息 → 收消息(WS) → 已读 → 拉历史 → 退出登录」这条主链路必须立即可用。所以下面这些契约的正确含义是「当前版本唯一的正确姿势」，而不是「历史兼容承诺」。

## 契约真源：代码说了算，文档只是被同步维护的副本

这一页反复出现的一个区分，先立在这里，后面不再重复解释：

| 角色 | 载体 | 地位 |
| --- | --- | --- |
| 事件名与 payload 形状的真源 | `src/modules/events/events.types.ts` 的 `WS_EVENTS`、payload 接口与 `WsEventPayloadMap` | **唯一机器可读真实来源**，能编译期约束 `emitToUsers` / `emitToDevices` |
| 触发时机与投递范围的真实来源 | 各业务 service 里真实的 `emitToUsers` / `emitToDevices` 调用点（auth、message、conversation、group、channel、e2e、call、announcement、app-version、burn.scheduler、presence.scheduler、admin-message） | 这些调用点决定「什么时候发、发给谁」，类型定义不描述 |
| 被同步维护的人读文档 | `docs/websocket-events.md` | `AGENTS.md` §5 / §6 要求「改 WS 事件必须同步」，但**只写不改就会漂移**，当前已知漂移见下文 |
| REST 契约文档 | `openapi.yaml` | 覆盖 REST 面，**不含任何 socket.io / WebSocket 定义** |

所以对接 WS 时正确的读法是：**先看 `events.types.ts` 定形状，再在 service 里核触发点与房间，最后拿 `docs/websocket-events.md` 当索引用**。三者冲突时以代码为准，并按 `AGENTS.md` §5 把文档补齐。


## 连接：参数与握手鉴权

网关参数固定在 `EventsGateway` 的装饰器上，客户端必须逐项对齐：

| 项 | 取值 | 来源 |
| --- | --- | --- |
| 协议 | socket.io v4（Engine.IO v4） | `@nestjs/websockets` + `socket.io` |
| 基址 | 与 REST 同源（默认 `http://<host>:9091`） | `listen(PORT \|\| 9091)` |
| `path` | `/api/v1/socket.io` | 与 `app.setGlobalPrefix('api/v1')` 对齐，不与任何 REST 路由冲突 |
| `namespace` | `/` | 网关装饰器 |
| `serveClient` | `false` | 服务端不提供 socket.io 客户端 bundle |
| `transports` | `websocket` 优先、`polling` 兜底 | 客户端配置建议 |
| `cors.credentials` | `true` | 浏览器跨域需带凭证 |

```ts
import { io } from 'socket.io-client';

const socket = io(SERVER_ORIGIN, {
  path: '/api/v1/socket.io',
  transports: ['websocket', 'polling'],
  auth: { token: accessToken }, // 与 REST 同一个 Bearer access token
});
```

**鉴权走 handshake `auth.token`，回退 `Authorization: Bearer <token>` 请求头。** 服务端按 REST 的同一套语义校验：`TokenService.verifyAccessToken()`（`JWT_SECRET`，默认 TTL 7200s）→ 账号存在且 `status = 'active'` 且未软删除 → `devices` 表里仍存在 `id = payload.deviceId AND user_id = payload.userId` 的设备行。任一失败立刻 `disconnect(true)`，不返回错误码、不冒泡——客户端只能观察到「连不上 / 立刻断开」。

由此得到三条必须记住的客户端侧结论：

- **吊销发生在重连时，不发生在已建连时。** 账号被停用、设备被下线（`device:removed`）不会主动切断现有 socket，真正的拦截在下一次握手。所以客户端要靠业务事件 + REST 401 一起兜底跳登录页，不能只依赖 WS 状态。
- **token 刷新后必须 `disconnect()` 再用新 token `connect()`。** 旧 token 握手会持续失败；socket.io 自带的自动重连用的还是旧的 `auth`，不会自己换 token。
- **WS 不做 `force_change_pwd` 拦截。** 强制改密门只存在于 REST 守卫（白名单六条路由），WS 侧没有等价实现：改密前的账号只要能连上就会收到推送。把「改密页是否展示」交由 REST 的 403 决定。

浏览器跨域按 `CORS_ORIGINS` 白名单（`*` 通配、空白名单拒绝带 `Origin` 的浏览器调用）；原生 App（React Native）握手不带 `Origin` 头，服务端直接放行。

连上之后 socket 自动加入两个房间 `user:{userId}` 与 `device:{deviceId}`，客户端不需要（也不能）自己 join。`device:{deviceId}` 里的 `deviceId` 是 `devices.id`（行主键），不是客户端生成的设备指纹 `devices.device_id`——这个区分在 `device:online` / `device:offline`、`session:conflict`、`e2e:*` 与全部 `call:*` 的 payload 里同样成立。

## 事件契约：前端必须镜像的清单

事件名常量 `WS_EVENTS`、payload 接口与 `WsEventPayloadMap` 类型映射都在 [`events.types.ts`](../../src/modules/events/events.types.ts)，文件头明确写着：**与前端 WS 模块（`fenxin-app/src/services/ws.ts` 的 `WS_EVENTS`）保持一致，勿单独改动一侧。**

这条「镜像」要求不是风格偏好，而是契约本身的形态：事件名是裸字符串，服务端与客户端之间没有 schema 生成、没有握手协商版本。服务端改一个名字或改一个字段，唯一的同步机制就是这次人工对齐。`emitToUsers` / `emitToDevices` 是泛型 `<E extends WsServerEvent>`，第三参类型由 `WsEventPayloadMap[E]` 推出，所以**服务端新增事件必须同时补常量、payload 接口和映射表**（否则编译期报错），而前端那一侧没有任何编译期保护。

改动流程固定为两处同步：

| 改了什么 | 必须同步 | 依据 |
| --- | --- | --- |
| WS 事件名 / payload / 触发时机 | `docs/websocket-events.md` + 前端 `WS_EVENTS` 与 payload 类型 | `AGENTS.md` §5、§6 |
| 任何 REST 接口（路径、参数、响应结构） | `openapi.yaml` | `AGENTS.md` §5「改接口契约：同步更新 `openapi.yaml`」 |

### 事件目录与订阅建议

全部 25 个事件都是**服务端 → 客户端单向推送**，没有任何客户端上行事件（网关里没有 `@SubscribeMessage` 处理器），所有写操作一律走 REST——**包括通话信令**：客户端发起 / 接听 / 拒接 / 转发 ICE / 挂断全部是 `POST /calls/*`，`call:*` 事件只用于「对端动作通知」。事件到接收范围的速查：

| 事件 | 投递房间 | 客户端应该做什么 |
| --- | --- | --- |
| `message:new` | 普通会话：成员 `user:`；私密会话：仅两台绑定设备 `device:` | 按 `conversation_id` 过滤后按 `message.id` upsert 气泡；`type = 'call'` 的渲染为通话记录 |
| `message:edited` | 成员 `user:`（**私密会话也是 `user:`**，不走设备路由） | 按 `conversation_id` 过滤后就地覆盖气泡 |
| `message:recalled` | 成员 `user:`（私密会话同上） | 就地置 `is_recalled`，渲染「消息已撤回」灰条 |
| `message:consumed` | 成员 `user:`（私密会话同上） | 音视频焚毁消息被他端播完 / 放弃 → 切「已焚毁」态 |
| `message:destroyed` | 成员 `user:`（私密会话同上） | 就地切墓碑、清本地倒计时、不再调 reveal |
| `receipt:read` | 普通会话：成员 `user:`；私密会话：仅两台绑定设备 `device:` | 更新气泡已读态（payload 带 `user_id` 与 `last_read_message_id`） |
| `conversation:updated` | 成员 `user:`；私密会话由发消息触发的 `reason = message` 走 `device:` | 信号事件：重新拉 `GET /api/v1/conversations`（建议 500ms 防抖） |
| `announcement:new` | `user:`（解析出的目标用户：全员或指定部门） | 仅 `priority = 'urgent'` 才推送，实时弹窗；普通公告不进 WS |
| `device:added` | `user:`（该用户全部设备） | 新设备登录提醒（仅第 2 台起才发），客户端按 `device_id` 自行忽略本设备 |
| `device:removed` | 自助下线 / 管理端强制下线：`user:`；超限淘汰：`device:` | 设备已下线 → 若命中本机则清 token 跳登录页（清理清单见下文） |
| `session:conflict` | `device:`（只投给被踢 / 被提醒的那几台） | `new_device_login` 弹可关闭弹窗；`kicked_by_new_login` 弹阻断式弹窗 → 清 token → 跳登录页 |
| `device:online` / `device:offline` | `user:`（含发起变化的那台设备自己，按 `device_id` 比对） | 刷新设备管理页 / 在线绿点；`device:offline` 在该设备最后一个 socket 断开（`socket_count` 归 0）时**立即**发出，`PresenceScheduler` 只在断连事件丢失时兜底 |
| `key:changed` | `user:` | 见下文「当前不产生的事件」 |
| `app:update` | `user:`（全部 active 账号） | 按 `platform` 过滤，整数比较 `version_code` |
| `e2e:requested` | `user:`（目标用户全部设备） | 会话列表插入一条加密聊天请求，给 [接受] [拒绝] |
| `e2e:accepted` / `e2e:rejected` / `e2e:request_gone` / `e2e:closed` | `device:` | 见下文私密会话小节 |
| `call:incoming` / `call:accepted` / `call:rejected` / `call:ice` / `call:ended` | `device:`（精确投递，不发同账号其他端） | 见下文「通话信令」 |

这张表的「投递房间」列是照着 `emitConversationEvent`（[`message.service.ts`](../../src/modules/message/message.service.ts) 里的私有路由方法）与其它 service 的真实调用点核出来的，**不要照抄 `docs/websocket-events.md` 的「投递目标为会话全体成员的 `user:` 房间」**：

- `message:new`、`receipt:read`（以及 `conversation:updated` 的 `reason = message`）经过 `emitConversationEvent` 分流：`e2e_mode = 1` 的会话只 `emitToDevices` 到 `[e2e_device_a, e2e_device_b]`，普通会话才 `emitToUsers` 到全体成员。
- `message:edited` / `message:recalled` / `message:consumed` 仍直接 `emitToUsers`，`message:destroyed` 由 `BurnScheduler` 与管理端手动焚毁两条路径 `emitToUsers`，**私密会话下它们会多投给该用户未绑定的设备**。这些 payload 只含 `conversation_id` + `message_id`（无正文），客户端对「不属于当前绑定设备的私密会话事件」应静默丢弃，不要用它渲染任何列表项或提示条。

订阅通过返回取消订阅函数的 `on` 注册（页面卸载只取消订阅，不断开全局连接），连接生命周期由登录态驱动：登录成功 `connect(token)`、刷新 token `reconnect(newToken)`、退出登录 `disconnect()`。

断线重连由 socket.io 自带（指数退避，1s 起、上限 10s）。注意重连**只补连接，不补事件**：断线期间产生的事件不会被重放，客户端必须靠进入页面时拉一页历史消息（`GET /api/v1/messages/:conversationId`）来补齐；通话场景同理，重连后要用 `GET /api/v1/calls/{id}` 对齐状态。

## 消费契约：payload 里必须处理的几个特殊形状

大部分事件的 payload 就是一份实体或一个信号，但下面几类形状是契约里的硬要求，处理错会直接变成隐私或体验事故。

### 幂等与非保证顺序：收到就要能重复执行

WS 通道只承诺「尽力一次送达」，不承诺去重、不承诺跨事件的先后。客户端把所有处理函数都写成幂等、并且能容忍乱序，是契约的一部分而不是优化：

| 情形 | 为什么会发生 | 客户端必须怎么做 |
| --- | --- | --- |
| 同一事件重复到达 | 同一设备多标签各自收到一份；REST 兜底拉取与 WS 推送交叉（`message:new` 与历史分页重叠） | 一切渲染按键 upsert：消息按 `message.id`，会话按 `conversation_id`；重复的 `receipt:read` / `conversation:updated` 只是多一次幂等更新 |
| payload 引用了本地没有的实体 | `message:destroyed` 的 `message_ids` 可能包含尚未加载（或已被真删）的消息；`e2e:closed` 可能指向不在当前列表里的会话 | 找不到就静默跳过，**不要**因为它去补发请求或弹错误提示 |
| `message:new` 与 `conversation:updated(reason=message)` 乱序 | 服务端是两次独立 `emit`（`sendMessage` 里连续两次 `emitConversationEvent`） | 两个事件互不依赖：气泡靠 `message:new`，会话列表靠重新拉取，不要假设哪个先到 |
| `call:ice` 早于 `call:accepted` | 弱网下候选先于 answer 到达 | 解密后 `addIceCandidate` 失败先入本地队列，`setRemoteDescription` 完成后按序补齐 |
| 终态事件与中间事件交叉 | 重连后 REST 对齐（`GET /calls/{id}`、会话列表）与缓存事件交叠 | 终态（`call:ended`、`e2e:closed`、`message:destroyed`、`is_destroyed` 的历史消息）一旦确认，之后到达的同实体中间事件一律丢弃 |
| 私密会话被关闭与设备被踢同时发生 | `single` 踢人与超限淘汰会先关该设备的私密会话再推冲突事件 | 收到 `e2e:closed` 先做会话层清理，收到 `session:conflict`/`device:removed` 再做登录态清理，两步互不阻塞 |

### 焚毁消息一律马赛克化

焚毁消息（`burn_ttl_seconds` 非空）的 `message:new` / `message:edited` / 历史列表，推送体都经过 `maskBurnMessage()`：`content`、`file_url`、`file_name`、`file_size`、`file_original_url`、`cipher_nonce`、`cipher_text`、`sender_ephemeral_pubkey` 全部为 `null`，并带 `is_blurred: true`。`mentions` 仍然返回（成员关系元数据，不是消息内容）。

所以正确的渲染路径是：**收到 `is_blurred` 就渲染占位卡，绝不尝试用推送体渲染正文**；用户点击后调 `POST /messages/:id/reveal` 才拿到内容与 `burn_at` / `remain_seconds`，倒计时由客户端本地跑。音视频消息额外返回 `media_burn_pending`，播放完成或放弃时调 `POST /messages/:id/consume` 提前焚毁。完整的时长解析与两阶段销毁语义见 [消息发送与焚毁](../workflows/message-send-and-burn.md)。

### `message:destroyed` 是墓碑信号，不是删除确认

`message:destroyed` 的 payload 是 `{ conversation_id, message_ids[], reason, destroyed_at }`，`message_ids` 通常 1~500 条（`BurnScheduler` 按会话分组批量广播），`reason` 取 `fallback_expired | all_read | owner_dissolve | admin_dissolve | manual`。

它只表示「服务端已标记焚毁（两阶段销毁的阶段①）」——消息行与附件仍在，只是对用户不可见。客户端收到后应就地切墓碑并清掉本地倒计时，**不要**自行推断数据已被物理删除；真正的删除由客户端进会话时 `POST /messages/{conversationId}/destroy-ack` 确认，或由 `ACK_FALLBACK_DAYS` 超期兜底执行。

### `conversation:updated` 是信号，不是实体

payload 只有 `{ conversation_id, reason }`（`reason = owner_changed` 时额外带 `new_owner_id`）。`reason` 的完整枚举是 `message | created | members | info | dissolved | owner_changed | updated | subscribed | unsubscribed`，且**服务端会继续加值**——客户端对未识别的 `reason` 必须按默认逻辑刷新会话列表，不能 switch 到死。这也是「信号事件」的意义：payload 不携带会话实体，收到就重新拉 `GET /api/v1/conversations`。被移出群的用户同样会收到 `reason = 'members'`，用于把他的列表里移除该会话。

### `receipt:read` 是低频事件

只有本次标记**确实**把回执从「未读」翻成「已读」（`affected > 0`）时才广播，因此「用户每次打开聊天页」不会产生噪音事件。整会话标记时服务端会跳过未点开的焚毁消息、未查看的加密消息与已焚毁消息，所以客户端不能假设「我标记了就等于对方收到了 `receipt:read`」。`last_read_message_id` 是本次标记范围内的最后一条（有 `up_to_message_id` 上界时不是会话最后一条），可能为 `null`。

### `app:update` 用整数比较，按平台过滤

payload 与 `GET /app-versions/latest` 的 `data` 结构**完全一致**，可以复用同一个弹窗组件：

```jsonc
{
  "platform": "android",
  "version_code": 58,          // 与本地 versionCode 做整数比较
  "version_name": "5.8",       // 仅展示
  "apk_url": "/uploads/app/fenxin-android-v5.8-9b1d2c3e.apk", // 相对路径，客户端拼 baseURL
  "file_size": 18874368,
  "force": false,              // true 时弹窗不给「下次再说」
  "notes": "1. 新增 App 自更新\n2. ...",
  "published_at": "2026-09-01T03:00:00.000Z"
}
```

两条硬规则：**按 `platform` 过滤**（android 端忽略 ios 的推送），**用 `version_code` 整数比较**（`"5.10" < "5.9"` 的字符串比较会漏更新）。事件会广播给全部 `status = 'active'` 且未软删的账号，离线用户靠启动自检 `GET /api/v1/app-versions/latest?platform=android&current_code=<build>` 兜底（公开接口、限流 30 次/分/IP，已是最新或无已发布版本时 `data` 为 `null`）。同一事件可能因管理员切换强更开关而重复推送——弹窗已展示时更新内容即可，不要叠弹窗。管理员仅改 `notes` 不广播。

### `session:conflict` / `device:removed` 走设备房间

这两个事件的「踢人 / 提醒」分支走 `device:{deviceId}` 而不是 `user:{userId}`，原因是它们必须**只**命中某一台设备：把「你被踢了」推给刚登录的新设备会直接误导用户。（例外是 `device:removed` 的自助下线与管理端强制下线分支，它们走 `user:`——该用户全部设备都会收到，被删那台据此跳登录页。）私密会话事件（除 `e2e:requested`）与通话全部事件同样走 `device:`。客户端除了路由差异，还要记住自己的清理义务：

| `SESSION_POLICY` | 事件 | 期望的客户端反应 |
| --- | --- | --- |
| `allow` | 无 | — |
| `notify`（默认） | 其他设备收 `reason = 'new_device_login'` | 可关闭弹窗提示「账号在另一台设备登录」 |
| `single` | 被踢设备收 `reason = 'kicked_by_new_login'` | 阻断式弹窗 → 清 token → 跳登录页（随后 REST 请求即 401） |

payload 里的 `new_device` 带 `id`（设备行主键）、`name`、`ip`（可能为 `null`）、`at`，客户端可与本地设备 ID 比对判断「是不是自己」。`device:removed` 的 payload 只有 `{ device_id }`：自助下线、管理端强制下线走 `user:` 房间（该用户全部设备都收到，被删那台据此跳登录页），`MAX_DEVICES_PER_USER` 超限淘汰走 `device:` 精确命中被淘汰设备。

#### 被踢 / 被淘汰：客户端必须做的清理

这两种情况服务端**不会**主动断开已建立的 socket（吊销只在下次握手生效，见上文），所以「本机被踢」这件事只有客户端自己落处理。两条服务端路径（`applySessionPolicy` 的踢人/淘汰分支、`removeDevice`）都在推 `session:conflict` / `device:removed` **之前**先关闭该设备绑定的私密会话（`closeSecretChatsBoundTo(..., 'device_removed')`，会推 `e2e:closed`）并删除 `devices` 行，所以被踢端往往会先看到 `e2e:closed`。据此客户端必须：

1. **比对本地设备 ID。** `device:removed` 的 `device_id` 与 `session:conflict.new_device.id` 都是 `devices.id`（设备行主键），与本地持有的设备 ID 相等才处理；`device:removed` 走 `user:` 房间时同账号其他设备也会收到，不能无脑踢自己。
2. **命中本机时清 token 并跳登录页。** `kicked_by_new_login` 是阻断式弹窗（不可点空白关闭）→ 清 access/refresh token 与本地会话状态 → `wsService.disconnect()` → 跳登录页；此后任何 REST 请求都会 401，所以不能只靠 401 兜底，也不要在 401 之前继续发业务请求。
3. **先处理 `e2e:closed` 再做登录态清理。** 被踢设备通常先收到 `e2e:closed(trigger = 'device_removed')`，需按私密会话清理规则把会话从列表移除并清空本地明文缓存；`device:removed` / `session:conflict` 的到达顺序不保证，两个处理函数都要能独立执行。
4. **超限淘汰同理。** `MAX_DEVICES_PER_USER`（默认 5）超限时服务端按 `last_active_at` 淘汰最久未用的设备，只推 `device:removed` 给被淘汰那一台，客户端按第 2 条处理。
5. **不要等 `call:ended`。** `single` 踢人与超限淘汰只调 `closeSecretChatsBoundTo`（该路径会让私密会话里的进行中通话以 `session_closed` 结束），**不会**调 `endByDevice`；普通会话里未结束的通话只能靠 `CALL_MAX_HOURS` 清扫任务收敛。所以被踢端清理时应当自己 `pc.close()` / `track.stop()`，不要等一个不会到的 `call:ended`。

### 私密会话（Secret Chat）的事件与 REST 配对

私密会话是设备配对的，所以 5 个 `e2e:*` 事件的接收面全部按设备划分（`e2e:requested` 是唯一按用户广播的例外，因为任何一台设备都可以接受请求）：

| 事件 | 收到后做什么 |
| --- | --- |
| `e2e:requested` | 列表插入「加密聊天请求」，展示 [接受] [拒绝]；`expires_at` 默认 7 天 |
| `e2e:accepted` | 请求转正式会话；发起方记下 `peer_device_id`（本端据此拉对方公钥） |
| `e2e:rejected` | 提示「对方拒绝了私密聊天请求」，移除该请求 |
| `e2e:request_gone` | 静默移除 pending（`reason = accepted / rejected / expired / cancelled`），不弹提示以免暴露给非接受设备 |
| `e2e:closed` | **立即移除会话 + 清空本地明文缓存**，Toast「私密聊天已结束」；`trigger` 含 `user / device_removed / admin / logout / device_change / device_gone` |

这些事件对应的 REST 面是 `/conversations` 下的 e2e 端点（`e2e-request`、`e2e-accept`、`e2e-reject`、`e2e-close`、`e2e-close-all`、`GET e2e-mine`），对端公钥用 `GET /keys/device/{conversationId}` 取（返回 `user_id` / `device_id` / `identity_pubkey` / `updated_at`）。私密会话的消息读写按 JWT 里的 `deviceId` 鉴权，非绑定设备一律 403，错误体里的业务码字符串不会透出（见「错误封套」一节）。模型与关闭语义见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md) 与 [私密会话端到端加密流程](../workflows/secret-chat-e2e.md)。

#### 私密会话关闭：客户端必须做的清理

`e2e:closed` 到达的含义是**服务端已经物理删除**（会话行、消息、回执、墓碑、附件一并删掉，不留 closed 状态），所以客户端不能只把它当一条 Toast：

1. **从会话列表移除这条会话**，不是置灰、不是留空壳——服务端已经没有这行数据，留着只会让下一次点击得到 404。正在打开该会话的聊天页要立刻关闭。
2. **清空本地明文缓存**：已解密的消息正文、缓存的附件/缩略图、`revokeObjectURL` 出来的本地 URL、本地消息列表与未读计数，全部丢弃；不要为了「历史回溯」保留副本（服务端零残留，客户端也不该有）。
3. **清理进行中的媒体与通话状态**：`closeSecretChat` 内部先 `endByConversation('session_closed')` 再广播，所以正在通话的双方会**先收到 `call:ended(session_closed)`、再收到 `e2e:closed`**；两条各自完成清理（前者 `pc.close()` + `track.stop()`，后者清会话），不要互相等待。
4. **按 `trigger` 决定文案、不要用它判断要不要清数据**：`user / logout / admin / device_removed / device_change / device_gone` 六种原因都必须执行上面三步，`trigger` 只影响提示语（例如 `device_gone` = 绑定设备超过 `E2E_DEVICE_GONE_DAYS`（默认 7 天）未上线被服务端自动结束）。
5. **对端设备也会收到**：`e2e:closed` 按 `device:` 房间投给两台绑定设备，对方的绑定设备同样需要移除会话并清缓存——不要以为这是「只给本机」的事件。
6. **pending 走 `e2e:request_gone`**：撤回、拒绝、过期（`reason = accepted/rejected/expired/cancelled`）只要求静默移除请求条目，不弹提示；若 `accept`/`reject` 返回 404（会话已被对方关闭或已过期），同样把该 pending 从列表移除而不是重试。

### 当前不产生的事件

`key:changed` 的常量、payload 与映射表都还在，但**服务端没有任何发射点**：它原先由用户级 `uploadIdentityKey()` 触发，而 V6.2 把密钥模型改成 `(user_id, device_id)` 粒度的 `device_keys`，`POST /keys/device` 的轮换分支只记日志不广播。仓库里的 `docs/TOFU_FRONTEND.md` 是针对已下线的 `POST /keys` / `GET /keys/{userId}` / `POST /keys/query` 的旧设计（README 仍保留旧描述），不要照它接。**因此客户端不要依赖 `key:changed` 做公钥变更告警**；公钥一致性只能靠主动调用设备级密钥接口比对。

同理，`docs/websocket-events.md` 已经补齐了 `message:consumed` 与 5 个 `call:*` 事件，但仍有落后于实现的地方——这些是「文档没跟上代码」，不是契约本身：

| 文档位置 | 文档写的 | 代码实际 |
| --- | --- | --- |
| 事件总览表 | 缺 `announcement:new` 行 | 紧急公告会推 `announcement:new`（仅 `priority = 'urgent'`） |
| 事件总览表 / `conversation:updated` | `reason` 只有 `message / created / members / info` | 还有 `dissolved / owner_changed / updated / subscribed / unsubscribed`（频道相关在 channel service 触发） |
| 事件总览表 / 投递目标 | 「推送目标为会话全体成员的 `user:{userId}` 房间」 | `message:new`、`receipt:read`、`conversation:updated(message)` 对私密会话走 `device:`；`session:conflict`、`e2e:*`、`call:*` 全部走 `device:` |
| 事件总览前的一句 | 「所有事件 payload 均携带 `conversation_id`」 | `announcement:new`、`device:added`、`device:removed`、`device:online`、`device:offline`、`app:update`、`key:changed`、`session:conflict` 都不带 |
| 连接与鉴权小节 | 只写了自动加入 `user:{userId}` | 握手同时加入 `device:{deviceId}`（`device:` 房间只在文末注里提了一句） |
| `key:changed` | 仍按用户级 `POST /keys` / `GET /keys/:userId` 描述，注入点表仍列 `KeysService.uploadIdentityKey` | 该事件已无任何发射点，密钥改为设备级 `device_keys` |
| `e2e:closed` | `trigger` 只有 `user / device_removed / admin` | 六种，另有 `logout / device_change / device_gone` |
| 注入点表 | 没有 `CallService`、`BurnScheduler`、`E2eService`、`AuthService`、`AnnouncementService`、`PresenceScheduler` 的行 | 这些 service 都是真实发射点 |

**冲突时以 `events.types.ts` 的映射表和各业务 service 里真实的 `emitToUsers` / `emitToDevices` 调用点为准**，并按 `AGENTS.md` §5 / §6 把文档补齐——两边都要改，别只改代码。

## 通话信令（V7.0）：五个 `call:*` 事件与 `/calls` REST 面的配对

通话是本系统中**唯一「REST 上行 + WS 下行」成对使用**的功能：客户端永远不通过 socket 发信令（网关没有上行处理器），所有动作是 `POST /calls/*`，服务端把动作结果以 `call:*` 事件推给**对端的那一台设备**。媒体本身走 WebRTC DTLS-SRTP（1:1 直连或 TURN 中继）；`payload`（SDP / ICE）是客户端用 `call_key` 加密的 blob，服务端不解析。加密边界（`call_key` 派生、`fp_mac` 为什么服务端算不出来）见 [通话加密边界](../concepts/call-encryption-boundary.md)，TURN 凭据形态见 [TURN/STUN 与 coturn](./turn-stun-coturn.md)。

```mermaid
sequenceDiagram
    autonumber
    participant CA as 主叫客户端
    participant SRV as CallController 与 CallService
    participant WS as EventsGateway
    participant CB as 被叫客户端
    CA->>SRV: 取 TURN 与 STUN 配置
    SRV-->>CA: urls 与临时凭据
    CA->>SRV: 发起通话 带 eph_pub fp_mac payload
    SRV->>WS: emitToDevices 推送 incoming
    WS-->>CB: 只命中被叫那台设备
    CB->>CB: 复算 call_key 并校验 fp_mac
    alt fp_mac 不匹配
        CB->>SRV: 直接挂断
    else 校验通过
        CB->>CB: 解密 offer 后 setRemoteDescription 并生成 answer
        CB->>SRV: 接听 带 eph_pub fp_mac payload
        SRV->>WS: emitToDevices 推送 accepted
        WS-->>CA: 只命中主叫设备
        CA->>CA: 先校验 fp_mac 再 setRemoteDescription
        CB->>SRV: 逐个转发 ICE 候选
        SRV->>WS: emitToDevices 推送 ice
        WS-->>CA: 只命中对端设备
        CA->>SRV: 挂断
        SRV->>WS: emitToDevices 推送 ended
        WS-->>CB: 同时命中双方设备
    end
```

上图对应源码里的五个注入点：每条 `call:*` 都是 `emitToDevices` 打到具体的 `device:` 房间（`call:ended` 一次打两台——主叫与被叫各一台），没有任何一条走 `user:` 广播。

### 事件与投递目标

| 事件 | 谁发 | 投给谁 | payload 关键字段 |
| --- | --- | --- | --- |
| `call:incoming` | `POST /calls` | 被叫的**那一台**设备（私密会话为另一台绑定设备） | `call_id`、`conversation_id`、`kind`、`from_user{id,display_name}`、`eph_pub`、`fp_mac`、`payload`、`created_at` |
| `call:accepted` | `POST /calls/:id/accept` | 主叫设备 | `call_id`、`eph_pub`、`fp_mac`、`payload`（加密 answer）、`at` |
| `call:rejected` | `POST /calls/:id/reject` 或振铃超时 | 主叫设备 | `call_id`、`reason = decline \| busy \| timeout`、`at` |
| `call:ice` | `POST /calls/:id/ice` | 对端设备（`from_device_id` 标明来源端） | `call_id`、`from_device_id`、`payload`、`at` |
| `call:ended` | `POST /calls/:id/hangup`、设备下线、私密会话关闭、超时兜底 | 双方设备各一台 | `call_id`、`reason`、`duration_seconds`（未接通为 `null`）、`at` |

由此推出两条容易被误实现的结论：**本机不会收到自己触发的信号事件**（接听方不会收到 `call:accepted`，发起方不会收到自己的 `call:incoming`），所以这些动作的本地状态必须由 HTTP 响应（`CallSignalAck`）驱动，而不是等 WS 回声；**同一个账号的其他设备也不会收到**，即通话不支持多端同响。

### 顺序不变量：先验 `fp_mac`，再 `setRemoteDescription`

payload 字段顺序无所谓，但**处理顺序是安全不变量**。下表六条来自 `docs/CALL_FRONTEND_REFERENCE.md` §7，属于**前端仓库（`fenxin`）的实现职责**——本仓库 `src/` 里没有 `RTCPeerConnection`、没有 WebCrypto、没有 `call_key` 派生调用，只声明 `CALL_KEY_INFO` / `callKeySalt()` 这两个常量供前端对齐，因此这些行为无法在本仓库审查或测试：

| # | 客户端必须做对的事 | 为什么 |
| --- | --- | --- |
| 1 | **先校验 `fp_mac`，通过后才 `setRemoteDescription`**；比较用常量时间（长度不等直接 `false`，否则逐字符 XOR 累积），不要用 `===` 提前返回 | 服务端只透传 `fp_mac`，它能被替换——不校验就等于把信令服务器当成可信中间人 |
| 2 | `call_key` 的 salt 用 `conversationId + ':' + 主叫 eph_pub`，**不用 `call_id`** | `POST /calls` 的 body 里 `fp_mac` / `payload` 都依赖 `call_key`，而 `call_id` 要等该接口返回才有——用 `call_id` 会死循环 |
| 3 | 私密会话只在两台绑定设备上接听 | 后端已按 `e2e_device_a/b` 选被叫设备，非绑定设备调 accept/reject 直接 403 |
| 4 | 收到 `call:ended`、主动挂断、拒接、超时都要 `pc.close()` + `track.stop()` + `revokeObjectURL` | 否则麦克风/摄像头常驻，这是通话模块最常见的线上事故 |
| 5 | `call:ice` 解密后 `addIceCandidate` 失败/乱序时先入本地队列，`setRemoteDescription` 完成后按序补齐 | 弱网下 ICE 常常先于 answer 到达；丢掉即连接失败 |
| 6 | 移动端后台需要原生保活（Capacitor 插件） | WebView 进入后台会被挂起，振铃收不到 |

补充一条客户端自保：`fp_mac` 校验失败时应当 `POST /calls/:id/hangup` 结束这通电话并给用户明确提示，不要静默丢弃——服务端不会因为「对方校验失败」而改变状态。

### 服务端侧的收尾语义（决定客户端要处理哪些边界）

- **一次性投递、无补发。** 和所有事件一样，`call:*` 不重放，也没有 ack。重连、切前后台、多标签场景下必须用 `GET /api/v1/calls/{id}`（参与者可查，返回 `state` / `end_reason` / `duration_seconds`）对齐，不要靠事件序列推断。
- **`call:rejected` 只推主叫设备，且不额外推 `call:ended`。** 拒接、忙线、振铃超时这三条路径都只发 `call:rejected`（超时把状态记 `missed`），**被叫端不会收到任何超时通知**——被叫的振铃 UI 必须自己按 `CALL_RING_TIMEOUT_SECONDS`（默认 45s）本地收铃。反过来说，主叫端收到 `call:rejected` 后应自己清理 PeerConnection，不要等 `call:ended`。
- **`call:ended` 的 `reason` 不等于「谁挂断」。** 除了 `hangup`，还可能是 `peer_offline`（对方设备被下线 / 被踢）、`session_closed`（私密会话被关闭）、`timeout`（通话超过 `CALL_MAX_HOURS` 默认 4h 被清扫任务结束）；类型定义里还有 `reject`，但当前没有调用点会传。UI 文案按 `reason` 分支，不要假设是对端点了挂断。
- **`hangup` 幂等。** 对已结束的通话重复 `POST /calls/:id/hangup` 返回 200 + 当前状态，客户端可以在任何清理路径里无脑调用一次。
- **通话记录是一条消息。** 每次结束（含未接听、已拒接）服务端会以主叫身份写一条 `type = 'call'` 的摘要消息（如 `语音通话 · 01:23` / `视频通话 · 未接听`），经 `message:new` 送达并在历史消息里可见；它随会话焚毁或私密会话关闭一起物理删除。**`POST /messages` 的 DTO 只接受 `text/image/voice/video/file`**，`call` 类型只能由服务端产生——客户端渲染即可，不要实现「发送通话记录」。

### `/calls` REST 面

| 方法 | 路径 | 限流（每 IP 每分钟） | 说明 |
| --- | --- | --- | --- |
| `POST` | `/api/v1/calls` | 10 | 发起通话；body 需要 `conversation_id`、`kind`、`eph_pub`、`fp_mac`、`payload`，可选 `to_device_id` |
| `POST` | `/api/v1/calls/{id}/accept` | 30 | 只有被叫的那台设备可调用；body `eph_pub`、`fp_mac`、`payload` |
| `POST` | `/api/v1/calls/{id}/reject` | 30 | body `reason` 取 `decline`（默认）或 `busy` |
| `POST` | `/api/v1/calls/{id}/ice` | 200 | body `payload`；服务端原样转给对端设备 |
| `POST` | `/api/v1/calls/{id}/hangup` | 30 | body `reason` 取 `hangup`（默认）或 `session_closed`；已结束则幂等返回 |
| `GET` | `/api/v1/calls/turn-credentials` | 6 | ICE 服务器配置；TURN 凭据 1 小时有效，长通话需重取 |
| `GET` | `/api/v1/calls/{id}` | 120 | 查询通话状态（重连 / 多标签 / 超时兜底对齐用） |

客户端不可协商的几条形状约束：

- **设备身份一律来自 JWT，body 里传设备 ID 无效。** 发起方设备 = token 里的 `deviceId`；接听/拒接只能由被叫那台设备发起（否则 403）。`to_device_id` 只是「指定被叫设备」的可选提示，服务端仍会校验归属与在线态。
- **payload 是 base64 字符串，有长度上限。** SDP 上限 64KB（base64 后约 87KB 字符），单批 ICE 上限 8KB；超限是 400 参数错误，不是被截断。ICE 走 trickle 时注意 200 次/分 的限流，突发候选要批量或排队，不要每个候选硬重试。
- **响应是 `CallSignalAck { call_id, state, pending }`，不是对端信息。** 真正的对端 SDP / ICE 只会从 WS 到；`state` 取 `ringing | active | ended | rejected | missed`。
- **`POST /calls` 实际返回 201。** 该路由没有 `@HttpCode(200)`（其余信令路由都有），而 `openapi.yaml` 的 `/calls` 只声明了 `'200'`——**判成功只看封套里的 `code === 0`**，不要把「发起成功」硬编码成 `status === 200`（细节见 [请求管线](../architecture/request-pipeline.md)）。
- **TURN 可能没有。** `GET /calls/turn-credentials` 在未配置 TURN 时仍返回 200，但 `turn_enabled = false`、`username` / `credential` 为 `null`、`ttl = 0`，此时只有 STUN（可能为空数组，仅 host 候选）。客户端应提示「当前网络可能无法建立通话」但仍尝试直连，而不是把通话按钮禁用。

## REST 面：基址、封套与分页

| 项 | 取值 |
| --- | --- |
| 基址 | `http://<host>:9091/api/v1`（全局前缀写死在 `setGlobalPrefix('api/v1')`） |
| 认证 | `Authorization: Bearer <access_token>`；refresh token 走独立密钥 + `type: 'refresh'` 标记，不能当 access token 用 |
| 成功封套 | `{ "code": 0, "message": "ok 或接口自定义文案", "data": <业务数据或 null> }` |
| 失败封套 | `{ "code": <HTTP 状态码>, "message": "<描述>" }` |
| 分页 | `page`（默认 1）、`pageSize`（默认 20，最大 200；通讯录默认 50） |
| 时间 | 请求 ISO8601；响应为服务端 datetime / ISO8601 字符串；业务 ID 一律 UUID v4 |

客户端判断成功**只看 `code === 0`**；`data` 为 `undefined` 时被归一成 `null`，所以 `data: null` 一定存在，不需要 `'data' in res` 分支。参数校验失败时多条错误用 `"; "` 拼接在 `message` 里。

错误封套里有个容易踩的点：**业务错误码字符串不会出现在响应体里**。`ForbiddenException({ code: 'E2E_NOT_BOUND_DEVICE', message })` 或 `ConflictException({ code: 'CALL_BUSY', message })` 里的 `code` 被 `HttpExceptionFilter` 丢弃，只保留 HTTP 状态码与 `message`。所以客户端实际能分支的只有状态码（401 → 跳登录页，403 → 无权限/强制改密，409 → 忙线/对端离线/状态已变，429 → 限流退避）。`FORCE_CHANGE_PASSWORD`、`CALL_BUSY`、`CALL_PEER_OFFLINE` 这类语义只能靠状态码结合上下文推断。要真正按码分支，需要改过滤器透出 `errorCode` —— 那是破坏性契约变更，必须同时改前端与 `openapi.yaml`。

限流是全局面包屑：默认 300 次/分/IP，敏感接口逐条收紧（登录 5/分、心跳 60/分、密钥上传 5/分、App 版本检查 30/分、发版 5/分、上传 30/分、通话信令见上表）。客户端要把 429 当正常退避信号，而不是错误弹窗。

### 一次性通知与轮询的取舍

服务端**没有**事件补发机制（无 offset、无 ack、无重放），所以每个事件都必须有一条可重放的 REST 兜底：

| 需要最终一致的视图 | 实时通道 | 断线 / 冷启动兜底 |
| --- | --- | --- |
| 会话列表 | `conversation:updated` | `GET /api/v1/conversations` |
| 聊天页消息 | `message:new` / `edited` / `recalled` / `destroyed` | `GET /api/v1/messages/:conversationId`（`before` 游标分页，`include_destroyed=1` 取墓碑） |
| 有更新版本 | `app:update` | `GET /api/v1/app-versions/latest` |
| 设备在线态 | `device:online` / `device:offline` | `GET /api/v1/presence/online`、`GET /api/v1/presence/users?ids=…`、`GET /api/v1/presence/me` |
| 已读态 | `receipt:read` | `GET /api/v1/messages/{id}/receipt` |
| 通话状态 | `call:incoming` / `accepted` / `rejected` / `ice` / `ended` | `GET /api/v1/calls/{id}`；TURN 凭据过期后重取 `GET /api/v1/calls/turn-credentials` |

心跳是另一个必须客户端配合的契约：`POST /api/v1/auth/devices/{deviceId}/heartbeat`（路径参数是 `devices.id`，不是指纹），App 前台每 45~60 秒一次，返回 `{ server_time, online_ttl }`；**不调心跳也不保持 WS 的设备会在 `ONLINE_TTL_SECONDS`（默认 150s）后被判离线**，进而导致别人发给它的消息走离线推送而不是 WS，**通话也会被拒（`CALL_PEER_OFFLINE`）**。`server_time` 用于校准本地倒计时（焚毁倒计时以服务端时间为准）。设备与在线状态的完整状态机见 [设备与在线状态](../concepts/devices-and-presence.md)。

## 对外文档面：Swagger 与手工维护的 `openapi.yaml`

Swagger 只在 `SWAGGER_ENABLED === 'true'` 时挂载（生产应关闭），入口是 `/api-docs`（**不带 `/api/v1` 前缀**，因为 `SwaggerModule.setup('api-docs', ...)` 在全局前缀之外）。装配逻辑在 `bootstrap()`：

```ts
if ((process.env.SWAGGER_ENABLED || 'false') === 'true') {
  const openapiPath = path.resolve(process.cwd(), 'openapi.yaml');
  if (fs.existsSync(openapiPath)) {
    doc = yaml.load(fs.readFileSync(openapiPath, 'utf-8')); // 优先：手工维护的完整中文文档
  } else {
    doc = SwaggerModule.createDocument(app, config);        // 回退：装饰器自动生成
  }
  SwaggerModule.setup('api-docs', app, doc, { customSiteTitle: '焚信 API 文档' });
}
```

关键事实：**`openapi.yaml` 是手工维护的契约记录，不是从装饰器生成的。** 它以源码为准核对过，每个接口逐字段中文描述。当前 `info.version` 是 **`3.0.0`**（`openapi: 3.0.3` 是文档格式版本，两者不同）。控制器上的 `@ApiTags` / `@ApiProperty` 只服务于「文件缺失时的回退路径」，不是文档真源。因此：

- 改任何接口（路径、参数、响应结构、状态码）**必须同时改 `openapi.yaml`**（`AGENTS.md` §5/§6），否则 `/api-docs` 会展示一份过时的契约，而这份契约是外部对接方唯一能读的东西。
- 若误删了 `openapi.yaml`，服务不会崩，但 `/api-docs` 会静默退化成装饰器自动生成的简版文档——接口还在，逐字段中文说明全没了。这是一个容易在「清理仓库根目录」时踩到的坑。
- `openapi.yaml` 的 `servers` 是示例值（`http://localhost:9091/api/v1`），部署时需按实际域名替换。

`openapi.yaml` 覆盖的是 REST 面；**WebSocket 不在它的描述范围内**（文件里没有任何 socket.io 定义，`call:incoming` 之类只出现在描述文字里）。WS 契约的唯一人读文档是 `docs/websocket-events.md`，唯一机器可读源是 `src/modules/events/events.types.ts`。客户端对接 WS 时应当直接看 `events.types.ts` 的接口定义。

读取这份契约时有三个已知的错位，不要被它们带偏：

| 位置 | 现象 | 正确做法 |
| --- | --- | --- |
| 文件头描述区 | 变更摘要最新一条是 `v2.8.0`，**没有 `v3.0.0` 条目**（通话是直接补进路径与 `通话` tag 的） | 看 `通话` tag 与 `/calls/*` 路径本身，不要在文件头找通话变更说明 |
| `POST /calls` 的 responses | 只声明 `'200'`，实际返回 201（该路由未加 `@HttpCode`） | 用封套 `code === 0` 判成功 |
| `Message.type` 枚举（多处） | 只有 `text/image/voice/video/file`，缺通话记录用的 `call` | 以 `message:new` 里实际出现的 `type` 为准，客户端按 `call` 渲染 |

App 版本自检接口的文档形态可以作为「契约怎么写」的范例：`GET /app-versions/latest` 在 `openapi.yaml` 里被显式标注 `security: []`（公开接口）、参数与 `data` 的每个字段都有中文描述与示例、并写明了「版本比较用整数 `version_code`」这条规则。客户端实现应以这段文档为准，而不是以 README 里的接口概览表为准。

## 集成侧的失败模式清单

按「客户端会怎么坏」整理，这些都是契约层面而非实现层面的事故：

| 症状 | 根因 | 客户端侧的正确做法 |
| --- | --- | --- |
| token 刷新后 WS 一直重连失败 | 自动重连沿用旧 `auth.token` | 刷新后 `disconnect()` 再用新 token `connect()` |
| 账号被停用 / 设备被下线后仍能收推送 | 吊销只在握手时校验，已建连不主动断 | 监听 `device:removed` / `session:conflict`，并在 REST 401 时统一跳登录页 |
| 断线一段时间后聊天页缺消息 | 事件不重放 | 进页面拉一页历史；重连成功后也重新拉一次 |
| 断线后通话界面卡在「通话中」 | `call:*` 不重放 | 重连后 `GET /calls/{id}` 对齐，`state` 已终结即清理 |
| 通话被信令服务器 MITM | 拿到 SDP 就先 `setRemoteDescription`，或用了非常量时间的字符串比较 | 先校验 `fp_mac`（常量时间）再 `setRemoteDescription` |
| 通话连不通（弱网下无候选） | ICE 早于 answer 到达被丢弃 | `addIceCandidate` 失败先缓存，`setRemoteDescription` 后补齐 |
| 挂断后麦克风仍占用 | 只隐藏了 UI，没有 `pc.close()` / `track.stop()` | 所有结束路径（含 `call:ended`、拒接、超时）统一走清理函数 |
| 主叫端振铃永不停、被叫端 UI 卡死 | 以为超时会广播 | 主叫收 `call:rejected(timeout)`；被叫自己按 45s 本地收铃；都用 `GET /calls/{id}` 兜底 |
| 接听方等不到自己的 `call:accepted` | 事件只投对端设备 | 本地状态由 `accept` 的 HTTP 响应驱动 |
| 焚毁消息在通知/列表里露出正文 | 客户端没按 `is_blurred` 走占位卡 | `is_blurred === true` 一律渲染占位，内容只从 `reveal` 响应取 |
| 改密前的账号仍收到全部推送 | WS 不检查 `force_change_pwd` | 以 REST 403（`FORCE_CHANGE_PASSWORD`）驱动改密页跳转 |
| 新的 `conversation:updated.reason` 被忽略 | 客户端 switch 了固定枚举 | 未识别 `reason` 按默认刷新处理 |
| 新设备登录后自己弹出「账号在另一台设备登录」 | 误把 `session:conflict` 当用户级事件 | 比对 `new_device.id` 与本地设备 ID，是自己就忽略 |
| 被踢设备仍停在聊天页、继续发请求 | 只处理了 REST 401，没处理 `session:conflict` / `device:removed` | 命中本机即清 token → `disconnect()` → 跳登录页（清理清单见上文） |
| 踢人后麦克风/摄像头一直占用 | 等一个不会到的 `call:ended`（踢人与淘汰路径不调 `endByDevice`） | 被踢端自己走清理函数 `pc.close()` + `track.stop()` |
| 私密会话关闭后列表里留着空壳会话 | 只弹了 Toast，没移除会话也没清本地明文缓存 | `e2e:closed` → 移除会话 + 清缓存 + 关闭聊天页 |
| 私密会话的推送泄露到未绑定设备 | 客户端自行用 `user:` 语义渲染 | `e2e:*` 事件只处理绑定设备上下文，`e2e:closed` 必须清本地缓存 |
| 通话 `/calls` 请求被 429 | ICE 候选逐条硬重试 | 按限流排队（200 次/分）、429 退避而不是弹错 |
| `/api-docs` 与实际行为不一致 | 改了接口没改 `openapi.yaml` | 提交前按 `AGENTS.md` §5 检查 |

## 相关页面

- 服务端为什么这样发事件（房间、注入点、失败隔离）：[实时事件网关](../architecture/realtime-events.md)
- 设备登录策略（`SESSION_POLICY`）、下线与吊销的完整生命周期：[认证与设备会话](../workflows/auth-and-device-sessions.md)
- 私密会话从请求、绑定到关闭的完整流程：[私密会话端到端加密流程](../workflows/secret-chat-e2e.md)
- 通话的服务端状态机与收尾路径：[通话信令流程](../workflows/call-signaling.md)
- 通话的加密边界（`call_key` 派生、`fp_mac`、服务端零密钥）：[通话加密边界](../concepts/call-encryption-boundary.md)
- TURN/STUN 与 coturn 的部署与降级矩阵：[TURN/STUN 与 coturn](./turn-stun-coturn.md)
- REST 鉴权、限流、响应封套与错误码的实现：[请求管线](../architecture/request-pipeline.md)
- 设备心跳、在线状态与吊销的完整语义：[设备与在线状态](../concepts/devices-and-presence.md)
- 焚毁消息的马赛克、倒计时与两阶段销毁：[消息发送与焚毁](../workflows/message-send-and-burn.md)
- 私密会话的设备配对与关闭语义：[私密会话与设备绑定](../concepts/secret-chat-device-binding.md)
- 离线推送这条并行通道的对外契约：[离线推送（极光）](./push-jpush.md)
- 附件与 APK 的下载地址形态：[上传与静态资源](./upload-and-storage.md)
