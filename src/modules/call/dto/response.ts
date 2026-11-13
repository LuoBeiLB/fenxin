import { ApiProperty } from '@nestjs/swagger';
import type { CallEndReason, CallKind, CallState } from '../call.constants';

/** 通话对象（GET /calls/:id 与信令响应） */
export class CallView {
  @ApiProperty({ description: '通话 ID' })
  id: string;

  @ApiProperty({ description: '所在会话' })
  conversation_id: string;

  @ApiProperty({ description: '通话类型', enum: ['audio', 'video'] })
  kind: CallKind;

  @ApiProperty({
    description: '状态：ringing 振铃 / active 通话中 / ended 已结束 / rejected 已拒接 / missed 未接听',
    enum: ['ringing', 'active', 'ended', 'rejected', 'missed'],
  })
  state: CallState;

  @ApiProperty({ description: '主叫用户 ID' })
  caller_user_id: string;

  @ApiProperty({ description: '主叫设备 ID' })
  caller_device_id: string;

  @ApiProperty({ description: '被叫用户 ID' })
  callee_user_id: string;

  @ApiProperty({ description: '被叫设备 ID' })
  callee_device_id: string;

  @ApiProperty({ description: '结束原因（未结束为 null）', nullable: true })
  end_reason: CallEndReason | null;

  @ApiProperty({ description: '创建时间' })
  created_at: Date;

  @ApiProperty({ description: '接听时间（未接通为 null）', nullable: true })
  accepted_at: Date | null;

  @ApiProperty({ description: '结束时间（未结束为 null）', nullable: true })
  ended_at: Date | null;

  @ApiProperty({ description: '已接通时长（秒；未接通为 null）', nullable: true })
  duration_seconds: number | null;
}

/** 信令接口的统一 ACK（真正的对端信息通过 WS 推送） */
export class CallSignalAck {
  @ApiProperty({ description: '通话 ID' })
  call_id: string;

  @ApiProperty({ description: '当前状态', enum: ['ringing', 'active', 'ended', 'rejected', 'missed'] })
  state: CallState;

  @ApiProperty({ description: '本次动作是否需要等待对端（true=已推送，等待 WS 事件）' })
  pending: boolean;
}

/** ICE 服务器配置（STUN 可无认证；TURN 用临时凭据，1 小时有效） */
export class TurnCredentialsView {
  @ApiProperty({
    description:
      'ICE 服务器地址（stun: / turn: / turns:）。未配置 TURN 时只含 STUN；都未配置时为空数组（仅 host 候选）',
    type: [String],
  })
  urls: string[];

  @ApiProperty({
    description: 'TURN 用户名（格式: <过期时间戳>:<userId>）；未启用 TURN 时为 null',
    nullable: true,
  })
  username: string | null;

  @ApiProperty({ description: 'TURN 临时密码（HMAC-SHA1 派生）；未启用 TURN 时为 null', nullable: true })
  credential: string | null;

  @ApiProperty({ description: '凭据有效期（秒）；未启用 TURN 时为 0' })
  ttl: number;

  @ApiProperty({
    description:
      '是否启用 TURN 中继。false 时前端应提示「当前网络可能无法建立通话」，但仍应尝试直连（STUN/host）',
  })
  turn_enabled: boolean;
}
