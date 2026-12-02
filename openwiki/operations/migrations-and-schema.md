---
type: operations-guide
title: 数据库迁移 — 幂等迁移规范、执行与生产回填
description: 本服务如何用 TypeORM 迁移独占表结构所有权：当前 16 个迁移的命名与 13 位时间戳约定、强制的 information_schema 幂等探测（以最后一个 AddCalls 为例）、down() 与分批回填要求、CLI DataSource 与运行时 DataSource 的差异、typeorm_migrations 记账与 DB_SYNC 事故的真实后果及自愈方式，以及从未跑过迁移的生产库如何执行、验证与回滚。
tags: [migrations, typeorm, mysql, schema, db-sync, operations, idempotency, calls]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-02T05:22:49.699Z
sources:
  - id: openwiki-source-8037e2358a2c4f9b2c722a11
    resource: repo://AGENTS.md
  - id: openwiki-source-bb1ebe868e35e9e500714501
    resource: repo://Dockerfile
  - id: openwiki-source-bc1cdb33efff8d43749a8a47
    resource: repo://docs/DEPLOY_HANDOFF.md
  - id: openwiki-source-da98711f041c9085ed5ed1c7
    resource: repo://docs/E2E_SECRET_CHAT.md
  - id: openwiki-source-d4832e4d685ad9f51155f9c3
    resource: repo://docs/MIGRATION_RUNBOOK.md
  - id: openwiki-source-88236bd126200fb9031d54c3
    resource: repo://docs/migration-20260904-messages-fulltext.sql
  - id: openwiki-source-50e7d5b0c919fbaedb622245
    resource: repo://docs/TEST_REHEARSAL.md
  - id: openwiki-source-5b54a58d1b51cd490b0e7162
    resource: repo://package.json
  - id: openwiki-source-23775c3de52f3ab95a13cb8b
    resource: repo://README.md
  - id: openwiki-source-8f7fe5967c33ec70065500a4
    resource: repo://src/app.module.ts
  - id: openwiki-source-297f7331187d24afb2b16eba
    resource: repo://src/database/data-source.ts
  - id: openwiki-source-a7894ed4bb049ad9040374a3
    resource: repo://src/database/migrations/1709000000000-AddDestroyReceipts.ts
  - id: openwiki-source-b70faebdeb0bcfa9504a568a
    resource: repo://src/database/migrations/1767300000000-AddAppVersions.ts
  - id: openwiki-source-26df33a71582f67dbb661f25
    resource: repo://src/database/migrations/1767800000000-BurnV6SoftDelete.ts
  - id: openwiki-source-d483f7acf42a9af1dac42697
    resource: repo://src/database/migrations/1768100000000-AddMessagesFulltextIndex.ts
  - id: openwiki-source-ed9b407405655e68c13269bd
    resource: repo://src/database/migrations/1768200000000-AddSecretChatFields.ts
  - id: openwiki-source-d596c5ad4748aa6dce1d1cc5
    resource: repo://src/database/migrations/1768200002000-DropUserKeys.ts
  - id: openwiki-source-20d6f300c66705d296838be1
    resource: repo://src/database/migrations/1768200003000-AddTypeormMetadata.ts
  - id: openwiki-source-0b835da2a1363844e36bb071
    resource: repo://src/database/migrations/1768300000000-AddCalls.ts
  - id: openwiki-source-e18a142351fdc06d175ff04f
    resource: repo://src/entities/call.entity.ts
  - id: openwiki-source-9f991ebb83807504634c9aa6
    resource: repo://src/entities/conversation.entity.ts
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-02T05:22:49.699Z" }
---

# 数据库迁移 — 幂等迁移规范、执行与生产回填

在这个仓库里，**表结构的唯一合法所有者是迁移文件**，不是实体装饰器。实体（`src/entities/*.entity.ts`）只描述「运行时怎么读写」，迁移（`src/database/migrations/*`）才描述「库里到底有什么」。这个分工只有一个前提：`DB_SYNC` 恒为 `false`。一旦有人把它打开，TypeORM 的 `synchronize` 就会按实体重写表，把迁移建立的索引与生成列删掉（见下文《DB_SYNC 事故》）。

本页讲三件事：写迁移必须遵守的规范、迁移在哪两条执行通道上跑、以及生产上「备份 → 跑迁移 → 验证 → 切容器」的具体步骤。发布编排本身见 [部署与发布](deployment.md)，实体与索引服务的查询路径见 [持久化模型](../architecture/persistence-model.md)，`calls` 表的加密边界与「服务端只透传」的约定见 [通话加密边界](../concepts/call-encryption-boundary.md)。

## 一、两条 DataSource：CLI 与运行时的分工

仓库里有两个 `DataSource` 配置，**它们不会互相影响，必须分别理解**：

| | CLI DataSource | 运行时 DataSource |
|---|---|---|
| 文件 | [`src/database/data-source.ts`](../../src/database/data-source.ts) | [`src/app.module.ts`](../../src/app.module.ts) 的 `TypeOrmModule.forRoot` |
| 何时生效 | 仅 `migration:generate / run / revert / show` | 每次 `node dist/main.js` 启动 |
| `synchronize` | **硬编码 `false`** | `(process.env.DB_SYNC \|\| 'false') === 'true'` |
| 实体/迁移匹配 | `join(__dirname, '../**/*.entity{.ts,.js}')`、`join(__dirname, 'migrations/*{.ts,.js}')` | 只挂 `entities`，**不挂 `migrations`** |
| 记录表 | `migrationsTableName: 'typeorm_migrations'` | 不涉及 |

两条关键事实由此导出：

1. **应用进程永远不会执行迁移。** 运行时配置里没有 `migrations` 数组，所以「重启服务会自动补表」是不可能的 —— 结构变更必须先由人（或发布流水线）用 CLI 通道跑完，再启动新镜像。
2. **CLI 通道不能用应用的生产依赖跑。** `package.json` 的 `typeorm` 脚本是 `typeorm-ts-node-commonjs -d src/database/data-source.ts`，需要 `ts-node`（devDependency）与 `src/`；而生产镜像在 builder 阶段执行 `npm prune --omit=dev`，runner 只保留 `dist/` + 生产依赖。因此生产执行命令是编译产物直连：`node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js`。

`data-source.ts` 头部注释里还残留着 `pnpm migration:run` 的写法，**实际包管理器是 npm**（仓库只有 `package-lock.json`），照抄注释会失败。

## 二、文件命名与时间戳约定

```
src/database/migrations/<13 位时间戳>-<PascalName>.ts
```

- 类名是 `PascalName + 时间戳`，并且必须显式设置 `name` 属性（例如 `name = 'BurnV6SoftDelete1767800000000'`）。`typeorm_migrations.name` 列存的就是这个字符串，**改名等于让 TypeORM 认为它从未执行过**。
- TypeORM 按时间戳升序执行；时间戳相同则按文件名排序。`1768200000000` / `1768200001000` / … / `1768200004000` 是同一个功能连写五个迁移的例子：按 +1000 递增，而不是挤在同一个时间戳上。
- 已合入的迁移文件**视为不可变**。要改结构就新增一个迁移，绝不回头改老的 `up()`。理由不只是「记录已存在」：`typeorm_migrations` 里已有该 `name` 的记录，改文件不会重跑，只会让不同环境的库结构产生静默分歧。

当前迁移链共 **16 个文件**，跨度从 `1709000000000-AddDestroyReceipts` 到 `1768300000000-AddCalls`（V7.0 建 `calls` 表）。注意 `1709000000000` 这个时间戳明显早于其余（2024-02 量级），说明它当初是补写的；它仍然排在最前面执行，这解释了为什么老库「第一次跑迁移」时它是第一个。文件数、末位迁移名与「最后一个执行的迁移」这三件事，`migration:show` 与 `SELECT COUNT(*) FROM typeorm_migrations` 都会告诉你 —— 文档里写死的常数会过期（见第九节）。

## 三、铁律：每个 `up()` 都必须幂等

> 任何表结构变更（建表、加列、删列、改类型、加索引、删索引、删表）都必须写成迁移文件，不允许「上线前手工执行 SQL」，不允许只改实体不写迁移。

幂等不是风格要求，而是本仓库的历史决定的：**生产库里绝大多数表最初是 `synchronize` 建出来的**，`typeorm_migrations` 在很长一段时间内根本不存在。因此老库第一次 `migration:run` 会**从头重放全部 16 个迁移**，其中大量对象已经存在。没有幂等守卫，整个批次会在第一条 `Table ... already exists` / `Duplicate column name` 上中断 —— 而且中断点在中间，已执行的记录已提交，剩下的全是待执行，状态会变得很难解释。

### 幂等探测的标准写法

MySQL 8 没有 `ADD COLUMN IF NOT EXISTS` / `ADD FULLTEXT IF NOT EXISTS`，所以判据一律走 `information_schema`，并统一用 `table_schema = DATABASE()` 限定当前库：

| 判据 | 查询的表/列 | 用于 |
|---|---|---|
| `hasTable` | `information_schema.tables` + `table_name` | `CREATE TABLE` 之前 |
| `hasColumn` | `information_schema.columns` + `table_name` + `column_name` | `ADD COLUMN` / `DROP COLUMN` |
| `hasIndex` | `information_schema.statistics` + `table_name` + `index_name` | `CREATE INDEX` / `ADD KEY` / `ADD FULLTEXT` / `DROP INDEX` |

`information_schema` 把 **唯一键也当索引**，所以 `hasIndex('conversations', 'uk_e2e_pair')` 对 `ADD UNIQUE KEY` 同样有效。

### 范例：`AddCalls` —— 对象级守卫 + 真实 `down()`

[`1768300000000-AddCalls.ts`](../../src/database/migrations/1768300000000-AddCalls.ts) 是当前链上的第 16 个、也是最新一个迁移。它只做一件事：`CREATE TABLE calls`，**不 ALTER 任何既有表**，所以对存量库是纯增量（发布时不会因为它在重建大表而卡住）。表里只存通话的**信令与状态**：加密后的 SDP/ICE blob、两端临时公钥与指纹 MAC、`state`/`end_reason` 与时间戳；**不存**媒体流、`call_key`、TURN 密码或任何明文通话内容。

```ts
export class AddCalls1768300000000 implements MigrationInterface {
  name = 'AddCalls1768300000000';

  public async up(qr: QueryRunner): Promise<void> {
    if (await this.hasTable(qr, 'calls')) return;   // 已存在（synchronize 建过 / 重复执行）→ 幂等跳过
    await qr.query(`CREATE TABLE \`calls\` ( ... )`);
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
```

四个值得照抄的点：

- **守卫是「对象级」的**：整张表只有一个 DDL，所以 `hasTable` 命中就直接 `return`，不需要逐列逐索引判断。新建一张表用这个形状；既有表上加多个列/索引时才用逐项 `hasColumn` / `hasIndex`（`AddSecretChatFields1768200000000` 就是后者）。
- `hasTable` 的 helper 和别处的 `hasColumn` / `hasIndex` 一样是**本文件内私有复制**的。历史迁移不可变，所以不存在公共基类，新迁移照抄这段即可。
- `down()` 是**真回滚**（`DROP TABLE`），`revert` 能把它撤干净；但表里的通话记录也会一起消失，所以线上回滚的首选仍是恢复 `mysqldump` 备份（见第四节）。
- 建表语句带 `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`，索引直接写在 `CREATE TABLE` 里（`idx_calls_state` / `idx_calls_callee` / `idx_calls_caller` / `idx_calls_conversation` / `idx_calls_created`），与其它迁移保持同一风格。

另有一个容易踩的细节：`calls` 在 [`src/entities/call.entity.ts`](../../src/entities/call.entity.ts) 里有对应实体，但实体的 `@Index` 声明与迁移并不完全等价 —— 迁移里 `idx_calls_caller` / `idx_calls_callee` 是 `(device_id, state)` 复合索引，实体只标了单列。这正是「实体只为查询读服务、索引以迁移为准」的具体体现，也意味着 `DB_SYNC=true` 时同步会按实体声明去改写这些索引（复合索引被当成「与实体不一致」）。

### 模板（`AGENTS.md` §3.2 的形状）

```ts
import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * <一句话说明为什么需要这个变更>
 *
 * 幂等：information_schema 判断。
 */
export class AddSomething1768200000000 implements MigrationInterface {
  name = 'AddSomething1768200000000';

  public async up(qr: QueryRunner): Promise<void> {
    if (!(await this.hasTable(qr, 'xxx'))) {
      await qr.query(`CREATE TABLE ...`);
    }
    if (!(await this.hasColumn(qr, 'messages', 'yyy'))) {
      await qr.query("ALTER TABLE `messages` ADD COLUMN `yyy` ...");
    }
  }

  public async down(qr: QueryRunner): Promise<void> {
    if (await this.hasColumn(qr, 'messages', 'yyy')) {
      await qr.query('ALTER TABLE `messages` DROP COLUMN `yyy`');
    }
  }

  private async hasTable(qr: QueryRunner, table: string): Promise<boolean> {
    const rows = await qr.query(
      `SELECT COUNT(*) AS cnt FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = ?`, [table]);
    return Number(rows?.[0]?.cnt ?? 0) > 0;
  }

  private async hasColumn(qr: QueryRunner, table: string, column: string): Promise<boolean> {
    const rows = await qr.query(
      `SELECT COUNT(*) AS cnt FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`, [table, column]);
    return Number(rows?.[0]?.cnt ?? 0) > 0;
  }
}
```

三个实践细节：

- **`Number(rows?.[0]?.cnt ?? 0) > 0` 是必需的**，不能只写 `rows[0].cnt > 0`。mysql2 对 `COUNT(*)` 返回的类型可能是 `number` 或 `string`（取决于配置与驱动版本），仓库里每个迁移的 helper 都做了这层归一化。
- **helper 是每个迁移文件内私有复制的**，没有共享基类。这不是疏忽 —— 历史迁移是不可变的，把它们改成继承一个公共基类就等于改历史。新迁移照抄这段 helper 即可，别去抽公共文件。
- **「先建表、后登记」可以分开守卫。** `AddTypeormMetadata1768200003000` 是最典型的案例：建表包在 `if (!hasTable)` 里，而「把已有生成列登记进 `typeorm_metadata`」的循环刻意放在 if **之外**，注释写明「表已存在（例如上一次执行中断）时也要能补齐登记」。凡是迁移里既有 DDL 又有数据写入，都要想清楚：中断后重跑，谁负责补齐？

### 数据回填必须分批

存量数据修正不能一条 `UPDATE` 扫全表，否则 `messages` 这类大表会被长时间锁住。`BurnV6SoftDelete1767800000000` 给出的范式是 `LIMIT` 循环 + 有界次数：

```ts
for (let i = 0; i < 100; i += 1) {
  const result = await queryRunner.query(
    `UPDATE \`messages\`
        SET \`destroy_at\` = DATE_ADD(\`created_at\`, INTERVAL \`burn_ttl_seconds\` SECOND)
      WHERE \`burn_ttl_seconds\` IS NOT NULL
        AND (\`destroy_at\` IS NULL
             OR \`destroy_at\` < DATE_ADD(\`created_at\`, INTERVAL \`burn_ttl_seconds\` SECOND))
      LIMIT 1000`,
  );
  const affected = Number(result?.affectedRows ?? 0);
  if (affected === 0) break;
}
```

要点：`WHERE` 子句本身要「修好之后不再命中」（这里是 `destroy_at < created_at + ttl`），否则循环会反复扫同一批行；`affectedRows === 0` 是唯一的终止条件；`i < 100` 只是防止无限循环的保险丝，**上限意味着最多修 10 万行** —— 数据量超过这个量级就要重新评估批次策略，而不是把常数悄悄改大。

还有一类「回填」不是修数据而是**作废旧语义**：`AddDevicePresence1767900000000` 里一条不分批的 `UPDATE devices SET is_online = 0, socket_count = 0 WHERE is_online = 1`。它安全是因为这是特意开的分支（历史语义是「登录即在线、永不置 false」），新代码会用 WS 连接与心跳重建真实在线态。写这类语句时务必在注释里说明「为什么可以不分批」。

## 四、`down()` 的契约

每个迁移必须实现 `down()`。`down()` 自身也要幂等（先 `if (await hasIndex(...))` 再 `DROP`），否则 `migration:revert` 在部分对象已被手工删除时会失败。

更重要的是：**`down()` 只还原结构，永远不还原数据。**仓库里有两处必须在注释里明确交代的案例：

- `DropUserKeys1768200002000.up()` 直接 `DROP TABLE user_keys`，`down()` 只重建一张**空表**，注释写明「旧客户端若回滚到本方案之前的版本，会看到『所有用户都没上传过公钥』的状态」。
- `BurnV6SoftDelete1767800000000.down()` 会删列删表，`message_tombstones` / `message_destroy_acks` 随之丢失，已真删除的消息无法恢复。

（最新两个迁移属于「结构可逆但数据不可逆」：`AddCalls1768300000000.down()` 会 `DROP TABLE calls`，`AddDeviceUaFields1768200004000.down()` 会删掉设备 UA 列。）

推论是运维层面的：**线上回滚优先恢复 `mysqldump` 备份，而不是 revert。** 只有在「本次发布只跑了一两个可逆迁移、且业务未产生新数据」时，才考虑 `migration:revert`，而且它只回滚**最后一个**。

## 五、迁移链里真正值得记住的几处设计

迁移内容本身属于表结构话题（见 [持久化模型](../architecture/persistence-model.md)），但有几个决策直接决定了运维方式：

| 迁移 | 设计点 | 为什么运维要关心 |
|---|---|---|
| `AddDestroyReceipts1709000000000` | 建 `destroy_receipts`，**该表没有对应实体** | `synchronize` 永远不会替你建它，所以它是最纯粹的「迁移独占」对象；一旦 `typeorm_migrations` 记录丢失，靠 `hasTable` 守卫才能跳过 |
| `BurnV6SoftDelete1767800000000` | 建墓碑/确认表、补两个调度索引、分批回填 `destroy_at`、顺带删三个 0 引用列 | 这是唯一一个既做 DDL 又做存量回填的迁移，`revert` 的破坏性最大 |
| `AddMessagesFulltextIndex1768100000000` | `FULLTEXT ... WITH PARSER ngram`；ngram 插件缺失时**捕获异常并退回普通 FULLTEXT** | 降级路径让迁移不会因为精简版 MySQL 失败，但会静默失去中文搜索能力 —— 验证时不能只看「迁移成功」 |
| `AddSecretChatFields1768200000000` | 生成列 `e2e_pair_key`（`STORED GENERATED`）+ 唯一键 `uk_e2e_pair` + 两个索引 | 生成列与唯一键是「迁移所有权」最脆弱的资产，`DB_SYNC` 一开就没了 |
| `AddTypeormMetadata1768200003000` | 手工建 TypeORM 自己的簿记表 `typeorm_metadata` 并登记现有生成列的 `generation_expression`，且登记循环放在建表 `if` 之外 | 让「误开 `DB_SYNC=true`」从启动直接失败降级为「能起来但会删索引」；也是「中断后重跑能补齐」的样板 |
| `DropUserKeys1768200002000` | 不可逆删表 | `down()` 只重建空表 |
| `AddDeviceUaFields1768200004000` | 给 `devices` 加 5 个 UA 解析列（`user_agent` / `browser` / `browser_version` / `os` / `os_version`），存量行保持 NULL | 纯加列，逐列 `hasColumn` 守卫；`down()` 会逐列删除，已解析的 UA 数据随之丢失 |
| `AddCalls1768300000000` | 建 `calls`（16 个迁移中的最后一个），只有 `CREATE TABLE`，`down()` 真删表 | 纯增量、不碰既有表，所以它在旧容器仍在服务时执行最安全；但新镜像的通话接口硬依赖它，漏跑就是 `Table 'yy.calls' doesn't exist` |

`AddMessagesFulltextIndex` 的降级只在**创建时**起作用。运行时另有一层降级：`MessageService.searchGlobal` 先按 `MATCH(m.content, m.file_name) AGAINST (...)` 查；若抛 MySQL 1191（`ER_CANT_FIND_FULLTEXT_INDEX_MATCHING_THE_COLUMN_LIST`，由私有方法 `isFulltextIndexMissing` 按 errno 或错误消息判定），它就告警 `FULLTEXT 索引 ft_messages_search 不存在，搜索降级为 LIKE（请执行 npm run migration:run）` 并改用 `LIKE` 重跑 —— 接口不 500，但会变慢。所以「搜索能返回结果」不能证明索引存在，日志里的这条 warning 才是。

索引的列清单必须与代码里的 `MATCH(...)` **逐字一致**（列、顺序、解析器）——有任何一处不同，MySQL 就报 1191，迁移里的索引等于白建。

## 六、执行与环境

### 本地

```bash
npm run migration:show      # [X] 已执行 / [ ] 待执行
npm run migration:run
npm run migration:revert    # 只回滚最后一个
```

`package.json` 里的四个脚本（`migration:generate / run / revert / show`）都走 `npm run typeorm -- …`，即 `typeorm-ts-node-commonjs -d src/database/data-source.ts`，因此本地必须装好 devDependencies。

### 生产 / 测试机（编译产物）

```bash
# 容器内直接跑（镜像里有 dist/database/migrations/*.js 与 dist/database/data-source.js）
docker exec fenxin-backend node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js

# 或用 compose 起一次性进程，自动继承 DB 账号与网络（发布交接单里的做法）
docker compose run --rm <服务名> node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js
```

`npx typeorm -d dist/database/data-source.js migration:show|run|revert` 等价。三种写法都**不要**退化回 `npm run migration:*`：镜像被 `npm prune --omit=dev` 之后既没有 `ts-node` 也没有 `src/`，脚本必然失败。`docs/MIGRATION_RUNBOOK.md` 的「Docker 部署」小节里那句 `docker exec -it fenxin-server npm run migration:run` 正属于这一类，照抄会失败 —— 该文档的 `npx typeorm -d dist/...` 写法与交接单的 `docker compose run` 才是可用的。

发版前还应确认**镜像里确实有 16 个迁移文件**（`ls /app/dist/database/migrations/*.js | wc -l`）；交接单里这一行的注释仍写着「期望 10」，放在 16 个迁移的链上应读作 16。

### 执行前后怎么判断状态

```mermaid
flowchart TD
    A["检查 typeorm_migrations 是否存在"] --> B{"表存在且有记录?"}
    B -->|"不存在 / cnt = 0"| C["一个迁移都没跑过：从头全量执行，靠幂等守卫跳过已有对象"]
    B -->|"有记录"| D["migration:show 看差额"]
    C --> E["备份 mysqldump"]
    D --> E
    E --> F["确认 DB_SYNC=false"]
    F --> G["migration:run"]
    G --> H{"中途失败?"}
    H -->|"是"| I["修复原因后重跑：已成功的不重跑，从失败点继续"]
    I --> G
    H -->|"否"| J["information_schema 验证表/列/索引"]
    J --> K["重启服务 + 冒烟"]
```

图：判断「要不要跑、从哪跑、失败后怎么办」的决策流程。核心是 TypeORM 只按 `typeorm_migrations` 里缺的记录执行，而每个迁移自身的幂等守卫负责「记录缺但对象在」的情况。

三条关于 `typeorm_migrations` 的实操知识：

- 表名是 **`typeorm_migrations`**，不是 TypeORM 的默认值 `migrations`（由 `data-source.ts` 的 `migrationsTableName` 指定）。按默认名去查会误判成「一个都没跑」。
- 这张表**由 TypeORM 在第一次执行迁移时自动创建**；`ER_NO_SUCH_TABLE typeorm_migrations` 在首次执行前是正常的，不代表故障。
- 迁移按 `timestamp` 升序执行；中途失败会停在失败点。已成功的迁移记录已提交，重跑不会重复执行。

### 迁移在哪一步跑

发布流程把迁移放在**切容器之前**，用新镜像以一次性进程执行，此时线上仍是旧代码在服务。这样结构变更先落地、新镜像后上线，出错时只需回滚镜像而不必回滚数据库。完整的七个步骤（反查服务名 → 备份 → 关闭 `DB_SYNC` → 构建 → `docker compose run` 跑迁移 → 四组结构计数 → `up -d` 与日志观察）见 [部署与发布](deployment.md)。

## 七、`DB_SYNC` 事故：两个具体后果与自愈方式

`DB_SYNC=true` 在本仓库不是「方便开发」，而是**会破坏数据的配置**。它带来两个互不相同的问题。

### 后果一：有生成列时启动直接失败（已部分缓解）

`conversations.e2e_pair_key` 是 `STORED GENERATED` 列。`synchronize` 模式下 TypeORM 读表结构（loadTables）时，会为每个生成列查自己的簿记表：

```sql
SELECT * FROM `typeorm_metadata`
 WHERE `type = 'GENERATED_COLUMN' AND name = 'e2e_pair_key' ...
```

而这个项目从来只用迁移、从没让 TypeORM 建过 `typeorm_metadata`，于是：

```
QueryFailedError: Table 'yy.typeorm_metadata' doesn't exist
[Nest] ERROR [TypeOrmModule] Unable to connect to the database. Retrying (1)...
```

致命之处在于**顺序**：这次查询发生在 TypeORM 建表**之前**，而建 `typeorm_metadata` 又要求先走进同步流程 —— 鸡生蛋，`synchronize` 永远修不好自己。所以 `AddTypeormMetadata1768200003000` 用迁移手工建这张表（结构照抄 `RdbmsSchemaBuilder.createTypeormMetadataTable()`），并扫描 `information_schema.columns` 里 `generation_expression <> ''` 的列逐个 `INSERT` 登记。

现在误开 `DB_SYNC=true` 不会再启动失败 —— 但**仍然不要开**，因为它只是把「崩溃」变成了「静默损坏」：`typeorm_metadata` 里的表达式与实际 DDL 一旦不一致，同步会倾向于按它「修正」表。

### 后果二：`synchronize` 删掉迁移建的索引与生成列

同步逻辑比对实体与库：迁移建了 `uk_e2e_pair` / `idx_e2e_state` / `idx_e2e_devices`，而 `conversation.entity.ts` 只声明了 `idx_e2e_state`（注释提醒「不要在属性上单独声明，否则会与迁移里的复合索引不一致」），`e2e_pair_key` 生成列在实体里**根本没有对应字段**，FULLTEXT 索引也无法用装饰器表达。于是同步会把它们当成「多余对象」删掉，并且**不报错**。`calls` 表同理：实体里 `idx_calls_caller` / `idx_calls_callee` 只标了单列，迁移里是复合索引，同步会按实体重写。

项目已多次实测复现，`src/main.ts` 因此在启动时检测 `DB_SYNC=true` 并打印醒目警告（但**不退出**，以兼容首次建库）：

```
  ⚠️  DB_SYNC=true 已开启：TypeORM 将按实体同步表结构！
  · 会删除迁移创建的索引（含 messages 全文索引）与生成列 e2e_pair_key
  · 表结构请一律用迁移管理：DB_SYNC=false + migration:run
```

被删之后的表现是**静默降级而非报错**：搜索走 LIKE（慢、且日志只有一条 warning）、私密会话的唯一性约束消失（同一对用户可能有两条进行中的会话）、`e2e_state` 查询全表扫。

### 自愈：删迁移记录再重跑

迁移的幂等守卫是按「对象是否存在」判断、而不是按「记录是否存在」判断的，所以缺什么补什么。误开过 `DB_SYNC` 之后：

```sql
DELETE FROM typeorm_migrations
 WHERE name IN ('AddSecretChatFields1768200000000',
                'AddDeviceKeys1768200001000',
                'DropUserKeys1768200002000',
                'AddTypeormMetadata1768200003000');
```

```bash
npm run migration:show   # 被删记录的迁移应变成 [ ]
npm run migration:run    # 重新执行：缺的索引/生成列/登记行被补回，还存在的对象被跳过
```

这个自愈手法有一个直接推论：**`typeorm_migrations` 是可信度有限的缓存，库的真实结构才是真相**。这也正是「不要修改历史迁移文件」的另一面 —— 老迁移的守卫必须一直有效，因为随时可能被要求重放。

> 注意 `DropUserKeys1768200002000` 出现在上面的列表里意味着重跑时它什么也不做（`hasTable('user_keys')` 为 false 时直接跳过）；重放整段历史是安全的，前提是每个迁移都真的幂等。

## 八、验证仪式（本地必做）

改 schema 的提交，`AGENTS.md` 要求按这个顺序自证：

1. `migration:run` → 全部 `executed successfully`；
2. `migration:show` → **全部 `[X]`**（有一个 `[ ]` 就说明某条迁移被静默跳过或失败被吞掉）；
3. `migration:revert` → `down()` 成功；
4. 再 `migration:run` → 成功；再跑一次应输出 `No migrations are pending`。

`docs/E2E_SECRET_CHAT.md` §16.5 记录了一次完整的实跑结果（那一次是 10 个已执行 + 3 个待执行），可作为这条仪式长什么样的参照：

| 步骤 | 结果 |
|---|---|
| `migration:show`（执行前） | 10 个 `[X]` + 3 个 `[ ]` |
| `migration:run` | 3 个迁移全部 `executed successfully` |
| 结构校验 | 6 列 + 生成列 `STORED GENERATED` + `uk_e2e_pair`/`idx_e2e_state`/`idx_e2e_devices` + `device_keys` 表全部存在；`user_keys` 已删除 |
| `migration:revert` ×3 | `down()` 全部成功（重建空 `user_keys`、删 `device_keys`、删列与索引） |
| 再次 `migration:run` | 3 个再次成功；再跑一次输出 `No migrations are pending` |

表里的 10 + 3 是那一次发布时的快照；当前链是 16 个，同样的仪式在现库上应是 16 个 `[X]`。

这次验证在 MySQL **5.7.26** 上做，生产是 **8.4**；用到的语法（`GENERATED ... STORED`、`information_schema` 判断、`tinyint DEFAULT 0`、`utf8mb4_unicode_ci`）两者都支持，但**上线前仍应在测试机（8.x 容器）再跑一遍**。另外，迁移的单元测试覆盖为零 —— `test/` 下没有任何迁移测试，schema 改动的保障只有「跑全量测试 + 本地迁移验证」这条人工路径（见 [测试策略](../testing/test-strategy.md)）。

## 九、生产回填与状态检查清单

```bash
# ① 备份（迁移失败时唯一的退路；--no-tablespaces 规避 PROCESS 权限问题）
mysqldump -h 127.0.0.1 -u root -p --single-transaction --quick --no-tablespaces \
  yy | gzip > /backup/yy_before_migrate_$(date +%F_%H%M).sql.gz

# ② DB_SYNC 必须 false
grep DB_SYNC .env

# ③ 确认连的是哪个库
grep -E '^DB_(HOST|PORT|DATABASE)' .env

# ④ 跑迁移并确认全部执行
npm run migration:show
npm run migration:run
npm run migration:show
```

跑完之后逐项核对「迁移应该产生的东西确实在」，用 `information_schema` 而不是「接口没报错」：

```sql
-- 迁移记录（当前链是 16 条，最后一条应是 AddCalls1768300000000）
SELECT timestamp, name FROM typeorm_migrations ORDER BY timestamp;

-- 表
SELECT table_name FROM information_schema.tables
 WHERE table_schema = DATABASE()
   AND table_name IN ('destroy_receipts','message_tombstones','message_destroy_acks','burn_settings','calls');

-- 关键列（逐条查更稳妥）
SELECT COUNT(*) FROM information_schema.columns
 WHERE table_schema=DATABASE() AND table_name='messages' AND column_name='destroyed_at';
SELECT COUNT(*) FROM information_schema.columns
 WHERE table_schema=DATABASE() AND table_name='devices' AND column_name='socket_count';
SELECT COUNT(*) FROM information_schema.columns
 WHERE table_schema=DATABASE() AND table_name='app_users' AND column_name='default_burn_ttl_seconds';

-- FULLTEXT 索引（期望 ft_messages_search / FULLTEXT / content,file_name）
SELECT index_name, index_type, GROUP_CONCAT(column_name ORDER BY seq_in_index) cols
  FROM information_schema.statistics
 WHERE table_schema=DATABASE() AND table_name='messages' AND index_type='FULLTEXT'
 GROUP BY index_name, index_type;
```

> **文档里的迁移条数已经追不上 16，而且三份文档的更新程度并不一致。** `docs/MIGRATION_RUNBOOK.md` 的开篇（第 5 行）与第二节的结论已改成「共 16 个」，但第五节验证注释仍写着「应有 10 条，最后一条是 AddMessagesFulltextIndex」（第 120 行）；`docs/DEPLOY_HANDOFF.md` 开篇与构建验证说 16，而步骤 4 的「输出 10 条」、步骤 5 的期望输出 `migrations 10`（第 138–152 行）与验收表（第 209 行）仍是 V6 快照；`docs/TEST_REHEARSAL.md` 开篇说 16，第 0 节的「期望 10」与 DB-1 检查项仍是 10。**核对时以 `src/database/migrations/` 的实际文件数（当前 16，最后一个是 `1768300000000-AddCalls`）和 `SELECT COUNT(*) FROM typeorm_migrations` 为准**，不要把文档里的常数当断言。跑到 16 个迁移之后，交接单那四项结构计数应分别是 **16 / 4 / 3 / 1**（那里的 `4` 张表是 `destroy_receipts`/`message_tombstones`/`message_destroy_acks`/`burn_settings`，不含 `calls`；按上面的查询把 `calls` 也算进去就是 5 张）。冒烟脚本里写死的 `期望 10` 同样会假报警，见 [部署与发布](deployment.md)。

大表相关：`messages` 加 FULLTEXT 索引或加列都会触发 rebuild。InnoDB 的 ONLINE DDL 允许并发 DML，但 IO 与磁盘消耗仍然可观，应在低峰执行并观察 `SHOW PROCESSLIST`；必要时显式指定 `ALGORITHM=INPLACE, LOCK=NONE`。`AddCalls` 是**新建空表**，不触发任何既有表 rebuild，所以它排在最后也不会拉长停机窗口。

## 十、应急路径与历史遗留 SQL

**只让搜索先能用、不发布新版本**（历史上真发生过）：

```sql
ALTER TABLE messages
  ADD FULLTEXT INDEX ft_messages_search (content, file_name) WITH PARSER ngram;
```

重复执行会报 `Duplicate key name` —— 那说明已经建过。**做完后仍要补跑迁移**，否则 `typeorm_migrations` 里没有这条记录，下次发布仍会把它当成待执行（幂等所以无害，但会多一次无谓的 DDL 检查）。

`docs/` 下有一批**手工执行的遗留 SQL**：`migration-20260827.sql`、`migration-20260827-feedback.sql`、`migration-20260828-group-role-cleanup.sql`、`migration-20260831-burn-on-read.sql`、`migration-20260901-device-unique.sql`、`migration-20260904-channels.sql`、`migration-20260904-image-original.sql`、`migration-20260904-messages-fulltext.sql`、`migration-20260908-media-duration.sql`。它们的存在本身就是这条铁律的由来：

- `README.md` 的「老库升级」一节仍教人 `mysql < docs/migration-20260827.sql` —— 那是 v4 之前的做法，其中提到的「用户公钥三张新表」之一 `user_keys` 后来已被 `DropUserKeys1768200002000` 删除。
- `migration-20260831-burn-on-read.sql` 只被当作「同一幂等写法」的参照保留（`AddUserBurnPreference1767700000000` 的注释里提到它），实际执行应走迁移。
- `migration-20260904-messages-fulltext.sql` 文件头已经写明「**本文件已被迁移取代（2026-10）**，不再需要手工跑本文件，保留仅作参考 / 应急手工执行」，并记录了教训：这段 SQL 长期只写在文档里要求手工执行，漏执行的环境一调 `GET /messages/search` 就 500（`Can't find FULLTEXT index matching the column list`，MySQL 1191）。`AddMessagesFulltextIndex1768100000000` 就是为了终结这件事而写的，文件头原话是「不再依赖人工」。

因此：**这些 SQL 文件不是可信的执行入口，只是历史归档与应急参考。** 新增结构变更一律写迁移；看到 `docs/migration-*.sql` 有新的日期后缀，那说明有人在走回头路。

## 相关页面

- [持久化模型](../architecture/persistence-model.md) — 迁移产出的表、索引分别服务哪条查询
- [部署与发布](deployment.md) — 迁移在发布流程中的位置、一次性进程的执行方式与过期断言
- [通话加密边界](../concepts/call-encryption-boundary.md) — `calls` 表为什么只存信令、不存媒体与密钥
- [配置与环境变量](configuration.md) — `DB_SYNC` 在各环境配置里的取值来源
- [测试策略](../testing/test-strategy.md) — schema 改动的验证边界
- [系统总览](../architecture/system-overview.md) — 启动顺序与单实例前提
