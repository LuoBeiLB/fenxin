# 文件

- [知识分层与可靠度 — 源码 / 测试 / 契约 / 设计文档的优先级](knowledge-map.md) - 当文档、测试与代码说法不一致时该信谁：本仓库的证据优先级（源码 > 测试 > AGENTS.md 规则 > openapi.yaml > docs/ 设计记录 > OpenWiki），以及已逐条核实的过期声明，覆盖通话文档组、ER_DIAGRAM.md 的实体/迁移核对与 openapi.yaml 的真实规模。
- [测试策略 — 套件分布、替身边界与不可退让的断言](test-strategy.md) - 本仓 34 个 spec 的分布与 Jest + ts-jest 配置、以替身 repository 与顺序 QueryBuilder 结果为核心的 DB-free 范式、必须由测试锁死的行为不变量（删除设备前回收私密会话、会话列表字段与查询次数、通话信令与 TURN 降级）、构造函数位置参数引发的连锁修改，以及必须 --runInBand 的验证命令与明确的未覆盖边界。
