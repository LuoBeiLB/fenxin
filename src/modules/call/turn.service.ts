import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import * as crypto from 'crypto';
import { TurnCredentialsView } from './dto/response';

/**
 * TURN 临时凭据（V7.0）。
 *
 * 与 coturn 的 `use-auth-secret` 机制对齐：
 *
 *   username   = "<过期时间戳(秒)>:<userId>"
 *   credential = base64( HMAC-SHA1(TURN_SECRET, username) )
 *
 * 好处：
 *  - 前端拿不到长期密码，泄露也只影响 1 小时；
 *  - 服务端不落库、不记录 credential；
 *  - 换 secret 即刻让所有旧凭据失效。
 *
 * 环境变量：
 *   TURN_URLS=turn:turn.example.com:3478,turns:turn.example.com:5349
 *   TURN_SECRET=<与 coturn static-auth-secret 一致>
 *   TURN_TTL_SECONDS=3600
 *
 * 安全：TURN_SECRET 只在本进程内使用，**任何日志/响应里都不出现**。
 */
@Injectable()
export class TurnService {
  private readonly logger = new Logger('Turn');

  /** 解析 TURN_URLS（未配置时回退到公共 STUN，仅用于开发） */
  urls(): string[] {
    const raw = process.env.TURN_URLS || '';
    const list = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (list.length > 0) return list;
    return ['stun:stun.l.google.com:19302'];
  }

  /** 是否配置了 TURN 中继（没有 secret 时只能走 STUN，NAT 严格环境下会连不上） */
  enabled(): boolean {
    return !!(process.env.TURN_SECRET && (process.env.TURN_URLS || '').trim());
  }

  /** 签发临时凭据；未配置 secret 时返回 503（前端据此提示"当前网络可能无法建立通话"） */
  issue(userId: string): TurnCredentialsView {
    const secret = process.env.TURN_SECRET;
    if (!secret) {
      this.logger.warn('TURN_SECRET not configured, turn-credentials unavailable');
      throw new ServiceUnavailableException({
        code: 'TURN_NOT_CONFIGURED',
        message: '通话中继未配置（TURN_SECRET），跨网通话可能失败',
      });
    }

    const parsed = parseInt(process.env.TURN_TTL_SECONDS || '3600', 10);
    const ttl = Number.isFinite(parsed) && parsed > 0 ? parsed : 3600;

    const expiresAt = Math.floor(Date.now() / 1000) + ttl;
    const username = `${expiresAt}:${userId}`;
    const credential = crypto
      .createHmac('sha1', secret)
      .update(username)
      .digest('base64');

    return { urls: this.urls(), username, credential, ttl };
  }
}
