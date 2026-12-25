---
type: reference
title: 知识分层与可靠度 — 源码 / 测试 / 契约 / 设计文档的优先级
description: 当文档、测试与代码说法不一致时该信谁：本仓库的证据优先级（源码 > 测试 > AGENTS.md 规则 > openapi.yaml > docs/ 设计记录 > OpenWiki），以及已逐条核实的过期声明，覆盖通话文档组、ER_DIAGRAM.md 的实体/迁移核对与 openapi.yaml 的真实规模。
tags: [documentation, evidence, precedence, docs-drift, agents-md, openapi, er-diagram, call-encryption, testing]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-25T15:27:17.537Z
sources:
  - id: openwiki-source-5f5b95b3d6a215fa02ceb945
    resource: repo://.env.example
  - id: openwiki-source-8037e2358a2c4f9b2c722a11
    resource: repo://AGENTS.md
  - id: openwiki-source-bb1ebe868e35e9e500714501
    resource: repo://Dockerfile
  - id: openwiki-source-dc8d4416501c31ef7964cb11
    resource: repo://docs/%E6%8A%80%E6%9C%AF%E6%96%B9%E6%A1%88.md
  - id: openwiki-source-c78bec12761b43b50a7732b9
    resource: repo://docs/%E6%B5%8B%E8%AF%95%E6%96%87%E6%A1%A3.md
  - id: openwiki-source-8f1c2da7dcdc7f74a2812542
    resource: repo://docs/%E8%AF%A6%E7%BB%86%E8%AE%BE%E8%AE%A1.md
  - id: openwiki-source-0c8295d31618921406dd0ca7
    resource: repo://docs/%E9%AA%8C%E6%94%B6%E6%8A%A5%E5%91%8A.md
  - id: openwiki-source-ae740af8b1073587224106b4
    resource: repo://docs/BURN_SETTING_FLOW.md
  - id: openwiki-source-c5ab4ef30d14635e50d7f0da
    resource: repo://docs/BURN_V2_DESIGN.md
  - id: openwiki-source-cc0b101db5f3a323263f5adc
    resource: repo://docs/CALL_ENCRYPTION.md
  - id: openwiki-source-2be64ca4e7242cae35f193ce
    resource: repo://docs/CALL_FRONTEND_REFERENCE.md
  - id: openwiki-source-1d96c2b50ef6bb0f059ed314
    resource: repo://docs/COTURN_SETUP.md
  - id: openwiki-source-5e6657f2207a9df84b0f3e86
    resource: repo://docs/E2E_ENCRYPTION.md
  - id: openwiki-source-da98711f041c9085ed5ed1c7
    resource: repo://docs/E2E_SECRET_CHAT.md
  - id: openwiki-source-f097fd380ba6c2581517a6a9
    resource: repo://docs/ENGINEERING_ADMIN.md
  - id: openwiki-source-6f942868211df3b39be930b3
    resource: repo://docs/ENGINEERING_BACKEND.md
  - id: openwiki-source-0e62968a71dfd8191fb8b9f0
    resource: repo://docs/ENGINEERING_FRONTEND.md
  - id: openwiki-source-fc283225a65b356b2a30a8bd
    resource: repo://docs/ER_DIAGRAM.md
  - id: openwiki-source-a39dfe66e805481e16f75169
    resource: repo://docs/migration-20260827.sql
  - id: openwiki-source-33aa0746cce4ff69ee8b6b8b
    resource: repo://docs/PUSH_JPUSH.md
  - id: openwiki-source-50e7d5b0c919fbaedb622245
    resource: repo://docs/TEST_REHEARSAL.md
  - id: openwiki-source-61e4a7ebebd58424d9453a8a
    resource: repo://docs/websocket-events.md
  - id: openwiki-source-827e7e3d0b1e5569b0a4c3da
    resource: repo://jest.config.js
  - id: openwiki-source-2af3421ebc474ea55fea8a3b
    resource: repo://openapi.yaml
  - id: openwiki-source-23775c3de52f3ab95a13cb8b
    resource: repo://README.md
  - id: openwiki-source-8337eb990207567f23dbcad5
    resource: repo://scripts/test-rehearsal.sh
  - id: openwiki-source-7f196e4e16292374d45df143
    resource: repo://src/common/ua/ua-parser.ts
  - id: openwiki-source-d596c5ad4748aa6dce1d1cc5
    resource: repo://src/database/migrations/1768200002000-DropUserKeys.ts
  - id: openwiki-source-0b835da2a1363844e36bb071
    resource: repo://src/database/migrations/1768300000000-AddCalls.ts
  - id: openwiki-source-9754f7785330fb96bf413760
    resource: repo://src/entities/app-user.entity.ts
  - id: openwiki-source-290ed920686aef447d5abcbe
    resource: repo://src/entities/conversation-member.entity.ts
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
  - id: openwiki-source-62cfa5c0afb9ce29090f99b5
    resource: repo://src/modules/admin/admin-settings.controller.ts
  - id: openwiki-source-e00680ea691cefc47e6be250
    resource: repo://src/modules/call/call.constants.ts
  - id: openwiki-source-e4cde3030979011109e061e9
    resource: repo://src/modules/call/call.controller.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-c34a6d1fbba74a443ee6112f
    resource: repo://src/modules/call/turn.service.ts
  - id: openwiki-source-bfd70ba958cc4ad8a6a63901
    resource: repo://src/modules/events/events.gateway.ts
  - id: openwiki-source-eceed436240c2c225f21f376
    resource: repo://src/modules/events/events.types.ts
  - id: openwiki-source-bb4012f260543f261bd37552
    resource: repo://src/modules/group/group.service.ts
  - id: openwiki-source-32cb9e035201ed7213720657
    resource: repo://src/modules/keys/keys.controller.ts
  - id: openwiki-source-85fc669a34afd02abda3c40c
    resource: repo://src/modules/message/burn.scheduler.spec.ts
  - id: openwiki-source-84b4e934c1875b5c6425f125
    resource: repo://src/modules/message/message.controller.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-62d1e4c91f9ac93591b6e58c
    resource: repo://test/modules/call/call.service.spec.ts
  - id: openwiki-source-78f73fe3efd74421674e534c
    resource: repo://test/modules/call/turn.service.spec.ts
  - id: openwiki-source-86c6b7e419c19ffc55c012dd
    resource: repo://test/modules/message/encrypted-send.spec.ts
  - id: openwiki-source-f55ff3f828dfcc2dffff7c57
    resource: repo://test/modules/push/push.service.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-25T15:27:17.537Z" }
---

# 知识分层与可靠度 — 源码 / 测试 / 契约 / 设计文档的优先级

这个仓库的文档量很大：`docs/` 有 27 份 `.md` 加 9 份历史 `migration-*.sql`，`openapi.yaml` 是 339,746 字节 / 7,482 行、108 个操作（95 条路径、22 个 tag 分组）的手工维护契约，`AGENTS.md` 251 行，`README.md` 一份 183 行的功能清单，外加一层 OpenWiki。这些材料**不是同一时刻、同一可靠度写成的**：有的描述上线后的实现，有的描述上线前的设计意图，有的描述前端应该怎么改，最近还新写了一批中文正式文档（`需求分析` / `技术方案` / `详细设计` / `测试文档` / `验收报告` + `ER_DIAGRAM.md`）。本页给出一份固定的优先级，并在后半段列出已核实过的「文档与源码不一致」的具体例子 —— 它们是这套优先级得以成立的证据，也是新人最容易踩的坑。

## 一、优先级顺序

遇到两份材料冲突时，按下列顺序裁决，**下层的说法一律让位**：

| 序 | 材料 | 它是什么 | 何时可以让位 |
| --- | --- | --- | --- |
| 1 | `src/**` 源码 | 运行时行为的唯一事实 | 从不 |
| 2 | `test/**`（含 `src/**/*.spec.ts`） | 团队**期望**的行为，并被 CI 强制（`--runInBand`） | 只有当测试本身过期（此时是 bug，要修测试） |
| 3 | `AGENTS.md` | 团队规则（迁移铁律、兼容性策略、测试要求、文档同步义务） | 从不 —— 它是"应该怎么做"的规范，不是现状描述 |
| 4 | `openapi.yaml` | 手工维护的 REST 契约（`info.version: 3.0.0`，格式版本 `openapi: 3.0.3`）；`SWAGGER_ENABLED=true` 时 `main.ts` 优先加载它，文件缺失才回退装饰器自动生成（回退分支写的是 `setVersion('2.0.0')`） | 需要按源码核对（历史上有漏同步，见 §三的接口计数） |
| 5 | `docs/*.md` 设计文档 | 设计意图 + 当时的实施清单 | 随时：文档写完代码还会动 |
| 6 | OpenWiki `openwiki/**` | 派生的导航层（含本页） | 随时，且刷新滞后于源码 |

三条推论值得背下来：

- **源码 > 测试**：测试失败时先怀疑测试。例如 `test/modules/message/encrypted-send.spec.ts` 文件头明写「不接 DB：jest.fn 替身 repository + dataSource.transaction 走回调」，它证明的是 `sendMessage` 的加密字段强校验与透传逻辑，而不是数据库里真的写进了什么。
- **`AGENTS.md` 不是现状快照**：它规定"任何表结构变更都必须写成迁移文件"，而 `docs/` 里仍躺着 9 份手工执行的历史 SQL，`README.md` 也在教 `mysql < docs/migration-*.sql`。规则说不行，历史遗留物还在 —— 二者并不矛盾，规则是给**新改动**用的。
- **团队明确宣布不做兼容**，所以文档里"待兼容 / 双写 / 旧客户端分支"的说法默认已经过期。`AGENTS.md` §2 写死：前端与后端同版本发版，允许直接改接口结构、直接删接口、直接删表字段，唯一红线是登录 → 设备注册 → 会话列表 → 发消息 → 收消息 → 已读 → 拉历史 → 退出登录这条链路。

```mermaid
flowchart TD
    Q["文档与代码冲突"] --> S{"src/ 里是怎么实现的"}
    S -->|"有明确实现"| ANSWER["以源码为准，文档记为过期"]
    S -->|"与 test/ 冲突"| T["修测试，或修代码 —— 不是改文档"]
    S -->|"行为被 AGENTS.md 规定"| A["以 AGENTS.md 为准，源码视为违规"]
    S -->|"承诺但找不到实现"| C["标记为「未实现 / 客户端侧」，不要当能力"]
```

## 二、`docs/` 的类目：先看它属于哪一类文档

不要逐个文件去背，按**文档类型**判断它的可靠度即可：

| 类目 | 代表 | 可靠度 |
| --- | --- | --- |
| 协议 / 契约说明 | `docs/E2E_ENCRYPTION.md`、`docs/websocket-events.md`、`docs/DEVICE_UA.md` | 高，但仍需与 `src/modules/events/events.types.ts`、守卫与解析器对照 |
| 实施记录（带日期与状态） | `docs/ENGINEERING_BACKEND.md`、`docs/ENGINEERING_ADMIN.md` | 高 —— 它们写的是"已完成 + 与设计的差异" |
| 设计稿 + 实现状态表 | `docs/BURN_V2_DESIGN.md`、`docs/CALL_ENCRYPTION.md` | 正文（接口表、状态机、密钥派生）通常与源码一致；**附录（实现状态表、环境变量默认值、示例文案）最容易漂移**，见 §3.1 |
| 前端 / 客户端对接指南 | `docs/ENGINEERING_FRONTEND.md`、`docs/TOFU_FRONTEND.md`、`docs/CALL_FRONTEND_REFERENCE.md`、`docs/PUSH_JPUSH.md` | 中：描述的是**另一侧**要做的事，服务端可能只提供了一半（甚至提供的是另一个字段名）；里面的"单测 N 例"尤其旧，见 §三 |
| 运维流程 | `docs/MIGRATION_RUNBOOK.md`、`docs/DEPLOY_HANDOFF.md`、`docs/COTURN_SETUP.md`、`docs/TEST_REHEARSAL.md` | 中：流程可用，但里面的数字（迁移条数、表数、端口段）随版本漂移；配套脚本里的期望值同样会漂，见 §三 |
| 历史 SQL 归档 | `docs/migration-*.sql` | 仅作应急参考；执行入口是迁移文件 |
| 正式基线文档（V1.0 / 适用系统版本 V7.0） | `docs/需求分析.md`、`docs/技术方案.md`、`docs/详细设计.md`、`docs/测试文档.md`、`docs/验收报告.md`、`docs/ER_DIAGRAM.md` | 高但**只对清点类事实**：18 张表 / 16 张有实体 / 16 个迁移 / 34 个测试套件逐条核对得上；「执行结果」（336 / 336 通过、约 54 秒）是某次跑测的瞬时快照，且这六份**不在 `AGENTS.md` §6 的同步义务清单里**，没有强制刷新机制 |

> `AGENTS.md` §6 的「文档」表只列出旧的一批（`openapi.yaml`、`docs/websocket-events.md`、`docs/*_DESIGN.md`、`MIGRATION_RUNBOOK`、`DEVICE_UA`、`E2E_LIFECYCLE`、`CALL_ENCRYPTION`、`CALL_FRONTEND_REFERENCE`、`COTURN_SETUP`、`DEPLOY_HANDOFF`）。新写的六份正式文档一条义务都没有 —— 它们已经出现了表数/枚举级别的漂移（见 §三）。

判断一份 `docs/` 文档是否"当年写完就没动过"的最快信号，是它引用的接口、字段、文件名在今天还存不存在（`docs/CALL_ENCRYPTION.md` 头部的关联链接 `SECURITY_AUDIT_E2E_BURN.md` 全仓库都不存在 —— 这就是一次"引用即失效"的检测）。另一条更系统的手段是 `AGENTS.md` §6（「文档」表）列出的更新义务：接口变更改 `openapi.yaml`、WS 事件变更改 `docs/websocket-events.md`，通话文档组（`CALL_ENCRYPTION` / `CALL_FRONTEND_REFERENCE` / `COTURN_SETUP`）与 `E2E_LIFECYCLE` / `DEVICE_UA` / `DEPLOY_HANDOFF` 各有归属。**清单本身比大多数 docs 更新得快**，所以"某份文档违反了 §6 的义务"是可判定的，而"文档写错了"只是它的后果。

## 三、已核实的过期声明

这些不是猜测，每一条都给出源码对照。

| 文档声称 | 源码现状 | 影响 |
| --- | --- | --- |
| `docs/websocket-events.md`：鉴权通过后 socket 自动加入 `user:{userId}`，同一用户多设备同房间；推送目标是会话全体成员的 `user:` 房间 | 每个 socket 同时加入 `user:{userId}` **与** `device:{deviceId}`；私密会话（`e2e_mode=1`）的事件降级为只推 `device:` 房间 | 按"只有 user 房间"做客户端，会漏掉私密会话的推送 |
| `docs/websocket-events.md`：原生 App 是 **React Native** | `README.md` 的「相关仓库」写的是 `fenxin-app`（React Native），而 `AGENTS.md` §1、`docs/ENGINEERING_FRONTEND.md`、`docs/PUSH_JPUSH.md`、`docs/BURN_V2_DESIGN.md` 写的是 `fenxin`（**Vue 3 + Capacitor**）；`src/modules/events/events.types.ts` 的文件头又指向 `fenxin-app/src/services/ws.ts` | 三处互斥，只能以对接方的实际仓库为准；本仓库不包含前端代码，无法自证 |
| `docs/ENGINEERING_ADMIN.md` §3.5：`PUT /admin/settings/retention { "ack_fallback_days": 30 }` | `src/modules/admin/` 里没有任何 `Put` / `Delete` / `Patch` 装饰器，`admin-settings.controller.ts` 只有 `@Get('settings/retention')`（类注释写明"只读，为什么不做 PUT"）；同一文档 §0 自己写着「未实现」 | 同一份文档内部的示例接口与实施状态互相矛盾，**示例在前、更正在后**，只读示例就会写错前端 |
| `docs/BURN_SETTING_FLOW.md` ④：发送时**不再传** `burn_ttl_seconds` | `SendMessageDto` 仍接受 `burn_ttl_seconds` / `destroy_at`，且传了就按消息级覆盖；不传才由 `BurnSettingService.resolveTtlForSend()` 按「按人设置 → 会话设置 → 全局默认」解析（`openapi.yaml` 的 v2.7.0 变更说明也写"显式传了仍以参数为准"） | 文档说的是"前端不用传"，源码说的是"传了以你为准" —— 权限边界完全不同 |
| `docs/ENGINEERING_FRONTEND.md`：`/receipt` 之外还有一份 `readers` 聚合 | `GET /messages/:id/readers` 已删除（V6.9），能力并入 `GET /messages/:id/receipt`（每条回执带 `is_sender`）；`message.controller.ts` / `message.service.ts` 的注释都留了记录，`scripts/test-rehearsal.sh` 因此把「`readers` 必须返 404」列为检查项 | 调 `readers` 直接 404；`docs/ENGINEERING_BACKEND.md` 有正确记录 |
| `src/main.ts` 注释：`openapi.yaml` 是「**34 个接口**逐字段描述」；`README.md` 首段与文档表：「**47 个接口**全中文文档」「47 接口 / 13 分组」 | `openapi.yaml` 实际是 **108 个操作 / 95 条路径 / 22 个 tag 分组**，7,482 行、339,746 字节，`info.version: 3.0.0`；`call` 一组就有 7 个操作，与 `CallController` 的 7 个路由一一对应；`docs/验收报告.md` 的「95 个路径」用的是 path 口径，与 108 个操作不矛盾 | 「几个接口」在本仓库有三个口径（操作 / 路径 / 分组），注释与 README 的数字都停在旧版（13 → 22 个分组）。要判断"某接口有没有写进契约"，按 tag 直接搜 yaml，别信注释或 README 的数字 |
| `README.md` 安全段：TOFU 靠「批量查询公钥 `POST /keys/query`」 | 该路由已随迁移 `DropUserKeys1768200002000` 一起下线（同批下线的还有 `POST /keys`、`GET /keys/:userId`）；`KeysController` 现在只有 3 个设备级路由：`POST /keys/device`、`GET /keys/device/me`、`GET /keys/device/:conversationId` | 照 README 实现"公钥批量查询"会拼出一个不存在的端点；`docs/E2E_SECRET_CHAT.md` 记的是正确的下线清单 |
| `README.md`「老库升级」：`mysql < docs/migration-20260827.sql` | 该做法属于 v4 之前；文件中提到的 `user_keys` 表已被迁移 `DropUserKeys1768200002000` 删除 | 照抄会得到一套与实体不匹配的表 |
| `README.md`：快速开始「首次部署：`.env` 设 `DB_SYNC=true` 启动一次自动建表」（`docs/技术方案.md` §5.9 与 `docs/详细设计.md` 也重复了这条例外） | 与 `AGENTS.md` §3.4「`DB_SYNC` 必须为 false」及 `src/main.ts` 启动时的显眼警告冲突；实测同步模式会删掉迁移建的索引与生成列 | 首次建库的临时例外，**不能被理解成常规选项**。但注意：18 张表里那 10 张没有建表迁移的基础表，历史上正是靠这条路建出来的，见下 |
| `docs/ER_DIAGRAM.md` 头部「依据：`src/entities/*.entity.ts` + `src/database/migrations/*`（共 16 个迁移）」被读成"迁移能建全 18 张表" | 迁移里的 `CREATE TABLE` 只有 **8** 张：`destroy_receipts`、`app_versions`、`message_tombstones`、`message_destroy_acks`、`burn_settings`、`device_keys`、`typeorm_metadata`、`calls`（`user_keys` 只在 `DropUserKeys` 的 `down()` 里重建）。其余 10 张基础表 —— `app_users`、`devices`、`conversations`、`conversation_members`、`messages`、`message_receipts`、`announcements`、`announcement_reads`、`audit_logs`、`feedbacks` —— 只存在于实体，**没有任何建表迁移** | 空库只跑 `migration:run` 得不到完整 schema；也不要指望"用迁移复现生产结构"。ER 图作为表清单是对的（18 = 16 实体 + `destroy_receipts` + `typeorm_metadata`，全库 0 个 `FOREIGN KEY`，实体里也确实没有任何关系装饰器），但"schema 完全由迁移定义"这个推论是错的 |
| `docs/ER_DIAGRAM.md` 的 `conversation_members` 字段注释：`role "owner|admin|member"` | `ConversationMember` 的 `MemberRole = 'owner' \| 'member'`（`@Column({ default: 'member' })`）；`group.service.ts` 转让群主时写的是 `role: 'member'`；`admin` 在本仓库只存在于 `AppUser.role`（系统管理员） | 按 ER 图建枚举或用 `admin` 判群内角色，会写出永远不成立的判断 |
| 同一份图的 `devices.device_type "web|android|ios"` | 全仓库没有 `android` / `ios` 这两个取值：`src/common/ua/ua-parser.ts` 产出 `mobile / tablet / desktop / unknown`，`openapi.yaml` 登录请求体自报的枚举是 `mobile|desktop|tablet|web` | 按 ER 图做设备类型分支会对不上任何真实数据 |
| `docs/E2E_SECRET_CHAT.md` 头部「单测 16 条（e2e）+ 13 条（keys）」，§16.4「18 条 / 3 条 / 14 条」；同处「jest: 29 suites / 265 tests」 | 现状是 `test/modules/secret-chat/e2e.service.spec.ts` **30** 条、`conversation-list.spec.ts` **7** 条、`keys.service.spec.ts` **14** 条；全套 **34 个套件**（`test/` 30 个 + `src/modules/**` 4 个），`docs/测试文档.md` 的 30 / 7 / 14 与 34 套件是对的 | 同一份文档的头部与 §16.4 互相矛盾且都与现状不符；同一批数字里"套件与文件清单"可靠，"条数"不可靠 |
| `docs/PUSH_JPUSH.md`：「单测（16 例）全绿」 | `test/modules/push/push.service.spec.ts` 现在 20 条 `it(...)`（`docs/测试文档.md` 也写 20） | 与上一条同型：功能文档里的用例数是历史快照，新写的 `测试文档.md` 反而更准 |
| `docs/TEST_REHEARSAL.md` + `scripts/test-rehearsal.sh` 第 8 节：`typeorm_migrations` 记录数「期望 10」 | 仓库现有 **16** 个迁移文件；在一套纯迁移建起的库上这个检查会报「期望 10，实际 16」 | **校验工具本身也会过期**：跑冒烟脚本看到红色项，先分辨是"部署产物不对"还是"脚本的期望值是旧版本"。同一脚本里 `readers → 404`、`receipt` 带 `is_sender`、新表 4 张这几项仍然有效 |

### 3.1 通话文档组：状态表是「设计时的叙述」

`docs/CALL_ENCRYPTION.md` 的 §13「实现状态（2026-11-13）」是一张**带日期的快照**，不是现状。它不该被整份否定 —— 逐符号核对后，✅ 行大多成立：迁移 `src/database/migrations/1768300000000-AddCalls.ts`、`src/entities/call.entity.ts`、`src/modules/call/call.constants.ts`、`src/modules/call/dto/`、`CallController` 的 7 个路由、`WS_EVENTS` 里 5 个 `call:*`、`CallService.writeRecord()`、`@Cron('* * * * *')` 的 `sweepTimeouts()`、`TurnService`，以及 `endByConversation()` / `endByDevice()` 的联动都在。正文也一样：§3 的 `salt = conversationId + ':' + caller_eph_pub` 与 `call.constants.ts` 的 `callKeySalt()`、`CALL_KEY_INFO = 'burnmsg-call-v1'` 一致；§4 的 7 个接口与控制器、`openapi.yaml` 的 `通话` tag 三方对齐；§5 状态机用的 `CALL_STATES` / `CALL_END_REASONS` 就是源码里的常量。

漂移集中在三类地方：**计数、默认值、示例文案**。

| 文档 §节 | 文档声称 | 源码 / 测试现状 |
| --- | --- | --- |
| §13 环境变量表（`TURN_URLS` 行） | 默认值「stun 公共服务器」，示例 `turn:host:3478,turns:host:5349` | `src/modules/call/turn.service.ts` 的 `stunUrls()` / `turnUrls()` 只是把环境变量按逗号切开，未配置即空数组；类注释与 `.env.example` 都写死「**不使用任何第三方公共 STUN**」（公共 STUN 会泄露公网 IP、端口与呼叫时间）。未配置 TURN 时 `issue()` 返回 200 + `turn_enabled: false`，不是 503。同一张表的 `STUN_URLS` 行自己就写着「不内置任何第三方公共 STUN」—— 表内自相矛盾，只有 `TURN_URLS` 那一行是旧版残留。`test/modules/call/turn.service.spec.ts` 用「什么都没配 → urls 为空、turn_enabled=false、不抛错也不内置 Google STUN」把行为锁死 |
| §8 通话记录 | `content = "语音通话 · 01:23 已接通"`（或 "未接听" / "已拒接"） | `CallService.writeRecord()` 写的是 `${label} · ${formatDuration(call)}`：`label` 为 `语音通话` / `视频通话`，**没有「已接通」后缀**；`formatDuration()` 在不足 1 小时时返回 `m:ss`（分钟**不补零**，例如 `1:05`），超过 1 小时才 `h:mm:ss`，`accepted_at`/`ended_at` 缺失时返回 `未接通`；状态为 `missed` / `rejected` 时才替换成 `未接听` / `已拒接`。`test/modules/call/call.service.spec.ts` 直接断言 `/^语音通话 · 1:0\d$/`、`视频通话 · 未接听`、`语音通话 · 已拒接`。按文档示例做字符串匹配的前端会全部落空 |
| §13「单测 15 条」 | 15 条，位置只写了 `test/modules/call/call.service.spec.ts` | 该文件现在 21 条 `it(...)`，另有全表未列的 `test/modules/call/turn.service.spec.ts`（6 条，覆盖凭据派生与「无 STUN/TURN 配置时不抛错」的降级）。共 27 条 |
| `docs/CALL_FRONTEND_REFERENCE.md` §5 | `acceptCall()` 里用 `incoming.fp` 参与指纹校验：`verifyFingerprintMac(callKey, incoming.fp, incoming.fp_mac)` | 服务端 `call:incoming` 的 payload 只有 `call_id / conversation_id / kind / from_user / eph_pub / fp_mac / payload / created_at`，**没有 `fp` 字段**（`CallService.create()`）。指纹必须从解密后的 SDP 里取 —— 同一文档 §6 处理 `call:accepted` 时正是这么做的。照抄 §5 会拿 `'fp:undefined'` 去算 HMAC，必然校验失败并自动挂断 |

```mermaid
flowchart LR
    D["同一份 docs 文档"] --> B["正文：目标 / 接口表 / 状态机"]
    D --> A["附录：实现状态表、环境变量默认值"]
    D --> X["示例：文案、JSON 与代码片段"]
    B --> V["逐符号对照后通常仍成立"]
    A --> W["计数与默认值最先漂移"]
    X --> Y["照抄就会写错客户端逻辑"]
```

同一份文档内部，正文比附录可靠；附录里"计数"又比"行为描述"更不可靠。核对顺序因此是：正文对齐源码 → 附录里的每个数字与默认值重算一遍 → 示例代码当作待验证的伪代码。

### 「客户端侧」与「未实现」的区分

`docs/` 里最容易误导的不是错误信息，而是**看起来像服务端能力、其实只是客户端义务或干脆没做**的东西。判断方法只有一个：在 `src/` 里搜对应的路由或字段。

- **客户端义务**：`openapi.yaml` 与 `docs/websocket-events.md` 描述的是契约，不是实现。例如焚毁消息推送体经过 `maskBurnMessage()` 后 `content` / `cipher_text` 全为 `null`、只带 `is_blurred: true` —— 服务端保证不泄露，但"渲染占位卡而不是正文"是客户端的责任。
- **只做了一半**：`docs/E2E_ENCRYPTION.md` 文件头写「状态：服务端 ✅ 已就绪 | 客户端：待前端实现」。这类状态行是可信度最高的信号之一，应优先于正文里的流程图。通话文档组同理：`docs/CALL_ENCRYPTION.md` §13 把 `callCrypto.js` 标为 ⏳（前端仓库实现），本仓库只提供契约。
- **服务端显式开的明文例外**：私密会话（`e2e_mode=1`）强制加密发送，但 `message.service.ts` 对 `params.type === 'call'` 豁免了 `E2E_ENCRYPTION_REQUIRED`，所以挂断后写入的通话摘要是明文（只有时长与状态，不含用户内容）。`docs/CALL_ENCRYPTION.md` §8「私密会话不做额外加密」与此一致 —— 但它是**一个被写进代码的例外**，不能反推成"私密会话里可以发明文"。
- **设计稿里的流程**：`docs/BURN_V2_DESIGN.md` 标着「状态：待确认」，它的问题清单与目标是把当时（2026-10）的代码当作待改对象；今天的 `message.service.ts` / `burn.scheduler.ts` 早已换了一轮。把设计稿当现状读，会得出"物理删除、无审计"这类早已不成立的结论。
- **同名能力的两套实现**：群主转让的注释写着「原 owner 降为 admin」，但 `ConversationMember.role` 的类型是 `MemberRole = 'owner' | 'member'`，`group.service.ts` 实际写入的是 `role: 'member'`；`admin` 在本仓库只存在于 `AppUser.role`（类型 `'user' | 'admin'`，默认 `'user'`，即系统管理员）。**注释里的角色词不等于数据库枚举值**，这类"语义上对、字面上错"的描述要按实体定义核 —— `docs/ER_DIAGRAM.md` 就踩了同一个坑（见 §三）。

## 四、怎么用这套顺序做一次核对

1. **先定问题属于哪一层**：是"现在会怎么运行"（找源码）、"应该怎么改"（找 `AGENTS.md`）、还是"对外怎么承诺"（找 `openapi.yaml`）。
2. **对文档里出现的每个标识符（路由、字段、事件名、错误码、文件名）做一次存在性搜索**。搜不到就是过期的第一候选；连文档头部的关联链接也要搜（`SECURITY_AUDIT_E2E_BURN.md` 就是这么发现从未落地的）。
3. **看文档头的状态行与日期，并且把附录单独降级**。`状态：待确认`、`待前端实现`、`2026-11-13 快照`、`文档版本 V1.0 / 文档状态 基线` 四种含义完全不同；同一张状态表里，「✅ 有文件」通常可靠，「单测 15 条」这类计数不可靠。反过来，正式基线文档的**清点类**事实（表清单、迁移数、套件清单）可直接采信，**结论类**事实（"测试全绿""一致"）要自己再跑一次。
4. **跑测试而不是读注释**。`node node_modules/jest/bin/jest.js --ci --runInBand --coverage=false`（必须串行，Windows 上并发会 spawn EPERM）。套件同时存在于 `test/**` 与 `src/**`（`jest.config.js` 的 `testMatch` 两条都收，现有 34 个 `*.spec.ts`：`test/` 30 个 + `src/modules/**` 4 个 —— `AGENTS.md` §5 只写了 `test/modules/**`，比实际约定窄）。测试覆盖面见 [测试策略](test-strategy.md)；通话一组可直接看 `test/modules/call/`（`call.service.spec.ts` 21 条、`turn.service.spec.ts` 6 条），它们锁死了上面那些文案与降级语义。
5. **对既有环境做一次冒烟**。`sh scripts/test-rehearsal.sh --no-write` 用 `curl` + `docker` 检查健康、登录、历史、搜索降级与容器内实际表结构 —— 它验证的是**部署中的那份产物**，比读仓库更能回答"线上到底是什么版本"。但脚本里的期望值本身也会过期（第 8 节的 `typeorm_migrations` 期望 10 条 vs 现在 16 个迁移文件），报红先分辨是产物旧还是脚本旧。
6. **要"从零复现 schema"时不要只跑迁移**。18 张表里只有 8 张由迁移 `CREATE TABLE` 建出，另外 10 张基础表只存在于实体（历史上靠 `DB_SYNC=true` 的 synchronize 建出）。这条既解释了 `README.md` 那条"首次部署"指令的来历，也解释了为什么"迁移文件数"和"表数"永远对不上。

最后一条尤其重要：`openapi.yaml` 不会被打进镜像（`Dockerfile` 的 `COPY` 白名单里只有 `dist`、`node_modules`、`package.json`），所以生产上 `/api-docs` 展示的很可能不是仓库里那份中文完整版契约，而是 `DocumentBuilder` 现场生成、版本号写着 `2.0.0` 的那一份。**部署产物与仓库文档之间的差异，是这套优先级之外的另一层不确定性。**

## 相关页面

- [测试策略](test-strategy.md) — 单测覆盖的边界、串行要求与测试替身的选择
- [通话信令](../workflows/call-signaling.md) — 通话接口、状态机与 WS 事件的实际实现（文档 §4/§5 的源码侧）
- [TURN / STUN 与 coturn](../integrations/turn-stun-coturn.md) — `TURN_URLS` 默认为空、`turn_enabled=false` 降级与 coturn 部署的关系
- [快速开始](../quickstart.md) — 本页优先级在文档地图里的位置
- [迁移与表结构变更](../operations/migrations-and-schema.md) — `AGENTS.md` 迁移铁律与 `docs/migration-*.sql` 历史遗留的具体关系
- [持久化模型](../architecture/persistence-model.md) — 18 张表的实体归属、逻辑外键与"哪些表没有建表迁移"
- [WebSocket 客户端](../integrations/websocket-clients.md) — `user:` / `device:` 双房间与私密会话降级推送的实际实现（`docs/websocket-events.md` 的源码侧）
- [部署与发布](../operations/deployment.md) — 镜像里缺什么、`test-rehearsal.sh` 怎么冒烟
- [配置与环境变量](../operations/configuration.md) — 文档与 `.env.example`、compose、源码默认值冲突时的取值规则（`TURN_*` 的三方一致与 §13 的例外）
