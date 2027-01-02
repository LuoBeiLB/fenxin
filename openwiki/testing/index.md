# 文件

- [知识分层与测试地图 — 证据优先级、文档漂移与 spec → 不变量索引](knowledge-map.md) - 当文档、测试与代码说法不一致时该信谁：本仓库的证据优先级（源码 > 测试 > AGENTS.md 规则 > openapi.yaml > docs/ 设计记录 > OpenWiki）、已逐条核实的过期声明（含通话文档组与发布演练的迁移计数），以及 34 个 spec 各自锁定的不变量与单测未覆盖的边界。
- [测试策略 — Jest 布局、DB-free 单元测试与替身撰写规范](test-strategy.md) - 本仓 Jest + ts-jest 的组织方式、以替身 repository 与顺序 QueryBuilder 结果为核心的 DB-free 范式、通话信令 / TURN / 设备回收 / 会话列表回归用例的具体写法、各服务构造函数位置参数所需的替身形状，以及必须 --runInBand 的验证命令与明确的未覆盖边界。
