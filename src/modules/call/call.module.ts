import { Module } from '@nestjs/common';
import { CallController } from './call.controller';
import { CallService } from './call.service';
import { TurnService } from './turn.service';
import { MessageModule } from '../message/message.module';

/**
 * 语音 / 视频通话模块（V7.0）。
 *
 * 依赖的 EventsGateway 由 @Global 的 EventsModule 提供，无需 import。
 * 导出 CallService：会话关闭、设备下线等场景需要强制结束其上进行中的通话。
 */
@Module({
  // 通话记录通过 MessageService 落库（继承焚毁/回执/WS 推送）
  imports: [MessageModule],
  controllers: [CallController],
  providers: [CallService, TurnService],
  exports: [CallService],
})
export class CallModule {}
