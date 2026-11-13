---
type: testing-strategy
title: 测试策略 — Jest 布局、DB-free 单元测试与验证命令
description: 说明本仓的 Jest + ts-jest 配置、spec 文件的两种位置、以替身 repository 为主的 DB-free 单元测试范式、测试环境变量注入、串行执行与 tsc 类型检查门禁，以及 k6 压测脚本的边界。
tags: [testing, jest, unit-tests, load-testing, ci]
verified:
  - by: openwiki/0.9.0
    at: 2026-11-10T06:51:51.918Z
sources:
  - id: openwiki-source-6d4b4e707b8d60b6ccfa3425
    resource: repo://.github/workflows/openwiki-update.yml
  - id: openwiki-source-8037e2358a2c4f9b2c722a11
    resource: repo://AGENTS.md
  - id: openwiki-source-827e7e3d0b1e5569b0a4c3da
    resource: repo://jest.config.js
  - id: openwiki-source-be6f496e43ba2ef177a6e2d7
    resource: repo://loadtest/api-mix.js
  - id: openwiki-source-0de801b609ab255b56b90582
    resource: repo://loadtest/burn-encrypted.js
  - id: openwiki-source-47f97928e7c2e053fbb80967
    resource: repo://loadtest/login-burst.js
  - id: openwiki-source-c796fc519eb3158fd3af9602
    resource: repo://loadtest/README.md
  - id: openwiki-source-5b54a58d1b51cd490b0e7162
    resource: repo://package.json
  - id: openwiki-source-cae0868f8b7258675a4a2ca7
    resource: repo://src/common/cache/auth-cache.service.ts
  - id: openwiki-source-85fc669a34afd02abda3c40c
    resource: repo://src/modules/message/burn.scheduler.spec.ts
  - id: openwiki-source-06d5b389064f738e08610da3
    resource: repo://src/modules/message/destroy.service.spec.ts
  - id: openwiki-source-4b574c3e0d606d006f85c59f
    resource: repo://src/modules/upload/oss.service.spec.ts
  - id: openwiki-source-9f138542ac44542cbb8305c6
    resource: repo://src/modules/upload/upload.controller.spec.ts
  - id: openwiki-source-04d358a5ceebd5c5fe19ff93
    resource: repo://test/auth/token.service.spec.ts
  - id: openwiki-source-6f310ef2539c2805ae18251e
    resource: repo://test/common/auth-cache-invalidation.spec.ts
  - id: openwiki-source-0a7181a80a3ffff900e8ddb2
    resource: repo://test/common/auth-cache.service.spec.ts
  - id: openwiki-source-9cf9d00fd090429c1467fac9
    resource: repo://test/jest.setup.ts
  - id: openwiki-source-a8910c0f87789450dadb25ce
    resource: repo://test/modules/auth/auth.service.spec.ts
  - id: openwiki-source-126b7e8baa05ea43e33b667a
    resource: repo://test/modules/events/events.gateway.spec.ts
  - id: openwiki-source-86c6b7e419c19ffc55c012dd
    resource: repo://test/modules/message/encrypted-send.spec.ts
  - id: openwiki-source-9a223c758904d05216fae429
    resource: repo://test/modules/message/media-burn-consume.spec.ts
  - id: openwiki-source-772b0431e62f3628fd82999e
    resource: repo://test/modules/message/search-fallback.spec.ts
  - id: openwiki-source-6a06bed9d6a7dc3c625f094d
    resource: repo://test/modules/presence/presence.service.spec.ts
  - id: openwiki-source-a3cd4796809f2b6b54a28510
    resource: repo://test/modules/secret-chat/conversation-list.spec.ts
  - id: openwiki-source-98d5ddb014a0fd4d678f6f2a
    resource: repo://tsconfig.json
generated: { by: "openwiki/0.9.0", at: "2026-11-10T06:51:51.918Z" }
---

# 测试策略

本仓库只有一层自动化测试：**Jest + ts-jest 的单元测试**，全部不连 MySQL / Redis，靠替身 repository 与替身 `DataSource` 撑起业务分支。端到端与性能验证不落在 Jest 里，而是放在 `loadtest/` 下的 k6 脚本由人工执行。理解这条分工，是判断"某个改动应该用什么证明它没坏"的前提。

## 分层与职责分工

| 层 | 归属 | 覆盖对象 | 运行方式 |
|---|---|---|---|
| 单元测试 | `test/**/*.spec.ts`、`src/**/*.spec.ts` | service / guard / filter / interceptor / gateway / 工具函数 | `jest`，进程内，无外部依赖 |
| 压测与链路脚本 | `loadtest/*.js` | 登录限流、鉴权缓存收益、E2E 密文发送、点开才焚全链路 | `k6 run`，对着跑起来的服务 |
| 契约文档校验 | `openapi.yaml`、`docs/websocket-events.md` | 接口 / WS 事件契约 | 人工同步，无自动校验 |

Jest 配置里预留了 `test/e2e/**.e2e-spec.ts` 的位置（`testPathIgnorePatterns` 排除了 `/e2e/`），但仓库当前**没有任何 e2e spec 文件**——所有 `*.e2e-spec.ts` 都是零。需要真链路验证时，现行做法是 k6 脚本而不是 supertest 套件（supertest 只在 devDependencies 里）。

## Jest 配置要点

`jest.config.js` 采用 ts-jest preset、`testEnvironment: 'node'`，关键行为如下：

- **`testMatch`** 同时匹配 `<rootDir>/src/**/*.spec.ts` 与 `<rootDir>/test/**/*.spec.ts`，所以 spec 可以与被测文件同目录（如 `src/modules/message/destroy.service.spec.ts`），也可以集中在 `test/` 下按域分目录（如 `test/modules/message/encrypted-send.spec.ts`）。
- **`moduleNameMapper`** 把 `^src/(.*)$` 映射到 `<rootDir>/src/$1`，于是 spec 里统一写 `import { MessageService } from 'src/modules/message/message.service'`。这与 `tsconfig.json` 的 `baseUrl: "./"` 配合，`tsc --noEmit` 与 Jest 用同一套解析规则。
- **`testPathIgnorePatterns`** 排除 `/node_modules/`、`/dist/`、`/e2e/`；`dist` 在编译产物里也会出现同名 `.js`，排除它避免跑旧代码。
- **`collectCoverageFrom`** 统计 `src/**/*.ts`，但排除 `*.module.ts`、`main.ts`、`*/index.ts`、`*.dto.ts`、`*.entity.ts`——这些基本只有声明、没有分支逻辑。
- **`setupFiles`** 指向 `test/jest.setup.ts`，在测试框架安装前就注入环境变量（不是 `setupFilesAfterEach`，因为要在导入被测模块之前生效）。
- `testTimeout: 10000`，`silent: false`。

```js
testMatch: ['<rootDir>/src/**/*.spec.ts', '<rootDir>/test/**/*.spec.ts'],
testPathIgnorePatterns: ['/node_modules/', '/dist/', '/e2e/'],
```

## 测试环境变量注入

`test/jest.setup.ts` 是一个只有 9 行的启动钩子，作用是把单元测试需要的环境变量钉死，避免 dotenv 找不到 `.env` 时散落 warn、以及测试结果受开发机 `.env` 影响：

- `NODE_ENV=test`
- 三把密钥（`JWT_SECRET` / `JWT_REFRESH_SECRET` / `DESTROY_RECEIPT_SECRET`）都设为 ≥32 字符的固定假串——`TokenService` 的对称密钥校验对长度有要求，短串会直接抛错。
- `DB_HOST` / `DB_PORT` / `DB_DATABASE` 指向 `127.0.0.1` / `3306` / `burnmsg_test`：**这些值不会真的被连接**，只是为了让读取配置的模块不炸。
- `AUTH_CACHE_TTL_MS='0'`：默认关闭鉴权缓存，使守卫路径的用例具有确定性（缓存命中与否不再影响断言）。需要验证缓存行为的 spec 会在用例内自行改写该变量并新建 `AuthCacheService` 实例。

注意这个 setup 文件只做 `process.env` 赋值，不注册任何全局 mock 或清理钩子；依赖隔离必须由每个 spec 自己做。

## DB-free 单元测试范式

这是本仓测试的主体模式，几乎所有 `test/modules/**` 与 `test/common/**` 的 spec 都遵循它。核心手法：

1. **替身 repository**：手写 `{ create, save, findOne, find, update, delete, createQueryBuilder }` 的对象，用 `jest.fn` 记录调用、用局部数组记录写入。`createQueryBuilder` 通常返回一个可链式的自引用对象，链上每个方法都是返回自身的 `jest.fn`，末尾方法（`getMany` / `getRawMany` / `getOne` / `execute`）返回预设结果。
2. **替身 DataSource**：`getRepository: (entity) => ...` 按实体类分派到对应替身，`transaction: async (cb) => cb({ getRepository })` 让事务回调直接跑（不模拟回滚）。
3. **直接 new 被测类**：不搭 `@nestjs/testing` 的 `Test.createTestingModule`，而是在 `new MessageService(dataSource, realtime, oss, push)` 里按构造函数位置塞替身。代价是构造函数参数顺序变化会让一批 spec 失效——`MessageService` 增加 `PushService` 参数时，多个 spec 都补了空实现；`AuthService` 增加 `KeysService` / `E2eService` 时同理。
4. **断言落库实体而非 SQL**：例如加密发送用例断言 `savedMessages[0].is_encrypted` / `content` / `cipher_text`，而不是断言生成的 SQL 字符串。
5. **断言 WS 广播**：替身 `EventsGateway` 的 `emitToUsers(event, userIds, payload)` 被断言"事件名 + 收件人数组 + payload 形状"，例如 `message:new` 的 `objectContaining` 匹配。

```ts
dataSource = {
  getRepository: (entity: any) => {
    const name = entity?.name || '';
    if (name === 'Message') return messageRepo;
    if (name === 'ConversationMember') return memberRepo;
    return {};
  },
  transaction: async (cb: any) => cb({ getRepository: dataSource.getRepository }),
};
realtime = { emitToUsers: jest.fn().mockReturnValue(1), isReady: () => true };
```

每个 spec 的文件头注释都会写清"覆盖哪几条路径"和"为什么不接 DB"，这在本仓是可检索的设计说明来源。

### 时间与 TTL 的处理

到期类逻辑（鉴权缓存 TTL、焚毁倒计时窗口）通过三招保持确定性：

- 缓存过期用例把 `AUTH_CACHE_TTL_MS` 设为 `1`，然后用 `setTimeout(..., 10)` 等 10ms 再断言 `get()` 返回 `null` 且 `size()===0`（条目被顺手清除）。
- 焚毁窗口用例在 `beforeAll` 里固定 `BURN_MEDIA_BUFFER_SECONDS=30`、`BURN_MEDIA_DEFAULT_WINDOW_SECONDS=300`，避免开发机 `.env` 干扰；断言时间点时用 `expectBurnAtAround` 给出 ±50ms 容差，而不是等值比较。
- 需要"等内部未 await 的 promise 链跑完"的 WS 用例（如断连置离线），用一个 `flush = () => new Promise(r => setTimeout(r, 0))` 让出事件循环。

### 整模块 mock 的两个特例

原生模块与外部 SDK 不能用 `jest.spyOn`，必须整模块替换，且 **`jest.mock` 调用必须在所有 import 之前**（TS 5 下 `import * as argon2` 得到的是 non-configurable getter，`spyOn` 会报 `Cannot redefine property`）：

- `jest.mock('argon2')` —— 用于密码校验、会话策略、缓存失效链路。
- `jest.mock('ali-oss', () => jest.fn().mockImplementation(...))` —— `OssService` 的全部用例，避免真实网络与费用。
- `jest.mock('fs')` + `jest.mock('sharp', ...)` —— 上传控制器的缩略图与降级路径；sharp 的 mock 工厂里对 `mockSharpToFile` 必须惰性引用，否则会被提升到变量初始化之前而抛 `ReferenceError`。

需要按用例切换环境变量的 spec（OSS、上传）会备份并恢复相关 `process.env` 键，避免跨文件污染。

## 用例选择的取向

从现有 spec 的覆盖点可以看出，测试优先保护的是**安全与销毁承诺**，而非 CRUD 表面：

- 双 token 的密钥交叉校验：用 access secret 校验 refresh token 必须抛错，反之亦然；伪造 token 必须抛错。
- 加密字段的**全填或全不填**强校验：只填 1 个或 2 个加密字段一律 `BadRequestException`，全填时 `content` 被强制占位为 `[加密消息]`。
- 马赛克语义：未 reveal 前列表不下发内容、`is_blurred=true` 但 `mentions` 仍保留（"有人@我"提醒不受马赛克影响）。
- 两阶段销毁：`BurnScheduler` 只做标记（`is_destroyed=1` + `destroyed_at` + `destroy_reason`）绝不 `DELETE`；`DestroyService.purge` 是唯一的物理删除入口，且只接受已标记的消息，重复调用直接返回 `false`。
- 私密会话生命周期：发起 / 接受 / 拒绝 / 关闭的状态机与"关闭即物理删除"，以及退出登录时兜底关闭该设备绑定的加密会话（关会话抛错也不能阻塞退出）。
- 离线推送红线：焚毁消息与加密消息的推送正文**不含任何内容**；在线用户不推、发送者本人不推；推送失败不影响主流程。
- 守卫与拦截器的边角：无 `@Roles` / `@Roles([])` 放行、`user` 缺失时抛 `ForbiddenException`；`TransformInterceptor` 对 `undefined` 输出 `data: null` 而不吞字段。

也有若干**回归型**用例，直接对应历史上出过的问题：FULLTEXT 索引缺失（MySQL 1191）时降级 `LIKE` 而不是 500；pending 私密会话必须返回 `e2e_expires_at`；WS 断连时 `socket_count` 归 0 立即置离线（用 `GREATEST` 防负数，并以 `socket_count = 0 AND is_online = 1` 双守卫避免多标签页误判）。这类用例的注释通常会写明"为什么需要这条"。

## 运行与门禁

`package.json` 里与测试相关的脚本：`test`（`jest`）、`test:watch`、`test:cov`（`jest --coverage`）、`test:ci`（`jest --ci --coverage --maxWorkers=2`）。

但 `AGENTS.md` 规定开发机上的验证命令是**绕开 npm script、直接跑本地二进制并要求串行**：

```bash
# 测试必须串行（Windows 上并发会 spawn EPERM）
node node_modules/jest/bin/jest.js --ci --runInBand --coverage=false

# 类型检查
node node_modules/typescript/bin/tsc --noEmit
```

两点值得记住：

- **`--runInBand` 是硬要求**，直接在 Windows 上并发 spawn worker 会 EPERM。`npm run test:ci` 用的是 `--maxWorkers=2`，语义上并不等价于串行。
- **类型检查是独立的门禁**，由 `tsc --noEmit` 承担；`npm run lint` 实际就是 `tsc --noEmit`，仓库没有 ESLint。因为 jest 用 ts-jest 的 `isolatedModules` 语义（`isolatedModules` 已从 jest 配置挪到 `tsconfig.json`），类型错误不会挡住测试用例运行，所以必须单独跑 tsc 才算验证完整。

改动类型与最低验证要求的对应关系（来自 `AGENTS.md` §5）：

| 改动类型 | 要求 |
|---|---|
| 新增 / 修改 service 方法 | 补单元测试（`test/modules/**`） |
| 改 schema | 跑全量测试 + 本地迁移验证（`migration:run` → `show` → `revert` → `run`） |
| 改接口契约 | 同步更新 `openapi.yaml` |
| 改 WS 事件 | 同步更新 `docs/websocket-events.md` |

CI 侧只有一个 workflow（`.github/workflows/openwiki-update.yml`），它做的是 OpenWiki 文档更新，**不执行测试**。测试与 tsc 目前是提交者本地执行的约定，PR 模板要求写"验证：测试数量 / 手工验证步骤 / 迁移是否跑通"。

## 压测脚本（`loadtest/`）

k6 脚本不属于 Jest 体系，它们需要服务真实跑在 `9091` 并连真库，因此**禁止在生产环境执行**（会刷 `device` 表与 heartbeat 写入）。脚本清单与各自要证明的东西：

| 脚本 | 压的路径 | 关键阈值 / 观察点 |
|---|---|---|
| `login-burst.js` | `POST /api/v1/auth/login` | 5 VU×30s 错开 5/min 限流；`http_req_duration` p(95) < 800ms（含 argon2 verify） |
| `api-mix.js` | 鉴权缓存命中后的业务读 | setup 单次 login 共享 token；p(95) < 200ms；把 `AUTH_CACHE_TTL_MS=0` 后应退到 300–500ms |
| `e2e-send.js` | E2E 密文发送 | p(95) < 400ms；响应 `data.is_encrypted` 必须为 `true` |
| `burn-encrypted.js` | 加密 + 点开才焚全链路 | `checks` pass rate 100%：未点开必须马赛克 → 双方 reveal 拿全内容 → 倒计时 + 调度器扫描后整行消失 |

`burn-encrypted.js` 是唯一真正验证"销毁完整性"的自动化手段：每个 VU 完整跑约 80s（5s 倒计时 + 60s scheduler tick + 5s 余量）。它明确**不做真 X25519 加解密**（k6 没有 Web Crypto API），只压服务端"接收密文 + 落库 + 强校验"通道，密码学正确性依赖客户端实现。同理，`login-burst.js` 每次用不同 `device_name` 造设备，长期跑需要手工清理测试账号的 `device` 行。

## 扩展点与注意事项

- **加新 spec**：放到 `test/<域>/` 或与被测文件同目录均可，用 `src/...` 导入路径；不接 DB，按上面的替身范式写；在文件头注释里写清覆盖的路径编号，与既有风格一致。
- **改构造函数签名**：会同时打破多个 spec 的 `new XxxService(...)`。改动时要么保持参数位置稳定，要么一次性更新所有调用点（`MessageService` 已有 4 参、`AuthService` 5 参以上的先例）。
- **新增原生模块或 Node 侧 SDK**：记得用 `jest.mock` 整模块替换，并放在所有 import 之前。
- **新增环境变量**：若模块在构造期读取，需要在 spec 内设置而非依赖 `test/jest.setup.ts`（那里只放全局必要项）。
- **不要指望 Jest 验链路**：JWT 守卫、WS 握手、迁移、销毁调度这些跨组件行为，证据来自 `loadtest/` 脚本与本地迁移演练，而不是单元测试。

相关阅读：[请求处理管线](../architecture/request-pipeline.md)、[迁移与 Schema 运维](../operations/migrations-and-schema.md)、[发消息与焚毁流程](../workflows/message-send-and-burn.md)、[私密会话端到端流程](../workflows/secret-chat-e2e.md)、[快速开始](../quickstart.md)。
