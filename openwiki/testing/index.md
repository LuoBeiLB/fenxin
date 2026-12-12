# 文件

- [知识分层与可靠度 — 源码 / 测试 / 契约 / 设计文档的优先级](knowledge-map.md) - 当文档、测试与代码说法不一致时该信谁：本仓库的证据优先级（源码 > 测试 > AGENTS.md 规则 > openapi.yaml > docs/ 设计记录 > OpenWiki），以及逐条重核过的过期声明 —— 含 openapi.yaml 的真实规模（95 路径 / 108 操作 / 22 分组）、docs/ER_DIAGRAM.md 的 18 张表 / 0 外键 / uuid 主键、docs/E2E_SECRET_CHAT.md 的 V7.2 小节、通话文档组与 websocket-events.md 各自的漂移点。
- [测试策略 — Jest 布局、DB-free 替身范式与「先回收再删」的顺序断言](test-strategy.md) - 本仓 Jest + ts-jest 的组织方式、以替身 repository 与顺序 QueryBuilder 结果为核心的 DB-free 单元测试范式、设备删除时用 invocationCallOrder 锁定「先回收加密会话再删设备」的写法、构造函数位置参数变化引发的连锁修改，以及必须 --runInBand 的验证命令与明确的未覆盖边界。
