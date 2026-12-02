# 文件

- [知识分层与可靠度 — 源码 / 测试 / 契约 / 设计文档的优先级](knowledge-map.md) - 当文档、测试与代码说法不一致时该信谁：本仓库的证据优先级（源码 > 测试 > AGENTS.md 规则 > openapi.yaml > docs/ 设计记录 > OpenWiki），以及已逐条核实的过期声明，含通话文档组（CALL_ENCRYPTION / CALL_FRONTEND_REFERENCE / COTURN_SETUP）与 openapi.yaml 的真实规模。
- [测试策略 — Jest 布局、DB-free 单元测试与验证命令](test-strategy.md) - 本仓 Jest + ts-jest 的组织方式、以替身 repository 与顺序 QueryBuilder 结果为核心的 DB-free 范式、通话信令与 TURN 降级用例的具体写法、构造函数位置参数引发的连锁修改，以及必须 --runInBand 的验证命令与明确的未覆盖边界。
