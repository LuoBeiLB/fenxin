/**
 * 通话常量（V7.0）。
 *
 * 集中在此，供 service / controller / sweeper / 测试共用，避免各处硬编码。
 */

/** 允许的通话类型 */
export const CALL_KINDS = ['audio', 'video'] as const;
export type CallKind = (typeof CALL_KINDS)[number];

/** 状态机（见 docs/CALL_ENCRYPTION.md §5） */
export const CALL_STATES = ['ringing', 'active', 'ended', 'rejected', 'missed'] as const;
export type CallState = (typeof CALL_STATES)[number];

/** 进行中的状态（同一用户/设备/会话的唯一性判定用） */
export const CALL_LIVE_STATES: readonly CallState[] = ['ringing', 'active'];

/** 结束原因 */
export const CALL_END_REASONS = [
  'hangup',
  'reject',
  'timeout',
  'peer_offline',
  'session_closed',
] as const;
export type CallEndReason = (typeof CALL_END_REASONS)[number];

/** 振铃超时（秒）：超过即判未接听，默认 45s */
export function callRingingTimeoutSeconds(): number {
  const n = parseInt(process.env.CALL_RING_TIMEOUT_SECONDS || '45', 10);
  return Number.isFinite(n) && n > 0 ? n : 45;
}

/** 通话最长时长（小时）：兜底挂断，防止僵尸通话，默认 4h */
export function callMaxDurationHours(): number {
  const h = parseInt(process.env.CALL_MAX_HOURS || '4', 10);
  return Number.isFinite(h) && h > 0 ? h : 4;
}

/**
 * 信令 payload 上限（字节）。
 * SDP 一般 3~8KB；加密后 base64 再膨胀 4/3，64KB 足够且能防内存滥用。
 */
export const CALL_PAYLOAD_MAX_BYTES = 64 * 1024;

/** 单次 ICE 批次上限（字节）：trickle 通常只有几百字节 */
export const CALL_ICE_MAX_BYTES = 8 * 1024;

/** 指纹 MAC 的 base64 长度（HMAC-SHA256 = 32 字节 → 44 字符） */
export const CALL_FP_MAC_RE = /^[A-Za-z0-9+/_-]{43,44}$/;

/** 临时公钥格式（与消息 E2E 一致：43/44 字符 base64） */
export const CALL_PUBKEY_RE = /^[A-Za-z0-9+/_-]{43,44}$/;

/** call_key 的 HKDF info（前后端必须一致） */
export const CALL_KEY_INFO = 'burnmsg-call-v1';

/**
 * call_key 的 HKDF salt（V7.1 修正）。
 *
 * ⚠️ 不能用服务端 `call_id`：`POST /calls` 的 body 里必须带 `fp_mac` / `payload`，
 * 二者都依赖 call_key；而 `call_id` 要等该接口返回才有 —— 死循环。
 *
 * 改用「会话 ID + 主叫临时公钥」：
 *  - 主叫发请求前就能算（自己有会话 ID 和自己的 eph 公钥）；
 *  - 被叫从 `call:incoming.eph_pub` 拿到同一个值，也能算；
 *  - 每通电话 eph 都是新的 → salt 唯一，前向保密不受影响；
 *  - 服务端从不校验 salt（它算不出 call_key），后端契约不变。
 *
 * 前端实现见 docs/CALL_FRONTEND_REFERENCE.md §1。
 */
export function callKeySalt(conversationId: string, callerEphPub: string): string {
  return `${conversationId}:${callerEphPub}`;
}

