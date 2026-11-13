import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import { TurnCredentialsView } from './dto/response';

/**
 * ICE 服务器凭据（V7.1：STUN 可配置，不再内置第三方 STUN）。
 *
 * 两类地址：
 *   - STUN：只告诉客户端「你的公网映射地址」，不中转媒体，无认证；
 *   - TURN：直连失败时中转媒体，需要临时凭据。
 *
 * 与 coturn `use-auth-secret` 对齐：
 *   username   = "<过期时间戳(秒)>:<userId>"
 *   credential = base64( HMAC-SHA1(TURN_SECRET, username) )
 *
 * 环境变量：
 *   STUN_URLS=stun:stun.example.com:3478            # 可选，自建 STUN（推荐用 coturn 同一个 3478）
 *   TURN_URLS=turn:turn.example.com:3478,turns:turn.example.com:5349
 *   TURN_SECRET=<与 coturn static-auth-secret 一致>
 *   TURN_TTL_SECONDS=3600
 *
 * ⚠️ 设计约束：**不使用任何第三方公共 STUN**（默认值里没有 Google）。
 * 原因：公共 STUN 能看到用户的公网 IP、端口与呼叫时间，属于元数据外泄，
 * 且境内可达性不稳定。没有配置时就返回空列表，前端只用 host 候选（同网段可通）。
 *
 * 安全：TURN_SECRET 只在本进程内使用，**任何日志/响应里都不出现**。
 */
@Injectable()
export class TurnService {
  private readonly logger = new Logger('Turn');

  /** 解析逗号分隔的地址列表 */
  private splitUrls(raw: string | undefined): string[] {
    return (raw || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  /** 自建 STUN 列表（不含第三方默认值） */
  stunUrls(): string[] {
    return this.splitUrls(process.env.STUN_URLS);
  }

  /** TURN 列表（可能混有 stun: 条目，一并作为 ICE 服务器下发） */
  turnUrls(): string[] {
    return this.splitUrls(process.env.TURN_URLS);
  }

  /** 是否配置了 TURN 中继（缺 secret 或地址时视为未启用） */
  enabled(): boolean {
    return !!(process.env.TURN_SECRET && this.turnUrls().length > 0);
  }

  /**
   * 签发 ICE 服务器配置。
   *
   * - 配置了 TURN：返回 STUN + TURN 地址与临时凭据（turn_enabled=true）；
   * - 未配置 TURN：**返回 200 + 仅 STUN 地址**（turn_enabled=false），
   *   前端据此提示「当前网络可能无法建立通话」，但仍可尝试直连。
   *   不再返回 503，避免把"可选能力缺失"变成"接口错误"。
   */
  issue(userId: string): TurnCredentialsView {
    const stun = this.stunUrls();
    const turn = this.turnUrls();
    const secret = process.env.TURN_SECRET;

    if (!secret || turn.length === 0) {
      if (stun.length === 0) {
        this.logger.warn('no STUN/TURN configured, only host candidates available');
      }
      return {
        urls: [...new Set([...stun, ...turn.filter((u) => u.startsWith('stun:'))])],
        username: null,
        credential: null,
        ttl: 0,
        turn_enabled: false,
      };
    }

    const parsed = parseInt(process.env.TURN_TTL_SECONDS || '3600', 10);
    const ttl = Number.isFinite(parsed) && parsed > 0 ? parsed : 3600;

    const expiresAt = Math.floor(Date.now() / 1000) + ttl;
    const username = `${expiresAt}:${userId}`;
    const credential = crypto.createHmac('sha1', secret).update(username).digest('base64');

    return {
      urls: [...new Set([...stun, ...turn])],
      username,
      credential,
      ttl,
      turn_enabled: true,
    };
  }
}
