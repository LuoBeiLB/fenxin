---
type: concept
title: 通话加密边界 — call_key 派生、fp_mac 与「服务端零密钥」
description: 通话子系统的安全不变量：call_key 只由双方客户端用 HKDF-SHA256 在本地派生（salt = conversationId:callerEphPub，info = burnmsg-call-v1），fp_mac 与 eph_pub 服务端只存只转，SDP/ICE 是服务端不解析的 AEAD 密文，因此任何密钥、媒体或 TURN 密码都不该出现在服务端的日志、响应与表里。
tags: [call-encryption, call-key, e2e, fp-mac, hkdf, x25519, server-zero-knowledge, metadata-leak, change-rules]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-02T05:22:49.699Z
sources:
  - id: openwiki-source-cc0b101db5f3a323263f5adc
    resource: repo://docs/CALL_ENCRYPTION.md
  - id: openwiki-source-2be64ca4e7242cae35f193ce
    resource: repo://docs/CALL_FRONTEND_REFERENCE.md
  - id: openwiki-source-e18a142351fdc06d175ff04f
    resource: repo://src/entities/call.entity.ts
  - id: openwiki-source-e00680ea691cefc47e6be250
    resource: repo://src/modules/call/call.constants.ts
  - id: openwiki-source-4afaea5a4d511c8241974098
    resource: repo://src/modules/call/call.module.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-7885c0f92afb58f2ba92d465
    resource: repo://src/modules/call/dto/index.ts
  - id: openwiki-source-6bbb399204232e4bdcf3fae2
    resource: repo://src/modules/call/dto/response.ts
  - id: openwiki-source-c34a6d1fbba74a443ee6112f
    resource: repo://src/modules/call/turn.service.ts
  - id: openwiki-source-eceed436240c2c225f21f376
    resource: repo://src/modules/events/events.types.ts
  - id: openwiki-source-b22936119c2d1b66a59a14b9
    resource: repo://src/modules/keys/keys.service.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-02T05:22:49.699Z" }
---

# 通话加密边界 — call_key 派生、fp_mac 与「服务端零密钥」

1:1 音视频通话（V7.0）在服务端只经手三样东西：**临时 X25519 公钥**（`eph_pub`）、**对 DTLS 指纹的 HMAC**（`fp_mac`）、**AEAD 密文 blob**（`payload`）。三样都是「要么是公开材料、要么没钥匙就打不开」的东西，因此服务端既不能解密媒体与 SDP，也不能验证它转发的任何加密字段。

这条不变量是通话子系统**可以安全改动**的前提：只要它成立，改状态机、改选设备逻辑、改限流、给 `calls` 加索引都不会碰到加密；一旦有人在服务端「顺手」加入派生子步骤或把 blob 解开做调试，消息 E2E 与通话两条链路的保证同时作废。本页记录这条边界在代码里的确切位置、`call_key` 派生为什么是这个形状、以及改动时必须守住什么。

## 不变量：服务端经手的三样东西

`calls` 表与 WS payload 的字段清单，就是把这条边界写成了列名：类型定义见 [call.entity.ts](../../src/entities/call.entity.ts#L14-L93)，WS 契约见 [events.types.ts](../../src/modules/events/events.types.ts#L288-L343)。

| 字段 | 内容 | 服务端能做什么 | 存在哪 |
| --- | --- | --- | --- |
| `eph_pub` → `caller_eph_pub` / `callee_eph_pub` | 一次通话一对新生成的 X25519 临时公钥 | 只校验形状（`CALL_PUBKEY_RE`，43/44 字符 base64），**原样存储、原样转发** | 两列，`varchar(100)`，可空 |
| `fp_mac` → `caller_fp_mac` / `callee_fp_mac` | `HMAC-SHA256(call_key, "fp:" + DTLS 指纹)` | 只校验形状（`CALL_FP_MAC_RE`），**不校验正确性**（没有 `call_key`，算不出来） | 两列，可空 |
| `payload` | `AES-256-GCM(call_key, SDP 或 ICE)` 的密文 blob | 只校验长度，**不解析、不解密、不重写** | offer/answer 落 `invite_payload` / `answer_payload`；ICE 候选**完全不落库** |
| （不存在） | `call_key`、IK 私钥、媒体流、TURN 口令 | — | 无列、无缓存、无接口 |

结构性证据比字段清单更硬：`CallService` 的构造函数只注入 `DataSource` / `EventsGateway` / `MessageService` —— 没有任何加密库或密钥服务（[call.service.ts](../../src/modules/call/call.service.ts#L40-L60)）；整个 `src/modules/call` 目录里搜不到 `decrypt`。所以「服务端能不能解密」不是纪律问题，而是**代码里没有这条路径**。

限流与 DTO 也只管形状与尺寸，不管语义：`CALL_PAYLOAD_MAX_BYTES = 64 * 1024`（SDP 3~8KB，加密 + base64 膨胀后仍够用）、`CALL_ICE_MAX_BYTES = 8 * 1024`，DTO 把字节上限换算成字符上限施加 `@MaxLength`（[call.constants.ts](../../src/modules/call/call.constants.ts#L40-L53)、[dto/index.ts](../../src/modules/call/dto/index.ts#L17-L66)）。服务端**不**验证 `eph_pub` 是否落在 X25519 曲线上，也不验证 `fp_mac` 与任何指纹的对应关系——这两件事都只可能由持有私钥的一端做。

## call_key 只在客户端存在

派生公式是前后端共享的**契约**，不是本仓库的运行代码：

```
IKM      = X25519(eph_self, IK_peer) ‖ X25519(IK_self, IK_peer)     // 64 字节，前 32 = 临时×对端身份，后 32 = 自己身份×对端身份
salt     = conversationId + ":" + callerEphPub                       // 见 callKeySalt()
info     = "burnmsg-call-v1"                                         // 见 CALL_KEY_INFO
call_key = HKDF-SHA256(IKM, salt, info, 32)                          // 用作 AES-256-GCM 的对称密钥
```

`info` 与 `salt` 的形状在服务端只有两处声明：[CALL_KEY_INFO 与 callKeySalt()](../../src/modules/call/call.constants.ts#L55-L74)。注意它们的真实地位：**`src/` 内没有任何运行时调用者**，没有派生命令，也没有用来校验任何东西——它们存在的唯一目的是让前端仓库与测试引用同一个字符串常量，避免「两边各写一遍、悄悄写歪」。所以「服务端参与密钥派生」这件事在实现上并不存在，连辅助函数都不是。

`IK_peer` 来自 keys 接口（`GET /keys/device/:conversationId`），因此通话的安全性**等于**消息 E2E 对 `IK_peer` 的信任，不多也不少：详见 [设备公钥服务](../clients/keys-service.md) 与 [私密会话的设备绑定](./secret-chat-device-binding.md)。

```mermaid
sequenceDiagram
    autonumber
    participant CA as 主叫设备
    participant SRV as 服务端 CallService
    participant KS as KeysService
    participant CB as 被叫设备
    CA->>KS: GET /keys/device/:conversationId 取 IK_peer
    CA->>CA: 生成 eph 并本地派生 call_key，salt 用 conversationId 加自己的 eph_pub
    CA->>CA: 用 call_key 加密 offer SDP，并算出 fp_mac
    CA->>SRV: POST /calls 带 eph_pub fp_mac payload
    SRV->>SRV: 只校验形状与长度，落库 ringing
    SRV-->>CB: call:incoming 原样带 eph_pub fp_mac payload
    CB->>KS: 取 IK_peer
    CB->>CB: 用同一个 salt 复算 call_key，解密 SDP 取指纹，比对 fp_mac
    CB-->>SRV: POST accept 带自己的 eph_pub fp_mac payload
    SRV-->>CA: call:accepted 原样转发
    Note over CA,CB: 媒体走 DTLS-SRTP 直连或经 TURN 中继，服务端从不接触明文
```

图注：服务端在整条链路上只是「带鉴权与状态机的转发器」——三次写入（`create` / `accept`）与两次推送（`call:incoming` / `call:accepted`）传的都是公开材料与密文（[call.service.ts](../../src/modules/call/call.service.ts#L58-L113)、[#L273-L305](../../src/modules/call/call.service.ts#L273-L305)）。

## 为什么 salt 是 `conversationId:callerEphPub`，不是服务端 `call_id`

这是整条设计里唯一「看起来可以更简单、其实不行」的地方。

`POST /calls` 的 body 里必须带 `fp_mac` 和 `payload`，而这两者都由 `call_key` 算出；`call_id` 却是这次 POST 的返回。若 salt 里含 `call_id`，主叫在发请求前就没有 salt、算不出 key、拼不出 body —— 死循环。用「会话 ID + 主叫临时公钥」之后：

- **主叫发请求前就能算**：`conversationId` 和 `eph_pub` 都是它自己手里的值，所以 offer 的加密、指纹 MAC 都能在 POST 之前完成；
- **被叫也能算**：`call:incoming` 带 `eph_pub`，会话 ID 本来就有，两端拼出同一个字符串；
- **每通电话唯一**：`eph` 每次重生成，salt 随之变化，前向保密不依赖服务端分配的任何标识；
- **服务端从不校验 salt**：它算不出 `call_key`，也就无从判断 salt 对不对。salt 没有对应的数据库列——它是由 `conversation_id` 列与 `caller_eph_pub` 列**推导出来的字符串**，服务端保留这两个输入只是为了能继续转发。

设计稿把这段推理写在 [CALL_ENCRYPTION.md §3](../../docs/CALL_ENCRYPTION.md#L38-L66) 与前端参考实现的注释里；代码侧的证据是 `callKeySalt()` 的实现形式本身——一个模板字符串拼接（[call.constants.ts](../../src/modules/call/call.constants.ts#L64-L74)）。

### salt 是文本拼接，所以 `eph_pub` 不能归一化

`callKeySalt()` 拼的是**字符串**，不是解码后的 32 字节：

```ts
return `${conversationId}:${callerEphPub}`;
```

由此产生一条容易被「顺手清理」破坏的规则：**服务端必须把客户端送来的 `eph_pub` 逐字符原样转发，不能重编码、不能去 base64 填充、不能做 keys 模块那种归一化**。`create()` 把 `dto.eph_pub` 存进 `caller_eph_pub` 并把同一个值放进 `call:incoming`（[call.service.ts](../../src/modules/call/call.service.ts#L76-L113)），`accept()` 同理转发 `callee` 的 `eph_pub`；只要中间插一步转换，主叫用原串算出的 salt 与被叫用转换后字符串算出的 salt 就不同——两端派生出不同的 key，症状是「SDP 解不开 + `fp_mac` 校验失败」，与真正的中间人攻击在表象上无法区分。

对比一下就知道这个风险是真实的：keys 模块为了规避「同一把钥匙两种 base64 写法被当成两次上传」，专门有 `normalizePubkey()` 剥掉尾部 `=`（[keys.service.ts](../../src/modules/keys/keys.service.ts#L15-L17)）。那条归一化**恰好不能**搬到通话信令上——公钥行可以归一化，因为它只被比较；salt 的输入不能归一化，因为它参与派生。`eph_pub` / `fp_mac` 的正则 `^[A-Za-z0-9+/_-]{43,44}$` 同时放行标准与 URL-safe 字母表、43 与 44 字符两种长度，正好意味着「客户端写哪种形态都行，但写完必须一路不变」。

## `fp_mac`：服务端只存储与转发

`fp_mac` 是发送方对自己 DTLS 指纹做的 HMAC：`HMAC-SHA256(call_key, "fp:" + fingerprint)`，base64 后 43/44 字符。它的唯一用途是**把「真正要用于媒体的 DTLS 指纹」钉在这把 `call_key` 上**，从而让对端在 `setRemoteDescription` 之前就能判断 SDP 有没有被信令服务器换掉。

服务端在这一环里的三个「不能」：

1. **不能验证**：没有 `call_key`，算不出期望值；`CALL_FP_MAC_RE` 只检查是不是 43/44 位 base64；
2. **不能生成**：`create` / `accept` 只是把 DTO 里的值写库并原样推送，没有重新计算的分支；
3. **不能替代对端做判断**：校验失败的结果是客户端挂断（`POST /calls/:id/hangup`），服务端只会看到 `end_reason = hangup` 或 `missed`——它连「这通电话是否发生过 MITM」都无法区分。

### 线上契约里没有明文指纹字段

值得注意的是 payload 形状与前端参考实现的偏差。`WsCallIncomingPayload` / `WsCallAcceptedPayload` 只有 `eph_pub`、`fp_mac`、`payload` 三个加密相关字段（[events.types.ts](../../src/modules/events/events.types.ts#L288-L343)），**没有**一个 `fp` 字段。也就是说指纹本身并不单独传输，它只能从解密后的 SDP 里的 `a=fingerprint:` 行取出。于是正确的校验顺序是：

```
解密 payload → 从 SDP 取 a=fingerprint → HMAC(call_key, "fp:" + 指纹) → 与 fp_mac 逐字节比较 → 通过后才 setRemoteDescription
```

而 [CALL_FRONTEND_REFERENCE.md](../../docs/CALL_FRONTEND_REFERENCE.md#L120-L175) 的示例代码写的是 `verifyFingerprintMac(callKey, incoming.fp, incoming.fp_mac)`，它假设了一个服务端从未提供的字段。这属于设计稿/参考实现与当前线上契约的漂移：按文档原样实现会拿到 `undefined` 的指纹。以 WS payload 类型为准。

### `fp_mac` 挡什么、不挡什么

| 攻击 | `fp_mac` 是否有效 | 原因 |
| --- | --- | --- |
| 信令服务器替换/篡改 SDP 里的 DTLS 指纹（想把媒体接到自己那里） | ✅ 有效 | 指纹与 MAC 由同一个 `call_key` 绑定，改指纹就过不了校验 |
| 信令服务器重放另一通电话的 `payload` / `fp_mac` | ✅ 有效 | 每通电话 `eph` 新生成 → salt 与 `call_key` 都不同 |
| 服务端在首次信任前替换双方的 `IK_peer` | ❌ 无效 | 两端会派生出「与中间人共享」的同一把 `call_key`，MAC 自然对得上；只有安全码核对能发现（TOFU 边界，见 [设备公钥服务](../clients/keys-service.md)） |
| 服务端读取通话内容 | ✅ 结构性有效 | 无 `IK` 私钥、无 `call_key`、无解密代码 |

## 读路径上也故意没有这些字段

`GET /calls/:id` 返回的 `CallView` 由 `toView()` 逐字段构造：只有 `id` / `conversation_id` / `kind` / `state` / 两组 user/device id / `end_reason` / 三个时间戳 / 计算出的 `duration_seconds`（[call.service.ts](../../src/modules/call/call.service.ts#L554-L578)、[response.ts](../../src/modules/call/dto/response.ts#L1-L45)）。六个协作材料列（两个 `eph_pub`、两个 `fp_mac`、两个 payload）**一个都不在响应里**。

后果要在改动前想清楚：断线重连或多标签用 `GET /calls/:id` 只能**对齐状态**，不能重建加密上下文。客户端一旦丢掉内存里的 `call_key`，就没有任何服务端来源可以找回它——正确做法是重拨一通新电话（新 `eph` → 新 salt → 新 key），而不是给 `CallView`「补上 `eph_pub` 和 payload 方便恢复」。补字段看起来只是加两列，实际是把「密钥材料永不出现在响应里」这条不变量换成了「出一点点」。

## 日志、响应与存储：三条红线

通话子系统现有的日志只有元数据，这既是现状也是约束：

```
call ringing id=<uuid> kind=<audio|video> conv=<uuid>
call active  id=<uuid>
call sweep:  missed=<n> overlong=<n>
call record skipped call=<uuid> err=<...>
```

（[call.service.ts](../../src/modules/call/call.service.ts#L110-L110)、[#L299-L299](../../src/modules/call/call.service.ts#L299-L299)、[#L434-L434](../../src/modules/call/call.service.ts#L434-L434)、[#L522-L522](../../src/modules/call/call.service.ts#L522-L522)）。没有任何一行打印 `payload`、`fp_mac` 或 `eph_pub`。TURN 侧同样：`TURN_SECRET` 只在 `issue()` 内存里参与 HMAC-SHA1 计算，凭据每次现算、不落库、不进日志（[turn.service.ts](../../src/modules/call/turn.service.ts#L60-L95)），只有请求者自己（`username = <过期时间戳>:<userId>`）能看到返回值。

三条红线可以概括成：

- **不写日志 / 不回显**：`payload`、`call_key`、`IK` 私钥、`TURN_SECRET` 不得出现在任何 log、异常 message、HTTP 响应或 WS 事件里。`fp_mac` / `eph_pub` 虽非机密，也没有理由出现在日志里。
- **不持久化密钥与媒体**：`calls` 只有那六个协作材料列，没有 `call_key` 列、没有媒体、没有 TURN 密码；ICE 候选连列都没有（`ice()` 只转发，不存）。
- **不在服务端派生**：不计算 `call_key`、不生成 `fp_mac`、不解密 blob 做「调试打印」。

## 服务端 / 攻击者仍然能看到什么

这条边界保护的是**内容**，不是**元数据**。诚实列清楚比承诺「零泄露」有用：

| 可见项 | 谁能看到 | 说明 |
| --- | --- | --- |
| 谁打给谁、哪台设备、何时、多久、怎么结束 | 服务端（DB + 日志） | `calls` 行的身份列、`created_at` / `accepted_at` / `ended_at` / `end_reason`；`duration_seconds` 还会随 `call:ended` 推送 |
| 通话记录摘要 `语音通话 · 01:23` | 会话双方（及普通会话的成员） | 由 `writeRecord()` 以 `type='call'` 的普通消息落库，随焚毁链路一起销毁；内容含时长 |
| SDP / ICE 的体积与节奏 | 服务端 | `payload` 长度、`POST /calls/:id/ice` 的调用频次与时间点（限流 200/分钟即为此设） |
| 媒体包的源 IP、端口、字节数、时序 | TURN 中继（配置了 TURN 时）、STUN 服务器（配置了 STUN 时） | 媒体本身是 DTLS-SRTP 端到端加密，中继只看到密文与流量特征；这也是默认不内置任何第三方公共 STUN 的原因（公共 STUN 能看到公网 IP、端口与呼叫时间） |
| 永久留存 | 服务端 / DBA | `calls` 行没有任何删除路径：会话关闭只 `endByConversation()` 改状态，设备被踢只 `endByDevice()` 改状态，表本身是审计性留存表（见 [持久化模型](../architecture/persistence-model.md)） |
| 无录音 / 无质检 | 产品侧 | E2E 通话不可能在服务端录制；企业合规需求必须在协议层之外解决 |
| 首次信任可被替换 | 网络中间人 + 服务端 | `IK_peer` 由服务端分发，首次使用前无法证明真伪（TOFU） |

## 改动规则

给通话子系统加功能时，按这张清单自检；每一条都对应上面某个具体机制。

1. **永不在服务端加入解密或派生子步骤。** 不引入 `call_key` 计算、不持有 `IK` 私钥、不为排障而解开 `payload`。要排查 SDP 问题，让客户端导出自己的明文。
2. **永不把密钥材料写进日志、响应或事件。** 新增日志沿用现有形态（`id` / `kind` / `conv` / 状态 / 计数）；新增响应字段时先问「这会不会让读路径重新携带加密材料」。
3. **永不持久化媒体、`call_key`、TURN 口令。** 给 `calls` 加列时避开这几类；TURN 凭据保持「每次现算 + 只在响应里返回给本人」。
4. **保持 `CALL_KEY_INFO` 与 salt 格式稳定。** `burnmsg-call-v1` 与 `${conversationId}:${callerEphPub}` 一旦变更，所有旧客户端会派生不出同一把 key；症状是「指纹校验失败（可能存在中间人）」，运维上极难与真实攻击区分。要换代请走版本化（新增 info 值 + 双读窗口），不要原地修改。
5. **`eph_pub` 原样透传，不归一化、不重编码。** salt 拼的是文本，任何字符串层面的「清理」都会让两端 salt 分叉。同理不要给 `eph_pub` / `fp_mac` 加写库前的转换。
6. **不要给 `fp_mac` 加服务端校验或生成。** 也不要把 `fp_mac` 当作身份认证或授权依据——它只把 DTLS 指纹绑到 `call_key`，不绑定用户身份。
7. **不要给 `GET /calls/:id` 补加密字段。** 读路径没有这六个字段是设计的一部分；恢复加密上下文只能靠重拨。
8. **不要为「服务端更安全」新增曲线点校验或密钥表。** 服务端没有曲线库、没有私钥，加了也改变不了模型；真正的信任根在客户端钉住的 `IK_peer`。
9. **注意服务端授权与加密可行性是两件事。** `POST /calls` 只校验会话成员、私密会话绑定设备（`e2e_device_a/b`）与忙线，这些与加密无关；普通会话（`e2e_mode = 0`）里 `POST /calls` 会成功，但 keys 接口拒绝该会话（[keys.service.ts](../../src/modules/keys/keys.service.ts#L100-L110)），客户端拿不到 `IK_peer` 就凑不出 `call_key`。这类「服务端放行、客户端算不出」的组合应由前端在入口处拦，而不是在服务端加密钥材料。

## 相关页面

- 信令接口、状态机与并发约束：[通话信令](../workflows/call-signaling.md)
- `calls` 表结构、可空性与留存语义：[持久化模型](../architecture/persistence-model.md)
- `IK_peer` 的来源与 TOFU 边界：[设备公钥服务](../clients/keys-service.md)
- 私密会话的绑定设备与关闭语义：[私密会话的设备绑定](./secret-chat-device-binding.md)
- `call:*` 五个 WS 事件与投递目标：[实时事件](../architecture/realtime-events.md)
- TURN/STUN 部署与凭据派生：[TURN / STUN（coturn）](../integrations/turn-stun-coturn.md)
