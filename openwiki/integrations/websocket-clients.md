---
type: integration
title: 客户端集成契约 — WS 握手、事件消费与对外 API 面
description: 客户端要接入焚信需要遵守的外部契约：socket.io 的连接参数与握手鉴权、事件名与 payload 的前端镜像要求、各类事件必须如何渲染（马赛克、墓碑、设备房间），以及 REST 基址、响应封套、OpenAPI 文档面与版本自检接口。
tags: [integration, websocket, socket.io, client-contract, openapi, swagger, app-version, versioning]
verified:
  - by: openwiki/0.9.0
    at: 2026-11-10T06:51:51.918Z
sources:
  - id: openwiki-source-8037e2358a2c4f9b2c722a11
    resource: repo://AGENTS.md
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
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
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
  - id: openwiki-source-84b4e934c1875b5c6425f125
    resource: repo://src/modules/message/message.controller.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-bc657f10a08e1b3990f1cbdd
    resource: repo://src/modules/presence/presence.controller.ts
generated: { by: "openwiki/0.9.0", at: "2026-11-10T06:51:51.918Z" }
---

# 客户端集成契约 — WS 握手、事件消费与对外 API 面

这一页只讲**客户端能看到、且必须遵守**的那部分：怎么连、连上之后会收到什么、收到之后应该怎么渲染，以及 REST / 文档 / 版本自检这几个对外面的入口。服务端内部为什么这么发（房间模型、注入点、推送失败隔离、在线状态机）不在本页展开，见 [实时事件网关](../architecture/realtime-events.md)、[设备与在线状态](../concepts/devices-and-presence.md) 与 [请求管线](../architecture/request-pipeline.md)。

有一条贯穿全页的前提：**这个仓库不做向后兼容**。前端与后端由同一团队同版本发版，接口结构可以直接改、旧接口可以直接删（`AGENTS.md` §2），唯一红线是「登录 → 设备注册 → 会话列表 → 发消息 → 收消息(WS) → 已读 → 拉历史 → 退出登录」这条主链路必须立即可用。所以下面这些契约的正确含义是「当前版本唯一的正确姿势」，而不是「历史兼容承诺」。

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

连上之后 socket 自动加入两个房间 `user:{userId}` 与 `device:{deviceId}`，客户端不需要（也不能）自己 join。`device:{deviceId}` 里的 `deviceId` 是 `devices.id`（行主键），不是客户端生成的设备指纹 `devices.device_id`——这个区分在 `device:online` / `device:offline` 的 payload 里同样成立。

## 事件契约：前端必须镜像的清单

事件名常量 `WS_EVENTS`、payload 接口与 `WsEventPayloadMap` 类型映射都在 [`events.types.ts`](../../src/modules/events/events.types.ts)，文件头明确写着：**与前端 WS 模块（`fenxin-app/src/services/ws.ts` 的 `WS_EVENTS`）保持一致，勿单独改动一侧。**

这条「镜像」要求不是风格偏好，而是契约本身的形态：事件名是裸字符串，服务端与客户端之间没有 schema 生成、没有握手协商版本。服务端改一个名字或改一个字段，唯一的同步机制就是这次人工对齐。`emitToUsers` / `emitToDevices` 是泛型 `<E extends WsServerEvent>`，第三参类型由 `WsEventPayloadMap[E]` 推出，所以**服务端新增事件必须同时补常量、payload 接口和映射表**（否则编译期报错），而前端那一侧没有任何编译期保护。

改动流程固定为两处同步：

| 改了什么 | 必须同步 | 依据 |
| --- | --- | --- |
| WS 事件名 / payload / 触发时机 | `docs/websocket-events.md` + 前端 `WS_EVENTS` 与 payload 类型 | `AGENTS.md` §5、§6 |
| 任何 REST 接口（路径、参数、响应结构） | `openapi.yaml` | `AGENTS.md` §5「改接口契约：同步更新 `openapi.yaml`」 |

### 事件目录与订阅建议

全部 20 个事件都是**服务端 → 客户端单向推送**，没有任何客户端上行事件（网关里没有 `@SubscribeMessage` 处理器），所有写操作一律走 REST。事件到接收范围的速查：

| 事件 | 房间 | 客户端应该做什么 |
| --- | --- | --- |
| `message:new` / `message:edited` | `user:`（私密会话为 `device:`） | 按 `conversation_id` 过滤后插入 / 就地覆盖气泡 |
| `message:recalled` | 同上 | 就地置 `is_recalled`，渲染「消息已撤回」灰条 |
| `message:consumed` | 同上 | 音视频焚毁消息被他端播完 / 放弃 → 切「已焚毁」态 |
| `message:destroyed` | 同上 | 就地切墓碑、清本地倒计时、不再调 reveal |
| `receipt:read` | 同上 | 更新气泡已读态（payload 带 `user_id` 与 `last_read_message_id`） |
| `conversation:updated` | 同上 | 信号事件：重新拉 `GET /api/v1/conversations`（建议 500ms 防抖） |
| `announcement:new` | `user:` | 仅 `priority = 'urgent'` 时实时弹窗，普通公告不发 WS |
| `device:added` | `user:` | 新设备登录提醒（客户端按 `device_id` 自行忽略本设备） |
| `device:removed` | `user:` 或 `device:` | 设备已下线 → 若命中本机则清 token 跳登录页 |
| `session:conflict` | `device:` | `new_device_login` 弹可关闭弹窗；`kicked_by_new_login` 弹阻断式弹窗并跳登录页 |
| `device:online` / `device:offline` | `user:` | 刷新设备管理页 / 在线绿点 |
| `key:changed` | `user:` | 见下文「当前不产生的事件」 |
| `app:update` | `user:`（全部 active 账号） | 按 `platform` 过滤，整数比较 `version_code` |
| `e2e:requested` | `user:`（目标用户全部设备） | 会话列表插入一条加密聊天请求，给 [接受] [拒绝] |
| `e2e:accepted` / `e2e:rejected` / `e2e:request_gone` / `e2e:closed` | `device:` | 见下文私密会话小节 |

订阅通过返回取消订阅函数的 `on` 注册（页面卸载只取消订阅，不断开全局连接），连接生命周期由登录态驱动：登录成功 `connect(token)`、刷新 token `reconnect(newToken)`、退出登录 `disconnect()`。

断线重连由 socket.io 自带（指数退避，1s 起、上限 10s）。注意重连**只补连接，不补事件**：断线期间产生的事件不会被重放，客户端必须靠进入页面时拉一页历史消息（`GET /api/v1/messages/:conversationId`）来补齐。

## 消费契约：payload 里必须处理的几个特殊形状

大部分事件的 payload 就是一份实体或一个信号，但下面几类形状是契约里的硬要求，处理错会直接变成隐私或体验事故。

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

这两个事件（以及私密会话全部事件）走 `device:{deviceId}` 而不是 `user:{userId}`，原因是它们必须**只**命中某一台设备：把「你被踢了」推给刚登录的新设备会直接误导用户。客户端对此不需要特殊代码，但要理解行为差异：

| `SESSION_POLICY` | 事件 | 期望的客户端反应 |
| --- | --- | --- |
| `allow` | 无 | — |
| `notify`（默认） | 其他设备收 `reason = 'new_device_login'` | 可关闭弹窗提示「账号在另一台设备登录」 |
| `single` | 被踢设备收 `reason = 'kicked_by_new_login'` | 阻断式弹窗 → 清 token → 跳登录页（随后 REST 请求即 401） |

payload 里的 `new_device` 带 `id`（设备行主键）、`name`、`ip`（可能为 `null`）、`at`，客户端可与本地设备 ID 比对判断「是不是自己」。`device:removed` 的 payload 只有 `{ device_id }`：自助下线、管理端强制下线走 `user:` 房间（该用户全部设备都收到，被删那台据此跳登录页），`MAX_DEVICES_PER_USER` 超限淘汰走 `device:` 精确命中被淘汰设备。

### 私密会话（Secret Chat）的事件与 REST 配对

私密会话是设备配对的，所以 5 个 `e2e:*` 事件的接收面全部按设备划分（`e2e:requested` 是唯一按用户广播的例外，因为任何一台设备都可以接受请求）：

| 事件 | 收到后做什么 |
| --- | --- |
| `e2e:requested` | 列表插入「加密聊天请求」，展示 [接受] [拒绝]；`expires_at` 默认 7 天 |
| `e2e:accepted` | 请求转正式会话；发起方记下 `peer_device_id`（本端据此拉对方公钥） |
| `e2e:rejected` | 提示「对方拒绝了私密聊天请求」，移除该请求 |
| `e2e:request_gone` | 静默移除 pending（`reason = accepted / rejected / expired / cancelled`），不弹提示以免暴露给非接受设备 |
| `e2e:closed` | **立即移除会话 + 清空本地明文缓存**，Toast「私密聊天已结束」；`trigger` 含 `user / device_removed / admin / logout / device_change / device_gone` |

这些事件对应的 REST 面是 `/conversations` 下的 e2e 端点（`e2e-request`、`e2e-accept`、`e2e-reject`、`e2e-close`、`e2e-close-all`、`GET e2e-mine`），对端公钥用 `GET /keys/device/{conversationId}` 取（返回 `user_id` / `device_id` / `identity_pubkey` / `updated_at`）。私密会话的消息读写按 JWT 里的 `deviceId` 鉴权，非绑定设备一律 403，错误体里的业务码字符串不会透出（见「错误封套」一节）。模型与关闭语义见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)。

### 当前不产生的事件

`key:changed` 的常量、payload 与映射表都还在，但**服务端没有任何发射点**：它原先由用户级 `uploadIdentityKey()` 触发，而 V6.2 把密钥模型改成 `(user_id, device_id)` 粒度的 `device_keys`，`POST /keys/device` 的轮换分支只记日志不广播。仓库里的 `docs/TOFU_FRONTEND.md` 是针对已下线的 `POST /keys` / `GET /keys/{userId}` / `POST /keys/query` 的旧设计（README 仍保留旧描述），不要照它接。**因此客户端不要依赖 `key:changed` 做公钥变更告警**；公钥一致性只能靠主动调用设备级密钥接口比对。同理，`docs/websocket-events.md` 的事件总览表与注入点表也落后于实现（缺 `announcement:new`、`message:consumed`，`conversation:updated` 的 `reason` 只列了 4 个值，且仍按旧的 `user_keys` 描述 `key:changed`）——以 `events.types.ts` 与各业务 service 里真实的 `emitToUsers` / `emitToDevices` 调用点为准。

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

错误封套里有个容易踩的点：**业务错误码字符串不会出现在响应体里**。`ForbiddenException({ code: 'E2E_NOT_BOUND_DEVICE', message })` 里的 `code` 被 `HttpExceptionFilter` 丢弃，只保留 HTTP 状态码与 `message`。所以客户端实际能分支的只有状态码（401 → 跳登录页，403 → 无权限/强制改密，429 → 限流退避）。`FORCE_CHANGE_PASSWORD` 这类语义只能靠 403 结合上下文推断。要真正按码分支，需要改过滤器透出 `errorCode` —— 那是破坏性契约变更，必须同时改前端与 `openapi.yaml`。

限流是全局面包屑：默认 300 次/分/IP，敏感接口逐条收紧（登录 5/分、心跳 60/分、密钥上传 5/分、App 版本检查 30/分、发版 5/分、上传 30/分）。客户端要把 429 当正常退避信号，而不是错误弹窗。

### 一次性通知与轮询的取舍

服务端**没有**事件补发机制（无 offset、无 ack、无重放），所以每个事件都必须有一条可重放的 REST 兜底：

| 需要最终一致的视图 | 实时通道 | 断线 / 冷启动兜底 |
| --- | --- | --- |
| 会话列表 | `conversation:updated` | `GET /api/v1/conversations` |
| 聊天页消息 | `message:new` / `edited` / `recalled` / `destroyed` | `GET /api/v1/messages/:conversationId`（`before` 游标分页，`include_destroyed=1` 取墓碑） |
| 有更新版本 | `app:update` | `GET /api/v1/app-versions/latest` |
| 设备在线态 | `device:online` / `device:offline` | `GET /api/v1/presence/online`、`GET /api/v1/presence/users?ids=…`、`GET /api/v1/presence/me` |
| 已读态 | `receipt:read` | `GET /api/v1/messages/{id}/receipt` |

心跳是另一个必须客户端配合的契约：`POST /api/v1/auth/devices/{deviceId}/heartbeat`（路径参数是 `devices.id`，不是指纹），App 前台每 45~60 秒一次，返回 `{ server_time, online_ttl }`；**不调心跳也不保持 WS 的设备会在 `ONLINE_TTL_SECONDS`（默认 150s）后被判离线**，进而导致别人发给它的消息走离线推送而不是 WS。`server_time` 用于校准本地倒计时（焚毁倒计时以服务端时间为准）。设备与在线状态的完整状态机见 [设备与在线状态](../concepts/devices-and-presence.md)。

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

关键事实：**`openapi.yaml` 是手工维护的、不是从装饰器生成的**。仓库里 33 万字节、7000 余行的 `openapi.yaml` 是「以源码为准核对过」的中文详细文档（每个接口逐字段描述、`info.version` 与变更摘要手写维护），控制器上的 `@ApiTags` / `@ApiProperty` 只服务于「文件缺失时的回退路径」，不是文档真源。因此：

- 改任何接口（路径、参数、响应结构、状态码）**必须同时改 `openapi.yaml`**（`AGENTS.md` §5/§6），否则 `/api-docs` 会展示一份过时的契约，而这份契约是外部对接方唯一能读的东西。
- 若误删了 `openapi.yaml`，服务不会崩，但 `/api-docs` 会静默退化成装饰器自动生成的简版文档——接口还在，逐字段中文说明全没了。这是一个容易在「清理仓库根目录」时踩到的坑。
- `openapi.yaml` 的 `servers` 是示例值（`http://localhost:9091/api/v1`），部署时需按实际域名替换。

`openapi.yaml` 覆盖的是 REST 面；**WebSocket 不在它的描述范围内**（文件里没有任何 socket.io 定义）。WS 契约的唯一人读文档是 `docs/websocket-events.md`，唯一机器可读源是 `src/modules/events/events.types.ts`。客户端对接 WS 时应当直接看 `events.types.ts` 的接口定义。

App 版本自检接口的文档形态可以作为「契约怎么写」的范例：`GET /app-versions/latest` 在 `openapi.yaml` 里被显式标注 `security: []`（公开接口）、参数与 `data` 的每个字段都有中文描述与示例、并写明了「版本比较用整数 `version_code`」这条规则。客户端实现应以这段文档为准，而不是以 README 里的接口概览表为准。

## 集成侧的失败模式清单

按「客户端会怎么坏」整理，这些都是契约层面而非实现层面的事故：

| 症状 | 根因 | 客户端侧的正确做法 |
| --- | --- | --- |
| token 刷新后 WS 一直重连失败 | 自动重连沿用旧 `auth.token` | 刷新后 `disconnect()` 再用新 token `connect()` |
| 账号被停用 / 设备被下线后仍能收推送 | 吊销只在握手时校验，已建连不主动断 | 监听 `device:removed` / `session:conflict`，并在 REST 401 时统一跳登录页 |
| 断线一段时间后聊天页缺消息 | 事件不重放 | 进页面拉一页历史；重连成功后也重新拉一次 |
| 焚毁消息在通知/列表里露出正文 | 客户端没按 `is_blurred` 走占位卡 | `is_blurred === true` 一律渲染占位，内容只从 `reveal` 响应取 |
| 改密前的账号仍收到全部推送 | WS 不检查 `force_change_pwd` | 以 REST 403（`FORCE_CHANGE_PASSWORD`）驱动改密页跳转 |
| 新的 `conversation:updated.reason` 被忽略 | 客户端 switch 了固定枚举 | 未识别 `reason` 按默认刷新处理 |
| 新设备登录后自己弹出「账号在另一台设备登录」 | 误把 `session:conflict` 当用户级事件 | 比对 `new_device.id` 与本地设备 ID，是自己就忽略 |
| 私密会话的推送泄露到未绑定设备 | 客户端自行用 `user:` 语义渲染 | `e2e:*` 事件只处理绑定设备上下文，`e2e:closed` 必须清本地缓存 |
| `/api-docs` 与实际行为不一致 | 改了接口没改 `openapi.yaml` | 提交前按 `AGENTS.md` §5 检查 |

## 相关页面

- 服务端为什么这样发事件（房间、注入点、失败隔离）：[实时事件网关](../architecture/realtime-events.md)
- REST 鉴权、限流、响应封套与错误码的实现：[请求管线](../architecture/request-pipeline.md)
- 设备心跳、在线状态与吊销的完整语义：[设备与在线状态](../concepts/devices-and-presence.md)
- 焚毁消息的马赛克、倒计时与两阶段销毁：[消息发送与焚毁](../workflows/message-send-and-burn.md)
- 离线推送这条并行通道的对外契约：[离线推送（极光）](./push-jpush.md)
- 附件与 APK 的下载地址形态：[上传与静态资源](./upload-and-storage.md)
