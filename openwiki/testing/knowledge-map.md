---
type: reference
title: 知识分层与可靠度 — 源码 / 测试 / 契约 / 设计文档的优先级
description: 当文档、测试与代码说法不一致时该信谁：本仓库的证据优先级（源码 > 测试 > AGENTS.md 规则 > openapi.yaml > docs/ 设计记录 > OpenWiki），以及逐条重核过的过期声明 —— 含 openapi.yaml 的真实规模（95 路径 / 108 操作 / 22 分组）、docs/ER_DIAGRAM.md 的 18 张表 / 0 外键 / uuid 主键、docs/E2E_SECRET_CHAT.md 的 V7.2 小节、通话文档组与 websocket-events.md 各自的漂移点。
tags: [documentation, evidence, precedence, docs-drift, agents-md, openapi, er-diagram, e2e-secret-chat, testing]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-12T01:08:11.422Z
sources:
  - id: openwiki-source-5f5b95b3d6a215fa02ceb945
    resource: repo://.env.example
  - id: openwiki-source-8037e2358a2c4f9b2c722a11
    resource: repo://AGENTS.md
  - id: openwiki-source-bb1ebe868e35e9e500714501
    resource: repo://Dockerfile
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
  - id: openwiki-source-50e7d5b0c919fbaedb622245
    resource: repo://docs/TEST_REHEARSAL.md
  - id: openwiki-source-61e4a7ebebd58424d9453a8a
    resource: repo://docs/websocket-events.md
  - id: openwiki-source-2af3421ebc474ea55fea8a3b
    resource: repo://openapi.yaml
  - id: openwiki-source-23775c3de52f3ab95a13cb8b
    resource: repo://README.md
  - id: openwiki-source-8f7fe5967c33ec70065500a4
    resource: repo://src/app.module.ts
  - id: openwiki-source-297f7331187d24afb2b16eba
    resource: repo://src/database/data-source.ts
  - id: openwiki-source-a7894ed4bb049ad9040374a3
    resource: repo://src/database/migrations/1709000000000-AddDestroyReceipts.ts
  - id: openwiki-source-20d6f300c66705d296838be1
    resource: repo://src/database/migrations/1768200003000-AddTypeormMetadata.ts
  - id: openwiki-source-0b835da2a1363844e36bb071
    resource: repo://src/database/migrations/1768300000000-AddCalls.ts
  - id: openwiki-source-9754f7785330fb96bf413760
    resource: repo://src/entities/app-user.entity.ts
  - id: openwiki-source-e18a142351fdc06d175ff04f
    resource: repo://src/entities/call.entity.ts
  - id: openwiki-source-290ed920686aef447d5abcbe
    resource: repo://src/entities/conversation-member.entity.ts
  - id: openwiki-source-e4e38cca6ae52c38b316367d
    resource: repo://src/entities/message-tombstone.entity.ts
  - id: openwiki-source-a3c579f281152974eebeb291
    resource: repo://src/entities/message.entity.ts
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
  - id: openwiki-source-62cfa5c0afb9ce29090f99b5
    resource: repo://src/modules/admin/admin-settings.controller.ts
  - id: openwiki-source-f0c61a5db4b027b4b39f78b1
    resource: repo://src/modules/announcement/announcement.service.ts
  - id: openwiki-source-e00680ea691cefc47e6be250
    resource: repo://src/modules/call/call.constants.ts
  - id: openwiki-source-e4cde3030979011109e061e9
    resource: repo://src/modules/call/call.controller.ts
  - id: openwiki-source-b7f2c8b0f746f9715c6b752e
    resource: repo://src/modules/call/call.service.ts
  - id: openwiki-source-c34a6d1fbba74a443ee6112f
    resource: repo://src/modules/call/turn.service.ts
  - id: openwiki-source-a7de1fad895495e358b88462
    resource: repo://src/modules/conversation/conversation.service.ts
  - id: openwiki-source-ea10549cefe90ee13bd7f4bc
    resource: repo://src/modules/e2e/e2e.controller.ts
  - id: openwiki-source-bfd70ba958cc4ad8a6a63901
    resource: repo://src/modules/events/events.gateway.ts
  - id: openwiki-source-eceed436240c2c225f21f376
    resource: repo://src/modules/events/events.types.ts
  - id: openwiki-source-bb4012f260543f261bd37552
    resource: repo://src/modules/group/group.service.ts
  - id: openwiki-source-84b4e934c1875b5c6425f125
    resource: repo://src/modules/message/message.controller.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-62d1e4c91f9ac93591b6e58c
    resource: repo://test/modules/call/call.service.spec.ts
  - id: openwiki-source-78f73fe3efd74421674e534c
    resource: repo://test/modules/call/turn.service.spec.ts
  - id: openwiki-source-1a2ed0d40d21c8574a7c8c21
    resource: repo://test/modules/keys/keys.service.spec.ts
  - id: openwiki-source-86c6b7e419c19ffc55c012dd
    resource: repo://test/modules/message/encrypted-send.spec.ts
  - id: openwiki-source-a3cd4796809f2b6b54a28510
    resource: repo://test/modules/secret-chat/conversation-list.spec.ts
  - id: openwiki-source-edf6bb1282a7491be8dce4cc
    resource: repo://test/modules/secret-chat/device-cleanup.spec.ts
  - id: openwiki-source-9650c0c37ad5cdcf1438bc12
    resource: repo://test/modules/secret-chat/e2e.service.spec.ts
  - id: openwiki-source-943ccaa36af05df4df72b28c
    resource: repo://test/modules/secret-chat/logout.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-12T01:08:11.422Z" }
---

# 知识分层与可靠度 — 源码 / 测试 / 契约 / 设计文档的优先级

这个仓库的文档量很大，而且**还在长**。当前 `docs/` 有 27 份 `.md` —— 其中 5 份是带文档编号的 V7.0 基线文档（`需求分析.md` / `技术方案.md` / `详细设计.md` / `测试文档.md` / `验收报告.md`）—— 加 9 份历史 `migration-*.sql`；`openapi.yaml` 是 339,746 字节 / 7,482 行、**95 个路径 / 108 个操作 / 22 个 tag 分组**的手工维护契约（`info.version: 3.0.0`，格式版本 `openapi: 3.0.3`）；`src/entities/` 16 个实体 + `src/database/migrations/` 16 个迁移，对应全库 **18 张表、0 个数据库级外键**；`AGENTS.md` 251 行；`README.md` 一份功能清单；外加一层 OpenWiki。

这些材料**不是同一时刻、同一可靠度写成的**：有的描述上线后的实现，有的描述上线前的设计意图，有的描述前端应该怎么改，有的是验收时点的数字快照。本页给出一份固定的优先级，并在后半段列出已逐条核对过的「文档与源码不一致」实例 —— 它们是这套优先级得以成立的证据，也是新人最容易踩的坑。

## 一、优先级顺序

遇到两份材料冲突时，按下列顺序裁决，**下层的说法一律让位**：

| 序 | 材料 | 它是什么 | 何时可以让位 |
| --- | --- | --- | --- |
| 1 | `src/**` 源码 | 运行时行为的唯一事实 | 从不 |
| 2 | `test/**` | 团队**期望**的行为，并被 CI 强制（`--runInBand`） | 只有当测试本身过期（此时是 bug，要修测试） |
| 3 | `AGENTS.md` | 团队规则（迁移铁律、兼容性策略、测试要求、文档同步义务） | 从不 —— 它是"应该怎么做"的规范，不是现状描述 |
| 4 | `openapi.yaml` | 手工维护的 REST 契约（`info.version: 3.0.0`）；`SWAGGER_ENABLED=true` 时 `main.ts` 优先加载它，文件缺失才回退装饰器自动生成（回退分支写的是 `setVersion('2.0.0')`） | 需要按源码核对（历史上有漏同步，见 §三的接口计数与 `announcement:new`） |
| 5 | `docs/*.md` 设计 / 实施 / 验收文档 | 设计意图 + 当时的实施清单 + 当时的数字 | 随时：文档写完代码还会动 |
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
| 协议 / 契约说明 | `docs/websocket-events.md`、`docs/E2E_ENCRYPTION.md`、`docs/DEVICE_UA.md` | 高，但仍需与 `src/modules/events/events.types.ts`、守卫与解析器对照（`websocket-events.md` 的事件表就漏了一个事件，见 §三） |
| 实施记录（带日期与状态表） | `docs/ENGINEERING_BACKEND.md`、`docs/ENGINEERING_ADMIN.md`、`docs/ONLINE_PRESENCE.md` §0、通话 / 私密会话的 §13 / §16 | 最高 —— 它们写的是"已完成 + 与设计的差异"，且**章节内的实现记录比文件头摘要新** |
| 设计稿 + 实现状态表 | `docs/BURN_V2_DESIGN.md`、`docs/CALL_ENCRYPTION.md`、`docs/E2E_SECRET_CHAT.md` | 正文（接口表、状态机、密钥派生）通常与源码一致；**附录与文件头计数最容易漂移**，见 §3.4 / §3.5 |
| schema 快照 | `docs/ER_DIAGRAM.md` | 结构层面可信（表数、外键、主键类型、索引都能对上源码），但**列级枚举与"自增"这类措辞要按实体文件核**，见 §3.5 |
| 前端 / 客户端对接指南 | `docs/ENGINEERING_FRONTEND.md`、`docs/TOFU_FRONTEND.md`、`docs/CALL_FRONTEND_REFERENCE.md`、`docs/PUSH_JPUSH.md`、`docs/APP_UPDATE.md` | 中：描述的是**另一侧**要做的事，服务端可能只提供了一半（甚至提供的是另一个字段名） |
| 运维流程 | `docs/MIGRATION_RUNBOOK.md`、`docs/DEPLOY_HANDOFF.md`、`docs/COTURN_SETUP.md`、`docs/TEST_REHEARSAL.md` | 中：流程可用，但里面的数字（迁移条数、表数、端口段）随版本漂移 |
| V7.0 基线文档（带文档编号） | `docs/需求分析.md`、`docs/技术方案.md`、`docs/详细设计.md`、`docs/测试文档.md`、`docs/验收报告.md` | 中偏高：口径统一、甚至写明"适用系统版本 V7.0"，但仍是**验收时点的快照**；其中 `验收报告` 的路径 / 表 / 迁移数能对上，测试套件数对不上，见 §3.6 |
| 历史 SQL 归档 | `docs/migration-*.sql` | 仅作应急参考；执行入口是迁移文件 |

判断一份 `docs/` 文档是否"当年写完就没动过"的最快信号，是它引用的接口、字段、文件名在今天还存不存在（`docs/CALL_ENCRYPTION.md` 头部的关联链接 `SECURITY_AUDIT_E2E_BURN.md` 全仓库都不存在 —— 这就是一次"引用即失效"的检测）。

另一条更系统的手段是 `AGENTS.md` §6（「文档」表）列出的更新义务：接口变更改 `openapi.yaml`、WS 事件变更改 `docs/websocket-events.md`，通话文档组（`CALL_ENCRYPTION` / `CALL_FRONTEND_REFERENCE` / `COTURN_SETUP`）与 `E2E_LIFECYCLE` / `DEVICE_UA` / `DEPLOY_HANDOFF` / `MIGRATION_RUNBOOK` 各有归属。**但清单本身也有缺口**：本页要核验的两份新文档 `docs/ER_DIAGRAM.md` 与 `docs/E2E_SECRET_CHAT.md` 都没有被收录，所以"变更改错了文档 ⇒ 违约"只对**在册**文档成立；不在册的文档一样会漂移（`ER_DIAGRAM.md` 的 `role` 枚举就是证据），只是没人被规则约束去同步它。

## 三、已核实的过期声明

这些不是猜测，每一条都给出源码对照。

### 3.1 推送与事件

| 文档声称 | 源码现状 | 影响 |
| --- | --- | --- |
| `docs/websocket-events.md` §连接信息：鉴权通过后 socket 自动加入 `user:{userId}`，同一用户多设备同房间；推送目标是会话全体成员的 `user:` 房间 | `events.gateway.ts` 让每个 socket 同时 `join(userRoom)` **与** `join(deviceRoom)`；`message.service.ts` 的 `emitConversationEvent()` 对 `e2e_mode=1` 的会话改走 `emitToDevices()` | 只按"user 房间"做客户端，会漏掉私密会话的消息 / 回执 / 销毁推送 |
| `docs/websocket-events.md`「事件总览」表（24 行），以及文末的注入点清单 | `WS_EVENTS` 实际有 **25 个**事件：表里缺 `announcement:new`；`announcement.service.ts` 在发 urgent 公告时 `emitToUsers(WS_EVENTS.ANNOUNCEMENT_NEW, …)` 推给目标用户 | 照表实现会漏掉紧急公告弹窗；`docs/验收报告.md` 写的「25 类 WebSocket 事件」反而是对的 |
| `docs/websocket-events.md` §CORS：原生 App 是 **React Native**；`README.md`「相关仓库」写 `fenxin-app`（React Native 0.75.4）；`events.types.ts` / `events.gateway.ts` 的注释同 | 另一阵营更大：`AGENTS.md` §1、`docs/ENGINEERING_FRONTEND.md`、`docs/PUSH_JPUSH.md`、`docs/BURN_V2_DESIGN.md`、`docs/ONLINE_PRESENCE.md`、`docs/APP_UPDATE.md`、`docs/技术方案.md`、`docs/验收报告.md` 一律写 `fenxin`（**Vue 3 + Capacitor**） | 本仓库不含前端代码，无法自证；但可判定"RN 是少数派且与 `AGENTS.md` 冲突"。改 WS 客户端镜像时以对接方实际仓库为准 |

### 3.2 计数、默认值与文案

| 文档声称 | 源码现状 | 影响 |
| --- | --- | --- |
| `src/main.ts` Swagger 注释：`openapi.yaml` 是「**34 个接口**逐字段描述」；`README.md` 首段与「接口概览」：「**47 个接口** / 13 个分组」 | 实测 **95 个路径 / 108 个操作 / 22 个 tag 分组**，7,482 行、339,746 字节，`info.version: 3.0.0`；`docs/验收报告.md` 写的「95 个路径」是对的 | 两个计数都停在旧版（13 → 22 个分组、47 → 108 个操作）。要判断"某接口有没有写进契约"，按 tag 直接搜 yaml，别信注释或 README 的数字 |
| `README.md`「环境变量」表：`DB_SYNC` 默认 `true`、`SWAGGER_ENABLED` 默认 `true` | `app.module.ts` 与 `main.ts` 读这两个变量时都以字符串 `'false'` 作缺省 —— **未设置时代码默认 false**；`.env.example` 里显式 `DB_SYNC=false`、`SWAGGER_ENABLED=true`；`src/database/data-source.ts` 的 `synchronize` 永远为 false | 把"未配置"当成"默认开"会得出相反的安全结论：默认是关的，`.env.example` 才是把 Swagger 打开的开关 |
| `README.md` 快速开始：首次部署「`.env` 设 `DB_SYNC=true` 启动一次自动建表」 | 与 `AGENTS.md` §3.4「`DB_SYNC` 必须为 false」及 `src/main.ts` 启动时的显眼警告冲突；实测同步模式会删掉迁移建的索引（含 FULLTEXT）与生成列 `e2e_pair_key` | 首次建库的临时例外，**不能被理解成常规选项** |
| `docs/CALL_ENCRYPTION.md` §8 通话记录：`content = "语音通话 · 01:23 已接通"` | `CallService.writeRecord()` 写的是 `${label} · ${formatDuration(call)}`：`label` 只有 `语音通话` / `视频通话`，**没有「已接通」后缀**；`formatDuration()` 不足 1 小时返回分钟不补零的 `m:ss`（如 `1:05`），超 1 小时才 `h:mm:ss`，缺 `accepted_at` / `ended_at` 返回 `未接通`；只有 `missed` / `rejected` 才替换成 `未接听` / `已拒接` | 按文档示例做字符串匹配的前端会全部落空 |
| `docs/CALL_FRONTEND_REFERENCE.md` §5：`verifyFingerprintMac(callKey, incoming.fp, incoming.fp_mac)` | 服务端 `call:incoming` 的 payload 只有 `call_id / conversation_id / kind / from_user / eph_pub / fp_mac / payload / created_at`，**没有 `fp` 字段**（`events.types.ts` 的 `WsCallIncomingPayload`）。指纹必须从解密后的 SDP 里取 —— 同一文档 §6 处理 `call:accepted` 时正是这么做的 | 照抄 §5 会拿 `'fp:undefined'` 去算 HMAC，必然校验失败并自动挂断 |

### 3.3 接口能力与表结构

| 文档声称 | 源码现状 | 影响 |
| --- | --- | --- |
| `docs/ENGINEERING_ADMIN.md` §3.5：`PUT /admin/settings/retention { "ack_fallback_days": 30 }` | `src/modules/admin/` 里没有任何 `Put` / `Delete` / `Patch` 装饰器，`admin-settings.controller.ts` 只有 `@Get('settings/retention')`，类注释还写明「为什么不提供 PUT」；同一文档 §0 自己写着「未实现」 | 同一份文档内部的示例接口与实施状态互相矛盾，**示例在前、更正在后**，只读示例就会写错前端 |
| `docs/BURN_SETTING_FLOW.md` ④：发送时**不再传** `burn_ttl_seconds` | `SendMessageDto` 仍接受 `burn_ttl_seconds` / `destroy_at`，且传了就按消息级覆盖；不传才由 `BurnSettingService.resolveTtlForSend()` 按「按人设置 → 会话设置 → 全局默认」解析 | 文档说的是"前端不用传"，源码说的是"传了以你为准" —— 权限边界完全不同 |
| `docs/ENGINEERING_FRONTEND.md`：`/receipt` 之外还有一份 `readers` 聚合 | `GET /messages/:id/readers` 已删除（V6.9），能力并入 `GET /messages/:id/receipt`（每条回执带 `is_sender`）；`message.controller.ts` / `message.service.ts` 的注释都留了记录，`scripts/test-rehearsal.sh` 因此把「`readers` 必须返 404」列为检查项 | 调 `readers` 直接 404；`docs/ENGINEERING_BACKEND.md` 有正确记录 |
| `README.md`「老库升级」：`mysql < docs/migration-20260827.sql`，并称其中包含「用户公钥」表 | 该做法属于 v4 之前；`user_keys` 已被迁移 `DropUserKeys1768200002000` 删除（`down()` 只能重建空表） | 照抄会得到一套与实体不匹配的表 |
| `docs/ER_DIAGRAM.md`：`conversation_members.role` 写成 `owner` / `admin` / `member` 三值 | 实体类型是 `MemberRole`，只有 `owner` 与 `member` 两个值；`group.service.ts` 转让群主时写入 `role: 'member'`；`admin` 只存在于 `AppUser.role`（系统管理员）。同一错误也出现在群主转让函数的中文注释里 | 按 `admin` 写群内权限判断永远不成立 |
| `docs/ER_DIAGRAM.md`：主键「多为 uuid 字符串……`messages` / `calls` 部分表用自增或 uuid」 | 全库**没有自增主键**：16 个实体里 14 个是 `@PrimaryGeneratedColumn('uuid')`（含 `messages`），`calls` 与 `message_tombstones` 用应用赋值的 `@PrimaryColumn({ length: 36 })`；迁移里也没有 `AUTO_INCREMENT` | 影响的是"新表照哪个模板建"：本项目没有自增主键的先例 |

### 3.4 通话文档组：状态表是「设计时的叙述」

`docs/CALL_ENCRYPTION.md` 的 §13「实现状态（2026-11-13）」是一张**带日期的快照**，不是现状。它不该被整份否定 —— 逐符号核对后，✅ 行大多成立：迁移 `src/database/migrations/1768300000000-AddCalls.ts`、`src/entities/call.entity.ts`、`src/modules/call/call.constants.ts`、`src/modules/call/dto/`、`CallController` 的 7 个路由、`WS_EVENTS` 里 5 个 `call:*`、`CallService.writeRecord()`、`@Cron('* * * * *')` 的 `sweepTimeouts()`、`TurnService`，以及 `endByConversation()` / `endByDevice()` 的联动都在。正文也一样：§3 的 `salt = conversationId + ':' + caller_eph_pub` 与 `call.constants.ts` 的 `callKeySalt()`、`CALL_KEY_INFO = 'burnmsg-call-v1'` 一致；§4 的 7 个接口与控制器、`openapi.yaml` 的 `通话` tag 三方对齐；§5 状态机用的 `CALL_STATES` / `CALL_END_REASONS` 就是源码里的常量。

漂移集中在三类地方：**计数、默认值、示例文案**（三条实例已并入上面两张表，这里补两条口径）：

- §13 环境变量表把 `TURN_URLS` 的默认值写成「stun 公共服务器」，示例 `turn:host:3478,turns:host:5349`。而 `src/modules/call/turn.service.ts` 的 `stunUrls()` / `turnUrls()` 只是把环境变量按逗号切开，未配置即空数组；类注释与 `.env.example` 都写死「**不使用任何第三方公共 STUN**」（公共 STUN 会泄露公网 IP、端口与呼叫时间）。未配置 TURN 时 `issue()` 返回 200 + `turn_enabled: false`，不是 503。同一张表的 `STUN_URLS` 行自己就写着「不内置任何第三方公共 STUN」—— 表内自相矛盾，只有 `TURN_URLS` 那一行是旧版残留。`test/modules/call/turn.service.spec.ts` 用「什么都没配 → urls 为空、turn_enabled=false、不抛错也不内置 Google STUN」把行为锁死。
- §13「单测 15 条」已过期且清单不全：`test/modules/call/call.service.spec.ts` 现有 **21** 条 `it(...)`，另有表中未列的 `test/modules/call/turn.service.spec.ts`（**6** 条，覆盖凭据派生与「无 STUN/TURN 配置时不抛错」的降级），合计 27 条。

```mermaid
flowchart LR
    D["同一份 docs 文档"] --> B["正文：目标 / 接口表 / 状态机"]
    D --> A["附录：实现状态表、环境变量默认值"]
    D --> X["示例：文案、JSON 与代码片段"]
    D --> H["文件头摘要：版本行、迁移 / 接口 / 单测计数"]
    D --> N["追加小节（V7.x 之类）：新增字段与行为"]
    B --> V["逐符号对照后通常仍成立"]
    A --> W["计数与默认值最先漂移"]
    X --> Y["照抄就会写错客户端逻辑"]
    H --> Z["整份文档最旧的一层"]
    N --> Z2["通常最接近现状，但仍要与源码对齐"]
```

同一份文档内部，正文比附录可靠；附录里"计数"又比"行为描述"更不可靠；文件头摘要（`版本：v1.1（已实现）` 那一行）往往比正文里的 §16 实现记录还旧。核对顺序因此是：正文对齐源码 → 附录与文件头的每个数字、默认值重算一遍 → 示例代码当作待验证的伪代码。

### 3.5 新刷新的两份文档：`docs/ER_DIAGRAM.md` 与 `docs/E2E_SECRET_CHAT.md` 的 V7.2 小节

**`docs/ER_DIAGRAM.md` 的三条前提核对成立**，可以当结构参照用：① 共 **18 张表** = 16 个实体 + `destroy_receipts`（只有迁移 `1709000000000-AddDestroyReceipts.ts`，无实体）+ `typeorm_metadata`（`1768200003000-AddTypeormMetadata.ts`）；② `src/` 与迁移里**一个 `FOREIGN KEY` 都没有**，ER 图的连线是逻辑外键；③ 主键全是 uuid 字符串（`calls` / `message_tombstones` 由应用赋值），文中也点明了生成列 `e2e_pair_key` 只在 `e2e_state ∈ {1,2}` 时有值、靠 `uk_e2e_pair` 实现"一对用户同时只有一条 pending/active"。**但列级描述要按实体核**：`role` 枚举与"自增主键"两处是错的（见 §3.3），`typeorm_metadata` 的列也被简化成 `type / name / value`（实际还有 `database` / `schema` / `table`）。

**`docs/E2E_SECRET_CHAT.md` §6.3.1 的 V7.2 小节（`e2e_other_device`）与源码逐字段一致**：`conversation.service.ts` 的 `loadOtherDeviceSecretChats()` 返回 `conversation_id / device_id / device_name / device_type / online / last_seen_at`，与文档示例的键名、含义、`null` 语义（没有则整体为 `null`）都对得上；文档强调的"挂在**对端用户**维度、不是挂在那条加密会话上"也正是实现方式（按 `peerId` 建 `Map`，一次会话查询 + 一次设备查询，与页大小无关）；前端点「结束」时调的 `POST /conversations/{id}/e2e-close` 在 `e2e.controller.ts` 里存在。这条字段**没有对应的 WS 事件**（`WS_EVENTS` 里没有任何 `e2e_other_device`），只能靠重拉 `GET /conversations` 刷新 —— 文档没写这一点，按"等服务端推送"实现会一直是空角标。

**同一份文档对"实现了多少"给出了四个不同的答案**，这是本页最典型的"计数最先漂移"样本：

| 出处 | 说法 |
| --- | --- |
| 文件头（`> 实现：…`） | 迁移 **5 个** · 接口 7 个 · 单测 **16 条**（e2e）+ **13 条**（keys） |
| §15 差异总结 | 迁移 **3 个** |
| §16.1 实现记录（2026-10-30） | 迁移 **4 个**（含补建 `typeorm_metadata` 的那个） |
| §16.4 验证 | `e2e.service.spec.ts` **18 条** + `conversation-list.spec.ts` **3 条** + `keys.service.spec.ts` **14 条** |
| 现在的测试文件 | `test/modules/secret-chat/` 四个 spec 共 **45 条**（`e2e.service` 30 / `conversation-list` 7 / `device-cleanup` 4 / `logout` 4），`test/modules/keys/keys.service.spec.ts` **14 条** |

四个数字四个来源：**引用这份文档时，看 §16 的章节记录，不看文件头。**

### 3.6 同一批材料里，计数的可靠度并不一致

不要因为一处数字过期就把整批新文档降级。`docs/验收报告.md`（`FX-ACC-001`，V1.0，`适用系统版本 V7.0`，`文档状态 正式`）的验收依据表里写着 `openapi.yaml`「95 个路径」、`docs/ER_DIAGRAM.md`「18 张表」、16 个数据库迁移、`docs/websocket-events.md`「25 类事件」—— **这四项与仓库逐一核对全部成立**；但它同一节写「34 个自动化测试套件、336 条用例」，而 `test/**/*.spec.ts` 现在是 **30 个** 文件。

结论是分层而不是一刀切：

- **结构类计数**（路径数、表数、迁移数、事件数）只要有人真去数过就很稳，可以直接引用后抽查两项；
- **测试类计数**（套件数、用例数）随每次提交变化，任何文档里的都是快照，只信 `test/` 目录本身；
- **带文档编号 / 版本 / 「基线」「正式」状态**的行，是"这份材料被认真写过"的强信号，但它不等于"今天仍然准"。

### 「客户端侧」与「未实现」的区分

`docs/` 里最容易误导的不是错误信息，而是**看起来像服务端能力、其实只是客户端义务或干脆没做**的东西。判断方法只有一个：在 `src/` 里搜对应的路由或字段。

- **客户端义务**：`openapi.yaml` 与 `docs/websocket-events.md` 描述的是契约，不是实现。例如焚毁消息推送体经过 `maskBurnMessage()` 后 `content` / `cipher_text` 全为 `null`、只带 `is_blurred: true` —— 服务端保证不泄露，但"渲染占位卡而不是正文"是客户端的责任。
- **没有推送信号的新字段**：`e2e_other_device`（V7.2）、`unread_count` 这类只在 REST 响应里算出来的派生值没有 WS 事件，刷新时机由客户端决定（收到 `conversation:updated` / 进会话列表页时重拉）。文档里看到"字段"先问一句"它靠什么失效"。
- **只做了一半**：`docs/E2E_ENCRYPTION.md` 文件头写「状态：服务端 ✅ 已就绪 | 客户端：待前端实现」。这类状态行是可信度最高的信号之一，应优先于正文里的流程图。通话文档组同理：`docs/CALL_ENCRYPTION.md` §13 把 `callCrypto.js` 标为 ⏳（前端仓库实现），本仓库只提供契约。
- **服务端显式开的明文例外**：私密会话（`e2e_mode=1`）强制加密发送，但 `message.service.ts` 对 `params.type === 'call'` 豁免了 `E2E_ENCRYPTION_REQUIRED`，所以挂断后写入的通话摘要是明文（只有时长与状态，不含用户内容）。`docs/CALL_ENCRYPTION.md` §8「私密会话不做额外加密」与此一致 —— 但它是**一个被写进代码的例外**，不能反推成"私密会话里可以发明文"。
- **设计稿里的流程**：`docs/BURN_V2_DESIGN.md` 标着「状态：待确认」，它的问题清单与目标是把当时（2026-10）的代码当作待改对象；今天的 `message.service.ts` / `burn.scheduler.ts` 早已换了一轮。把设计稿当现状读，会得出"物理删除、无审计"这类早已不成立的结论。
- **同名能力的两套实现**：群主转让的注释写着「原 owner 降为 admin」，`docs/ER_DIAGRAM.md` 也把 `role` 写成 `owner|admin|member`，但 `ConversationMember.role` 的类型是 `MemberRole = 'owner' | 'member'`，`group.service.ts` 实际写入的是 `role: 'member'`；`admin` 在本仓库只存在于 `AppUser.role`（系统管理员）。**注释与文档里的角色词都不等于数据库枚举值**，这类"语义上对、字面上错"的描述要按实体定义核。

## 四、怎么用这套顺序做一次核对

1. **先定问题属于哪一层**：是"现在会怎么运行"（找源码）、"应该怎么改"（找 `AGENTS.md`）、还是"对外怎么承诺"（找 `openapi.yaml`）。
2. **对文档里出现的每个标识符（路由、字段、事件名、错误码、文件名）做一次存在性搜索**。搜不到就是过期的第一候选；连文档头部的关联链接也要搜（`SECURITY_AUDIT_E2E_BURN.md` 就是这么发现从未落地的）。
3. **数据模型类文档要逐列核实体**。`docs/ER_DIAGRAM.md` 这种 schema 快照，表级结论（18 张表、0 外键、uuid 主键、`uk_e2e_pair`）可以直接用，但每个枚举值（`MemberRole`、`CallState`、`MessageType`）与"主键怎么生成"必须打开对应的 `*.entity.ts` 看一眼 —— 这一层的错不会让 ER 图变得无用，却会让按图建表或写权限判断的人踩坑。
4. **看文档头的状态行与日期，并且把文件头摘要单独降级**。`状态：待确认`、`待前端实现`、`2026-11-13 快照`、`版本：v1.1（已实现）` 四种含义完全不同；同一天的状态表里，「✅ 有文件」通常可靠，「单测 15 条」这类计数不可靠。**文件头最旧、章节内的实现记录次新、追加的 V7.x 小节最新**。
5. **重数任何计数**。接口数：`openapi.yaml` 里 tag 数（22）与各方法的行数（`get` 48 / `post` 41 / `delete` 10 / `put` 6 / `patch` 3 = 108）各数一遍；事件数：`WS_EVENTS` 的键数（25）；测试数：`test/**/*.spec.ts` 的文件数与 `it(` 的条数（注意 `split(` 里的 `it(` 会误命中）。文档写 47 / 34 / 15 / 16+13，真值分别是 108 操作 / 30 套件 / 21+6 条 / 45+14 条。
6. **跑测试而不是读注释**。`node node_modules/jest/bin/jest.js --ci --runInBand --coverage=false`（必须串行，Windows 上并发会 spawn EPERM）。测试覆盖面见 [测试策略](test-strategy.md)；通话一组可直接看 `test/modules/call/`（`call.service.spec.ts` 21 条、`turn.service.spec.ts` 6 条），它们锁死了上面那些文案与降级语义。
7. **对既有环境做一次冒烟**。`sh scripts/test-rehearsal.sh --no-write` 用 `curl` + `docker` 检查健康、登录、历史、搜索降级与容器内实际表结构 —— 它验证的是**部署中的那份产物**，比读仓库更能回答"线上到底是什么版本"。

最后一条尤其重要：`openapi.yaml` 不会被打进镜像（`Dockerfile` 的 `COPY` 白名单里只有 `dist`、`node_modules`、`package.json`），所以生产上 `/api-docs` 展示的很可能不是仓库里那份中文完整版契约（95 路径 / 108 操作），而是 `DocumentBuilder` 现场生成、版本号写着 `2.0.0` 的那一份。**部署产物与仓库文档之间的差异，是这套优先级之外的另一层不确定性。**

## 相关页面

- [测试策略](test-strategy.md) — 单测覆盖的边界、串行要求与测试替身的选择
- [持久化模型](../architecture/persistence-model.md) — 18 张表、0 外键、uuid 主键与生成列 `e2e_pair_key` 的源码视图
- [会话、群组与频道](../architecture/conversations-groups-channels.md) — `e2e_other_device`（V7.2）与会话列表批量查询的实现
- [迁移与表结构变更](../operations/migrations-and-schema.md) — `AGENTS.md` 迁移铁律与 `docs/migration-*.sql` 历史遗留的具体关系
- [私密会话生命周期](../workflows/secret-chat-e2e.md) — 关闭即物理删除、`e2e-close-all` 与退出登录联动
- [通话信令](../workflows/call-signaling.md) — 通话接口、状态机与 WS 事件的实际实现（文档 §4/§5 的源码侧）
- [TURN / STUN 与 coturn](../integrations/turn-stun-coturn.md) — `TURN_URLS` 默认为空、`turn_enabled=false` 降级与 coturn 部署的关系
- [快速开始](../quickstart.md) — 本页优先级在文档地图里的位置
- [部署与发布](../operations/deployment.md) — 镜像里缺什么、`test-rehearsal.sh` 怎么冒烟
- [配置与环境变量](../operations/configuration.md) — 文档与 `.env.example`、compose、源码默认值冲突时的取值规则
