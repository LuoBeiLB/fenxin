---
okf_version: "0.2"
---

# 文件

- [Quickstart — 焚信 BurnMsg 后端代码 Wiki 导览](quickstart.md) - 焚信（BurnMsg）NestJS 后端 wiki 的入口页与任务路由图：本服务是什么、四条不可违反的仓库红线（核心链路不可断、不做向后兼容、schema 只走幂等迁移、DB_SYNC=false）、一条横跨三个模块的不变量（每条删除设备行的路径都必须回收该设备绑定的私密会话），以及按任务类型（改消息、加接口、动表结构、调 WS、查推送、做 V7 通话、删设备行、对齐会话列表 V7.2 契约）分流的阅读地图与契约文档指针（openapi.yaml、docs/websocket-events.md、docs/ER_DIAGRAM.md）。

# 目录

- [architecture](architecture/)
- [clients](clients/)
- [concepts](concepts/)
- [integrations](integrations/)
- [operations](operations/)
- [testing](testing/)
- [workflows](workflows/)
