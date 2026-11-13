import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ResponseMessage } from '../../common/decorators/response-message.decorator';
import { AuthPayload } from '../../common/guards/jwt-auth.guard';
import { CallService } from './call.service';
import { TurnService } from './turn.service';
import { AcceptCallDto, CallIceDto, CreateCallDto, HangupCallDto, RejectCallDto } from './dto';
import { CallSignalAck, CallView, TurnCredentialsView } from './dto/response';

/**
 * 通话信令（V7.0，1:1 语音/视频）。
 *
 * 设计要点：
 *  - 客户端 → 服务端走 HTTP（与现有架构一致：socket.io 只做服务端 → 客户端推送）；
 *  - SDP / ICE 由客户端用 call_key 加密后放 `payload`，服务端**不解析**；
 *  - 真正的对端数据通过 WS（call:incoming / accepted / ice / ended）下发；
 *  - 设备 ID 一律取自 JWT，不接受 body 传参。
 */
@ApiTags('通话')
@ApiBearerAuth()
@Controller('calls')
export class CallController {
  constructor(
    private readonly callService: CallService,
    private readonly turnService: TurnService,
  ) {}

  /** 发起通话：推 call:incoming 给对方（私密会话只推绑定设备） */
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post()
  @ResponseMessage('正在呼叫')
  create(@CurrentUser() user: AuthPayload, @Body() dto: CreateCallDto): Promise<CallSignalAck> {
    return this.callService.create(user.userId, user.deviceId, dto);
  }

  /** 接听：只有被叫的那台设备可以调用 */
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post(':id/accept')
  @HttpCode(200)
  @ResponseMessage('已接听')
  accept(
    @CurrentUser() user: AuthPayload,
    @Param('id') id: string,
    @Body() dto: AcceptCallDto,
  ): Promise<CallSignalAck> {
    return this.callService.accept(id, user.userId, user.deviceId, dto);
  }

  /** 拒接 / 忙线 */
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post(':id/reject')
  @HttpCode(200)
  @ResponseMessage('已拒接')
  reject(
    @CurrentUser() user: AuthPayload,
    @Param('id') id: string,
    @Body() dto: RejectCallDto,
  ): Promise<CallSignalAck> {
    return this.callService.reject(id, user.userId, user.deviceId, dto.reason ?? 'decline');
  }

  /** ICE 候选转发（payload 为加密 blob） */
  @Throttle({ default: { limit: 200, ttl: 60000 } })
  @Post(':id/ice')
  @HttpCode(200)
  @ResponseMessage('ok')
  async ice(
    @CurrentUser() user: AuthPayload,
    @Param('id') id: string,
    @Body() dto: CallIceDto,
  ): Promise<null> {
    await this.callService.ice(id, user.userId, user.deviceId, dto.payload);
    return null;
  }

  /** 挂断（振铃中挂断 = 取消） */
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post(':id/hangup')
  @HttpCode(200)
  @ResponseMessage('已挂断')
  hangup(
    @CurrentUser() user: AuthPayload,
    @Param('id') id: string,
    @Body() dto: HangupCallDto,
  ): Promise<CallSignalAck> {
    return this.callService.hangup(id, user.userId, user.deviceId, dto.reason ?? 'hangup');
  }

  /**
   * TURN 临时凭据（1 小时有效）。
   *
   * 注意：必须声明在 `GET :id` **之前**，否则会被当成 id 匹配。
   */
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  @Get('turn-credentials')
  @ResponseMessage('ok')
  turnCredentials(@CurrentUser() user: AuthPayload): TurnCredentialsView {
    return this.turnService.issue(user.userId);
  }

  /** 查询通话状态（重连 / 多标签对齐用） */
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @Get(':id')
  @ResponseMessage('ok')
  get(@CurrentUser() user: AuthPayload, @Param('id') id: string): Promise<CallView> {
    return this.callService.get(id, user.userId);
  }
}
