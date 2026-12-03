---
type: service-reference
title: 设备公钥服务 — (user_id, device_id) 公钥行与对端查询
description: 记录 keys 模块的服务端契约：按 (user_id, device_id) 存 X25519 identity 公钥、base64 尾部填充归一化以规避误判密钥轮换、对端公钥必须经私密会话绑定关系反查；该公钥同时是客户端派生通话 call_key 的唯一输入来源，因此 call_key 继承消息 E2E 的 TOFU 信任边界。
tags: [e2e, device-keys, x25519, keys-service, secret-chat, call-encryption, call-key, tofu, migration]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-02T05:22:49.699Z
sources:
  - id: openwiki-source-cc0b101db5f3a323263f5adc
    resource: repo://docs/CALL_ENCRYPTION.md
  - id: openwiki-source-2be64ca4e7242cae35f193ce
    resource: repo://docs/CALL_FRONTEND_REFERENCE.md
  - id: openwiki-source-da98711f041c9085ed5ed1c7
    resource: repo://docs/E2E_SECRET_CHAT.md
  - id: openwiki-source-8702013a1a0b1ec8366508d7
    resource: repo://src/common/guards/jwt-auth.guard.ts
  - id: openwiki-source-adb2ba960f234372e466b7ab
    resource: repo://src/database/migrations/1768200001000-AddDeviceKeys.ts
  - id: openwiki-source-d596c5ad4748aa6dce1d1cc5
    resource: repo://src/database/migrations/1768200002000-DropUserKeys.ts
  - id: openwiki-source-e18a142351fdc06d175ff04f
    resource: repo://src/entities/call.entity.ts
  - id: openwiki-source-ae55c7e7c83f202a5d2eeb90
    resource: repo://src/entities/device-key.entity.ts
  - id: openwiki-source-79a60b5386a6e43591e22b01
    resource: repo://src/modules/auth/auth.module.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-e00680ea691cefc47e6be250
    resource: repo://src/modules/call/call.constants.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-7885c0f92afb58f2ba92d465
    resource: repo://src/modules/call/dto/index.ts
  - id: openwiki-source-13db5825060476e47f46223e
    resource: repo://src/modules/e2e/e2e.constants.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-eceed436240c2c225f21f376
    resource: repo://src/modules/events/events.types.ts
  - id: openwiki-source-b2cfc109346a769b02eb710f
    resource: repo://src/modules/keys/dto/index.ts
  - id: openwiki-source-ec7f8d09b955cc03749a44eb
    resource: repo://src/modules/keys/dto/response.ts
  - id: openwiki-source-32cb9e035201ed7213720657
    resource: repo://src/modules/keys/keys.controller.ts
  - id: openwiki-source-b22936119c2d1b66a59a14b9
    resource: repo://src/modules/keys/keys.service.ts
  - id: openwiki-source-1a2ed0d40d21c8574a7c8c21
    resource: repo://test/modules/keys/keys.service.spec.ts
  - id: openwiki-source-943ccaa36af05df4df72b28c
    resource: repo://test/modules/secret-chat/logout.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-02T05:22:49.699Z" }
---

# 设备公钥服务 — (user_id, device_id) 公钥行与对端查询

`src/modules/keys` 是本仓库唯一持有「用户身份公钥」的服务端组件。它在 V6.2 设备配对私密会话（Secret Chat）方案里被重写成**设备级**：一行 = 一台设备的 X25519 identity 公钥，主键语义是 `(user_id, device_id)`，而不是「一个用户一把钥匙」。

V7.0 起它多了一层身份：`GET /keys/device/:conversationId` 返回的 `IK_peer` 也是客户端派生**通话密钥 `call_key`** 的唯一输入来源。也就是说，这个接口既服务于消息 E2E，也服务于通话加密——两者的信任边界因此被合并到同一处（见《公钥的第二消费方：通话 `call_key` 派生》）。本页说明它负责什么、不负责什么，以及改动时会踩到哪些边界。

会话侧的绑定关系、状态机与关闭语义见 [私密会话端到端加密](../workflows/secret-chat-e2e.md) 与 [私密会话的设备绑定](../concepts/secret-chat-device-binding.md)；通话侧的密钥边界与信令见 [通话加密边界](../concepts/call-encryption-boundary.md)、[通话信令](../workflows/call-signaling.md)。本页只覆盖公钥这一层。

## 服务端只做三件事

`KeysService` 的类注释把职责压缩成三条（`src/modules/keys/keys.service.ts`）：

1. **存/更新本设备公钥** —— `device_id` 取自 JWT（`AuthPayload.deviceId`），**不信任请求体**；
2. **按会话返回「对方绑定设备」的公钥** —— 只有该会话的两台绑定设备能读到；这份公钥同时是客户端派生通话 `call_key` 的输入；
3. **设备下线时删除该设备的公钥** —— 由 `AuthService.removeDevice` 调用。

其余一切都在客户端：私钥生成、ECDH 协商、HKDF 派生、AES-256-GCM 加解密。服务端拿到的永远是公钥和密文。

### 明确不做的事

把边界写死比写清楚功能更重要，因为下面这些一旦被「顺手补上」就会破坏协议：

| 不做 | 后果 / 归属 |
| --- | --- |
| **私钥托管** | 服务端零接触私钥，私钥只存在于客户端本地。这也是「换设备即解不开旧消息」的直接来源。 |
| **曲线点合法性校验** | 服务端只校验 base64 形状（正则 + 长度），不验证 32 字节是否落在 X25519 曲线上。无效公钥导致的派生失败由客户端在解密 / 通话指纹校验时回流。 |
| **服务端解密 / 重加密** | 服务端不持有任何可用于解密的材料，因此也不存在「服务端代发」路径。 |
| **为通话新增任何密钥材料** | `call_key` 由双方客户端用本接口返回的 `IK_peer` + 临时密钥本地派生；`calls` 表只存双方 `eph_pub`（公开临时公钥）与 `fp_mac`（对 DTLS 指纹的 HMAC，服务端无法验证），既没有 `call_key` 副本，也没有为通话新增的表 / 列 / 接口。 |
| **公钥变更广播** | 见下文《遗留物：`assertPeerRelation` 与 `key:changed`》。`WS_EVENTS.KEY_CHANGED` 常量仍在，但 `src/` 内没有任何发射点。 |

## 表结构与存储形态

`device_keys` 由迁移 `1768200001000-AddDeviceKeys.ts` 建立，实体为 `src/entities/device-key.entity.ts`：

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `varchar(36)` PK | TypeORM `uuid` 生成 |
| `user_id` | `varchar(36)` | 公钥所属用户 |
| `device_id` | `varchar(36)` | 对应 `devices.id`（即 JWT `payload.deviceId`） |
| `identity_pubkey` | `varchar(100)` | X25519 公钥 base64，**统一 43 字符无填充** |
| `created_at` / `updated_at` | `datetime` | `updated_at` 由数据库 `ON UPDATE CURRENT_TIMESTAMP` 维护 |

两个索引各有明确的服务对象：`uk_device_keys_user_device (user_id, device_id)` 唯一，保证一台设备一行、后登录设备不覆盖前一台；`idx_device_keys_device (device_id)` 服务于「只按 device_id 删除」这条路径（见《生命周期》）。

> 列注释写的是「44 字符」，那是 base64 带 `=` 填充的长度；实际落库是 43 字符无填充（DTO 的 `ApiProperty` 注释同样写着「44 字符」）。这个文档/实现不一致正是 B3 缺陷的来源，见下一节。

## base64 归一化：一次真实的误报事故

`normalizePubkey()` 只做一件事——去掉尾部所有 `=`：

```ts
export function normalizePubkey(pubkey: string): string {
  return (pubkey || '').replace(/=+$/, '');
}
```

必要性来自语言标准库的分歧：32 字节密钥的 base64 在 JS `btoa` 下是 44 字符（结尾一个 `=`），在 Go 的 `RawURLEncoding` 下是 43 字符。如果不归一化，**同一把钥匙的两种写法会被当成两次不同的上传**，`uploadDeviceKey` 的「相同公钥不写库」判定失效，公钥被改写成另一种编码——对客户端而言这看起来就是「对方安全密钥已变更」，TOFU 告警横幅会凭空弹出来。同样的误判在通话侧也会命中：`call_key` 的输入是同一把 `IK_peer`，客户端钉住的字符串形态一旦与服务端返回的形态不同，比对就会误报。

因此归一化在两侧都做：

- **入站**：`UploadDeviceKeyDto` 接受 43 或 44 字符，正则 `^[A-Za-z0-9+/_-]{43}=?$`（注意字符类里含 `_` 与 `-`，URL-safe 变体也放行）；服务端再用 `normalizePubkey()` 去填充后存储。
- **比对**：与库中已有行比对时**两边都归一化**（`normalizePubkey(existing.identity_pubkey) === pubkey`），因此历史上以带填充形态写入的脏数据也不会引发误判轮换。

`test/modules/keys/keys.service.spec.ts` 用「B3」用例把三种组合都钉住了：先传带填充的应落库为 43 位；库里是 43 位时再传带填充的必须幂等（`updated=false`、不写库）；库里是带填充的历史数据时传无填充的也判等。

## 上传：幂等 upsert，且只影响自己那一行

```mermaid
flowchart TD
    A["POST /keys/device + JWT"] --> B{"JWT 里有 deviceId?"}
    B -- 否 --> B1["400 缺少设备上下文，请重新登录"]
    B -- 是 --> C["校验 DTO 形状：43-44 字符 base64"]
    C --> D["normalizePubkey 去尾部 ="]
    D --> E{"device_keys 中存在 (user_id, device_id)?"}
    E -- 否 --> F["INSERT 新行，返回 updated=true"]
    E -- 是 --> G{"归一化后与库中公钥相同?"}
    G -- 是 --> H["返回 updated=false，不写库、不空转 UPDATE"]
    G -- 否 --> I["UPDATE 本行 identity_pubkey，记 rotated 日志，返回 updated=true"]
```

图注：`uploadDeviceKey` 的分支结构——幂等判定发生在写库之前，且只命中「本设备」这一行。

几个契约细节：

- **限流 5 次/分钟**（`@Throttle`）。公钥极少变动，限流是为了防止脚本反复覆盖；副作用是自动化联调连续调用会拿到 429，脚本需要留间隔。
- **更新是「轮换」**：`logger.log('device key rotated ...')` 会打日志，但**不会**推送任何 WS 事件，也不改 `user_id`/`device_id`。
- **不同设备互不影响**：多端登录时每台设备各自一行，这正是替代 `user_keys` 的核心动因。
- **没 deviceId 直接 400**：`uploadDeviceKey` 在进入任何 DB 操作前就抛 `BadRequestException`。

响应体只有 `{ updated: boolean }`。调用方（前端 `initE2E()`）不再使用已下线的 `POST /keys`。

## 查询本设备公钥：自检而非加密前置

`GET /keys/device/me` 返回 `{ exists, device_id, identity_pubkey, updated_at }`，未上传时是 `{ exists: false }`（不抛 404）。它的用途是让客户端判断「服务端存的和我本地存的是否一致」，即检测「我换了密钥但没同步上传」这类问题。

限流 30 次/分钟；`device_id` 为空时直接返回 `{ exists: false }`，不查库。

## 查询对端公钥：路径是会话，不是用户

这是整个模块最容易误解的接口：`GET /keys/device/:conversationId`。

```mermaid
sequenceDiagram
    participant C as 客户端(绑定设备 b)
    participant KC as KeysController
    participant KS as KeysService
    participant DB as MySQL

    C->>KC: GET /keys/device/:conversationId
    KC->>KS: getPeerDeviceKey(userId, deviceId, conversationId)
    KS->>DB: 查 conversations where id = conversationId
    alt 会话不存在
        KS-->>C: 404 会话不存在
    else e2e_mode !== 1
        KS-->>C: 400 该会话不是端到端加密会话
    else e2e_state !== 2 (pending)
        KS-->>C: 404 私密会话尚未建立
    else 本设备不是 e2e_device_a 或 e2e_device_b
        KS-->>C: 403 本设备不是该私密会话的绑定设备
    else 绑定设备
        KS->>DB: 查 device_keys where user_id = 对方 user 且 device_id = 对方 device
        alt 对方未上传公钥
            KS-->>C: 404 对方尚未上传设备公钥，无法加密发送
        else 命中
            KS-->>C: 200 user_id, device_id, identity_pubkey, updated_at
        end
    end
```

图注：`getPeerDeviceKey` 的判定顺序——会话存在性 → 是否私密 → 是否已激活 → 是否绑定设备 → 对方公钥是否存在。

设计与实现上的要点：

- **入参是 `conversationId`，不是对方 `userId`/`deviceId`**。对端设备由服务端的绑定关系（`conversations.e2e_device_a` / `e2e_device_b`）反查得出，客户端只需知道自己所在的私密会话。这样既不需要客户端持有对端设备 ID，也避免在 URL 里暴露对端设备。
- **这是全仓库唯一的「对端身份公钥」出口**。`keys` 模块之外没有任何代码读 `device_keys`，也没有任何接口返回别人的 `identity_pubkey`；消息 E2E 与通话 `call_key` 都从这里取 `IK_peer`。
- **`e2e_state = 2`（ACTIVE）是硬前提**。pending 会话里 `e2e_device_b` 还是 `null`，没有「对方设备」可取，所以明确返回 404（而不是 403）。状态常量来自 `E2E_STATE`（`src/modules/e2e/e2e.constants.ts`），但 `KeysService` 里写的是字面量 `1` / `2`。
- **失败顺序有意义**：先判 `e2e_mode` 再看 `e2e_state`，所以「普通会话」不会伪装成 404。若先判状态，普通会话会以「尚未建立」的 404 返回，掩盖调用方传错会话类型的 bug。
- **403 的对象是「设备」而非「用户」**。同一用户的其他设备（非绑定）也拿不到：`bound = conv.e2e_device_a === deviceId || conv.e2e_device_b === deviceId` 用的只有 `deviceId`，`userId` 仅用于推导对方 `user_id`。
- **限流 60 次/分钟**，比上传宽松，因为它是每条加密消息发送前的读路径。

> 错误码文案层面，本接口抛的是普通 `ForbiddenException('本设备不是该私密会话的绑定设备')`，**不带** e2e 模块统一使用的 `{ code: 'E2E_NOT_BOUND_DEVICE' }` 结构化错误码（该 code 出现在 `e2e.service.ts`、`message.service.ts`、`destroy.service.ts`）。`docs/E2E_SECRET_CHAT.md` §5.6 写的是「403 `E2E_NOT_BOUND_DEVICE`」，与实现不一致：前端若按 `code` 分流，必须把这个接口单独处理（或按 `status === 403` 兜底）。

## 公钥的第二消费方：通话 `call_key` 派生

V7.0 的 1:1 通话不引入任何新的密钥分发通道，而是复用这条读路径：客户端把本接口返回的 `IK_peer`，连同自己新生成的临时 X25519 密钥对，在本机派生 `call_key`。

```
salt     = conversationId + ":" + caller_eph_pub
call_key = HKDF-SHA256(
  X25519(eph_self, IK_peer) ‖ X25519(IK_self, IK_peer),
  salt = salt,
  info = "burnmsg-call-v1",
  32
)
```

- 双路 ECDH 的输入里 `IK_self`/`IK_peer` 就是 `device_keys` 里的那一对设备身份公钥；与消息 E2E 同一套构造，只换 `info`（通话是 `burnmsg-call-v1`，常量 `CALL_KEY_INFO`）与 salt。
- salt 里的 `caller_eph_pub` 让双方在拿到对方临时公钥前就能各自算出同一把钥匙，且每通电话唯一；**服务端从不校验 salt，因为它算不出 `call_key`**（`callKeySalt()` 只是前后端对齐用的单一来源）。
- 前端接入契约见 `docs/CALL_FRONTEND_REFERENCE.md` §1（`deriveCallKey(ephPair, peerIKPubB64, conversationId, callerEphPub)`）。

```mermaid
sequenceDiagram
    participant A as 主叫设备
    participant S as 服务端
    participant B as 被叫设备

    A->>S: GET /keys/device/:conversationId
    S-->>A: IK_peer（device_keys 行）
    B->>S: GET /keys/device/:conversationId
    S-->>B: IK_peer（对方 IK）
    Note over A,B: 双方本地派生 call_key，服务端无 IK 私钥
    A->>S: POST /calls eph_pub + fp_mac + payload
    S-->>B: WS call:incoming 同样三字段
    B->>B: 复算 call_key 并校验 fp_mac
```

图注：`IK_peer` 从 keys 接口到双方 `call_key` 的流向——服务端只转公开的临时公钥、指纹 MAC 与密文。

### 服务端为通话存了什么

`calls` 表（迁移 `1768300000000-AddCalls.ts` / `src/entities/call.entity.ts`）里与密钥相关的列只有四类，全部是公开值或不可验证的 MAC：

| 列 | 内容 | 服务端能力 |
| --- | --- | --- |
| `caller_eph_pub` / `callee_eph_pub` | 双方临时 X25519 公钥（base64，DTO 用 `CALL_PUBKEY_RE` 只校验 43/44 字符形状） | 能读，但无用（没有对应私钥） |
| `caller_fp_mac` / `callee_fp_mac` | `HMAC-SHA256(call_key, "fp:" + DTLS 指纹)`（`CALL_FP_MAC_RE` 只校验形状） | **不能验证**，只透传 |
| `invite_payload` / `answer_payload` | `AES-256-GCM(call_key, SDP)` 密文 blob | **不能**解密 |
| （无） | 没有 `call_key`、没有 IK 私钥副本、没有新增派生盐表 | — |

因此给通话加需求时，**不要**在服务端新增任何密钥材料或派生步骤：`call_key` 一旦被服务端可计算，「服务端零密钥」这条前提就同时失效于消息与通话两条链路。

### TOFU 提示：`call_key` 继承消息 E2E 的信任

> `IK_peer` 由本服务分发，所以 `call_key` 的安全性等同于消息 E2E 对 `IK_peer` 的信任，不多也不少：
> - 若服务端在**首次信任之前**（或客户端未做钉住比对时）把双方的 `IK_peer` 一起换掉，两端派生出的是同一把「与中间人共享」的 `call_key`，`fp_mac` 校验照样通过——`fp_mac` 只把 DTLS 指纹绑定到 `call_key`，挡的是信令服务器替换 SDP/指纹，挡不住身份公钥被替换。
> - 公钥轮换、设备下线、私密会话关闭都不产生「密钥已变更」的通知（见下节），客户端必须自己决定何时重拉并比对。
> - 彻底解法是安全码（safety number）带外人工比对，当前仍在路线图上（本版非目标）；TOFU 的价值是「让替换可被发现、可留痕」，最终裁决在人。

### 与通话权限的重合与差异

`KeysService.getPeerDeviceKey` 与 `CallService.create` 走的是同一组绑定关系判定，因此**能取到 `IK_peer` 的设备集合 = 能在私密会话里呼叫/接听的设备集合**，通话权限没有绕开公钥可见性：

| 判定 | `GET /keys/device/:conversationId` | `POST /calls`（`call.service.ts`） |
| --- | --- | --- |
| 会话类型 | `e2e_mode !== 1` → 400 `该会话不是端到端加密会话` | 只要求 `conversations.type === 'private'`，普通 `e2e_mode = 0` 私聊**放行** |
| 激活状态 | `e2e_state !== 2` → 404 `私密会话尚未建立` | `e2e_mode === 1 && e2e_state !== 2` → 409 `CALL_STATE_INVALID` |
| 绑定设备 | 403，**无结构化 code** | 403 `CALL_NOT_BOUND_DEVICE` |

> **一处契约裂缝**：普通（`e2e_mode = 0`）私聊里 `POST /calls` 会成功，但客户端拿不到对方 `IK_peer`（本接口对该会话直接 400），按现有契约无法派生 `call_key`。要么前端在非私密会话里禁用通话入口，要么放开本接口的 `e2e_mode` 校验——但后一种做法会重新放大公钥暴露面（正是 `user_keys` 被删掉的理由），属于产品决策而非实现细节。

### 轮换不广播，通话侧的表象是「指纹校验失败」

`uploadDeviceKey` 的轮换分支只写日志，`WS_EVENTS.KEY_CHANGED` 无发射点。若客户端仍钉着旧 `IK_peer`，它用一个对方已不再持有的公钥去派生 `call_key`，结果是：SDP 解不开或 `fp_mac` 不匹配，而前端契约要求「校验失败立即挂断并提示通话密钥校验失败（可能存在中间人）」。这与真正的 MITM 在表象上无法区分，服务端也无法区分（它没有私钥）。排查此类「通话突然全部打不通」时，先核对双方的 `GET /keys/device/me` 与本地钉住的公钥，再怀疑中间人。

## 生命周期：谁在什么时候删掉一行公钥

公钥行的删除不由 keys 模块自己发起，而是跟着「设备消失」走：

```mermaid
sequenceDiagram
    participant Cli as 客户端
    participant AC as AuthController
    participant AS as AuthService
    participant CS as CallService
    participant ES as E2eService
    participant KS as KeysService

    Cli->>AC: POST /auth/devices/:deviceId/offline（或 logout）
    AC->>AS: removeDevice(userId, deviceId)
    AS->>AS: DELETE devices 行（JWT 守卫随后对该设备立即 401）
    AS->>CS: endByDevice(deviceId)（独立的 try，失败只 warn）
    CS-->>AS: 该设备参与的通话置 ended / missed
    AS->>ES: closeSecretChatsBoundTo(deviceId, 'device_removed')
    ES-->>AS: 物理删除绑定的私密会话
    AS->>KS: deleteDeviceKeyByDeviceId(deviceId)
    KS-->>AS: 返回受影响行数
    AS->>AS: authCache.invalidate 并广播 device:removed
```

图注：`removeDevice` 里的联动清理——通话结束在前一个 `try`，私密会话关闭与公钥删除在后一个 `try`，两处失败都只 `console.warn`，不阻塞设备下线主流程。

三个删除入口要区分：

| 方法 | 删除条件 | 使用者 |
| --- | --- | --- |
| `deleteDeviceKey(userId, deviceId)` | `(user_id, device_id)` | 按用户+设备精准删；`deviceId` 为空时静默返回 |
| `deleteDeviceKeyByDeviceId(deviceId)` | 仅 `device_id` | 设备下线/被踢（`AuthService.removeDevice`）；返回 `affected` 行数 |
| 迁移 `down()` | 整表 | `migration:revert` |

`deleteDeviceKeyByDeviceId` 只按 `device_id` 删的前提是**`device_id` 全局唯一**（`devices.id` 是主键，客户端生成的设备标识不是 `(user, device)` 复合键）。若将来引入「同一 device_id 归属多个用户」的模型，这条删除会跨用户误删。

删除的实际效果对该设备是三重断链：

- 该设备即便本地还留着私钥与消息缓存，也**不再被当作加密目标**（对端查公钥会 404），新消息无法为它加密；
- 绑定会话已被物理删除，旧密文也不再可达；
- 通话侧：`devices` 行已消失且 `is_online` 不再成立，`pickCalleeDevice` 会以 `CALL_PEER_OFFLINE` 拒绝把它当被叫；进行中的通话已在 `endByDevice` 里结束。

## 遗留物：`assertPeerRelation` 与 `key:changed`

两处「历史遗留」容易误判，明确写下来：

**`KeysService.assertPeerRelation()` 是死代码。** 它与 `E2eService` 的私有 `assertPeerRelation`（`e2e.service.ts` 的 `private` 方法，无修饰符导出）逻辑几乎逐字相同（`ConversationMember` 自连接，`m1.user_id = me AND m2.user_id = target`，取 1 行，无共同会话抛 403），但 `src/` 内**没有调用方**——`requestSecretChat` 调的是 e2e 模块自己的私有版本。保留副本的成本是：改关系校验规则（例如把「共同会话」换成「联系人」）时必须同步两处，否则 keys 模块里那份会悄悄过时。

**`WS_EVENTS.KEY_CHANGED` / `key:changed` 已无发射点。** 常量与 payload 类型仍在 `src/modules/events/events.types.ts`，但原先由用户级 `POST /keys` 的覆盖更新触发；重写成设备级后，`uploadDeviceKey` 的轮换分支只写日志。也就是说：**当前服务端不会主动通知任何人「某台设备的公钥变了」**。变更检测完全依赖客户端重新拉取后比对——这与 TOFU 的「人工确认」语义并不冲突，但意味着客户端必须自己决定何时重拉（进会话时、发送加密消息前、发起通话前，或依靠 `GET /keys/device/:conversationId` 的每次读取）。`docs/TOFU_FRONTEND.md` 里对 `key:changed` 的监听与 `/keys/query` 批量同步都属于已被 V6.2 取代的用户级方案，不要据此实现。

## 为什么要删掉 `user_keys`，以及它回来了会怎样

迁移 `1768200002000-DropUserKeys.ts` 做了 `DROP TABLE user_keys`，同时下线 `POST /keys`、`GET /keys/:userId`、`POST /keys/query` 三个接口。原因是用户级密钥在语义上无法支撑设备配对模型：

| 若保留 `user_keys` 并继续参与判权 | 回归 |
| --- | --- |
| 一用户一行、后登录覆盖 | 只有最后登录的设备能解密；多端互相顶掉，用户无法自查「哪台能解」 |
| 密钥维度是用户 | 与「一条私密会话 = 两台具体设备」直接矛盾，403 判定无法表达「你这台不是绑定设备」 |
| 旧 `GET /keys/:userId` 按「共同会话」授权 | 任何同会话成员都能拿到对方公钥，绕过 `e2e_device_a/b` 的绑定校验，等于把私密会话的设备隔离降级成用户级隐私 |
| 旧 `POST /keys/query` 批量接口 | 需要跨用户聚合并返回「我无权访问」的他人公钥，扩大了公钥暴露面；对端公钥应只从 `conversationId` 这条路取 |
| 半残的向后兼容 | 存量加密消息「只有一台设备能解」，形成「看似能解、其实解不了」的迷惑状态 |

因此产品明确接受了代价（本项目不做向后兼容）：**迁移前发出的加密消息不再可解密**，前端统一展示「旧版加密消息，已无法解密」。

关键运维事实：**这条迁移不可回滚数据**。`down()` 只能用 `CREATE TABLE` 重建空表结构，原数据不可恢复，只能靠数据库备份。回滚后旧客户端会进入「所有用户都没上传过公钥」的状态，而且此时 `device_keys` 已被删除（若连带 revert 了迁移 ②），两端都取不到公钥。相关操作细节见 [迁移与表结构变更](../operations/migrations-and-schema.md)。

## 失败语义速查

| 场景 | HTTP | 抛出处 |
| --- | --- | --- |
| JWT 无 `deviceId`（上传/查询本设备） | 400 `缺少设备上下文，请重新登录` | `uploadDeviceKey` |
| 公钥形状不符（非 43-44 字符 / 含非 base64 字符） | 400 校验错误 | `class-validator` + DTO |
| 上传超过 5 次/分钟 | 429 | `@Throttle` |
| 会话不存在 | 404 `会话不存在` | `getPeerDeviceKey` |
| 会话 `e2e_mode !== 1` | 400 `该会话不是端到端加密会话` | 同上 |
| 会话 `e2e_state !== 2`（pending） | 404 `私密会话尚未建立` | 同上 |
| 本设备非绑定设备 | 403 `本设备不是该私密会话的绑定设备`（无 `code`） | 同上 |
| 对方设备信息缺失（`e2e_device_b`/`user_b` 为空） | 404 `对方设备信息缺失` | 同上 |
| 对方未上传公钥 | 404 `对方尚未上传设备公钥，无法加密发送` | 同上 |
| 本设备公钥未上传（自检） | 200 `{ exists: false }` | `getMyDeviceKey` |

沿用到通话侧的两个后果（本模块不负责抛出）：私密会话 pending 时 `POST /calls` 返回 409 `CALL_STATE_INVALID`（而不是本接口的 404）；本接口 404「对方尚未上传设备公钥」意味着客户端不可能凑出 `call_key`，也应在前端拦住通话入口，而不是等服务端 409。

## 改动这份代码时的检查表

- **不要把 `device_id` 加回请求体**。它是防伪造的锚点：一旦接受 body 传参，任何登录用户都能覆盖别人设备的公钥。
- **不要在校验里要求 44 字符**。归一化是幂等的核心，正则放宽到 `=?` 是刻意的；收紧会立刻复现 B3 的 TOFU 误报（消息与通话两侧同时误报）。
- **不要在 `getPeerDeviceKey` 里放宽到「共同会话成员即可读」**。那会把设备级隔离退化成用户级，正是 `user_keys` 被删除的理由；而且这份公钥现在还决定通话密钥，放宽等于把通话 `call_key` 的分发面一起放大。
- **不要新增私钥字段，也不要为通话新增密钥材料**。`device_keys` 只有公钥、`calls` 只有 `eph_pub` 与 `fp_mac`，服务端解密能力为零是设计前提，不是待办。
- **不要把 `call_key` 或 IK 私钥搬进服务端**以求「通话可靠性」。那会让服务端从「零密钥」变成「能解密通话」，同时废掉消息与通话两条链路的 E2E 保证。
- **不要假设 `assertPeerRelation`（keys 版）被调用**。它目前是死代码，改关系规则请改 `E2eService` 里的私有实现。
- **不要依赖 `key:changed` 做轮换通知**。当前没有任何发射点；若将来补上，也要同时定义设备级 payload（现在的历史 payload 是 `{ user_id, updated_at }`，没有 `device_id`）。

### 相关测试

`test/modules/keys/keys.service.spec.ts` 用 `jest.fn` 替身 repository（不连 DB）覆盖服务层分支：上传的四种情形（首次 / 幂等 / 轮换 / 缺 `deviceId`）与 B3 归一化三组合、`getMyDeviceKey` 的两条分支、`getPeerDeviceKey` 的五种拒绝/成功路径、按 `device_id` 删除与空参不删。`test/modules/secret-chat/logout.spec.ts` 从 `AuthService` 侧打桩 `deleteDeviceKeyByDeviceId`，验证退出登录的设备下线链路；`test/modules/auth/*.spec.ts`、`test/common/auth-cache-invalidation.spec.ts` 也各自替身了该方法，说明「下线即删公钥」被当作 removeDevice 的固定契约使用。测试策略与运行方式见 [测试策略](../testing/test-strategy.md)。

> 未被覆盖的行为：`assertPeerRelation`（无调用方，也就没有用例）；控制器层（限流、`@ResponseMessage`）没有 e2e 测试；「`updated_at` 在 `updated=false` 时不变化」依赖 MySQL 的 `ON UPDATE CURRENT_TIMESTAMP` 语义，单测用替身 repository 无法验证。
