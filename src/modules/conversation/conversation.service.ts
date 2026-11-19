import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { DataSource, In, Not } from 'typeorm';
import { Conversation } from '../../entities/conversation.entity';
import { ConversationMember } from '../../entities/conversation-member.entity';
import { Device } from '../../entities/device.entity';
import { AppUser, sanitizeUser } from '../../entities/app-user.entity';
import { Message } from '../../entities/message.entity';
import { MessageReceipt } from '../../entities/message-receipt.entity';
import { EventsGateway } from '../events/events.gateway';
import { WS_EVENTS } from '../events/events.types';
import { E2E_STATE, pendingExpiresAt } from '../e2e/e2e.constants';

/**
 * 「我与该对端之间，是否存在一条绑定在**我的其他设备**上的进行中加密会话」。
 *
 * 只用于列表角标与引导（例如"你在旧手机上和他有加密聊天，去结束它"），
 * 不含任何会话内容，也不代表当前设备有权访问那条会话。
 */
export interface OtherDeviceSecretChat {
  conversation_id: string;
  /** 我这一侧的绑定设备（不是对端的设备） */
  device_id: string | null;
  /** 设备名，形如 "Edge 157 · Windows" */
  device_name: string | null;
  device_type: string | null;
  online: boolean;
  last_seen_at: Date | null;
}

@Injectable()
export class ConversationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly events: EventsGateway,
  ) {}

  /** 获取（或创建）两人的私聊会话；共同会话只认 type='private'，避免命中共同群 */
  async getOrCreatePrivateConversation(userId1: string, userId2: string): Promise<Conversation> {
    const memberRepo = this.dataSource.getRepository(ConversationMember);
    const convRepo = this.dataSource.getRepository(Conversation);

    const target = await this.dataSource.getRepository(AppUser).findOne({ where: { id: userId2 } });
    if (!target || target.status !== 'active') {
      throw new NotFoundException('对方账号不存在或已停用');
    }

    const [member1Convs, member2Convs] = await Promise.all([
      memberRepo.find({ where: { user_id: userId1 } }),
      memberRepo.find({ where: { user_id: userId2 } }),
    ]);

    const conv2Ids = new Set(member2Convs.map((m) => m.conversation_id));
    const commonIds = member1Convs.map((m) => m.conversation_id).filter((id) => conv2Ids.has(id));

    if (commonIds.length > 0) {
      const conv = await convRepo.findOne({ where: { id: In(commonIds), type: 'private' } });
      if (conv) return conv;
    }

    const savedConv = await convRepo.save(convRepo.create({ type: 'private' }));
    await memberRepo.save([
      memberRepo.create({ conversation_id: savedConv.id, user_id: userId1, role: 'member' }),
      memberRepo.create({ conversation_id: savedConv.id, user_id: userId2, role: 'member' }),
    ]);
    await convRepo.update(savedConv.id, { member_count: 2 });

    // 实时推送：新会话创建，双方会话列表立即刷新
    this.events.emitToUsers(WS_EVENTS.CONVERSATION_UPDATED, [userId1, userId2], {
      conversation_id: savedConv.id,
      reason: 'created',
    });

    return savedConv;
  }

  /**
   * 会话列表。
   *
   * V7.2 重写：去掉「每个私聊查 2 次（成员 + 用户）」的 N+1，改为按页批量查询，
   * 查询次数与会话数无关：
   *   1. 会话行（含私密会话的设备可见性过滤）
   *   2. 未读数聚合
   *   3. 本页私聊的对端成员
   *   4. 对端用户资料
   *   5. 我其他设备上的进行中加密会话（+ 其设备信息）
   */
  async listMyConversations(userId: string, deviceId?: string) {
    const memberRepo = this.dataSource.getRepository(ConversationMember);
    const convRepo = this.dataSource.getRepository(Conversation);
    const userRepo = this.dataSource.getRepository(AppUser);

    const memberships = await memberRepo.find({ where: { user_id: userId } });
    if (memberships.length === 0) return [];

    const convIds = memberships.map((m) => m.conversation_id);
    const conversations = await convRepo
      .createQueryBuilder('c')
      .whereInIds(convIds)
      // 已解散的群不出现在会话列表（数据保留供审计）
      .andWhere('c.dissolved_at IS NULL')
      // V6.2 私密会话按设备可见（E2E_SECRET_CHAT.md §6.1）：
      //   pending → 双方所有设备可见（作为"请求"）
      //   active  → 仅两台绑定设备可见
      .andWhere(
        `(c.e2e_mode = 0
          OR (c.e2e_mode = 1 AND c.e2e_state = 1 AND :uid IN (c.user_a, c.user_b))
          OR (c.e2e_mode = 1 AND c.e2e_state = 2 AND :deviceId IN (c.e2e_device_a, c.e2e_device_b)))`,
        { uid: userId, deviceId: deviceId ?? '' },
      )
      // MySQL 不支持 NULLS LAST，用 IS NULL 表达式实现同样效果（无消息的会话排最后）
      .orderBy('c.last_message_at IS NULL', 'ASC')
      .addOrderBy('c.last_message_at', 'DESC')
      .getMany();
    if (conversations.length === 0) return [];

    const ids = conversations.map((c) => c.id);

    // 未读数（V6.0）：一次聚合查询，避免 N+1；排除已焚毁消息
    // V6.1 口径（READ_UNREAD_API.md §4）：
    //   - 排除已焚毁（is_destroyed=1）与已到期未扫（destroy_at <= now）的消息；
    //   - 未点开的焚毁消息 / 未查看的加密消息仍算未读（回执 is_read 只有点开后才置 1）
    const unreadRows = await this.dataSource
      .getRepository(MessageReceipt)
      .createQueryBuilder('r')
      .select('m.conversation_id', 'conversation_id')
      .addSelect('COUNT(*)', 'cnt')
      .innerJoin(Message, 'm', 'm.id = r.message_id')
      .where('r.user_id = :userId', { userId })
      .andWhere('r.is_read = :isRead', { isRead: false })
      .andWhere('m.is_destroyed = :destroyed', { destroyed: false })
      .andWhere('(m.destroy_at IS NULL OR m.destroy_at > :now)', { now: new Date() })
      .andWhere('m.conversation_id IN (:...ids)', { ids })
      .groupBy('m.conversation_id')
      .getRawMany<{ conversation_id: string; cnt: string }>();
    const unreadMap = new Map(unreadRows.map((r) => [r.conversation_id, Number(r.cnt)]));

    // 私聊对端：一次查成员，再一次查用户资料（原来是每个会话各查两次）
    const privateIds = conversations.filter((c) => c.type === 'private').map((c) => c.id);
    const peerRows = privateIds.length
      ? await memberRepo.find({
          where: { conversation_id: In(privateIds), user_id: Not(userId) },
          select: ['conversation_id', 'user_id'],
        })
      : [];
    const peerIdByConv = new Map(peerRows.map((r) => [r.conversation_id, r.user_id]));

    const peerIds = [...new Set(peerRows.map((r) => r.user_id))];
    const peers = peerIds.length ? await userRepo.find({ where: { id: In(peerIds) } }) : [];
    const peerById = new Map(peers.map((u) => [u.id, u]));

    // 加密会话角标：按「对端用户」聚合，一次查询 + 一次设备查询
    const otherDeviceByPeer = await this.loadOtherDeviceSecretChats(userId, deviceId, peerIds);

    return conversations.map((conv) => {
      const peerId = peerIdByConv.get(conv.id);
      const peerUser = peerId ? peerById.get(peerId) : undefined;

      return {
        ...conv,
        unread_count: unreadMap.get(conv.id) ?? 0,
        // 私密会话（V6.2）：前端据此渲染「请求 / 进行中」，并判断本设备是否绑定
        is_bound_device:
          conv.e2e_mode === 1 &&
          (conv.e2e_device_a === deviceId || conv.e2e_device_b === deviceId),
        peer_device_id:
          conv.e2e_mode === 1
            ? conv.e2e_device_a === deviceId
              ? conv.e2e_device_b
              : conv.e2e_device_a
            : null,
        // B2：pending 请求要能在前端显示"剩余 N 天"与右上角角标，
        // 必须给出绝对过期时间（= created_at + 7 天），不能返回 null
        e2e_expires_at:
          conv.e2e_mode === 1 && conv.e2e_state === E2E_STATE.PENDING
            ? pendingExpiresAt(conv.created_at)
            : null,
        // V7.2：该对端在「我的其他设备」上是否还有进行中的加密会话；null = 没有
        e2e_other_device: peerId ? (otherDeviceByPeer.get(peerId) ?? null) : null,
        ...(peerUser ? { other_user: sanitizeUser(peerUser) } : {}),
      };
    });
  }

  /**
   * 批量查询「我与这些对端之间、绑定在我其他设备上的进行中加密会话」。
   *
   * 为什么不能直接看会话行：active 会话对本设备不可见，压根不会出现在列表里。
   * 所以角标挂在「对端用户」维度，而不是「那条加密会话」上。
   * 查询次数固定（会话 + 设备），与会话数无关。
   */
  private async loadOtherDeviceSecretChats(
    userId: string,
    deviceId: string | undefined,
    peerIds: string[],
  ): Promise<Map<string, OtherDeviceSecretChat>> {
    const result = new Map<string, OtherDeviceSecretChat>();
    if (!deviceId || peerIds.length === 0) return result;

    const rows = await this.dataSource
      .getRepository(Conversation)
      .createQueryBuilder('c')
      .where('c.e2e_mode = 1 AND c.e2e_state = :state', { state: E2E_STATE.ACTIVE })
      .andWhere(
        '((c.user_a = :uid AND c.user_b IN (:...peerIds)) OR (c.user_b = :uid AND c.user_a IN (:...peerIds)))',
        { uid: userId, peerIds },
      )
      // 当前设备绑定的那条不算「其他设备」
      .andWhere('c.e2e_device_a <> :deviceId AND c.e2e_device_b <> :deviceId', { deviceId })
      .getMany();
    if (rows.length === 0) return result;

    const deviceIds = [
      ...new Set(rows.flatMap((c) => [c.e2e_device_a, c.e2e_device_b]).filter(Boolean)),
    ] as string[];
    const devices = deviceIds.length
      ? await this.dataSource.getRepository(Device).find({ where: { id: In(deviceIds) } })
      : [];
    const devMap = new Map(devices.map((d) => [d.id, d]));

    for (const c of rows) {
      const peerId = c.user_a === userId ? c.user_b : c.user_a;
      if (!peerId) continue;

      // 取「我这一侧」的绑定设备：我在 a 侧就是 e2e_device_a，反之取 b
      const myDeviceId = c.user_a === userId ? c.e2e_device_a : c.e2e_device_b;
      const device = myDeviceId ? devMap.get(myDeviceId) : undefined;

      result.set(peerId, {
        conversation_id: c.id,
        device_id: myDeviceId ?? null,
        device_name: device?.device_name ?? null,
        device_type: device?.device_type ?? null,
        online: device?.is_online ?? false,
        last_seen_at: (device?.last_active_at ?? device?.online_at ?? null) as Date | null,
      });
    }
    return result;
  }

  async getConversation(conversationId: string, userId: string, deviceId?: string) {
    const membership = await this.dataSource.getRepository(ConversationMember).findOne({
      where: { conversation_id: conversationId, user_id: userId },
    });
    if (!membership) throw new ForbiddenException('Access denied to this conversation');

    const conv = await this.dataSource.getRepository(Conversation).findOne({
      where: { id: conversationId },
    });
    if (!conv) throw new NotFoundException('会话不存在');

    // V6.2 私密会话：active 时仅绑定设备可见
    if (conv.e2e_mode === 1 && conv.e2e_state === 2) {
      const bound = !!deviceId && (conv.e2e_device_a === deviceId || conv.e2e_device_b === deviceId);
      if (!bound) throw new ForbiddenException('本设备无权访问该私密会话');
    }

    // 单个会话查询也要带 e2e_expires_at（与列表保持一致）
    return {
      ...conv,
      e2e_expires_at:
        conv.e2e_mode === 1 && conv.e2e_state === 1 ? pendingExpiresAt(conv.created_at) : null,
    };
  }
}
