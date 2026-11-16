import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { Cron } from '@nestjs/schedule';
import { randomUUID } from 'crypto';
import { Call } from '../../entities/call.entity';
import { Conversation } from '../../entities/conversation.entity';
import { ConversationMember } from '../../entities/conversation-member.entity';
import { Device } from '../../entities/device.entity';
import { AppUser } from '../../entities/app-user.entity';
import { EventsGateway } from '../events/events.gateway';
import { MessageService } from '../message/message.service';
import { WS_EVENTS } from '../events/events.types';
import { AcceptCallDto, CreateCallDto } from './dto';
import { CallSignalAck, CallView } from './dto/response';
import {
  CALL_LIVE_STATES,
  CallEndReason,
  CallState,
  callMaxDurationHours,
  callRingingTimeoutSeconds,
} from './call.constants';

/**
 * 通话信令服务（V7.0，1:1 语音/视频）。
 *
 * 职责边界（重要）：
 *  - 只做**鉴权、状态机、转发**；SDP/ICE 是加密 blob，服务端不解析；
 *  - 不参与密钥：`call_key` 由双方用设备身份密钥 + 临时密钥派生；
 *  - `fp_mac` 只存储与转发，由**对端**校验（服务端没有私钥，伪造不出来）。
 *
 * 并发约束（防止僵尸通话/多方抢占）：
 *  - 一个用户同一时间只能有一通进行中通话；
 *  - 一个会话同一时间只能有一通进行中通话。
 */
@Injectable()
export class CallService {
  private readonly logger = new Logger('Call');

  /** 防止定时任务重入（单进程） */
  private sweeping = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly events: EventsGateway,
    private readonly messageService: MessageService,
  ) {}

  // ===================== 发起 =====================

  /** 发起通话：校验 -> 选被叫设备 -> 落库 ringing -> 推 call:incoming */
  async create(userId: string, deviceId: string, dto: CreateCallDto): Promise<CallSignalAck> {
    const conv = await this.dataSource
      .getRepository(Conversation)
      .findOne({ where: { id: dto.conversation_id } });
    if (!conv) throw new NotFoundException({ code: 'CALL_NOT_FOUND', message: '会话不存在' });

    await this.assertMember(conv.id, userId);
    this.assertCallableConversation(conv);
    this.assertDeviceAllowed(conv, deviceId);

    const calleeUserId = await this.peerUserId(conv.id, userId);
    const calleeDevice = await this.pickCalleeDevice(conv, calleeUserId, deviceId, dto.to_device_id);

    await this.assertNotBusy(userId, calleeUserId, conv.id);

    const callRepo = this.dataSource.getRepository(Call);
    const call = callRepo.create({
      id: randomUUID(),
      conversation_id: conv.id,
      caller_user_id: userId,
      caller_device_id: deviceId,
      callee_user_id: calleeUserId,
      callee_device_id: calleeDevice.id,
      kind: dto.kind,
      state: 'ringing',
      caller_eph_pub: dto.eph_pub,
      caller_fp_mac: dto.fp_mac,
      invite_payload: dto.payload,
      callee_eph_pub: null,
      callee_fp_mac: null,
      answer_payload: null,
      end_reason: null,
      accepted_at: null,
      ended_at: null,
    });
    await callRepo.save(call);

    const caller = await this.dataSource
      .getRepository(AppUser)
      .findOne({ where: { id: userId }, select: ['id', 'display_name'] });

    this.events.emitToDevices(WS_EVENTS.CALL_INCOMING, [calleeDevice.id], {
      call_id: call.id,
      conversation_id: conv.id,
      kind: call.kind,
      from_user: { id: userId, display_name: caller?.display_name ?? null },
      eph_pub: dto.eph_pub,
      fp_mac: dto.fp_mac,
      payload: dto.payload,
      created_at: call.created_at.toISOString(),
    });

    this.logger.log(`call ringing id=${call.id} kind=${call.kind} conv=${conv.id}`);
    return { call_id: call.id, state: 'ringing', pending: true };
  }

  // ===================== 查询 =====================

  /** 查询通话（参与者可见）；重连/多标签用来对齐状态 */
  async get(callId: string, userId: string): Promise<CallView> {
    const call = await this.loadCall(callId);
    this.assertParticipant(call, userId);
    return this.toView(call);
  }

  // ===================== 内部工具 =====================

  protected async loadCall(callId: string): Promise<Call> {
    const call = await this.dataSource.getRepository(Call).findOne({ where: { id: callId } });
    if (!call) throw new NotFoundException({ code: 'CALL_NOT_FOUND', message: '通话不存在' });
    return call;
  }

  protected assertParticipant(call: Call, userId: string): void {
    if (call.caller_user_id !== userId && call.callee_user_id !== userId) {
      throw new ForbiddenException({ code: 'CALL_NOT_MEMBER', message: '你不是该通话的参与者' });
    }
  }

  protected async assertMember(conversationId: string, userId: string): Promise<void> {
    const m = await this.dataSource
      .getRepository(ConversationMember)
      .findOne({ where: { conversation_id: conversationId, user_id: userId } });
    if (!m) throw new ForbiddenException({ code: 'CALL_NOT_MEMBER', message: '你不是该会话成员' });
  }

  /** 只支持 1:1 私聊；群/频道留到二期（SFU + SFrame） */
  private assertCallableConversation(conv: Conversation): void {
    if (conv.dissolved_at) {
      throw new BadRequestException({ code: 'CALL_SESSION_CLOSED', message: '会话已解散' });
    }
    if (conv.type !== 'private') {
      throw new BadRequestException({
        code: 'CALL_NOT_SUPPORTED',
        message: '当前版本仅支持 1:1 通话，群通话将在后续版本提供',
      });
    }
    if (conv.e2e_mode === 1 && conv.e2e_state !== 2) {
      throw new ConflictException({
        code: 'CALL_STATE_INVALID',
        message: '私密会话尚未建立，不能通话',
      });
    }
  }

  /** 私密会话：只有两台绑定设备能发起/接听（延续 V6.2 语义） */
  protected assertDeviceAllowed(conv: Conversation, deviceId: string): void {
    if (conv.e2e_mode !== 1) return;
    if (conv.e2e_device_a !== deviceId && conv.e2e_device_b !== deviceId) {
      throw new ForbiddenException({
        code: 'CALL_NOT_BOUND_DEVICE',
        message: '本设备不是该私密会话的绑定设备，不能发起/接听通话',
      });
    }
  }

  private async peerUserId(conversationId: string, userId: string): Promise<string> {
    const members = await this.dataSource
      .getRepository(ConversationMember)
      .find({ where: { conversation_id: conversationId } });
    const peer = members.find((m) => m.user_id !== userId);
    if (!peer) {
      throw new BadRequestException({ code: 'CALL_NOT_SUPPORTED', message: '会话中缺少对端成员' });
    }
    return peer.user_id;
  }

  /**
   * 选被叫设备：
   *  1. 私密会话 → 必须是「不是主叫那一台」的另一台绑定设备（双向呼叫都成立）；
   *  2. 显式指定 to_device_id → 校验归属；
   *  3. 否则选对端最近活跃的在线设备。
   *
   * V7.1：私密会话分支必须知道**主叫设备**，否则 device_b 那方呼叫时会把
   * 自己当成被叫，随后按 user_id 查不到 → 误报 CALL_PEER_OFFLINE。
   */
  private async pickCalleeDevice(
    conv: Conversation,
    calleeUserId: string,
    callerDeviceId: string,
    toDeviceId?: string,
  ): Promise<Device> {
    const repo = this.dataSource.getRepository(Device);

    if (conv.e2e_mode === 1) {
      // 私密会话只有两台绑定设备，被叫恒为「不是主叫那一台」的另一台。
      // - to_device_id 显式指定且属于该会话的绑定设备 → 用它；
      // - 否则按 callerDeviceId 反推：主叫是 a 就选 b，主叫是 b 就选 a。
      const boundId =
        !conv.e2e_device_a || !conv.e2e_device_b
          ? null
          : toDeviceId && (conv.e2e_device_a === toDeviceId || conv.e2e_device_b === toDeviceId)
            ? toDeviceId
            : conv.e2e_device_a === callerDeviceId
              ? conv.e2e_device_b
              : conv.e2e_device_a;

      if (!boundId) {
        throw new ConflictException({ code: 'CALL_PEER_OFFLINE', message: '对方尚未绑定设备' });
      }
      const dev = await repo.findOne({ where: { id: boundId, user_id: calleeUserId } });
      if (!dev) {
        throw new ConflictException({ code: 'CALL_PEER_OFFLINE', message: '对方绑定设备已下线' });
      }
      if (!dev.is_online) {
        throw new ConflictException({ code: 'CALL_PEER_OFFLINE', message: '对方设备当前不在线' });
      }
      return dev;
    }

    if (toDeviceId) {
      const dev = await repo.findOne({ where: { id: toDeviceId, user_id: calleeUserId } });
      if (!dev) throw new BadRequestException({ code: 'CALL_DEVICE_INVALID', message: '目标设备不存在' });
      if (!dev.is_online) {
        throw new ConflictException({ code: 'CALL_PEER_OFFLINE', message: '对方设备当前不在线' });
      }
      return dev;
    }

    const online = await repo
      .createQueryBuilder('d')
      .where('d.user_id = :uid AND d.is_online = 1', { uid: calleeUserId })
      .orderBy('d.last_active_at IS NULL', 'ASC')
      .addOrderBy('d.last_active_at', 'DESC')
      .getOne();
    if (!online) {
      throw new ConflictException({ code: 'CALL_PEER_OFFLINE', message: '对方当前不在线' });
    }
    return online;
  }

  /** 单通话约束：双方都不能有进行中的通话；同一会话也不能有两通 */
  private async assertNotBusy(
    callerUserId: string,
    calleeUserId: string,
    conversationId: string,
  ): Promise<void> {
    const live = CALL_LIVE_STATES as readonly CallState[];
    const conflict = await this.dataSource
      .getRepository(Call)
      .createQueryBuilder('c')
      .where('c.state IN (:...live)', { live })
      .andWhere(
        `(c.caller_user_id IN (:...users) OR c.callee_user_id IN (:...users) OR c.conversation_id = :conv)`,
        { users: [callerUserId, calleeUserId], conv: conversationId },
      )
      .getOne();
    if (conflict) {
      throw new ConflictException({ code: 'CALL_BUSY', message: '当前已有进行中的通话' });
    }
  }

  // ===================== 状态迁移 =====================

  /** 接听：只有被叫的**那一台**设备能接，且必须处于 ringing */
  async accept(
    callId: string,
    userId: string,
    deviceId: string,
    dto: AcceptCallDto,
  ): Promise<CallSignalAck> {
    const call = await this.loadCall(callId);
    this.assertCalleeDevice(call, userId, deviceId);
    this.assertState(call, 'ringing', '该通话已结束或已被处理');

    const now = new Date();
    call.state = 'active';
    call.callee_eph_pub = dto.eph_pub;
    call.callee_fp_mac = dto.fp_mac;
    call.answer_payload = dto.payload;
    call.accepted_at = now;
    await this.dataSource.getRepository(Call).save(call);

    this.events.emitToDevices(WS_EVENTS.CALL_ACCEPTED, [call.caller_device_id], {
      call_id: call.id,
      eph_pub: dto.eph_pub,
      fp_mac: dto.fp_mac,
      payload: dto.payload,
      at: now.toISOString(),
    });

    this.logger.log(`call active id=${call.id}`);
    return { call_id: call.id, state: 'active', pending: false };
  }

  /** 拒接：被叫主动拒绝或忙线 */
  async reject(
    callId: string,
    userId: string,
    deviceId: string,
    reason: 'decline' | 'busy' = 'decline',
  ): Promise<CallSignalAck> {
    const call = await this.loadCall(callId);
    this.assertCalleeDevice(call, userId, deviceId);
    this.assertState(call, 'ringing', '该通话已结束或已被处理');

    await this.markRejected(call, reason);
    return { call_id: call.id, state: 'rejected', pending: false };
  }

  /** ICE 候选转发：加密 blob 原样转给对端设备，服务端不解析 */
  async ice(callId: string, userId: string, deviceId: string, payload: string): Promise<void> {
    const call = await this.loadCall(callId);
    this.assertParticipant(call, userId);
    if (call.state !== 'ringing' && call.state !== 'active') {
      throw new ConflictException({ code: 'CALL_STATE_INVALID', message: '通话已结束' });
    }

    const toDevice =
      deviceId === call.caller_device_id ? call.callee_device_id : call.caller_device_id;
    this.events.emitToDevices(WS_EVENTS.CALL_ICE, [toDevice], {
      call_id: call.id,
      from_device_id: deviceId,
      payload,
      at: new Date().toISOString(),
    });
  }

  /** 挂断：任一方可挂；已结束则幂等返回 */
  async hangup(
    callId: string,
    userId: string,
    deviceId: string,
    reason: 'hangup' | 'session_closed' = 'hangup',
  ): Promise<CallSignalAck> {
    const call = await this.loadCall(callId);
    this.assertParticipant(call, userId);

    if (call.state !== 'ringing' && call.state !== 'active') {
      return { call_id: call.id, state: call.state, pending: false };
    }

    // 呼叫方在振铃阶段挂断 = 取消；被叫未接 → 记为未接听
    const nextState: CallState = call.state === 'ringing' ? 'missed' : 'ended';
    await this.finish(call, nextState, reason);
    return { call_id: call.id, state: nextState, pending: false };
  }

  /**
   * 供其它服务调用：会话关闭 / 私密会话被结束时，强制结束其上的进行中通话。
   * 返回被结束的通话数。
   */
  async endByConversation(conversationId: string, reason: CallEndReason): Promise<number> {
    const live = CALL_LIVE_STATES as readonly CallState[];
    const rows = await this.dataSource
      .getRepository(Call)
      .createQueryBuilder('c')
      .where('c.conversation_id = :cid', { cid: conversationId })
      .andWhere('c.state IN (:...live)', { live })
      .getMany();

    for (const c of rows) {
      await this.finish(c, c.state === 'active' ? 'ended' : 'missed', reason);
    }
    return rows.length;
  }

  /**
   * 供其它服务调用：设备下线 / 被踢时，结束它参与的所有进行中通话。
   * 返回被结束的通话数。
   */
  async endByDevice(deviceId: string): Promise<number> {
    const live = CALL_LIVE_STATES as readonly CallState[];
    const rows = await this.dataSource
      .getRepository(Call)
      .createQueryBuilder('c')
      .where('(c.caller_device_id = :d OR c.callee_device_id = :d)', { d: deviceId })
      .andWhere('c.state IN (:...live)', { live })
      .getMany();

    for (const c of rows) {
      await this.finish(c, c.state === 'active' ? 'ended' : 'missed', 'peer_offline');
    }
    return rows.length;
  }

  /**
   * 定时清理（每分钟）：
   *  1. 振铃超过 CALL_RING_TIMEOUT_SECONDS → missed，并通知主叫；
   *  2. 通话超过 CALL_MAX_HOURS → ended（reason=timeout），兜底防僵尸通话。
   *
   * 单进程用 `sweeping` 防止重入；多实例场景需 Redis 锁（当前 WS 也是进程内，暂不引入）。
   */
  @Cron('* * * * *')
  async sweepTimeouts(): Promise<void> {
    if (this.sweeping) return;
    this.sweeping = true;

    try {
      const now = Date.now();

      const ringCutoff = new Date(now - callRingingTimeoutSeconds() * 1000);
      const ringing = await this.dataSource
        .getRepository(Call)
        .createQueryBuilder('c')
        .where("c.state = 'ringing'")
        .andWhere('c.created_at < :cutoff', { cutoff: ringCutoff })
        .limit(100)
        .getMany();
      for (const c of ringing) {
        await this.expireRinging(c);
      }

      const maxCutoff = new Date(now - callMaxDurationHours() * 3600 * 1000);
      const active = await this.dataSource
        .getRepository(Call)
        .createQueryBuilder('c')
        .where("c.state = 'active'")
        .andWhere('c.accepted_at < :cutoff', { cutoff: maxCutoff })
        .limit(100)
        .getMany();
      for (const c of active) {
        await this.finish(c, 'ended', 'timeout');
      }

      if (ringing.length > 0 || active.length > 0) {
        this.logger.log(`call sweep: missed=${ringing.length} overlong=${active.length}`);
      }
    } finally {
      this.sweeping = false;
    }
  }

  /** 超时清理：ringing 超时 → missed，推 call:rejected(timeout) 给主叫 */
  async expireRinging(call: Call): Promise<void> {
    await this.markRejected(call, 'timeout');
  }

  // ===================== 内部：落状态 + 推事件 =====================

  /** 拒接 / 忙线 / 振铃超时：状态置 rejected|missed，推 call:rejected 给主叫 */
  private async markRejected(call: Call, reason: 'decline' | 'busy' | 'timeout'): Promise<void> {
    const now = new Date();
    call.state = reason === 'timeout' ? 'missed' : 'rejected';
    call.end_reason = reason === 'timeout' ? 'timeout' : 'reject';
    call.ended_at = now;
    await this.dataSource.getRepository(Call).save(call);

    this.events.emitToDevices(WS_EVENTS.CALL_REJECTED, [call.caller_device_id], {
      call_id: call.id,
      reason,
      at: now.toISOString(),
    });

    await this.writeRecord(call);
  }

  /** 结束通话：状态 + ended_at，推 call:ended 给双方设备 */
  private async finish(
    call: Call,
    nextState: CallState,
    reason: 'hangup' | 'session_closed' | 'peer_offline' | 'reject' | 'timeout',
  ): Promise<void> {
    const now = new Date();
    call.state = nextState;
    call.end_reason = reason;
    call.ended_at = now;
    await this.dataSource.getRepository(Call).save(call);

    const duration = call.accepted_at
      ? Math.max(0, Math.round((now.getTime() - call.accepted_at.getTime()) / 1000))
      : null;

    this.events.emitToDevices(
      WS_EVENTS.CALL_ENDED,
      [call.caller_device_id, call.callee_device_id],
      {
        call_id: call.id,
        reason,
        duration_seconds: duration,
        at: now.toISOString(),
      },
    );

    await this.writeRecord(call);
  }

  /**
   * 写通话记录消息（V7.0）。
   *
   * 只是**摘要**：`语音通话 · 01:23` / `视频通话 · 未接听` / `视频通话 · 已拒接`，
   * 不含任何通话内容。记录随会话焚毁或私密会话关闭一起物理删除。
   *
   * 失败不抛出：会话可能已被并发删除（例如私密会话刚被关闭），不能影响信令主流程。
   */
  private async writeRecord(call: Call): Promise<void> {
    const label = call.kind === 'video' ? '视频通话' : '语音通话';
    let text = `${label} · ${this.formatDuration(call)}`;

    if (call.state === 'missed') {
      text = `${label} · 未接听`;
    } else if (call.state === 'rejected') {
      text = `${label} · 已拒接`;
    }

    try {
      await this.messageService.sendMessage({
        conversationId: call.conversation_id,
        senderId: call.caller_user_id,
        deviceId: call.caller_device_id,
        type: 'call',
        content: text,
      });
    } catch (err: any) {
      this.logger.warn(`call record skipped call=${call.id} err=${err?.message || err}`);
    }
  }

  /** 秒 → `m:ss` 或 `h:mm:ss` */
  private formatDuration(call: Call): string {
    if (!call.accepted_at || !call.ended_at) return '未接通';
    const sec = Math.max(0, Math.round((call.ended_at.getTime() - call.accepted_at.getTime()) / 1000));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
  }

  private assertCalleeDevice(call: Call, userId: string, deviceId: string): void {
    if (call.callee_user_id !== userId || call.callee_device_id !== deviceId) {
      throw new ForbiddenException({
        code: 'CALL_NOT_BOUND_DEVICE',
        message: '只能由被叫的那台设备接听/拒接',
      });
    }
  }

  private assertState(call: Call, expected: CallState, message: string): void {
    if (call.state !== expected) {
      throw new ConflictException({ code: 'CALL_STATE_INVALID', message });
    }
  }

  /** 统一视图：补 duration_seconds */
  protected toView(call: Call): CallView {
    const duration =
      call.accepted_at && call.ended_at
        ? Math.max(0, Math.round((call.ended_at.getTime() - call.accepted_at.getTime()) / 1000))
        : call.accepted_at
          ? Math.max(0, Math.round((Date.now() - call.accepted_at.getTime()) / 1000))
          : null;

    return {
      id: call.id,
      conversation_id: call.conversation_id,
      kind: call.kind,
      state: call.state,
      caller_user_id: call.caller_user_id,
      caller_device_id: call.caller_device_id,
      callee_user_id: call.callee_user_id,
      callee_device_id: call.callee_device_id,
      end_reason: call.end_reason,
      created_at: call.created_at,
      accepted_at: call.accepted_at,
      ended_at: call.ended_at,
      duration_seconds: duration,
    };
  }
}
