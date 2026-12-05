# 文件

- [会话、群组与频道 — 去重、成员模型、双语义解散与按设备可见的会话列表](conversations-groups-channels.md) - 私聊/群/频道共用 conversations 时的创建去重、成员角色与两条解散语义，并说明 V7.2 会话列表如何用固定条数的 SQL 完成设备可见性过滤、未读聚合与 e2e_other_device 角标。
- [持久化模型 — 实体、索引与两阶段销毁的数据形态](persistence-model.md) - 把 TypeORM 实体映射到 MySQL 表与关系，说明每个索引服务于哪条查询路径（焚毁扫描、purge 扫描、FULLTEXT 搜索、通话信令扫描、e2e 状态、设备唯一性），记录墓碑/确认/回执三类数据如何支撑两阶段销毁，以及 calls 表刻意不存什么、其实体装饰器与迁移在索引形状上的偏差。
- [实时事件 — 房间模型、事件目录与设备级推送语义](realtime-events.md) - 焚信服务端唯一的 WebSocket 出口：socket.io 握手鉴权、user/device 双房间的选择规则（私密会话与通话为何只走 device 房间）、25 个服务端→客户端事件的目录与目标设备，以及「推送失败只记日志、绝不污染 REST」的隔离不变量。
- [请求管线 — bootstrap、全局守卫链、鉴权缓存与异常封套](request-pipeline.md) - 一次 REST 请求在 NestJS 侧的完整路径：main.ts 的 bootstrap 装配、ThrottlerGuard → JwtAuthGuard → RolesGuard 的全局守卫链、AuthCacheService 的 30s 缓存与「写操作 → 主动失效」对照表，以及 TransformInterceptor / HttpExceptionFilter 的成功与异常封套（响应里的 code 永远是 HTTP 状态码）。
- [系统概览 — 单体进程、模块依赖图与三条跨模块协作通道](system-overview.md) - 焚信后端的运行形态（单进程同时承载 REST、WebSocket、Cron 与管理端）、AppModule 的模块依赖图与「无循环依赖」约束、三条跨模块协作通道，以及设备生命周期等强制联动点为何决定了模块图形状、单实例假设在哪里会碎。
