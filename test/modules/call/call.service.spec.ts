import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CallService } from 'src/modules/call/call.service';
import { Conversation } from 'src/entities/conversation.entity';
import { ConversationMember } from 'src/entities/conversation-member.entity';
import { Device } from 'src/entities/device.entity';
import { AppUser } from 'src/entities/app-user.entity';
import { Call } from 'src/entities/call.entity';

/**
 * 通话信令单测（V7.0）。
 *
 * 覆盖：发起权限（成员/群聊/私密会话绑定设备/对端离线/忙线）、
 * 接听/拒接/挂断状态机、超时清理、设备下线清理、通话记录落库。
 *
 * 不接 DB：替身 repository + 假 QueryBuilder，验证服务层分支。
 */

const USER_A = 'aaaaaaaa-1111-4111-8111-111111111111';
const USER_B = 'bbbbbbbb-2222-4222-8222-222222222222';
const DEV_A = 'dev-a';
const DEV_B = 'dev-b';
const CONV = 'conv-1';

type QbResult = { one?: any; many?: any[] };

function qb(result: QbResult = {}) {
  const self: any = {
    where: () => self,
    andWhere: () => self,
    orderBy: () => self,
    addOrderBy: () => self,
    limit: () => self,
    getOne: jest.fn(async () => result.one ?? null),
    getMany: jest.fn(async () => result.many ?? []),
  };
  return self;
}

function makeService(opts: {
  conv?: any;
  member?: any;
  members?: any[];
  devices?: any[];
  onlineDevice?: any;
  callRows?: any[];
  /** createQueryBuilder('c') 依次返回的结果（busy 检查 / 批量查询） */
  qbResults?: QbResult[];
} = {}) {
  const emitted: Array<{ event: string; targets: any; payload: any }> = [];
  const saved: any[] = [];
  const sent: any[] = [];
  let qbIdx = 0;

  const convRepo: any = { findOne: jest.fn(async () => opts.conv ?? null) };
  const memberRepo: any = {
    findOne: jest.fn(async () => (opts.member === undefined ? { id: 'm' } : opts.member)),
    find: jest.fn(async () => opts.members ?? [{ user_id: USER_A }, { user_id: USER_B }]),
  };
  const deviceRepo: any = {
    // 必须同时匹配 user_id：私密会话反向呼叫的 bug 正是靠这个条件暴露的
    findOne: jest.fn(
      async ({ where }: any) =>
        (opts.devices ?? []).find(
          (d) =>
            d.id === where.id && (where.user_id === undefined || d.user_id === where.user_id),
        ) ?? null,
    ),
    createQueryBuilder: jest.fn(() => qb({ one: opts.onlineDevice ?? null })),
  };
  const userRepo: any = {
    findOne: jest.fn(async () => ({ id: USER_A, display_name: '张三' })),
  };
  const callRepo: any = {
    create: jest.fn((v: any) => ({ ...v, created_at: new Date() })),
    save: jest.fn(async (v: any) => {
      saved.push(v);
      return v;
    }),
    findOne: jest.fn(async ({ where }: any) => (opts.callRows ?? []).find((c) => c.id === where.id) ?? null),
    createQueryBuilder: jest.fn(() => {
      const res = (opts.qbResults ?? [])[qbIdx];
      qbIdx += 1;
      return qb(res ?? {});
    }),
  };

  const dataSource: any = {
    getRepository: (entity: any) => {
      const n = entity?.name;
      if (n === 'Conversation') return convRepo;
      if (n === 'ConversationMember') return memberRepo;
      if (n === 'Device') return deviceRepo;
      if (n === 'AppUser') return userRepo;
      if (n === 'Call') return callRepo;
      return {};
    },
  };

  const events: any = {
    emitToDevices: jest.fn((event: string, targets: any, payload: any) =>
      emitted.push({ event, targets, payload }),
    ),
  };
  const messageService: any = {
    sendMessage: jest.fn(async (p: any) => {
      sent.push(p);
      return { id: 'msg-1' };
    }),
  };

  const service = new CallService(dataSource, events, messageService);
  return { service, emitted, saved, sent, dataSource };
}

const privateConv = (over: any = {}) => ({
  id: CONV,
  type: 'private',
  e2e_mode: 0,
  e2e_state: 0,
  e2e_device_a: null,
  e2e_device_b: null,
  dissolved_at: null,
  ...over,
});

const activeConv = (over: any = {}) =>
  privateConv({ e2e_mode: 1, e2e_state: 2, e2e_device_a: DEV_A, e2e_device_b: DEV_B, ...over });

const dto = {
  conversation_id: CONV,
  kind: 'audio' as const,
  eph_pub: 'A'.repeat(43),
  fp_mac: 'B'.repeat(43),
  payload: 'cipher-sdp',
};

describe('CallService · 发起（权限）', () => {
  it('非会话成员 → 403', async () => {
    const { service } = makeService({ conv: privateConv(), member: null });
    await expect(service.create(USER_A, DEV_A, dto)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('群聊 → 400 CALL_NOT_SUPPORTED', async () => {
    const { service } = makeService({ conv: privateConv({ type: 'group' }) });
    await expect(service.create(USER_A, DEV_A, dto)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'CALL_NOT_SUPPORTED' }),
    });
  });

  it('私密会话未建立（pending）→ 409', async () => {
    const { service } = makeService({ conv: privateConv({ e2e_mode: 1, e2e_state: 1 }) });
    await expect(service.create(USER_A, DEV_A, dto)).rejects.toBeInstanceOf(ConflictException);
  });

  it('私密会话非绑定设备 → 403 CALL_NOT_BOUND_DEVICE', async () => {
    const { service } = makeService({ conv: activeConv() });
    await expect(service.create(USER_A, 'dev-x', dto)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'CALL_NOT_BOUND_DEVICE' }),
    });
  });

  it('普通会话对端不在线 → 409 CALL_PEER_OFFLINE', async () => {
    const { service } = makeService({ conv: privateConv(), onlineDevice: null });
    await expect(service.create(USER_A, DEV_A, dto)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'CALL_PEER_OFFLINE' }),
    });
  });

  it('已有进行中通话 → 409 CALL_BUSY', async () => {
    const { service } = makeService({
      conv: privateConv(),
      onlineDevice: { id: DEV_B, user_id: USER_B, is_online: true },
      qbResults: [{ one: { id: 'old-call' } }],
    });
    await expect(service.create(USER_A, DEV_A, dto)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'CALL_BUSY' }),
    });
  });

  it('成功 → ringing 落库并推 call:incoming 给被叫设备', async () => {
    const { service, saved, emitted } = makeService({
      conv: privateConv(),
      onlineDevice: { id: DEV_B, user_id: USER_B, is_online: true },
      qbResults: [],
    });
    const r = await service.create(USER_A, DEV_A, dto);
    expect(r.state).toBe('ringing');
    expect(saved[0]).toMatchObject({ state: 'ringing', callee_device_id: DEV_B, kind: 'audio' });
    expect(emitted[0]).toMatchObject({ event: 'call:incoming', targets: [DEV_B] });
    // payload 原样透传，服务端不解密
    expect(emitted[0].payload.payload).toBe('cipher-sdp');
  });
});

/* ============ V7.1：私密会话「反向呼叫」选被叫设备 ============ */

describe('CallService · 私密会话选被叫设备（双向呼叫）', () => {
  /** 私密会话：user_a↔device_a，user_b↔device_b，两台都在线 */
  const devices = [
    { id: DEV_A, user_id: USER_A, is_online: true },
    { id: DEV_B, user_id: USER_B, is_online: true },
  ];

  it('device_a 方呼叫 → 被叫是 device_b', async () => {
    const { service, saved, emitted } = makeService({
      conv: activeConv(),
      devices,
      qbResults: [],
    });

    await service.create(USER_A, DEV_A, dto);

    expect(saved[0]).toMatchObject({ callee_user_id: USER_B, callee_device_id: DEV_B });
    expect(emitted[0]).toMatchObject({ event: 'call:incoming', targets: [DEV_B] });
  });

  it('device_b 方呼叫 → 被叫是 device_a（修复前会误报 CALL_PEER_OFFLINE）', async () => {
    const { service, saved, emitted } = makeService({
      conv: activeConv(),
      devices,
      qbResults: [],
    });

    await service.create(USER_B, DEV_B, dto);

    expect(saved[0]).toMatchObject({ callee_user_id: USER_A, callee_device_id: DEV_A });
    expect(emitted[0]).toMatchObject({ event: 'call:incoming', targets: [DEV_A] });
  });

  it('显式 to_device_id = device_a → 无论谁呼叫都选 device_a', async () => {
    // device_b 呼叫并指定 device_a（对端）
    const first = makeService({ conv: activeConv(), devices, qbResults: [] });
    await first.service.create(USER_B, DEV_B, { ...dto, to_device_id: DEV_A });
    expect(first.saved[0]).toMatchObject({ callee_device_id: DEV_A });

    // device_a 呼叫并指定 device_b（对端）
    const second = makeService({ conv: activeConv(), devices, qbResults: [] });
    await second.service.create(USER_A, DEV_A, { ...dto, to_device_id: DEV_B });
    expect(second.saved[0]).toMatchObject({ callee_device_id: DEV_B });
  });

  it('to_device_id 传入非绑定设备 → 回落到「排除主叫的另一台」', async () => {
    const thirdParty = 'dev-third-party';

    const fromA = makeService({ conv: activeConv(), devices, qbResults: [] });
    await fromA.service.create(USER_A, DEV_A, { ...dto, to_device_id: thirdParty });
    expect(fromA.saved[0].callee_device_id).toBe(DEV_B);

    const fromB = makeService({ conv: activeConv(), devices, qbResults: [] });
    await fromB.service.create(USER_B, DEV_B, { ...dto, to_device_id: thirdParty });
    expect(fromB.saved[0].callee_device_id).toBe(DEV_A);
  });

  it('绑定设备缺失（device_b 为 null）→ CALL_PEER_OFFLINE 对方尚未绑定设备', async () => {
    const { service } = makeService({
      conv: activeConv({ e2e_device_b: null }),
      devices,
      qbResults: [],
    });

    await expect(service.create(USER_A, DEV_A, dto)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'CALL_PEER_OFFLINE', message: '对方尚未绑定设备' }),
    });
  });

  it('对端绑定设备真的离线 → 仍返回 CALL_PEER_OFFLINE 对方设备当前不在线', async () => {
    const { service } = makeService({
      conv: activeConv(),
      devices: [
        { id: DEV_A, user_id: USER_A, is_online: true },
        { id: DEV_B, user_id: USER_B, is_online: false },
      ],
      qbResults: [],
    });

    await expect(service.create(USER_A, DEV_A, dto)).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'CALL_PEER_OFFLINE',
        message: '对方设备当前不在线',
      }),
    });
  });
});

describe('CallService · 接听 / 拒接 / 挂断', () => {
  const ringing = () => ({
    id: 'call-1',
    conversation_id: CONV,
    caller_user_id: USER_A,
    caller_device_id: DEV_A,
    callee_user_id: USER_B,
    callee_device_id: DEV_B,
    kind: 'audio',
    state: 'ringing',
    created_at: new Date(),
    accepted_at: null,
    ended_at: null,
  });

  it('非被叫设备接听 → 403', async () => {
    const { service } = makeService({ callRows: [ringing()] });
    await expect(
      service.accept('call-1', USER_B, 'dev-x', { eph_pub: 'A'.repeat(43), fp_mac: 'B'.repeat(43), payload: 'x' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('接听成功 → active 并推 call:accepted 给主叫', async () => {
    const { service, emitted, saved } = makeService({ callRows: [ringing()] });
    const r = await service.accept('call-1', USER_B, DEV_B, {
      eph_pub: 'A'.repeat(43),
      fp_mac: 'B'.repeat(43),
      payload: 'answer-sdp',
    });
    expect(r.state).toBe('active');
    expect(saved[0]).toMatchObject({ state: 'active', callee_fp_mac: 'B'.repeat(43) });
    expect(emitted[0]).toMatchObject({ event: 'call:accepted', targets: [DEV_A] });
  });

  it('拒接 → rejected，推 call:rejected，并写“已拒接”记录', async () => {
    const { service, emitted, sent } = makeService({ callRows: [ringing()] });
    const r = await service.reject('call-1', USER_B, DEV_B, 'busy');
    expect(r.state).toBe('rejected');
    expect(emitted[0]).toMatchObject({ event: 'call:rejected', payload: { reason: 'busy' } });
    expect(sent[0]).toMatchObject({ type: 'call', content: '语音通话 · 已拒接' });
  });

  it('通话中挂断 → ended，推 call:ended（含时长），写记录', async () => {
    const started = new Date(Date.now() - 65_000);
    const { service, emitted, sent } = makeService({
      callRows: [{ ...ringing(), state: 'active', accepted_at: started }],
    });
    const r = await service.hangup('call-1', USER_A, DEV_A, 'hangup');
    expect(r.state).toBe('ended');
    expect(emitted[0]).toMatchObject({ event: 'call:ended' });
    expect(emitted[0].payload.duration_seconds).toBeGreaterThanOrEqual(64);
    expect(sent[0].content).toMatch(/^语音通话 · 1:0\d$/);
  });

  it('已结束再挂断 → 幂等（不重复写记录）', async () => {
    const { service, sent } = makeService({
      callRows: [{ ...ringing(), state: 'ended', ended_at: new Date() }],
    });
    const r = await service.hangup('call-1', USER_A, DEV_A);
    expect(r.state).toBe('ended');
    expect(sent).toHaveLength(0);
  });
});

describe('CallService · 超时清理与设备下线', () => {
  it('振铃超时 → missed + 推 timeout + 写“未接听”', async () => {
    const { service, emitted, sent } = makeService({});
    const call = {
      id: 'call-2',
      conversation_id: CONV,
      caller_user_id: USER_A,
      caller_device_id: DEV_A,
      callee_user_id: USER_B,
      callee_device_id: DEV_B,
      kind: 'video',
      state: 'ringing',
      created_at: new Date(),
      accepted_at: null,
      ended_at: null,
    };
    await service.expireRinging(call as any);
    expect(call.state).toBe('missed');
    expect(emitted[0]).toMatchObject({ event: 'call:rejected', payload: { reason: 'timeout' } });
    expect(sent[0].content).toBe('视频通话 · 未接听');
  });

  it('endByDevice → 结束该设备参与的通话（reason=peer_offline）', async () => {
    const row = {
      id: 'call-3',
      conversation_id: CONV,
      caller_user_id: USER_A,
      caller_device_id: DEV_A,
      callee_user_id: USER_B,
      callee_device_id: DEV_B,
      kind: 'audio',
      state: 'active',
      created_at: new Date(),
      accepted_at: new Date(Date.now() - 10_000),
      ended_at: null,
    };
    const { service, emitted, sent } = makeService({ qbResults: [{ many: [row] }] });

    const n = await service.endByDevice(DEV_B);

    expect(n).toBe(1);
    expect(row.state).toBe('ended');
    expect(emitted[0]).toMatchObject({
      event: 'call:ended',
      targets: [DEV_A, DEV_B],
      payload: { reason: 'peer_offline' },
    });
    expect(sent[0]).toMatchObject({ type: 'call' });
  });

  it('endByConversation → 会话关闭时结束通话（reason=session_closed）', async () => {
    const row = {
      id: 'call-4',
      conversation_id: CONV,
      caller_user_id: USER_A,
      caller_device_id: DEV_A,
      callee_user_id: USER_B,
      callee_device_id: DEV_B,
      kind: 'video',
      state: 'ringing',
      created_at: new Date(),
      accepted_at: null,
      ended_at: null,
    };
    const { service, emitted } = makeService({ qbResults: [{ many: [row] }] });

    const n = await service.endByConversation(CONV, 'session_closed');

    expect(n).toBe(1);
    expect(row.state).toBe('missed');
    expect(emitted[0]).toMatchObject({ event: 'call:ended', payload: { reason: 'session_closed' } });
  });
});
