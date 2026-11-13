# 焚信（BurnMsg）WebSocket 实时事件文档

后端基于 `@nestjs/websockets` + `socket.io`（v4）实现实时推送，网关位于
`src/modules/events/`（`EventsGateway` + `EventsModule`，全局模块）。

## 连接与鉴权

| 项 | 值 |
| --- | --- |
| 协议 | socket.io v4（Engine.IO v4） |
| 服务地址 | 与 REST 同源：`SERVER_ORIGIN`（默认 `http://<host>:9091`） |
| 路径 | `/api/v1/socket.io`（与 REST 全局前缀 `/api/v1` 对齐，不与任何 REST 路由冲突） |
| transports | `websocket`（首选）、`polling`（兜底） |
| 房间 | 鉴权通过后 socket 自动加入 `user:{userId}`，同一用户多设备同房间 |

### 握手鉴权方式

客户端在 **handshake `auth`** 中携带 access token：

```ts
io(SERVER_ORIGIN, {
  path: '/api/v1/socket.io',
  transports: ['websocket', 'polling'],
  auth: { token: accessToken }, // 即 REST 使用的 Bearer access token
});
```

同时兼容 `Authorization: Bearer <token>` 请求头（老版本客户端兜底）。

服务端校验逻辑与 REST 的 `JwtAuthGuard`（`src/common/guards/jwt-auth.guard.ts`）完全一致：

1. `TokenService.verifyAccessToken()` JWT 验签（`JWT_SECRET`）；
2. 账号仍存在且 `status = 'active'`；
3. 签发 token 的设备记录（`devices` 表）仍存在。

任一失败 → 服务端立即 `disconnect(true)` 断开连接。
因此**停用账号 / 下线设备**对 WS 同样具有「吊销」语义：已建立的连接靠重连时的握手校验拦截。
token 过期后重连会持续失败，前端应在刷新 token 后先 `disconnect()` 再用新 token `connect()`。

### CORS

浏览器跨域遵循环境变量 `CORS_ORIGINS`（与 `main.ts` 的 REST 白名单同一语义：`*` 通配、白名单、空白名单拒绝跨域浏览器调用）；原生 App（React Native）握手无 Origin 头，直接放行。

## 事件总览

所有事件 payload 均携带 `conversation_id`，前端据此判断是否属于当前打开的聊天页。
推送目标为**会话全体成员**的 `user:{userId}` 房间（含操作者本人——用于其多端同步）。

| 事件 | 触发时机（后端注入点） | payload |
| --- | --- | --- |
| `message:new` | `MessageService.sendMessage()` 发送新消息成功后 | `WsMessagePayload` |
| `message:edited` | `MessageService.editMessage()` 编辑成功后 | `WsMessagePayload` |
| `message:recalled` | `MessageService.recallMessage()` 撤回成功后 | `WsMessageRecalledPayload` |
| `message:consumed` | `MessageService.consumeMessage()` 音视频焚毁消息播完/放弃后 | `WsMessageConsumedPayload` |
| `message:destroyed` | `BurnScheduler.markDestroyed()` 标记焚毁（V6.0 阶段①）/ 管理端手动焚毁 | `WsMessageDestroyedPayload` |
| `receipt:read` | `MessageService.markAsRead()` 确实把未读翻成已读时 | `WsReceiptReadPayload` |
| `conversation:updated` | 会话创建 / 新消息更新 `last_message_at` / 群成员变动 / 群资料变更 | `WsConversationUpdatedPayload` |
| `device:added` | `AuthService.login()` 新建设备记录时（第 2 台起） | `WsDeviceAddedPayload` |
| `device:removed` | 用户主动下线设备 / 管理端强制下线 / 设备数超限被淘汰 | `WsDeviceRemovedPayload` |
| `session:conflict` | `AuthService.login()` 按 `SESSION_POLICY` 处理同账号新设备登录（V6.0） | `WsSessionConflictPayload` |
| `device:online` | `EventsGateway.handleConnection()` WS 握手成功 | `WsDeviceOnlinePayload` |
| `device:offline` | `PresenceScheduler` 判定设备离线（WS 全断开 + 心跳超时） | `WsDeviceOfflinePayload` |
| `key:changed` | `KeysService.uploadIdentityKey()` 轮换 identity 公钥时（覆盖更新，首次上传不推） | `WsKeyChangedPayload` |
| `e2e:requested` | `E2eService.requestSecretChat()` 发起私密聊天请求（V6.2） | `WsE2ERequestedPayload` |
| `e2e:accepted` | `E2eService.acceptSecretChat()` 接受请求（绑定当前设备） | `WsE2EAcceptedPayload` |
| `e2e:rejected` | `E2eService.rejectSecretChat()` 拒绝请求 | `WsE2ERejectedPayload` |
| `e2e:request_gone` | 请求失效：已接受/已拒绝/已过期/已撤回 | `WsE2ERequestGonePayload` |
| `e2e:closed` | `E2eService.closeSecretChat()` 关闭私密会话（服务端已物理删除） | `WsE2EClosedPayload` |
| `call:incoming` | `CallService.create()` 发起通话（只推被叫设备） | `WsCallIncomingPayload` |
| `call:accepted` | `CallService.accept()` 被叫接听（推主叫） | `WsCallAcceptedPayload` |
| `call:rejected` | `CallService.reject()/expireRinging()` 拒接、忙线、超时 | `WsCallRejectedPayload` |
| `call:ice` | `CallService.ice()` 转发加密 ICE 候选 | `WsCallIcePayload` |
| `call:ended` | `CallService.hangup()/endByDevice()/endByConversation()` | `WsCallEndedPayload` |
| `app:update` | `AppVersionService` 发布新版本 / 恢复发布 / 已发布版本切强更时 | `WsAppUpdatePayload` |

> 注：`key:changed` 与 `app:update` 不带 `conversation_id` —— 它们与单个会话无关。
> `key:changed` 推送给**轮换者的全部共同会话用户**（谁可能缓存了旧公钥就推给谁）；
> `app:update` 推送给**全部 active 在线用户**（全员发版通知，客户端按 platform 过滤）。
>
> **推给"某台设备"而不是"某个用户"**：`session:conflict`（`single` 模式的
> `kicked_by_new_login`）与 `device:removed`（设备数超限淘汰）走
> `device:{deviceId}` 房间（`EventsGateway.emitToDevices`），
> 避免把"你被踢了"推给刚登录的新设备。其余事件仍走 `user:{userId}` 房间。


## payload 结构

类型定义见 `src/modules/events/events.types.ts`（前端镜像：`fenxin-app/src/services/ws.ts`）。

### WsMessagePayload（message:new / message:edited）

```jsonc
{
  "conversation_id": "uuid",
  "message": {
    "id": "uuid",
    "conversation_id": "uuid",
    "sender_id": "uuid",
    "type": "text | image | voice | video | file",
    "content": "消息内容（文本）或 null",
    "file_url": "/uploads/xxx 或 null",
    "file_name": "xxx.pdf 或 null",
    "file_size": 12345,
    "reply_to_id": "uuid 或 null",
    "is_edited": false,
    "is_recalled": false,
    "is_destroyed": false,
    "destroy_at": "2026-08-26T12:00:00.000Z 或 null",
    "burn_ttl_seconds": "5 或 null",
    "is_blurred": "true（焚毁消息推送时为马赛克占位，内容字段全 null；普通消息无此字段）",
    "mentions": "['uuid', ...]（V5.8 @提及：被@成员用户ID数组，无人@为 []；前端据此精确判定「有人@我」。焚毁消息马赛克化时仍返回——uid 是成员关系元数据，非消息内容）",
    "created_at": "2026-08-26T11:00:00.000Z",
    "updated_at": "2026-08-26T11:00:00.000Z"
  }
}
```

> 点开才焚 v2：焚毁消息（`burn_ttl_seconds` 非空）的 `message:new` 推送一律马赛克化——
> `content / file_url / file_name / file_size / cipher_*` 全部为 null，`is_blurred=true`。
> 前端渲染占位卡，用户点击后调 `POST /messages/:id/reveal` 才拿到内容并开始倒计时。

### WsMessageRecalledPayload（message:recalled）

```jsonc
{
  "conversation_id": "uuid",
  "message_id": "uuid",
  "recalled_at": "2026-08-26T12:00:00.000Z"
}
```

前端收到后将对应消息就地置为 `is_recalled = true`（渲染为「消息已撤回」灰条）。

### WsReceiptReadPayload（receipt:read）

```jsonc
{
  "conversation_id": "uuid",
  "user_id": "执行已读标记的用户 uuid",
  "last_read_message_id": "该用户读到的最新消息 uuid（标记时会话内最后一条消息）",
  "read_at": "2026-08-26T12:00:00.000Z"
}
```

注意：仅当本次 `markAsRead` 确实将回执从「未读」翻为「已读」（`affected > 0`）时才广播，
用户每次打开聊天页不会产生噪音事件。

### WsConversationUpdatedPayload（conversation:updated）

```jsonc
{
  "conversation_id": "uuid",
  "reason": "message | created | members | info"
}
```

- `message`：新消息（`last_message_at` 更新）——随 `message:new` 一并发送；
- `created`：私聊/群聊会话刚创建（`ConversationService` / `GroupService.createGroup`）；
- `members`：群成员增减（拉人 / 移出，被移出的用户也会收到，用于列表移除该会话）；
- `info`：群资料变更（群名 / 描述 / 头像）。

这是一个「信号」事件：前端收到后重新拉取会话列表（`GET /api/v1/conversations`）即可，
payload 不携带会话实体本身。

### WsKeyChangedPayload（key:changed）

```jsonc
{
  "user_id": "uuid",        // 轮换了 identity 公钥的用户
  "updated_at": "2026-08-31T15:00:00.000Z"
}
```

TOFU（Trust On First Use）支撑事件：payload **故意不带公钥本体**。
前端收到后自行 `GET /keys/:userId` 拉取新公钥，与本地钉住的缓存比对：

- 一致 → 幂等（服务端重复通知），无感；
- 不一致 → 弹「对方安全密钥已变更」告警（可能是对方换手机/重装，也可能是公钥被替换），
  用户确认后才更新本地缓存并继续加密发送。

触发时机：`POST /keys` 覆盖更新公钥时（首次上传不推——没有人缓存过旧公钥，无比对意义）。

### WsAppUpdatePayload（app:update）

```jsonc
{
  "platform": "android",        // 平台；客户端按自身平台过滤（android 端忽略 ios 的推送）
  "version_code": 58,           // 新版本 versionCode（整数，与本地比较）
  "version_name": "5.8",        // 版本名（展示用）
  "apk_url": "/uploads/app/fenxin-android-v5.8-9b1d2c3e.apk",  // 相对路径，客户端拼 baseURL
  "file_size": 18874368,        // 字节数，用于展示与下载进度估算
  "force": false,               // 强更标记：true 时弹窗不给「下次再说」
  "notes": "1. 新增 App 自更新\n2. ...",  // 更新说明
  "published_at": "2026-09-01T03:00:00.000Z"
}
```

App 自更新（V5.8）事件：管理员发布新版本、恢复发布（published false→true）、
或已发布版本切换强更开关时，广播给**全部 active 在线用户**；离线用户下次启动走
`GET /app-versions/latest` 兜底自检。仅修改 notes 不会广播。

客户端收到后：按 `platform` 过滤 → 与本地 versionCode 做**整数比较**（不要用
version_name 字符串比较）→ 有新版本则弹更新窗（force=true 时不给「下次再说」）→
下载 `apk_url` → 唤起系统安装器。完整对接细节（含下载安装插件代码）见 `docs/APP_UPDATE.md`。

### WsMessageDestroyedPayload（message:destroyed，V6.0）

```jsonc
{
  "conversation_id": "uuid",
  "message_ids": ["uuid1", "uuid2"],   // 本批被标记焚毁的消息（调度器按批处理，通常 1~500 条）
  "reason": "all_read",                // fallback_expired=兜底到期 / all_read=阅读完成 /
                                       // owner_dissolve / admin_dissolve / manual=管理端手动
  "destroyed_at": "2026-10-20T06:22:00.000Z"
}
```

**只表示"已标记焚毁"（阶段①）**，此时消息行与附件仍在，只是对用户不可见。
前端收到后应：把对应消息就地切成「已焚毁」墓碑、清掉本地倒计时、不再调 reveal。
真正的物理删除由前端进会话时 `POST /messages/{conversationId}/destroy-ack` 确认，
或由服务端 `ACK_FALLBACK_DAYS` 超期兜底执行（删除后列表改由墓碑表提供占位）。

### WsSessionConflictPayload（session:conflict，V6.0）

```jsonc
{
  "reason": "new_device_login",   // new_device_login=其他设备登录提醒（不踢人）
                                  // kicked_by_new_login=本机已被踢（下次请求即 401）
  "new_device": {                 // reason=new_device_login 时必带；kicked 时也带，便于展示"被谁踢"
    "id": "uuid",                 // 新设备记录 ID（前端可与本地 deviceId 比对，是自己则忽略）
    "name": "MacBook Pro",
    "ip": "1.2.3.4",              // 可能为 null
    "at": "2026-10-20T07:00:00.000Z"
  },
  "at": "2026-10-20T07:00:00.000Z"
}
```

由 env `SESSION_POLICY` 决定行为：

| 策略 | 行为 | 收到的事件 |
| --- | --- | --- |
| `allow` | 多端并存，不提示 | 无 |
| `notify`（默认） | 多端并存 + 弹窗提醒 | 其他设备收 `new_device_login`（新设备自己不收） |
| `single` | 单点登录，踢掉其他设备 | 被踢设备收 `kicked_by_new_login`，随后 REST 401 |

前端处理：`new_device_login` 弹**可关闭**弹窗；`kicked_by_new_login` 弹**阻断式**弹窗 → 清 token → 跳登录页。

### WsDeviceOnlinePayload / WsDeviceOfflinePayload（device:online / device:offline，V6.0）

```jsonc
// device:online —— WS 握手成功
{ "device_id": "uuid", "online_at": "2026-10-20T07:00:00.000Z" }

// device:offline —— PresenceScheduler 判定离线（WS 全断开 + 心跳超过 ONLINE_TTL_SECONDS）
{ "device_id": "uuid", "offline_at": "2026-10-20T07:02:00.000Z" }
```

用于「设备管理页」与在线状态展示实时刷新。注意 `device_id` 是 `devices.id`（记录主键），
不是设备指纹 `device_id` 字段（前端侧叫 deviceId/指纹的那个）。


### 私密会话事件（V6.2 设备配对 Secret Chat）

> 这 5 个事件**不使用** `user:{userId}` 房间，全部走 `device:{deviceId}`：
> 私密会话只属于两台绑定设备，推给用户级房间会泄露"存在一条私密消息"的元数据。

```ts
/** e2e:requested —— 收到私密聊天请求（推给目标用户的全部设备，谁接受谁绑定） */
interface WsE2ERequestedPayload {
  conversation_id: string;
  from_user: { id: string; display_name: string | null };
  expires_at: string; // ISO8601，默认 7 天后过期
  at: string;
}

/** e2e:accepted —— 已开启（推给两台绑定设备） */
interface WsE2EAcceptedPayload {
  conversation_id: string;
  peer_device_id: string; // 对方绑定的设备，本端据此拉对方公钥
  at: string;
}

/** e2e:rejected —— 被拒绝（推给发起设备） */
interface WsE2ERejectedPayload {
  conversation_id: string;
  at: string;
}

/** e2e:request_gone —— 请求失效（推给该用户其他设备，让它们把 pending 从列表移除） */
interface WsE2ERequestGonePayload {
  conversation_id: string;
  reason: 'accepted' | 'rejected' | 'expired' | 'cancelled';
  at: string;
}

/** e2e:closed —— 私密会话已结束（服务端已物理删除，客户端需清本地缓存） */
interface WsE2EClosedPayload {
  conversation_id: string;
  trigger: 'user' | 'device_removed' | 'admin';
  at: string;
}
```

**客户端处理建议**

| 事件 | 前端动作 |
|---|---|
| `e2e:requested` | 会话列表插入一条"加密聊天请求"，显示 [接受] [拒绝] |
| `e2e:accepted` | 把请求转为正式会话；若是发起方，记录 `peer_device_id` |
| `e2e:request_gone` | 移除该 pending 请求（不提示，避免暴露给非接受设备） |
| `e2e:rejected` | 提示"对方拒绝了私密聊天请求"，移除该请求 |
| `e2e:closed` | **立即移除会话 + 清空本地明文缓存**，Toast「私密聊天已结束」 |

### 通话事件（V7.0 语音 / 视频）

> 媒体本身走 WebRTC DTLS-SRTP；这里的 `payload` 是**信令**（SDP / ICE），
> 由客户端用 `call_key` 加密，服务端只透传、不解密。
> `fp_mac` 是发送方对自身 DTLS 指纹的 HMAC，**接收方必须校验**，否则无法排除信令服务器替换指纹。

```ts
/** call:incoming —— 来电（只推被叫设备） */
interface WsCallIncomingPayload {
  call_id: string;
  conversation_id: string;
  kind: 'audio' | 'video';
  from_user: { id: string; display_name: string | null };
  eph_pub: string;   // 主叫临时 X25519 公钥
  fp_mac: string;    // 主叫 DTLS 指纹 HMAC
  payload: string;   // 加密后的 offer SDP
  created_at: string;
}

/** call:accepted —— 对方接听（推主叫） */
interface WsCallAcceptedPayload {
  call_id: string;
  eph_pub: string;
  fp_mac: string;
  payload: string;   // 加密后的 answer SDP
  at: string;
}

/** call:rejected —— 拒接 / 忙线 / 超时 */
interface WsCallRejectedPayload {
  call_id: string;
  reason: 'decline' | 'busy' | 'timeout';
  at: string;
}

/** call:ice —— 加密的 ICE 候选 */
interface WsCallIcePayload {
  call_id: string;
  from_device_id: string;
  payload: string;
  at: string;
}

/** call:ended —— 通话结束 */
interface WsCallEndedPayload {
  call_id: string;
  reason: 'hangup' | 'reject' | 'timeout' | 'peer_offline' | 'session_closed';
  duration_seconds: number | null;  // 未接通为 null
  at: string;
}
```

**客户端处理建议**

| 事件 | 前端动作 |
|---|---|
| `call:incoming` | 用 call_key 校验 `fp_mac` → 失败直接挂断；成功则弹来电 UI |
| `call:accepted` | 校验对方 `fp_mac` → 失败挂断；成功 `setRemoteDescription` |
| `call:ice` | 解密后 `addIceCandidate`（顺序错乱时先缓存） |
| `call:rejected` | 提示「对方拒接 / 忙线 / 无人接听」，结束本地通话界面 |
| `call:ended` | 释放 PeerConnection 与媒体轨道，`revokeObjectURL` 本地资源 |

## 服务端注入点一览

| 文件 | 位置 | 事件 |
| --- | --- | --- |
| `src/modules/message/message.service.ts` | `sendMessage` | `message:new` + `conversation:updated(reason=message)` |
| `src/modules/message/message.service.ts` | `editMessage` | `message:edited` |
| `src/modules/message/message.service.ts` | `recallMessage` | `message:recalled` |
| `src/modules/message/message.service.ts` | `markAsRead` | `receipt:read`（仅 affected > 0） |
| `src/modules/conversation/conversation.service.ts` | `getOrCreatePrivateConversation`（新建分支） | `conversation:updated(reason=created)` |
| `src/modules/group/group.service.ts` | `createGroup` | `conversation:updated(reason=created)` |
| `src/modules/group/group.service.ts` | `addMembers` / `removeMember` | `conversation:updated(reason=members)` |
| `src/modules/group/group.service.ts` | `updateGroupInfo` | `conversation:updated(reason=info)` |
| `src/modules/keys/keys.service.ts` | `uploadIdentityKey`（覆盖更新分支） | `key:changed`（推给轮换者的全部共同会话用户） |
| `src/modules/app-version/app-version.service.ts` | `publishVersion` / `updateVersion`（恢复发布或已发布版本强更变化分支） | `app:update`（推给全部 active 用户） |

推送统一走 `EventsGateway.emitToUsers(event, userIds, payload)`，内部 try/catch：
推送失败只记日志，**绝不影响 REST 业务主流程**。

注：阅后即焚的到期销毁（`BurnScheduler` 每分钟整行 DELETE）不产生事件，
前端靠 `reveal` 返回的 `burn_at` / `remain_seconds` 倒计时本地移除，列表接口另有到期过滤兜底。
另：`receipt:read` 在「点开焚毁消息」时也会广播（点开即已读，发送方实时看到对方已点开）。

## 前端接入示例（fenxin-app）

连接管理（登录成功 / token 刷新 / 退出登录）在 `src/store/auth.ts`：

```ts
// 登录成功（signIn）
wsService.connect(result.access_token);

// token 刷新（setTokens）：旧 token 握手会失败，先断开再重建
wsService.reconnect(accessToken);

// 退出登录（signOut）
wsService.disconnect();
```

页面内订阅（`src/services/ws.ts` 的 `wsService.on` 返回取消订阅函数）：

```ts
useEffect(() => {
  const offNew = wsService.on<WsMessagePayload>(WS_EVENTS.MESSAGE_NEW, p => {
    if (p.conversation_id !== currentConversationId) return; // 其他会话的消息
    appendMessage(p.message);
    if (p.message.sender_id !== myId) {
      messageApi.markRead(currentConversationId); // 回执已读
    }
  });
  const offConv = wsService.on<WsConversationUpdatedPayload>(
    WS_EVENTS.CONVERSATION_UPDATED,
    () => reloadConversationList(),
  );
  return () => {
    offNew(); // 离开页面只取消订阅，不断开全局连接
    offConv();
  };
}, [currentConversationId]);
```

聊天页数据流约定：

1. 进入页面：REST 拉一页历史消息（`GET /api/v1/messages/:conversationId`）；
2. 实时消息：`message:new` 插入列表、`message:edited` 就地覆盖、
   `message:recalled` 置 `is_recalled`、`receipt:read` 更新气泡已读态；
3. 会话列表页：`conversation:updated` 触发重新拉取（建议做 500ms 防抖）；
4. 断线：socket.io 自带 reconnection 自动重连（指数退避，1s 起步，上限 10s）。
