# 文件

- [知识分层与可靠度 — 证据优先级与文档过期清单](knowledge-map.md) - 当文档、测试与代码说法不一致时该信谁：本仓库的证据优先级（源码 > 测试 > AGENTS.md 规则 > openapi.yaml > docs/ 设计记录 > OpenWiki），已逐条核实的过期声明（通话文档组 + openapi.yaml 真实规模 108 操作 / 22 tag），schema 的权威转述 docs/ER_DIAGRAM.md（18 张表、0 个外键），以及已修复故不再算过期的条目（e2e_other_device 已同步进 E2E_SECRET_CHAT.md §6.3.1 与 详细设计.md）。
- [测试策略 — 单层 Jest 单测、替身风格与覆盖盲区](test-strategy.md) - 本仓只有一层 Jest + ts-jest 单元测试：不连 MySQL / Redis，靠替身 repository、替身 DataSource 与调用次序断言撑起业务分支；说明顺序约束与"查询次数"这类无 DB 验证手法、构造函数位置参数引发的连锁修改，以及必须 --runInBand 的验证命令与明确的未覆盖边界。
