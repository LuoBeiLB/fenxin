import { TurnService } from 'src/modules/call/turn.service';

/**
 * ICE 服务器配置单测（V7.1）。
 *
 * 重点验证「不内置第三方 STUN」与「未配置 TURN 时降级返回 STUN 而不是 503」：
 *  - 都没配 → urls 为空、turn_enabled=false（前端只用 host 候选）
 *  - 只配 STUN → 只下发 STUN，无凭据
 *  - 配了 TURN → 下发 STUN+TURN 与临时凭据（HMAC-SHA1 与 coturn 一致）
 *  - TURN 缺 secret → 视为未启用，不报错
 */

const ENV_KEYS = ['STUN_URLS', 'TURN_URLS', 'TURN_SECRET', 'TURN_TTL_SECONDS'] as const;

describe('TurnService（V7.1 STUN 可配置）', () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const k of ENV_KEYS) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it('什么都没配 → urls 为空、turn_enabled=false、不抛错也不内置 Google STUN', () => {
    const svc = new TurnService();
    const r = svc.issue('u-1');
    expect(r).toEqual({
      urls: [],
      username: null,
      credential: null,
      ttl: 0,
      turn_enabled: false,
    });
    expect(JSON.stringify(r)).not.toContain('google');
  });

  it('只配 STUN → 只下发 STUN，无凭据', () => {
    process.env.STUN_URLS = 'stun:stun.example.com:3478, stun:stun2.example.com:3478';
    const svc = new TurnService();
    const r = svc.issue('u-1');
    expect(r.urls).toEqual(['stun:stun.example.com:3478', 'stun:stun2.example.com:3478']);
    expect(r.turn_enabled).toBe(false);
    expect(r.username).toBeNull();
    expect(r.credential).toBeNull();
  });

  it('配置 TURN → 下发 STUN+TURN，凭据符合 use-auth-secret', () => {
    process.env.STUN_URLS = 'stun:turn.example.com:3478';
    process.env.TURN_URLS = 'turn:turn.example.com:3478,turns:turn.example.com:5349';
    process.env.TURN_SECRET = 'test-secret';
    process.env.TURN_TTL_SECONDS = '600';

    const svc = new TurnService();
    const r = svc.issue('user-42');

    expect(r.turn_enabled).toBe(true);
    expect(r.urls).toContain('stun:turn.example.com:3478');
    expect(r.urls).toContain('turn:turn.example.com:3478');
    expect(r.urls).toContain('turns:turn.example.com:5349');
    expect(r.ttl).toBe(600);

    // username = "<未来时间戳>:<userId>"
    const [expiresAt, name] = String(r.username).split(':');
    expect(name).toBe('user-42');
    expect(Number(expiresAt)).toBeGreaterThan(Math.floor(Date.now() / 1000));

    // credential = base64(HMAC-SHA1(secret, username))
    const expected = require('crypto')
      .createHmac('sha1', 'test-secret')
      .update(r.username)
      .digest('base64');
    expect(r.credential).toBe(expected);
  });

  it('TURN_URLS 里有 stun: 条目时也一并下发（未启用 TURN 时）', () => {
    process.env.TURN_URLS = 'stun:turn.example.com:3478';
    const svc = new TurnService();
    const r = svc.issue('u-1');
    expect(r.urls).toEqual(['stun:turn.example.com:3478']);
    expect(r.turn_enabled).toBe(false);
  });

  it('有 TURN_URLS 但没有 secret → 视为未启用，不抛错', () => {
    process.env.TURN_URLS = 'turn:turn.example.com:3478';
    const svc = new TurnService();
    const r = svc.issue('u-1');
    expect(r.turn_enabled).toBe(false);
    expect(r.credential).toBeNull();
    expect(svc.enabled()).toBe(false);
  });

  it('enabled() 只在 secret + 地址都齐时为 true', () => {
    process.env.TURN_URLS = 'turn:turn.example.com:3478';
    process.env.TURN_SECRET = 's';
    expect(new TurnService().enabled()).toBe(true);
  });
});
