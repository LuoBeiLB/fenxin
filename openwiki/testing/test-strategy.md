---
type: testing-strategy
title: 测试策略 — 套件分布、替身边界与不可退让的断言
description: 本仓 34 个 spec 的分布与 Jest + ts-jest 配置、以替身 repository 与顺序 QueryBuilder 结果为核心的 DB-free 范式、必须由测试锁死的行为不变量（删除设备前回收私密会话、会话列表字段与查询次数、通话信令与 TURN 降级）、构造函数位置参数引发的连锁修改，以及必须 --runInBand 的验证命令与明确的未覆盖边界。
tags: [testing, jest, unit-tests, secret-chat, call-signaling, load-testing]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-25T15:27:17.537Z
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
  - id: openwiki-source-642fa756087803386d459712
    resource: repo://src/modules/account/account.service.ts
  - id: openwiki-source-0b8174028dbe5d5c051e8686
    resource: repo://src/modules/admin/admin-message.service.ts
  - id: openwiki-source-2158d263fb4ad3ca9a43283e
    resource: repo://src/modules/auth/auth.service.ts
  - id: openwiki-source-e4cde3030979011109e061e9
    resource: repo://src/modules/call/call.controller.ts
  - id: openwiki-source-4afaea5a4d511c8241974098
    resource: repo://src/modules/call/call.module.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-c34a6d1fbba74a443ee6112f
    resource: repo://src/modules/call/turn.service.ts
  - id: openwiki-source-a7de1fad895495e358b88462
    resource: repo://src/modules/conversation/conversation.service.ts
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
  - id: openwiki-source-6f406b7369f6be0a972a45ea
    resource: repo://test/modules/auth/session-policy.spec.ts
  - id: openwiki-source-62d1e4c91f9ac93591b6e58c
    resource: repo://test/modules/call/call.service.spec.ts
  - id: openwiki-source-78f73fe3efd74421674e534c
    resource: repo://test/modules/call/turn.service.spec.ts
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
  - id: openwiki-source-edf6bb1282a7491be8dce4cc
    resource: repo://test/modules/secret-chat/device-cleanup.spec.ts
  - id: openwiki-source-9650c0c37ad5cdcf1438bc12
    resource: repo://test/modules/secret-chat/e2e.service.spec.ts
  - id: openwiki-source-943ccaa36af05df4df72b28c
    resource: repo://test/modules/secret-chat/logout.spec.ts
  - id: openwiki-source-98d5ddb014a0fd4d678f6f2a
    resource: repo://tsconfig.json
generated: { by: "openwiki/0.9.0", at: "2026-12-25T15:27:17.537Z" }
---

# 测试策略

本仓库只有一层自动化测试：**Jest + ts-jest 的单元测试**，全部不连 MySQL / Redis，靠替身 repository 与替身 `DataSource` 撑起业务分支。当前 34 个 spec 文件——`test/` 下 30 个按域分目录（`auth/`、`common/`、`modules/*`），`src/` 下 4 个与被测文件同目录。端到端与性能验证不落在 Jest 里，而是放在 `loadtest/` 下的 k6 脚本由人工执行。理解这条分工，是判断"某个改动应该用什么证明它没坏"的前提。

## 分层与职责分工

| 层 | 归属 | 覆盖对象 | 运行方式 |
|---|---|---|---|
| 单元测试 | `test/**/*.spec.ts`、`src/**/*.spec.ts` | service / guard / filter / interceptor / gateway / 工具函数 | `jest`，进程内，无外部依赖 |
| 压测与链路脚本 | `loadtest/*.js` | 登录限流、鉴权缓存收益、E2E 密文发送、点开才焚全链路 | `k6 run`，对着跑起来的服务 |
| 契约文档校验 | `openapi.yaml`、`docs/websocket-events.md` | 接口 / WS 事件契约 | 人工同步，无自动校验 |

Jest 配置里预留了 `test/e2e/**.e2e-spec.ts` 的位置（`testPathIgnorePatterns` 排除了 `/e2e/`），但仓库当前**没有任何 e2e spec 文件**——所有 `*.e2e-spec.ts` 都是零。需要真链路验证时，现行做法是 k6 脚本而不是 supertest 套件（supertest 只在 devDependencies 里）。

## Jest 配置要点

`jest.config.js` 采用 ts-jest preset、`testEnvironment: 'node'`，关键行为如下：

- **`testMatch`** 同时匹配 `<rootDir>/src/**/*.spec.ts` 与 `<rootDir>/test/**/*.spec.ts`，所以 spec 可以与被测文件同目录（如 `src/modules/message/destroy.service.spec.ts`），也可以集中在 `test/` 下按域分目录（如 `test/modules/call/call.service.spec.ts`）。
- **`moduleNameMapper`** 把 `^src/(.*)$` 映射到 `<rootDir>/src/$1`，于是 spec 里统一写 `import { CallService } from 'src/modules/call/call.service'`。这与 `tsconfig.json` 的 `baseUrl: "./"` 配合，`tsc --noEmit` 与 Jest 用同一套解析规则。
- **`testPathIgnorePatterns`** 排除 `/node_modules/`、`/dist/`、`/e2e/`；`dist` 在编译产物里也会出现同名 `.js`，排除它避免跑旧代码。
- **`collectCoverageFrom`** 统计 `src/**/*.ts`，但排除 `*.module.ts`、`main.ts`、`*/index.ts`、`*.dto.ts`、`*.entity.ts`——这些基本只有声明、没有分支逻辑。
- **`setupFiles`** 指向 `test/jest.setup.ts`，在测试框架安装前就注入环境变量（不是 `setupFilesAfterEach`，因为要在导入被测模块之前生效）。
- `testTimeout: 10000`，`silent: false`。

```js
testMatch: ['<rootDir>/src/**/*.spec.ts', '<rootDir>/test/**/*.spec.ts'],
testPathIgnorePatterns: ['/node_modules/', '/dist/', '/e2e/'],
```

## 测试环境变量注入

`test/jest.setup.ts` 是一个很短的启动钩子，只有 8 个 `process.env` 赋值，作用是把单元测试需要的环境变量钉死，避免 dotenv 找不到 `.env` 时散落 warn、以及测试结果受开发机 `.env` 影响：

- `NODE_ENV=test`
- 三把密钥（`JWT_SECRET` / `JWT_REFRESH_SECRET` / `DESTROY_RECEIPT_SECRET`）都设为 ≥32 字符的固定假串——`TokenService` 的对称密钥校验对长度有要求，短串会直接抛错。
- `DB_HOST` / `DB_PORT` / `DB_DATABASE` 指向 `127.0.0.1` / `3306` / `burnmsg_test`：**这些值不会真的被连接**，只是为了让读取配置的模块不炸。
- `AUTH_CACHE_TTL_MS='0'`：默认关闭鉴权缓存，使守卫路径的用例具有确定性（缓存命中与否不再影响断言）。需要验证缓存行为的 spec 会在用例内自行改写该变量并新建 `AuthCacheService` 实例。

注意这个 setup 文件只做 `process.env` 赋值，不注册任何全局 mock 或清理钩子；依赖隔离必须由每个 spec 自己做。**通话相关的能力开关也刻意不在这里设**：`CALL_RING_TIMEOUT_SECONDS` / `CALL_MAX_HOURS` 由 `call.constants.ts` 在读时给出默认值（45s / 4h），而 `STUN_URLS` / `TURN_URLS` / `TURN_SECRET` / `TURN_TTL_SECONDS` 由 `turn.service.spec.ts` 自己在 `beforeEach` 里删、在 `afterEach` 里还原。

## DB-free 单元测试范式

这是本仓测试的主体模式，几乎所有 `test/modules/**` 与 `test/common/**` 的 spec 都遵循它。核心手法：

1. **替身 repository**：手写 `{ create, save, findOne, find, update, delete, createQueryBuilder }` 的对象，用 `jest.fn` 记录调用、用局部数组记录写入。`createQueryBuilder` 通常返回一个可链式的自引用对象，链上每个方法都是返回自身的 `jest.fn`，末尾方法（`getMany` / `getRawMany` / `getOne` / `execute`）返回预设结果。
2. **替身 DataSource**：`getRepository: (entity) => ...` 按实体类分派到对应替身，`transaction: async (cb) => cb({ getRepository })` 让事务回调直接跑（不模拟回滚）。
3. **直接 new 被测类**：不搭 `@nestjs/testing` 的 `Test.createTestingModule`，而是在 `new CallService(dataSource, events, messageService)` 里按构造函数位置塞替身。代价是构造函数参数顺序变化会让一批 spec 失效——见后文「位置参数构造带来的连锁修改」。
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

### 通话信令 spec 的写法（反向呼叫回归就钉在这里）

[`test/modules/call/call.service.spec.ts`](../../test/modules/call/call.service.spec.ts) 是这套范式在 V7.0 通话模块上的完整样本：21 条用例、四个 `describe` 分组（发起权限 7 条、私密会话选被叫设备 6 条、接听/拒接/挂断 5 条、超时清理与设备下线 3 条）。它有三个值得照抄的细节。

**其一，`createQueryBuilder` 用"顺序发牌"而不是固定返回。** `CallService` 在一次 `create()` 里会调两次 `Call` 的 QueryBuilder（先 `assertNotBusy` 的 `getOne`，`endByDevice` / `endByConversation` 则用 `getMany`），所以替身不能对每次调用返回同一个结果。spec 准备一个 `qbResults: QbResult[]` 数组和一个自增下标 `qbIdx`，每次调用取下一个：

```ts
const callRepo: any = {
  createQueryBuilder: jest.fn(() => {
    const res = (opts.qbResults ?? [])[qbIdx];
    qbIdx += 1;
    return qb(res ?? {});
  }),
};
```

`qb(result)` 本身只暴露 `where` / `andWhere` / `orderBy` / `addOrderBy` / `limit`（都返回自身）与终结方法 `getOne` / `getMany`，结果形态是 `{ one?: any; many?: any[] }`。这样"忙线检查命中一条老通话"和"批量查出两条进行中通话"可以用同一个 helper 表达，而不用为每种链式组合写一个专门的 fake。

**其二，设备查找的替身必须同时匹配 `id` 与 `user_id`。** `pickCalleeDevice` 私密会话分支查的是 `repo.findOne({ where: { id: boundId, user_id: calleeUserId } })`；如果替身只按 `id` 匹配，那么"绑定设备属于谁"这一层就永远为真，反向呼叫的 bug 会隐身。spec 因此显式实现双键匹配：

```ts
findOne: jest.fn(async ({ where }: any) =>
  (opts.devices ?? []).find(
    (d) => d.id === where.id && (where.user_id === undefined || d.user_id === where.user_id),
  ) ?? null,
),
```

**其三，`emitToDevices` 的记录被当作契约断言。** 替身把每次调用压进 `emitted` 数组，用例就既能断言事件名与收件设备（`{ event: 'call:incoming', targets: [DEV_B] }`），也能断言 payload 原样透传（`emitted[0].payload.payload` 等于客户端给的 `cipher-sdp`），从而在服务端层面证明"不解析、不解密"。

反向呼叫的回归用例是这一节的中心：修复前 `pickCalleeDevice` 只用 `callerUserId` 选设备，`device_b` 那方呼叫时会把自己当成被叫、随后按 `user_id` 查不到而误报 `CALL_PEER_OFFLINE`。现在两条用例分别从 `device_a` 和 `device_b` 发起，断言 `saved[0].callee_user_id` / `callee_device_id` 与 `call:incoming` 的 `targets` 都指向**另一台**绑定设备；另有三条用例覆盖 `to_device_id` 的显式指定、指定了非绑定设备时回落到"排除主叫的另一台"，以及"尚未绑定设备"与"设备当前不在线"两种 `CALL_PEER_OFFLINE` 文案必须是不同消息——错误文案在本仓也被当作契约。

### 状态机与通话摘要的断言

`CallService` 的状态迁移全部由 spec 钉住。图里每条迁移都对应一个用例，`rejected` / `missed` / `ended` 是不可回退的终态：

```mermaid
stateDiagram-v2
    [*] --> ringing: create 落库 + call:incoming
    ringing --> active: accept 落库 + call:accepted
    ringing --> rejected: reject decline 或 busy
    ringing --> missed: hangup 取消 或 振铃超时
    active --> ended: hangup 计入时长
    ringing --> missed: endByDevice 或 endByConversation
    active --> ended: endByDevice 或 endByConversation
    active --> ended: sweep 超时兜底
    rejected --> [*]
    missed --> [*]
    ended --> [*]
```

图：`CallService` 的状态机，标注的迁移全部可在 `test/modules/call/call.service.spec.ts` 中找到对应用例。

与状态同批断言的是**通话记录消息**：`writeRecord` 调 `messageService.sendMessage({ type: 'call', content })`，所以替身 `messageService` 把参数压进 `sent` 数组，用例断言 `'语音通话 · 已拒接'`、`'视频通话 · 未接听'`、以及挂断时的 `^语音通话 · 1:0\d$`。时长断言刻意留了余量：把 `accepted_at` 设成 65 秒前，再断言 `duration_seconds` `>= 64`、文案用正则而非等值，避免机器慢一点就红。`hangup` 的幂等性单独一条：对已 `ended` 的通话再次挂断返回原状态且 `sent` 长度为 0（不重复写记录）。

### ICE / TURN 配置的降级用例（`turn.service.spec.ts`）

[`test/modules/call/turn.service.spec.ts`](../../test/modules/call/turn.service.spec.ts)（6 条）示范了另一类 spec：被测类没有构造依赖、只读 `process.env`，因此它的隔离单位是**环境变量**而不是 repository。`beforeEach` 把 `STUN_URLS` / `TURN_URLS` / `TURN_SECRET` / `TURN_TTL_SECONDS` 备份后 `delete`，`afterEach` 再逐键还原（未定义就继续 `delete`），每个用例内重新 `new TurnService()` 以拿到新配置。

它锁死的语义比"能返回凭据"更多：

- **什么都不配** → `urls: []`、`turn_enabled=false`、`ttl: 0`、不抛错；并且 `expect(JSON.stringify(r)).not.toContain('google')` —— 用整串序列化断言"不内置任何第三方 STUN"这条设计约束，比逐字段断言更难被绕过。
- **只配 STUN** → 只下发 STUN、无凭据；`TURN_URLS` 里混进的 `stun:` 条目在未启用 TURN 时也会被一并下发。
- **配了 TURN** → `username` 形如 `<未来时间戳>:<userId>`，`credential` 由 `crypto.createHmac('sha1', secret).update(username).digest('base64')` 在用例内**重算一遍**再比较——即把与 coturn `use-auth-secret` 的一致性写成了可执行断言，而不是注释。
- **缺 secret** → 视为未启用（`turn_enabled=false`、`credential=null`、`enabled()===false`），不报 503；`enabled()` 只在 secret 与地址都齐时为 `true`。

## 时间与 TTL 的处理

到期类逻辑（鉴权缓存 TTL、焚毁倒计时窗口、通话时长）通过几招保持确定性：

- 缓存过期用例把 `AUTH_CACHE_TTL_MS` 设为 `1`，然后用 `setTimeout(..., 10)` 等 10ms 再断言 `get()` 返回 `null` 且 `size()===0`（条目被顺手清除）。
- 焚毁窗口用例在 `beforeAll` 里固定 `BURN_MEDIA_BUFFER_SECONDS=30`、`BURN_MEDIA_DEFAULT_WINDOW_SECONDS=300`，避免开发机 `.env` 干扰；断言时间点时用 `expectBurnAtAround` 给出 ±50ms 容差，而不是等值比较。
- 通话用例完全绕开 cron：不触发 `sweepTimeouts()`，而是直接构造一行通话再调 `expireRinging(call)` / `endByDevice(deviceId)` / `endByConversation(id, reason)`，把"时间到了会发生什么"与"定时器什么时候跑"拆开测。
- 需要"等内部未 await 的 promise 链跑完"的 WS 用例（如断连置离线），用一个 `flush = () => new Promise(r => setTimeout(r, 0))` 让出事件循环。

## 不可退让的断言：会话列表字段与设备删除回收

有两组用例的形式感最强：它们锁的不是"接口能返回什么"，而是几条一破就在线上留下僵尸数据或错误提示的硬约束。写新用例时照抄它们的替身构造方式，不要图省事简化。

### `conversation-list.spec.ts`：用调用序号区分两次查询

[`test/modules/secret-chat/conversation-list.spec.ts`](../../test/modules/secret-chat/conversation-list.spec.ts) 覆盖的是 `ConversationService.listMyConversations`（V7.2 重写）。这个方法在一次调用里会打两次 `Conversation` 的 QueryBuilder：第 1 次取会话列表行（私密会话的设备可见性过滤在 SQL 里），第 2 次取「我其他设备上仍在进行中的加密会话」用于算角标。所以这里的替身不能像多数 spec 那样固定返回一个结果，而是**按调用序号发牌**：

```ts
let call = 0;
const convRepo: any = {
  createQueryBuilder: jest.fn(() => {
    const rows = call === 0 ? opts.conversations : (opts.otherDeviceConvs ?? []);
    call += 1;
    return qb({ many: rows });
  }),
};
```

`qb()` 只暴露 `whereInIds` / `where` / `andWhere` / `select` / `addSelect` / `innerJoin` / `groupBy` / `orderBy` / `addOrderBy` / `take` / `skip`（都返回自身）与终结方法 `getMany` / `getRawMany` / `getOne`。未读聚合走 `MessageReceipt` 的另一个 repository（预设 `rawMany: []`），因此它不会打乱 `Conversation` 那两次查询的序号——新增一次会话查询时必须同步改这个计数分支，否则角标会静默复用会话行的结果。

同一文件锁定下来的返回字段：

| 字段 | 断言内容 | 为什么不能退让 |
|---|---|---|
| `e2e_expires_at` | pending 会话必须是 `pendingExpiresAt(created_at)`，即 `created_at + PENDING_TTL_DAYS(7) 天` 的 `Date`；active 会话必须为 `null` | 前端要显示"剩余 N 天"与角标（B2 回归），返回 `null` 这一条就白写了 |
| `is_bound_device` | `e2e_device_a` 或 `e2e_device_b` 命中当前 `deviceId` 时为 `true`，否则 `false` | V6.2 的设备级可见性，客户端据此决定能否继续加密收发 |
| `peer_device_id` | 指向**另一台**绑定设备：本设备是 a 端时给 b 端，反之给 a 端；非加密会话为 `null` | 客户端提示"对端在另一台设备上"的数据来源 |
| `e2e_other_device` | 对端在我其他设备上有进行中会话时给出 `{ conversation_id, device_id, device_name, device_type, online, last_seen_at }`，没有则 `null`，群会话恒为 `null` | V7.2 角标；active 会话对本设备不可见，所以角标只能挂在"对端用户"维度上 |
| 查询次数 | 两个私聊会话也只让 `memberRepo.find` 被调 2 次（成员关系 + 本页对端成员）、`userRepo.find` 被调 1 次，且 `userRepo.findOne` **从未**被调用 | 钉住"私聊对端改为批量查询、不再每个会话查两次"这条 V7.2 优化 |

一条重要注释：`is_bound_device=false` 那条用例里写明"真实过滤在 SQL 里，这里只校验返回字段的计算"。别把它当作"非绑定设备看不到这条会话"的证据——可见性过滤属于 SQL 层，Jest 用替身 QueryBuilder 拿不到这层证据。

### `device-cleanup.spec.ts`：删除设备前先回收它绑定的私密会话

`E2eService.closeSecretChatsBoundTo(deviceId, trigger)` 把 `e2e_mode = 1 且 e2e_state IN (1, 2)` 且绑定到该设备的会话逐个关闭并通知对端。它必须和"删设备"成对出现：设备记录一删，会话在客户端就永远不可见，但会话行还在，同一对用户再发起新会话就会撞 `E2E_PAIR_EXISTS`——变成谁也看不见、又阻断新会话的僵尸记录。

[`test/modules/secret-chat/device-cleanup.spec.ts`](../../test/modules/secret-chat/device-cleanup.spec.ts)（4 例）把这条回收钉在三条管理路径上：

| 用例 | 被测服务（构造位置） | 断言 |
|---|---|---|
| 管理员强制下线 | `AdminMessageService.forceOfflineDevice`（`dataSource, events, audit, e2eService`） | `closeSecretChatsBoundTo('dev-1', 'device_removed')` + `deviceRepo.delete({ id: 'dev-1' })`，并用 `mock.invocationCallOrder` 断言**回收先于删除** |
| 停用账号 | `AccountService.toggleAccountStatus(..., 'disabled')`（`dataSource, audit, authCache, groupService, e2eService`） | 按该用户全部设备逐一回收（`dev-1` / `dev-2` 各一次，`toHaveBeenCalledTimes(2)`），再 `delete({ user_id })` |
| 启用账号 | `AccountService.toggleAccountStatus(..., 'active')` | 回收与删设备**都不**发生（防止有人把回收写进无条件分支） |
| 注销账号 | `AccountService.softDeleteAccount` | 回收 + 同样的 `invocationCallOrder` 顺序断言 |

`test/modules/auth/session-policy.spec.ts` 把同一约束延伸到登录侧：`SESSION_POLICY=single` 踢其他设备时，每台被踢设备都要 `closeSecretChatsBoundTo(id, 'device_removed')`；`MAX_DEVICES_PER_USER` 淘汰最久未活跃设备时同样回收被淘汰的那台（且只回收那一台）。这两条也正是"给 `AuthService` 造替身时 `e2eService` 必须有 `closeSecretChatsBoundTo` 桩"的原因——桩缺失会让这几条用例以"方法不存在"的形式红掉。

两处边界值得知道，否则容易把断言当成全局不变量：

- **退出登录用的是另一个 reason、另一条路径**：`AuthService.logout` 先以 `reason='logout'` 回收，再调 `removeDevice` 删设备。`logout.spec.ts` 断言 reason 是 `logout`、返回值 `closed_secret_chats` 等于关闭数、以及关会话抛错时仍删设备并写审计（`closed_secret_chats` 退化为 `0`）。
- **"回收先于删除"只在 admin / 注销用例里被断言**：`AuthService.removeDevice` 是先 `delete({ id, user_id })` 删设备行，再用 `try/catch` 包着 `closeSecretChatsBoundTo` 与 `deleteDeviceKeyByDeviceId`（清理失败只 `console.warn`，不阻塞下线）。所以顺序断言目前只覆盖 `forceOfflineDevice` 与 `softDeleteAccount` 两条路径。

## 整模块 mock 的两个特例

原生模块与外部 SDK 不能用 `jest.spyOn`，必须整模块替换，且 **`jest.mock` 调用必须在所有 import 之前**（TS 5 下 `import * as argon2` 得到的是 non-configurable getter，`spyOn` 会报 `Cannot redefine property`）：

- `jest.mock('argon2')` —— 用于密码校验、会话策略、缓存失效链路。`test/common/auth-cache-invalidation.spec.ts`、`test/modules/auth/auth.service.spec.ts`、`test/modules/auth/session-policy.spec.ts` 三个文件顶部都重复了同一段说明注释，改一处别忘了另两处。
- `jest.mock('ali-oss', () => jest.fn().mockImplementation(...))` —— `OssService` 的全部用例，避免真实网络与费用。
- `jest.mock('fs')` + `jest.mock('sharp', ...)` —— 上传控制器的缩略图与降级路径；sharp 的 mock 工厂里对 `mockSharpToFile` 必须惰性引用，否则会被提升到变量初始化之前而抛 `ReferenceError`。

需要按用例切换环境变量的 spec（OSS、上传、TURN、会话策略）会备份并恢复相关 `process.env` 键，避免跨文件污染。

## 用例选择的取向

从现有 spec 的覆盖点可以看出，测试优先保护的是**安全与销毁承诺**，而非 CRUD 表面：

- 双 token 的密钥交叉校验：用 access secret 校验 refresh token 必须抛错，反之亦然；伪造 token 必须抛错。
- 加密字段的**全填或全不填**强校验：只填 1 个或 2 个加密字段一律 `BadRequestException`，全填时 `content` 被强制占位为 `[加密消息]`。
- 马赛克语义：未 reveal 前列表不下发内容、`is_blurred=true` 但 `mentions` 仍保留（"有人@我"提醒不受马赛克影响）。
- 两阶段销毁：`BurnScheduler` 只做标记（`is_destroyed=1` + `destroyed_at` + `destroy_reason`）绝不 `DELETE`；`DestroyService.purge` 是唯一的物理删除入口，且只接受已标记的消息，重复调用直接返回 `false`。
- 私密会话生命周期：发起 / 接受 / 拒绝 / 关闭的状态机与"关闭即物理删除"；退出登录时兜底关闭该设备绑定的加密会话（关会话抛错也不能阻塞退出）；以及删除设备的每条管理路径（管理员强制下线、停用账号、注销账号）都要先回收该设备绑定的加密会话（启用账号则两者都不做）——详见上文「不可退让的断言：会话列表字段与设备删除回收」一节。
- 通话信令的准入：非成员 403、群聊 400、私密会话未建立 409、非绑定设备 `CALL_NOT_BOUND_DEVICE`、对方离线 `CALL_PEER_OFFLINE`、双方或同会话已有进行中通话 `CALL_BUSY`；只有被叫**那一台**设备能 `accept` / `reject`。
- 离线推送红线：焚毁消息与加密消息的推送正文**不含任何内容**；在线用户不推、发送者本人不推；推送失败不影响主流程。
- 守卫与拦截器的边角：无 `@Roles` / `@Roles([])` 放行、`user` 缺失时抛 `ForbiddenException`；`TransformInterceptor` 对 `undefined` 输出 `data: null` 而不吞字段。

也有若干**回归型**用例，直接对应历史上出过的问题：FULLTEXT 索引缺失（MySQL 1191）时消息搜索降级 `LIKE` 而不是 500；pending 私密会话必须返回 `e2e_expires_at`；WS 断连时 `socket_count` 归 0 立即置离线（用 `GREATEST` 防负数，并以 `socket_count = 0 AND is_online = 1` 双守卫避免多标签页误判）；私密会话反向呼叫必须由"另一台绑定设备"接听；会话列表用 `createQueryBuilder` 的调用序号区分两次查询并锁死 `e2e_expires_at` / `is_bound_device` / `peer_device_id` / `e2e_other_device` 与批量查询次数；删除设备的三条管理路径必须先回收私密会话再删设备。这类用例的注释通常会写明"为什么需要这条"——它们和替身构造一起构成这个仓库的"改动前先读"清单。

## 位置参数构造带来的连锁修改

因为被测类都是 `new XxxService(...)` 手工注入，**构造函数位置就是 spec 的公共契约**。V7.0 引入通话后，`AuthService` 的构造签名涨到 8 个参数：

```ts
new AuthService(
  dataSource, audit, tokenService, authCache, events,   // 原有 5 个
  keysService,                                          // V6.2 设备级密钥
  e2eService,                                           // V6.2 私密会话
  callService,                                          // V7.0 下线设备时结束通话
)
```

代价是 `test/common/auth-cache-invalidation.spec.ts`、`test/modules/auth/auth.service.spec.ts`、`test/modules/auth/burn-preference.spec.ts`、`test/modules/auth/session-policy.spec.ts`、`test/modules/secret-chat/logout.spec.ts` 五个 spec 都要补最后两位，且补的必须是**无副作用**的空实现：`{ deleteDeviceKeyByDeviceId: jest.fn() }`、`{ closeSecretChatsBoundTo: jest.fn(), listMine: jest.fn(async () => []) }`、`{ endByDevice: jest.fn(async () => 0) }`。同理 `E2eService` 的第 4 参是 `{ endByConversation: jest.fn(async () => 0) }`（会话关闭时先结束其上的通话），`CallService` 三参依次是 `dataSource` / `events` / `messageService`。

代价不止"编译不过"：如果空实现返回值类型不对（例如 `endByDevice` 忘记返回 `0` 而是 `undefined`），`logout` 的返回值断言会以"看起来像业务 bug"的方式失败。改构造函数时要么保持既有参数位置不变，要么一次性更新所有 `new ...` 调用点；`test/modules/secret-chat/logout.spec.ts` 的头部注释直接把"关会话抛错不阻塞退出"写成用例，正是为了让这个兜底逻辑在签名漂移后仍然被验证。

同一类先例还有两个更早的签名，改的时候一样会连锁：

- `AccountService(dataSource, audit, authCache, groupService, e2eService)` 5 参——`test/common/auth-cache-invalidation.spec.ts`（`toggleAccountStatus` / `resetPassword`）与 `test/modules/secret-chat/device-cleanup.spec.ts`（停用 / 启用 / 注销）各按位置注入一次。
- `AdminMessageService(dataSource, events, audit, e2eService)` 4 参——`device-cleanup.spec.ts` 的管理员强制下线用例按位置注入。

`test/modules/auth/session-policy.spec.ts` 是这类改动里最省心的写法：所有 `new AuthService(...)` 收敛在一个 `buildService` 帮助函数里，改签名只改一处，用例只取返回的 `{ service, deviceRepo, events, authCache, audit, e2eService }`。

## 运行与门禁

`package.json` 里与测试相关的脚本：`test`（`jest`）、`test:watch`、`test:cov`（`jest --coverage`）、`test:ci`（`jest --ci --coverage --maxWorkers=2`）。

但 `AGENTS.md` 规定开发机上的验证命令是**绕开 npm script、直接跑本地二进制并要求串行**：

```bash
# 测试必须串行（Windows 上并发会 spawn EPERM）
node node_modules/jest/bin/jest.js --ci --runInBand --coverage=false

# 类型检查
node node_modules/typescript/bin/tsc --noEmit
```

三点值得记住：

- **`--runInBand` 是硬要求**，直接在 Windows 上并发 spawn worker 会 EPERM。`npm run test:ci` 用的是 `--maxWorkers=2`，语义上并不等价于串行；想在 CI 里复现本地结果，仍然要显式加 `--runInBand`。
- **类型检查是独立的门禁**：`npm run lint` 实际就是 `tsc --noEmit`，仓库没有 ESLint。`jest.config.js` 的注释声称 `isolatedModules` 已挪到 `tsconfig.json`，但当前 `tsconfig.json` 里并没有这个开关——所以别拿注释当配置事实：ts-jest 只处理被 spec 引入的文件图，全仓类型正确性只能靠单独跑 `tsc --noEmit` 才算验证完整。
- 单跑一组测试时把路径追加在命令之后即可，例如 `... --runInBand --coverage=false test/modules/call`。

改动类型与最低验证要求的对应关系（来自 `AGENTS.md` §5）：

| 改动类型 | 要求 |
|---|---|
| 新增 / 修改 service 方法 | 补单元测试（`test/modules/**`） |
| 改 schema | 跑全量测试 + 本地迁移验证（`migration:run` → `show` → `revert` → `run`） |
| 改接口契约 | 同步更新 `openapi.yaml` |
| 改 WS 事件 | 同步更新 `docs/websocket-events.md` |

## CI 侧只有一个 workflow，且它不跑测试

仓库唯一的 GitHub Actions workflow 是 `.github/workflows/openwiki-update.yml`，名字就叫 `OpenWiki Update`：它由 `workflow_dispatch` 与每日 `cron: "0 8 * * *"` 触发，`permissions` 只要 `contents: write` 与 `pull-requests: write`，全程没有任何 `npm test` / `tsc` 步骤。当前文件内容依次是：

1. `actions/checkout`（`fetch-depth: 0`，因为 `openwiki code --update` 需要完整历史才能 diff 到上次记录的 commit）。
2. `actions/setup-node`，Node `22`。
3. `npm install --global openwiki@0.9.0 mermaid@11.16.0 jsdom@29.1.1` —— mermaid 与 jsdom 是可选的图校验依赖。
4. `openwiki code --update --print`，带 `continue-on-error: true`；provider 为 `openai-compatible`，`OPENWIKI_PROVIDER=openai-compatible`、`OPENWIKI_MODEL_ID="deepseek-flash"`，密钥与 base URL 来自 `secrets` / `vars`（另有 `OPENWIKI_LANGSMITH_API_KEY` 与 LangSmith 追踪开关）。
5. `rm -f -- openwiki/.run.json` 清掉运行态文件。
6. 计算暂存路径：`openwiki,AGENTS.md,.github/workflows/openwiki-update.yml`，存在 `CLAUDE.md` 时追加——注意它把**自己这个 workflow 文件**也列进去了。
7. 用 `peter-evans/create-pull-request` 开/更新 `openwiki/update` 分支的 PR，PR 正文写明 OpenWiki 结果；当结果为 `failure` 时，这个 PR 只保留失败前已完成的页面，合并它就是下次的基线。
8. 最后单独一步 `if: steps.openwiki.outcome == 'failure'` 时 `exit 1`，把失败传播出去。

**结论不变**：测试与 `tsc` 目前是提交者本地执行的约定，PR / commit 模板要求写"验证：测试数量 / 手工验证步骤 / 迁移是否跑通"（`AGENTS.md` §7）。这个 workflow 失败时也不会因为测试红而红——它只因为文档生成失败而红。描述这份文件时请以源码为准：它连文档生成用的模型和 OpenWiki 版本都写在 env 里，会随文档更新一起变动。

## 压测脚本（`loadtest/`）

k6 脚本不属于 Jest 体系，它们需要服务真实跑在 `9091` 并连真库，因此**禁止在生产环境执行**（会刷 `device` 表与 heartbeat 写入）。脚本清单与各自要证明的东西：

| 脚本 | 压的路径 | 关键阈值 / 观察点 |
|---|---|---|
| `login-burst.js` | `POST /api/v1/auth/login` | 5 VU×30s 错开 5/min 限流；`http_req_duration` p(95) < 800ms（含 argon2 verify） |
| `api-mix.js` | 鉴权缓存命中后的业务读 | setup 单次 login 共享 token；p(95) < 200ms；把 `AUTH_CACHE_TTL_MS=0` 后应退到 300–500ms |
| `e2e-send.js` | E2E 密文发送 | p(95) < 400ms；响应 `data.is_encrypted` 必须为 `true` |
| `burn-encrypted.js` | 加密 + 点开才焚全链路 | `checks` pass rate 100%：未点开必须马赛克 → 双方 reveal 拿全内容 → 倒计时 + 调度器扫描后整行消失 |

`burn-encrypted.js` 是唯一真正验证"销毁完整性"的自动化手段：每个 VU 完整跑约 80s（5s 倒计时 + 60s scheduler tick + 5s 余量）。它明确**不做真 X25519 加解密**（k6 没有 Web Crypto API），只压服务端"接收密文 + 落库 + 强校验"通道，密码学正确性依赖客户端实现。同理，`login-burst.js` 每次用不同 `device_name` 造设备，长期跑需要手工清理测试账号的 `device` 行。

## 明确的未覆盖边界

这些行为**没有** Jest 证据，改动它们时不要指望跑测试能给你信号：

- **控制器装配**：`CallController` 的 `@Throttle` 限流档位（创建 10/min、接听/拒接/挂断 30/min、ICE 200/min、`turn-credentials` 6/min、查询 120/min）、`@CurrentUser()` 从 JWT 取 `deviceId`（不接受 body 传参）、以及 `GET turn-credentials` 必须声明在 `GET :id` 之前这条路由顺序约束——全都没有 spec。
- **模块装配与依赖方向**：`CallModule` 只 `import` `MessageModule`（用于落通话记录），`EventsGateway` 靠 `@Global` 的 `EventsModule` 注入；`CallService` 又被 `AuthService`（下线设备）与 `E2eService`（关闭私密会话）依赖。这些 DI 关系只有启动服务才知道对不对。
- **`CallService` 的其余方法**：`ice()` 的转发（含"通话已结束"拒绝分支）、`get()` / `toView()` 的 `duration_seconds` 三态计算、`CALL_SESSION_CLOSED`（`dissolved_at` 已解散会话）、`sweepTimeouts()` 本身的时间窗查询与 `sweeping` 重入守卫，都没有用例。
- **通话摘要的失败降级**：`writeRecord` 吞掉 `sendMessage` 异常（"会话可能已被并发删除，不能影响信令主流程"）这条分支未覆盖。
- **真实 WebRTC / TURN 握手**：coturn 的 `use-auth-secret` 是否真的接受签发的 `username`/`credential`、媒体是否真的经 TURN 中继、SDP/ICE 的端到端加解密——只能靠客户端实现与手工联调，参见 [TURN / STUN 与 coturn](../integrations/turn-stun-coturn.md)。
- **cron 时序与多实例**：所有 `@Cron` 用例都是手工调用被调方法，`sweeping` 的进程内重入保护在多实例下不成立（注释里已写明需 Redis 锁）。
- **跨组件链路**：JWT 守卫、WS 握手、迁移、销毁调度的真实协同，证据来自 `loadtest/` 脚本与本地迁移演练，而不是单元测试。

## 扩展点与注意事项

- **加新 spec**：放到 `test/<域>/` 或与被测文件同目录均可，用 `src/...` 导入路径；不接 DB，按上面的替身范式写；在文件头注释里写清覆盖的路径编号，与既有风格一致。
- **改构造函数签名**：会同时打破多个 spec 的 `new XxxService(...)`。当前先例是 `AuthService` 8 参、`AccountService` 5 参、`AdminMessageService` 4 参、`E2eService` 4 参、`CallService` 3 参；改动时要么保持参数位置稳定，要么一次性更新所有调用点并给空实现选无副作用的返回值（如 `endByDevice` / `closeSecretChatsBoundTo` 返回 `0`、`listMine` 返回 `[]`）。
- **新增原生模块或 Node 侧 SDK**：记得用 `jest.mock` 整模块替换，并放在所有 import 之前。
- **新增环境变量**：若模块在构造期读取，需要在 spec 内设置而非依赖 `test/jest.setup.ts`（那里只放全局必要项）；只读型服务（如 `TurnService`）用 `beforeEach` 删键 / `afterEach` 还原的写法最省事。
- **写并发/顺序敏感的替身**：一次业务调用里出现多次 `createQueryBuilder` 时用顺序数组（`call.service.spec.ts` 的 `qbResults` + `qbIdx`）或调用序号（`conversation-list.spec.ts` 的 `call` 计数器）而不是固定返回值，否则新加的查询会静默复用旧结果。
- **不要指望 Jest 验链路**：JWT 守卫、WS 握手、迁移、销毁调度、coturn 握手这些跨组件行为，证据来自 `loadtest/` 脚本与本地迁移演练。

相关阅读：[文档与源码的核对顺序](knowledge-map.md)、[TURN / STUN 与 coturn](../integrations/turn-stun-coturn.md)、[实时事件与 WebSocket 契约](../architecture/realtime-events.md)、[请求处理管线](../architecture/request-pipeline.md)、[迁移与 Schema 运维](../operations/migrations-and-schema.md)、[发消息与焚毁流程](../workflows/message-send-and-burn.md)、[私密会话端到端流程](../workflows/secret-chat-e2e.md)、[快速开始](../quickstart.md)。
