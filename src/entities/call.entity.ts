import { Entity, PrimaryColumn, Column, CreateDateColumn, Index } from 'typeorm';

/** 通话类型 */
export type CallKind = 'audio' | 'video';

/** 通话状态机（见 docs/CALL_ENCRYPTION.md §5） */
export type CallState = 'ringing' | 'active' | 'ended' | 'rejected' | 'missed';

/** 结束原因 */
export type CallEndReason =
  | 'hangup'
  | 'reject'
  | 'timeout'
  | 'peer_offline'
  | 'session_closed';

/**
 * 通话会话（V7.0）。
 *
 * ⚠️ 安全边界（与 docs/CALL_ENCRYPTION.md 一致）：
 *  - `invite_payload` / `answer_payload` 是**客户端用 call_key 加密后的 SDP/ICE**，
 *    服务端只透传，不解析、不解密；
 *  - `caller_fp_mac` / `callee_fp_mac` 是双方对自身 DTLS 指纹的 HMAC，
 *    服务端只存储与转发，由**对端**校验（服务端没有私钥，伪造不出来）；
 *  - 本表不含媒体、不含 call_key、不含 TURN 密码。
 */
@Entity('calls')
export class Call {
  @PrimaryColumn({ length: 36 })
  id: string;

  @Index('idx_calls_conversation')
  @Column({ length: 36 })
  conversation_id: string;

  @Index('idx_calls_caller')
  @Column({ length: 36 })
  caller_user_id: string;

  @Column({ length: 36 })
  caller_device_id: string;

  @Column({ length: 36 })
  callee_user_id: string;

  @Index('idx_calls_callee')
  @Column({ length: 36 })
  callee_device_id: string;

  @Column({ length: 10 })
  kind: CallKind;

  @Index('idx_calls_state')
  @Column({ length: 20 })
  state: CallState;

  /** 主叫临时 X25519 公钥（base64，43/44 字符） */
  @Column({ length: 100, nullable: true })
  caller_eph_pub: string | null;

  /** 被叫临时 X25519 公钥 */
  @Column({ length: 100, nullable: true })
  callee_eph_pub: string | null;

  /** 主叫对自身 DTLS 指纹的 HMAC（base64） */
  @Column({ length: 100, nullable: true })
  caller_fp_mac: string | null;

  /** 被叫对自身 DTLS 指纹的 HMAC */
  @Column({ length: 100, nullable: true })
  callee_fp_mac: string | null;

  /** 加密后的 offer SDP（服务端不解密） */
  @Column({ type: 'text', nullable: true })
  invite_payload: string | null;

  /** 加密后的 answer SDP（服务端不解密） */
  @Column({ type: 'text', nullable: true })
  answer_payload: string | null;

  @Column({ length: 20, nullable: true })
  end_reason: CallEndReason | null;

  @Index('idx_calls_created')
  @CreateDateColumn({ type: 'datetime' })
  created_at: Date;

  @Column({ type: 'datetime', nullable: true })
  accepted_at: Date | null;

  @Column({ type: 'datetime', nullable: true })
  ended_at: Date | null;
}
