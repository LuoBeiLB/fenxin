---
type: reference
title: 知识分层与可靠度 — 源码、测试与设计文档的分工
description: 当文档、测试与代码说法不一致时该信谁：本仓库的证据优先级顺序（源码 > 测试 > AGENTS.md 规则 > openapi.yaml > docs/ 设计记录 > OpenWiki），以及 docs/ 里已确认的过时声明与「客户端侧 / 未实现」声明的具体例子。
tags: [documentation, evidence, precedence, docs-drift, agents-md, openapi, testing]
verified:
  - by: openwiki/0.9.0
    at: 2026-11-10T06:51:51.918Z
sources:
  - id: openwiki-source-8037e2358a2c4f9b2c722a11
    resource: repo://AGENTS.md
  - id: openwiki-source-bb1ebe868e35e9e500714501
    resource: repo://Dockerfile
  - id: openwiki-source-ae740af8b1073587224106b4
    resource: repo://docs/BURN_SETTING_FLOW.md
  - id: openwiki-source-c5ab4ef30d14635e50d7f0da
    resource: repo://docs/BURN_V2_DESIGN.md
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
  - id: openwiki-source-a39dfe66e805481e16f75169
    resource: repo://docs/migration-20260827.sql
  - id: openwiki-source-33aa0746cce4ff69ee8b6b8b
    resource: repo://docs/PUSH_JPUSH.md
  - id: openwiki-source-50e7d5b0c919fbaedb622245
    resource: repo://docs/TEST_REHEARSAL.md
  - id: openwiki-source-61e4a7ebebd58424d9453a8a
    resource: repo://docs/websocket-events.md
  - id: openwiki-source-2af3421ebc474ea55fea8a3b
    resource: repo://openapi.yaml
  - id: openwiki-source-23775c3de52f3ab95a13cb8b
    resource: repo://README.md
  - id: openwiki-source-9754f7785330fb96bf413760
    resource: repo://src/entities/app-user.entity.ts
  - id: openwiki-source-290ed920686aef447d5abcbe
    resource: repo://src/entities/conversation-member.entity.ts
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
  - id: openwiki-source-62cfa5c0afb9ce29090f99b5
    resource: repo://src/modules/admin/admin-settings.controller.ts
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
  - id: openwiki-source-86c6b7e419c19ffc55c012dd
    resource: repo://test/modules/message/encrypted-send.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-11-10T06:51:51.918Z" }
---

# 知识分层与可靠度 — 源码、测试与设计文档的分工

这个仓库的文档量很大（`docs/` 20 余份、`openapi.yaml` 33 万字节、`AGENTS.md` 248 行、`README.md` 一份功能清单，外加一层 OpenWiki）。这些文档**不是同一时刻、同一可靠度写成的**：有的描述上线后的实现，有的描述上线前的设计意图，有的描述前端应该怎么改。本页给出一份固定的优先级，并在后半段列出几处已经核实过的「文档与源码不一致」的具体例子 —— 它们是这套优先级得以成立的证据，也是新人最容易踩的坑。

## 一、优先级顺序

遇到两份材料冲突时，按下列顺序裁决，**下层的说法一律让位**：

| 序 | 材料 | 它是什么 | 何时可以让位 |
| --- | --- | --- | --- |
| 1 | `src/**` 源码 | 运行时行为的唯一事实 | 从不 |
| 2 | `test/**` | 团队**期望**的行为，并被 CI 强制（`--runInBand`） | 只有当测试本身过期（此时是 bug，要修测试） |
| 3 | `AGENTS.md` | 团队规则（迁移铁律、兼容性策略、测试要求、文档同步义务） | 从不 —— 它是"应该怎么做"的规范，不是现状描述 |
| 4 | `openapi.yaml` | 手工维护的 REST 契约，按 `main.ts` 的加载顺序优先展示 | 需要按源码核对（历史上有漏同步） |
| 5 | `docs/*.md` 设计文档 | 设计意图 + 当时的实施清单 | 随时：文档写完代码还会动 |
| 6 | OpenWiki `openwiki/**` | 派生的导航层（含本页） | 随时，且刷新滞后于源码 |

三条推论值得背下来：

- **源码 > 测试**：测试失败时先怀疑测试。例如 `test/modules/message/encrypted-send.spec.ts` 全部用 `jest.fn` 替身 repository 且「不接 DB」，它证明的是 `sendMessage` 的加密字段强校验逻辑，而不是数据库里真的写进了什么。
- **`AGENTS.md` 不是现状快照**：它规定"任何表结构变更都必须写成迁移文件"，而 `docs/` 里仍躺着 9 个手工执行的历史 SQL，`README.md` 也在教 `mysql < docs/migration-*.sql`。规则说不行，历史遗留物还在 —— 二者并不矛盾，规则是给**新改动**用的。
- **团队明确宣布不做兼容**，所以文档里"待兼容 / 双写 / 旧客户端分支"的说法默认已经过期。`AGENTS.md` §2 写死：前端与后端同版本发版，允许直接改接口结构、直接删接口、直接删表字段，唯一红线是登录 → 设备注册 → 会话列表 → 发消息 → 收消息 → 已读 → 拉历史 → 退出登录这条链路。

```mermaid
flowchart TD
    Q["文档与代码冲突"] --> S{"src/ 里是怎么实现的"}
    S -->|"有明确实现"| ANSWER["以源码为准，文档记为过期"]
    S -->|"与 test/ 冲突"| T["修测试，或修代码 —— 不是改文档"]
    S -->|"行为被 AGENTS.md 规定"| A["以 AGENTS.md 为准，源码视为违规"]
    S -->|"承诺但找不到实现"| C["标记为「未实现 / 客户端侧」，不要当能力"]
```

## 二、`docs/` 的类目：先看标题的「状态行」

不要逐个文件去背，按**文档类型**判断它的可靠度即可：

| 类目 | 代表 | 可靠度 |
| --- | --- | --- |
| 协议 / 契约说明 | `docs/E2E_ENCRYPTION.md`、`docs/websocket-events.md`、`docs/DEVICE_UA.md` | 高，但仍需与 `src/modules/events/events.types.ts`、守卫与解析器对照 |
| 实施记录（带日期与状态） | `docs/ENGINEERING_BACKEND.md`、`docs/ENGINEERING_ADMIN.md` | 高 —— 它们写的是"已完成 + 与设计的差异" |
| 设计稿 | `docs/BURN_V2_DESIGN.md` 等 `*_DESIGN.md` | 中低：文件头常常就是"状态：**待确认**"，其中的问题清单（P1…P6）描述的是**当时**的坏味道，多数已被后续版本修掉 |
| 前端 / 客户端对接指南 | `docs/ENGINEERING_FRONTEND.md`、`docs/TOFU_FRONTEND.md`、`docs/PUSH_JPUSH.md` | 中：描述的是**另一侧**要做的事，服务端可能只提供了一半 |
| 运维流程 | `docs/MIGRATION_RUNBOOK.md`、`docs/DEPLOY_HANDOFF.md`、`docs/TEST_REHEARSAL.md` | 中：流程可用，但里面的数字（迁移条数、表数）随版本漂移 |
| 历史 SQL 归档 | `docs/migration-*.sql` | 仅作应急参考；执行入口是迁移文件 |

判断一份 `docs/` 文档是否"当年写完就没动过"的最快信号，是它引用的接口或字段在今天还存不存在（见下一节的清单）。

## 三、已核实的过期声明

这些不是猜测，每一条都给出源码对照。

| 文档声称 | 源码现状 | 影响 |
| --- | --- | --- |
| `docs/websocket-events.md`：鉴权通过后 socket 自动加入 `user:{userId}`，同一用户多设备同房间；推送目标是会话全体成员的 `user:` 房间 | 每个 socket 同时加入 `user:{userId}` **与** `device:{deviceId}`；私密会话（`e2e_mode=1`）的事件降级为只推 `device:` 房间 | 按"只有 user 房间"做客户端，会漏掉私密会话的推送 |
| `docs/websocket-events.md`：原生 App 是 **React Native** | `README.md` 的「相关仓库」写的是 `fenxin-app`（React Native），而 `docs/ENGINEERING_FRONTEND.md`、`docs/PUSH_JPUSH.md`、`docs/BURN_V2_DESIGN.md` 写的是 `fenxin`（**Vue 3 + Capacitor**）；`src/modules/events/events.types.ts` 的文件头又指向 `fenxin-app/src/services/ws.ts` | 三处互斥，只能以对接方的实际仓库为准；本仓库不包含前端代码，无法自证 |
| `docs/ENGINEERING_ADMIN.md` §3.5：`PUT /admin/settings/retention { "ack_fallback_days": 30 }` | `src/modules/admin/` 里没有任何 `Put` / `Delete` / `Patch` 装饰器，只有 `@Get('settings/retention')`；同一文档 §0 自己写着「未实现」 | 同一份文档内部的示例接口与实施状态互相矛盾，**示例在前、更正在后**，只读示例就会写错前端 |
| `docs/BURN_SETTING_FLOW.md` ④：发送时**不再传** `burn_ttl_seconds` | `SendMessageDto` 仍接受 `burn_ttl_seconds` / `destroy_at`，且传了就按消息级覆盖；不传才由 `BurnSettingService.resolveTtlForSend()` 按「按人设置 → 会话设置 → 全局默认」解析 | 文档说的是"前端不用传"，源码说的是"传了以你为准" —— 权限边界完全不同 |
| `docs/ENGINEERING_FRONTEND.md`：`/receipt` 之外还有一份 `readers` 聚合 | `GET /messages/:id/readers` 已删除（V6.9），能力并入 `GET /messages/:id/receipt`（每条回执带 `is_sender`），`scripts/test-rehearsal.sh` 因此把「`readers` 必须返 404」列为检查项 | 调 `readers` 直接 404；`docs/ENGINEERING_BACKEND.md` 有正确记录 |
| `src/main.ts` 的 Swagger 分支注释：`openapi.yaml` 是「34 个接口逐字段描述」 | `README.md` 说 47 接口 / 13 分组，`openapi.yaml` 本体是 33 万字节、7000 余行 | 接口条数这类计数在任何一处都不可信，**以 `openapi.yaml` 的分组为准自己数** |
| `README.md`「老库升级」：`mysql < docs/migration-20260827.sql` | 该做法属于 v4 之前；文件中提到的 `user_keys` 表已被迁移 `DropUserKeys1768200002000` 删除 | 照抄会得到一套与实体不匹配的表 |
| `README.md`：快速开始「首次部署：`.env` 设 `DB_SYNC=true` 启动一次自动建表」 | 与 `AGENTS.md` §3.4「`DB_SYNC` 必须为 false」及 `operations/configuration.md` 的结论冲突；实测同步模式会删掉迁移建的索引与生成列 | 首次建库的临时例外，**不能被理解成常规选项** |

### 「客户端侧」与「未实现」的区分

`docs/` 里最容易误导的不是错误信息，而是**看起来像服务端能力、其实只是客户端义务或干脆没做**的东西。判断方法只有一个：在 `src/` 里搜对应的路由或字段。

- **客户端义务**：`openapi.yaml` 与 `docs/websocket-events.md` 描述的是契约，不是实现。例如焚毁消息推送体经过 `maskBurnMessage()` 后 `content` / `cipher_text` 全为 `null`、只带 `is_blurred: true` —— 服务端保证不泄露，但"渲染占位卡而不是正文"是客户端的责任。
- **只做了一半**：`docs/E2E_ENCRYPTION.md` 文件头写「状态：服务端 ✅ 已就绪 | 客户端：待前端实现」。这类状态行是可信度最高的信号之一，应优先于正文里的流程图。
- **设计稿里的流程**：`docs/BURN_V2_DESIGN.md` 标着「状态：待确认」，它的问题清单与目标是把当时（2026-10）的代码当作待改对象；今天的 `message.service.ts` / `burn.scheduler.ts` 早已换了一轮。把设计稿当现状读，会得出"物理删除、无审计"这类早已不成立的结论。
- **同名能力的两套实现**：群主转让的注释写着「原 owner 降为 admin」，但 `ConversationMember.role` 的类型是 `'owner' | 'member'`，实际写入的是 `role: 'member'`；`admin` 在本仓库只存在于 `AppUser.role`（系统管理员）。**注释里的角色词不等于数据库枚举值**，这类"语义上对、字面上错"的描述要按实体定义核。

## 四、怎么用这套顺序做一次核对

1. **先定问题属于哪一层**：是"现在会怎么运行"（找源码）、"应该怎么改"（找 `AGENTS.md`）、还是"对外怎么承诺"（找 `openapi.yaml`）。
2. **对文档里出现的每个标识符（路由、字段、事件名、错误码）做一次存在性搜索**。搜不到就是过期的第一候选。
3. **看文档头的状态行与日期**。`状态：待确认`、`待前端实现`、`2026-10-20 已完成` 三种含义完全不同。
4. **跑测试而不是读注释**。`node node_modules/jest/bin/jest.js --ci --runInBand --coverage=false`（必须串行，Windows 上并发会 spawn EPERM）。测试覆盖面见 [测试策略](test-strategy.md)。
5. **对既有环境做一次冒烟**。`sh scripts/test-rehearsal.sh --no-write` 用 `curl` + `docker` 检查健康、登录、历史、搜索降级与容器内实际表结构 —— 它验证的是**部署中的那份产物**，比读仓库更能回答"线上到底是什么版本"。

最后一条尤其重要：`openapi.yaml` 不会被打进镜像（不在 `Dockerfile` 的 `COPY` 白名单里），所以生产上 `/api-docs` 展示的可能根本不是仓库里那份中文完整版文档。**部署产物与仓库文档之间的差异，是这套优先级之外的另一层不确定性。**

## 相关页面

- [测试策略](test-strategy.md) — 单测覆盖的边界、串行要求与测试替身的选择
- [迁移与表结构变更](../operations/migrations-and-schema.md) — `AGENTS.md` 迁移铁律与 `docs/migration-*.sql` 历史遗留的具体关系
- [部署与发布](../operations/deployment.md) — 镜像里缺什么、`test-rehearsal.sh` 怎么冒烟
- [配置与环境变量](../operations/configuration.md) — 文档与 `.env.example`、compose、源码默认值三者冲突时的取值规则
