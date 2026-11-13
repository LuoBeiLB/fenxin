import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 通话会话表（V7.0 语音/视频通话）。
 *
 * 只存**信令与状态**：
 *   - 加密后的 SDP / ICE blob（服务端无法解密，仅透传）
 *   - 两端临时公钥与指纹 MAC（用于双方互验 DTLS 指纹，服务端也不验证）
 *   - 时间戳与结束原因（审计与超时清理）
 *
 * **绝不存**：媒体流、call_key、TURN 密码、任何明文通话内容。
 *
 * 幂等：information_schema 判断表是否存在。
 */
export class AddCalls1768300000000 implements MigrationInterface {
  name = 'AddCalls1768300000000';

  public async up(qr: QueryRunner): Promise<void> {
    if (await this.hasTable(qr, 'calls')) return;

    await qr.query(`
      CREATE TABLE \`calls\` (
        \`id\`               varchar(36)  NOT NULL,
        \`conversation_id\`  varchar(36)  NOT NULL,
        \`caller_user_id\`   varchar(36)  NOT NULL,
        \`caller_device_id\` varchar(36)  NOT NULL,
        \`callee_user_id\`   varchar(36)  NOT NULL,
        \`callee_device_id\` varchar(36)  NOT NULL,
        \`kind\`             varchar(10)  NOT NULL COMMENT 'audio | video',
        \`state\`            varchar(20)  NOT NULL COMMENT 'ringing | active | ended | rejected | missed',
        \`caller_eph_pub\`   varchar(100) NULL COMMENT '主叫临时 X25519 公钥（base64）',
        \`callee_eph_pub\`   varchar(100) NULL COMMENT '被叫临时 X25519 公钥',
        \`caller_fp_mac\`    varchar(100) NULL COMMENT '主叫对自身 DTLS 指纹的 HMAC',
        \`callee_fp_mac\`    varchar(100) NULL COMMENT '被叫对自身 DTLS 指纹的 HMAC',
        \`invite_payload\`   text         NULL COMMENT '加密后的 offer SDP（服务端不解密）',
        \`answer_payload\`   text         NULL COMMENT '加密后的 answer SDP（服务端不解密）',
        \`end_reason\`       varchar(20)  NULL COMMENT 'hangup | reject | timeout | peer_offline | session_closed',
        \`created_at\`       datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`accepted_at\`      datetime     NULL,
        \`ended_at\`         datetime     NULL,
        PRIMARY KEY (\`id\`),
        KEY \`idx_calls_state\` (\`state\`),
        KEY \`idx_calls_callee\` (\`callee_device_id\`, \`state\`),
        KEY \`idx_calls_caller\` (\`caller_device_id\`, \`state\`),
        KEY \`idx_calls_conversation\` (\`conversation_id\`, \`state\`),
        KEY \`idx_calls_created\` (\`created_at\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        COMMENT='通话信令与状态（不含媒体、密钥、明文）'
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    if (await this.hasTable(qr, 'calls')) {
      await qr.query('DROP TABLE `calls`');
    }
  }

  private async hasTable(qr: QueryRunner, table: string): Promise<boolean> {
    const rows: Array<{ cnt: number | string }> = await qr.query(
      `SELECT COUNT(*) AS cnt FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = ?`,
      [table],
    );
    return Number(rows?.[0]?.cnt ?? 0) > 0;
  }
}
