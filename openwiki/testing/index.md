# 文件

- [知识分层与可靠度 — 源码、测试与设计文档的分工](knowledge-map.md) - 当文档、测试与代码说法不一致时该信谁：本仓库的证据优先级顺序（源码 > 测试 > AGENTS.md 规则 > openapi.yaml > docs/ 设计记录 > OpenWiki），以及 docs/ 里已确认的过时声明与「客户端侧 / 未实现」声明的具体例子。
- [测试策略 — Jest 布局、DB-free 单元测试与验证命令](test-strategy.md) - 说明本仓的 Jest + ts-jest 配置、spec 文件的两种位置、以替身 repository 为主的 DB-free 单元测试范式、测试环境变量注入、串行执行与 tsc 类型检查门禁，以及 k6 压测脚本的边界。
