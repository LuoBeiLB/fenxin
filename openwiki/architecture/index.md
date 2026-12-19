# 文件

- [会话、群组与频道 — 会话模型、角色与解散语义](conversations-groups-channels.md) - 会话域的整体模型：私聊按「共同 private 会话」去重、会话列表的设备可见性与 V7.2 固定次数批量查询（含 e2e_other_device 角标）、群主唯一管理模型与管理员跨群旁路、频道纯广播与订阅生命周期、「群主解散（消息焚毁）」与「管理员强制解散（留痕保留）」两条解散语义，以及账号停用/注销时的私密会话回收与群组级联解散。
- [持久化模型 — 实体、索引与两阶段销毁的数据形态](persistence-model.md) - 把 TypeORM 实体映射到 MySQL 表与关系，说明每个索引服务于哪条查询路径（焚毁扫描、purge 扫描、FULLTEXT 搜索、通话信令扫描、e2e 状态、设备唯一性），记录墓碑/确认/回执三类数据如何支撑两阶段销毁，以及 calls 表刻意不存什么、其实体装饰器与迁移在索引形状上的偏差。
- [实时事件网关 — socket.io 房间模型与事件契约](realtime-events.md) - 焚信服务端唯一的 WebSocket 出口：握手鉴权复用 JWT 语义、user/device 双房间模型、按领域分组的服务端→客户端事件目录（含 5 个 call:* 通话信令事件及其设备定向规则），以及「推送失败绝不影响 REST」的隔离规则。
- [请求管线 — 全局守卫、缓存失效与吊销语义](request-pipeline.md) - 服务端所有 HTTP 接口共享的横切层：AppModule 注册的「限流 → JwtAuthGuard → RolesGuard → 响应封套 → 异常封套」顺序，JWT 守卫按设备行是否仍存在做实时吊销，以及 AuthCacheService 30s TTL 的逐条失效清单（单条 vs 全用户）、refresh 不受缓存影响的差异与管理员 forceOfflineDevice 尚不失效缓存的缺口。
- [系统概览 — NestJS 单体、模块边界与运行时拓扑](system-overview.md) - 焚信服务端如何被组装成一个 NestJS 单体：AppModule 的依赖图与全局提供者链（限流 → JWT → 角色 → 封套 → 异常）、main.ts 的 bootstrap 顺序（/api/v1 前缀、ValidationPipe、CORS、Swagger）、@Global 共享模块、模块间 12 条单向 imports 依赖边与「禁止成环」约束（E2eModule 现被 Auth/Account/Admin 三个删除设备入口共同依赖）、无外键无队列的持久化前提、进程内定时任务（含通话超时清扫），以及「单实例」这一隐含前提在多实例部署下具体会碎在哪里。
