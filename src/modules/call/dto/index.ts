import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import {
  CALL_FP_MAC_RE,
  CALL_KINDS,
  CALL_PAYLOAD_MAX_BYTES,
  CALL_PUBKEY_RE,
  CALL_ICE_MAX_BYTES,
} from '../call.constants';

/**
 * 通话信令的请求体（V7.0）。
 *
 * 约定：`payload` 是客户端用 call_key 加密后的 SDP / ICE（base64），
 * 服务端只做长度校验与转发，**不解析内容**。
 */

/** base64 膨胀 4/3，再留一点余量 */
const PAYLOAD_MAX_CHARS = Math.ceil((CALL_PAYLOAD_MAX_BYTES * 4) / 3) + 64;
const ICE_MAX_CHARS = Math.ceil((CALL_ICE_MAX_BYTES * 4) / 3) + 64;

const PUBKEY_MSG = 'eph_pub 必须是 32 字节 X25519 公钥的 base64（43/44 字符）';
const MAC_MSG = 'fp_mac 必须是 HMAC-SHA256 的 base64（43/44 字符）';

export class CreateCallDto {
  @ApiProperty({ description: '通话所在会话', format: 'uuid' })
  @IsUUID('4', { message: 'conversation_id 必须是合法 UUID' })
  conversation_id: string;

  @ApiProperty({ description: '通话类型', enum: CALL_KINDS })
  @IsIn(CALL_KINDS, { message: 'kind 只能是 audio / video' })
  kind: (typeof CALL_KINDS)[number];

  @ApiProperty({ description: '主叫临时 X25519 公钥（base64）' })
  @IsString()
  @Matches(CALL_PUBKEY_RE, { message: PUBKEY_MSG })
  eph_pub: string;

  @ApiProperty({ description: '主叫对自身 DTLS 指纹的 HMAC（base64）' })
  @IsString()
  @Matches(CALL_FP_MAC_RE, { message: MAC_MSG })
  fp_mac: string;

  @ApiProperty({ description: '加密后的 offer SDP（base64，服务端不解析）' })
  @IsString()
  @MinLength(1, { message: 'payload 不能为空' })
  @MaxLength(PAYLOAD_MAX_CHARS, { message: 'payload 过大' })
  payload: string;

  @ApiProperty({
    description: '可选：指定被叫设备（缺省时由服务端按绑定关系/在线态选择）',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  to_device_id?: string;
}

export class AcceptCallDto {
  @ApiProperty({ description: '被叫临时 X25519 公钥（base64）' })
  @IsString()
  @Matches(CALL_PUBKEY_RE, { message: PUBKEY_MSG })
  eph_pub: string;

  @ApiProperty({ description: '被叫对自身 DTLS 指纹的 HMAC（base64）' })
  @IsString()
  @Matches(CALL_FP_MAC_RE, { message: MAC_MSG })
  fp_mac: string;

  @ApiProperty({ description: '加密后的 answer SDP（base64）' })
  @IsString()
  @MinLength(1, { message: 'payload 不能为空' })
  @MaxLength(PAYLOAD_MAX_CHARS, { message: 'payload 过大' })
  payload: string;
}

export class RejectCallDto {
  @ApiProperty({ description: '拒接原因：decline=主动拒绝，busy=忙线', enum: ['decline', 'busy'] })
  @IsOptional()
  @IsIn(['decline', 'busy'], { message: 'reason 只能是 decline / busy' })
  reason?: 'decline' | 'busy';
}

export class CallIceDto {
  @ApiProperty({ description: '加密后的 ICE 候选（base64）' })
  @IsString()
  @MinLength(1, { message: 'payload 不能为空' })
  @MaxLength(ICE_MAX_CHARS, { message: 'payload 过大' })
  payload: string;
}

export class HangupCallDto {
  @ApiProperty({ description: '可选结束说明（仅记录原因，不含内容）', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  reason?: 'hangup' | 'session_closed';
}
