import { DataSource } from 'typeorm';
import { ConversationService } from 'src/modules/conversation/conversation.service';
import { pendingExpiresAt, PENDING_TTL_DAYS } from 'src/modules/e2e/e2e.constants';

/**
 * 会话列表字段回归：
 *  - B2：pending 私密会话必须返回 e2e_expires_at（= created_at + 7 天）
 *  - V6.2：active 会话只对绑定设备可见（SQL 层过滤），返回 is_bound_device / peer_device_id
 *  - V7.2：新增 e2e_other_device（对端在我其他设备上是否还有进行中的加密会话），
 *          并验证私聊对端改为批量查询（不再每个会话查两次）
 */

function qb(result: any) {
  const self: any = {
    whereInIds: () => self,
    where: () => self,
    andWhere: () => self,
    select: () => self,
    addSelect: () => self,
    innerJoin: () => self,
    groupBy: () => self,
    orderBy: () => self,
    addOrderBy: () => self,
    take: () => self,
    skip: () => self,
    getMany: jest.fn(async () => result.many ?? []),
    getRawMany: jest.fn(async () => result.rawMany ?? []),
    getOne: jest.fn(async () => result.one ?? null),
  };
  return self;
}

/**
 * 会话查询会走两次 createQueryBuilder：
 *   第 1 次 = 会话列表行；第 2 次 = 「我其他设备上的加密会话」
 */
function makeService(opts: {
  conversations: any[];
  peers?: Array<{ conversation_id: string; user_id: string }>;
  users?: any[];
  otherDeviceConvs?: any[];
  devices?: any[];
}) {
  let call = 0;
  const convRepo: any = {
    createQueryBuilder: jest.fn(() => {
      const rows = call === 0 ? opts.conversations : (opts.otherDeviceConvs ?? []);
      call += 1;
      return qb({ many: rows });
    }),
  };
  const memberRepo: any = {
    find: jest.fn(async (arg: any) => {
      // 第 1 次：当前用户的全部成员关系
      if (typeof arg?.where?.user_id === 'string') {
        return opts.conversations.map((c) => ({ conversation_id: c.id }));
      }
      // 第 2 次：本页私聊的对端成员
      if (opts.peers) return opts.peers;
      return opts.conversations.map((c) => ({ conversation_id: c.id, user_id: 'peer-1' }));
    }),
  };
  const receiptRepo: any = {
    createQueryBuilder: jest.fn(() => qb({ rawMany: [] })),
  };
  const userRepo: any = {
    findOne: jest.fn(async () => ({ id: 'peer-1', display_name: 'Peer' })),
    find: jest.fn(async () =>
      opts.users ?? [{ id: 'peer-1', display_name: 'Peer', avatar_url: null }],
    ),
  };
  const deviceRepo: any = {
    find: jest.fn(async () => opts.devices ?? []),
  };

  const dataSource: any = {
    getRepository: (entity: any) => {
      const name = entity?.name;
      if (name === 'Conversation') return convRepo;
      if (name === 'ConversationMember') return memberRepo;
      if (name === 'MessageReceipt') return receiptRepo;
      if (name === 'AppUser') return userRepo;
      if (name === 'Device') return deviceRepo;
      return {};
    },
  };

  const service = new ConversationService(dataSource as DataSource, {
    emitToUsers: jest.fn(),
    emitToDevices: jest.fn(),
  } as any);
  return { service, convRepo, memberRepo, userRepo, deviceRepo };
}

const pendingConv = {
  id: 'c-pending',
  type: 'private',
  member_count: 2,
  e2e_mode: 1,
  e2e_state: 1,
  user_a: 'u-1',
  user_b: 'peer-1',
  e2e_device_a: 'dev-a',
  e2e_device_b: null,
  created_at: new Date('2026-11-01T00:00:00.000Z'),
  last_message_at: null,
};

const activeConv = {
  id: 'c-active',
  type: 'private',
  member_count: 2,
  e2e_mode: 1,
  e2e_state: 2,
  user_a: 'u-1',
  user_b: 'peer-1',
  e2e_device_a: 'dev-a',
  e2e_device_b: 'dev-b',
  created_at: new Date('2026-11-01T00:00:00.000Z'),
  last_message_at: null,
};

const plainConv = {
  id: 'c-plain',
  type: 'private',
  member_count: 2,
  e2e_mode: 0,
  e2e_state: 0,
  user_a: null,
  user_b: null,
  e2e_device_a: null,
  e2e_device_b: null,
  created_at: new Date('2026-11-01T00:00:00.000Z'),
  last_message_at: null,
};

const groupConv = {
  id: 'c-group',
  type: 'group',
  member_count: 5,
  e2e_mode: 0,
  e2e_state: 0,
  user_a: null,
  user_b: null,
  e2e_device_a: null,
  e2e_device_b: null,
  created_at: new Date('2026-11-01T00:00:00.000Z'),
  last_message_at: null,
};

describe('ConversationService · 私密会话列表字段（B2）', () => {
  it('pending 会话返回 e2e_expires_at = created_at + 7 天', async () => {
    const { service } = makeService({ conversations: [pendingConv] });
    const [row] = await service.listMyConversations('u-1', 'dev-a');

    expect(row.e2e_mode).toBe(1);
    expect(row.e2e_state).toBe(1);
    expect(row.e2e_expires_at).toBeInstanceOf(Date);
    expect((row.e2e_expires_at as Date).toISOString()).toBe(
      pendingExpiresAt(pendingConv.created_at).toISOString(),
    );
    expect(
      (row.e2e_expires_at as Date).getTime() - new Date(pendingConv.created_at).getTime(),
    ).toBe(PENDING_TTL_DAYS * 24 * 3600 * 1000);
  });

  it('active 会话 e2e_expires_at 为 null，但带 is_bound_device / peer_device_id', async () => {
    const { service } = makeService({ conversations: [activeConv] });
    const [row] = await service.listMyConversations('u-1', 'dev-a');

    expect(row.e2e_expires_at).toBeNull();
    expect(row.is_bound_device).toBe(true);
    expect(row.peer_device_id).toBe('dev-b');
  });

  it('非绑定设备：is_bound_device=false，peer_device_id 指向发起端', async () => {
    const { service } = makeService({ conversations: [activeConv] });
    const [row] = await service.listMyConversations('u-2', 'dev-x');

    // 注意：真实过滤在 SQL 里（e2e_state=2 且 device 匹配），这里只校验返回字段的计算
    expect(row.is_bound_device).toBe(false);
    expect(row.peer_device_id).toBe('dev-a');
  });
});

describe('ConversationService · e2e_other_device（V7.2）', () => {
  const otherDeviceConv = {
    id: 'c-other',
    type: 'private',
    e2e_mode: 1,
    e2e_state: 2,
    user_a: 'u-1',
    user_b: 'peer-1',
    e2e_device_a: 'dev-old',
    e2e_device_b: 'dev-peer',
    created_at: new Date('2026-11-02T00:00:00.000Z'),
  };

  const oldDevice = {
    id: 'dev-old',
    device_name: 'Edge 157 · Windows',
    device_type: 'web',
    is_online: false,
    last_active_at: new Date('2026-11-16T08:00:00.000Z'),
    online_at: null,
  };

  it('对端在我旧设备上有进行中会话 → 挂在对端所在的会话行上', async () => {
    const { service } = makeService({
      conversations: [plainConv],
      peers: [{ conversation_id: plainConv.id, user_id: 'peer-1' }],
      otherDeviceConvs: [otherDeviceConv],
      devices: [oldDevice],
    });

    const [row] = await service.listMyConversations('u-1', 'dev-now');

    expect(row.e2e_other_device).toEqual({
      conversation_id: 'c-other',
      device_id: 'dev-old',
      device_name: 'Edge 157 · Windows',
      device_type: 'web',
      online: false,
      last_seen_at: new Date('2026-11-16T08:00:00.000Z'),
    });
  });

  it('没有其他设备上的会话 → null', async () => {
    const { service } = makeService({
      conversations: [plainConv],
      peers: [{ conversation_id: plainConv.id, user_id: 'peer-1' }],
      otherDeviceConvs: [],
    });

    const [row] = await service.listMyConversations('u-1', 'dev-now');
    expect(row.e2e_other_device).toBeNull();
  });

  it('群会话不参与该字段（没有对端 user）→ null', async () => {
    const { service } = makeService({ conversations: [groupConv] });
    const [row] = await service.listMyConversations('u-1', 'dev-now');
    expect(row.e2e_other_device).toBeNull();
  });

  it('私聊对端改为批量查询：两个会话也只查一次成员、一次用户', async () => {
    const conv2 = { ...plainConv, id: 'c-plain-2' };
    const { service, memberRepo, userRepo } = makeService({
      conversations: [plainConv, conv2],
      peers: [
        { conversation_id: plainConv.id, user_id: 'peer-1' },
        { conversation_id: conv2.id, user_id: 'peer-1' },
      ],
    });

    const rows = await service.listMyConversations('u-1', 'dev-now');

    expect(rows).toHaveLength(2);
    // 第 1 次是 memberships，第 2 次是对端批量查询
    expect(memberRepo.find).toHaveBeenCalledTimes(2);
    expect(userRepo.find).toHaveBeenCalledTimes(1);
    expect(userRepo.findOne).not.toHaveBeenCalled();
  });
});
