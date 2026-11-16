# 语音 / 视频通话加密实施方案（后端）

> 版本：V7.0 设计稿 · 2026-11-13
> 关联：[E2E_SECRET_CHAT.md](./E2E_SECRET_CHAT.md) · [websocket-events.md](./websocket-events.md) · [SECURITY_AUDIT_E2E_BURN.md](./SECURITY_AUDIT_E2E_BURN.md)

---

## 1. 目标与非目标

| 目标 | 说明 |
|---|---|
| 1:1 语音 / 视频通话 | 端到端加密，服务端无法解密媒体 |
| 私密会话内通话 | 只有**绑定设备**能发起/接听（延续 V6.2 语义） |
| 通话记录 | 结束后落一条消息，随会话焚毁/关闭一起销毁 |
| 服务端零密钥 | 只转发加密 blob，不解析 SDP/ICE |

**非目标（本期）**：群通话 / SFU / 屏幕共享 —— 见 §9 二期。

---

## 2. 为什么不用 socket.io 做信令

现有架构里 **客户端 → 服务端全部走 HTTP**，socket.io 只做服务端 → 客户端推送。
通话信令沿用它：

```
客户端 ──POST /calls/*──→ 服务端 ──WS call:*──→ 对端设备
```

好处：断线重连不受影响、可审计、可限流、无需给网关加鉴权分支。

---

## 3. 加密与信令分离

服务端只认识三个字段：

| 字段 | 内容 | 服务端能否读 |
|---|---|---|
| `eph_pub` | 发起方临时 X25519 公钥（43/44 字符 base64） | 能，但无用 |
| `fp_mac` | HMAC-SHA256(call_key, "fp:" + DTLS 指纹) | 不能验证，只透传 |
| `payload` | AES-256-GCM(call_key, SDP 或 ICE) 的密文 blob | **不能** |

`call_key` 由双方用现有设备身份密钥 + 临时密钥派生，服务端没有私钥 → 无法计算。

```
salt     = conversationId + ":" + caller_eph_pub      ← 双方都能算，且每通电话唯一
call_key = HKDF-SHA256(
  X25519(eph_self, IK_peer) ‖ X25519(IK_self, IK_peer),
  salt = salt,
  info = "burnmsg-call-v1",
  32
)
```

> **为什么不能用服务端 `call_id` 当 salt**：`POST /calls` 的 body 里必须带
> `fp_mac` / `payload`，而这两者都依赖 `call_key`；此时客户端还没拿到服务端生成的
> `call_id` —— 死循环。
> 改用 `conversationId + caller_eph_pub` 后：
> - 主叫在发请求前就能算（知道自己会话 ID 和自己的临时公钥）；
> - 被叫从 `call:incoming.eph_pub` 拿到同一个值，也能算；
> - 每通电话 `eph` 都是新的 → salt 每通唯一，前向保密不受影响；
> - **服务端从不校验 salt**（它根本算不出 call_key），所以后端契约完全不受影响。

---

## 4. 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/calls` | 发起通话（振铃），推 `call:incoming` 给对方绑定设备 |
| POST | `/calls/:id/accept` | 接听，推 `call:accepted` 给主叫 |
| POST | `/calls/:id/reject` | 拒接（含忙线），推 `call:rejected` |
| POST | `/calls/:id/ice` | 转发 ICE 候选（加密 blob） |
| POST | `/calls/:id/hangup` | 挂断，推 `call:ended` 给双方 |
| GET | `/calls/:id` | 查询状态（重连/多标签用） |
| GET | `/calls/turn-credentials` | 临时 TURN 凭据（HMAC 派生，不落库） |

---

## 5. 状态机

```
        POST /calls
             │
             ▼
        ┌─────────┐  超时 45s  ┌────────┐
        │ ringing │───────────→│ missed │
        └────┬────┘            └────────┘
             │ accept            ▲
             ▼                   │
        ┌─────────┐   reject ────┤
        │ active  │              │
        └────┬────┘         ┌────┴─────┐
             │ hangup       │ rejected │
             ▼              └──────────┘
        ┌─────────┐
        │  ended  │
        └─────────┘
```

只允许 `ringing → active`、`ringing → rejected/missed`、`active → ended`。
所有其它迁移返回 409 `CALL_STATE_INVALID`。

---

## 6. 权限规则

| 规则 | 校验 |
|---|---|
| 必须是会话成员 | `conversation_members` |
| 私密会话只能绑定设备 | `e2e_mode=1 && e2e_state=2` → `caller_device_id ∈ {e2e_device_a,b}` |
| 同一用户同时只能有 1 通进行中 | `state IN (ringing, active)` 且 caller/callee 命中 |
| 同一会话同时只能有 1 通 | 同上按 conversation 维 |
| 被叫设备必须存在且在线 | `devices.is_online=1`（离线直接 409 `CALL_PEER_OFFLINE`） |

### 6.1 私密会话的「被叫设备」怎么选（V7.1 修正）

私密会话只有两台绑定设备，**被叫恒为「不是主叫那一台」的另一台**，双向呼叫都成立：

```
主叫 device_a → 被叫 device_b
主叫 device_b → 被叫 device_a
```

优先级：

1. `to_device_id` 显式指定，且它确实属于该会话的绑定设备 → 用它；
2. 否则按 `callerDeviceId` 反推另一台；
3. `e2e_device_a` / `e2e_device_b` 任一为空 → 409 `CALL_PEER_OFFLINE: 对方尚未绑定设备`。

> 早期实现固定取 `e2e_device_b` 当被叫，导致 device_b 那方呼叫时把自己当被叫、
> 按 `user_id` 查不到 → 误报「对方绑定设备已下线」。修复见提交记录（V7.1）。

---

## 7. 数据模型

```sql
CREATE TABLE calls (
  id                 varchar(36) PRIMARY KEY,
  conversation_id    varchar(36) NOT NULL,
  caller_user_id     varchar(36) NOT NULL,
  caller_device_id   varchar(36) NOT NULL,
  callee_user_id     varchar(36) NOT NULL,
  callee_device_id   varchar(36) NOT NULL,
  kind               varchar(10) NOT NULL,          -- audio | video
  state              varchar(20) NOT NULL,          -- ringing | active | ended | rejected | missed
  caller_eph_pub     varchar(100) NULL,
  callee_eph_pub     varchar(100) NULL,
  caller_fp_mac      varchar(100) NULL,
  callee_fp_mac      varchar(100) NULL,
  invite_payload     text NULL,                     -- 加密 SDP
  answer_payload     text NULL,
  end_reason         varchar(20) NULL,              -- hangup | reject | timeout | peer_offline | session_closed
  created_at         datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  accepted_at        datetime NULL,
  ended_at           datetime NULL,
  KEY idx_calls_state (state),
  KEY idx_calls_callee (callee_device_id, state),
  KEY idx_calls_caller (caller_device_id, state),
  KEY idx_calls_conversation (conversation_id, state)
);
```

> 不存任何明文媒体、不存密钥、不存 TURN 密码。

---

## 8. 通话记录

挂断 / 拒接 / 超时后，调用 `MessageService.sendMessage` 写一条 `type='call'` 的消息：

```
content = "语音通话 · 01:23 已接通"（或 "未接听" / "已拒接"）
```

- 普通会话：明文摘要（不含任何通话内容）；
- 私密会话：内容同样是摘要，服务端本来就知道时长；**不做额外加密**（避免为此引入客户端密钥依赖）；
- 记录随会话焚毁 / 私密会话关闭一起物理删除。

---

## 9. 二期：群通话（SFU + SFrame）

| 项 | 方案 |
|---|---|
| SFU | LiveKit（内置 E2EE）或 mediasoup |
| 媒体加密 | SFrame（RFC 9605）：每帧 AES-GCM，RTP 头不加密供选流 |
| 密钥分发 | 每个 sender 一把 `sender_key`，用 1:1 的 call_key 逐人包裹 |
| 轮换 | 每 30s / 1000 帧换 key，旧 key 保留一个窗口 |
| 兼容 | 检测 `RTCRtpScriptTransform`，不支持则明确提示"该设备不支持加密通话" |

---

## 10. 提交计划（每份 ~100 行，便于审计）

| # | 提交 | 内容 |
|---|---|---|
| 1 | `docs(call)` | 本文档（清单 + 方案） |
| 2 | `feat(call): 迁移` | `calls` 表（幂等 + down） |
| 3 | `feat(call): 实体与常量` | `Call` 实体、状态常量、`CALL_KIND` |
| 4 | `feat(call): WS 事件` | `call:incoming/accepted/rejected/ended/ice` + payload 类型 |
| 5 | `feat(call): DTO` | 5 个请求 DTO + 3 个响应 DTO，含 blob 长度上限 |
| 6 | `feat(call): 服务` | 鉴权、建通话、并发约束、状态机 |
| 7 | `feat(call): 控制器` | 6 个信令接口 + 限流 |
| 8 | `feat(call): 通话记录` | 结束写消息（焚毁联动） |
| 9 | `feat(call): TURN 凭据` | coturn `use-auth-secret` 派生 |
| 10 | `feat(call): 超时清理` | 振铃 45s → missed；active 4h → ended |
| 11 | `test(call)` | 鉴权 / 状态机 / 超时单测 |
| 12 | `docs(call)` | openapi + 前端接入片段 |

---

## 11. 前端要对齐的契约（摘要）

1. `call_key` 派生：与消息同一套 X25519 双路 ECDH，只换 `info`；
2. SDP / ICE **必须加密**后再放进 `payload`（服务端只透传）；
3. `fp_mac` 用 `call_key` 做 HMAC，收到对端 `fp_mac` 必须校验；
4. 私密会话里只有 `e2e_device_a/b` 能接听；
5. 媒体本身走 WebRTC DTLS-SRTP，1:1 不需要额外帧加密。

---

## 12. 风险与取舍

| 风险 | 说明 |
|---|---|
| 服务端可见元数据 | 谁和谁、时长、码率、包大小 |
| 无录音/质检 | E2E 通话无法服务端录制，企业合规需提前确认 |
| TOFU 首次信任 | `IK_peer` 来自服务端，首次仍可能被替换；需安全码核对才能彻底解决 |
| 单实例 | 通话状态在 DB，但 WS 推送是进程内；多实例需 Redis adapter |

---

## 13. 实现状态（2026-11-13）

| 项 | 状态 | 位置 |
|---|---|---|
| calls 表迁移 | ✅ | `src/database/migrations/1768300000000-AddCalls.ts` |
| Call 实体 / 常量 | ✅ | `src/entities/call.entity.ts`、`src/modules/call/call.constants.ts` |
| WS 事件（5 个） | ✅ | `src/modules/events/events.types.ts` |
| 信令 DTO | ✅ | `src/modules/call/dto/` |
| 鉴权 / 状态机 | ✅ | `src/modules/call/call.service.ts` |
| 控制器（7 个接口） | ✅ | `src/modules/call/call.controller.ts` |
| 通话记录（焚毁联动） | ✅ | `CallService.writeRecord()` |
| TURN 临时凭据 | ✅ | `src/modules/call/turn.service.ts` |
| 振铃/超长清理 | ✅ | `CallService.sweepTimeouts()` |
| 会话关闭 / 设备下线联动 | ✅ | `E2eService.hardDelete()`、`AuthService.removeDevice()` |
| 单测 15 条 | ✅ | `test/modules/call/call.service.spec.ts` |
| 前端 `callCrypto.js` | ⏳ | 前端仓库实现（本仓库仅提供契约） |
| 群通话（SFU + SFrame） | ⏳ | 二期 |

### 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `TURN_URLS` | stun 公共服务器 | `turn:host:3478,turns:host:5349` |
| `TURN_SECRET` | 空 | 与 coturn `static-auth-secret` 一致；为空则只下发 STUN（`turn_enabled=false`，不再 503） |
| `STUN_URLS` | 空 | 自建 STUN 列表（可复用 coturn 的 3478）；**不内置任何第三方公共 STUN** |
| `TURN_TTL_SECONDS` | 3600 | 临时凭据有效期 |
| `CALL_RING_TIMEOUT_SECONDS` | 45 | 振铃超时 |
| `CALL_MAX_HOURS` | 4 | 通话最长时长（兜底挂断） |
