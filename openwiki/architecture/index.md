# 文件

- [会话、群组与频道 — 会话列表读模型、群主权限与双语义解散](conversations-groups-channels.md) - 会话域的读写模型：V7.2 的会话列表用固定次数的批量查询取代 N+1、私密会话可见性在 SQL 层三态过滤、unread_count 的统计口径与列表上 is_bound_device / peer_device_id / e2e_expires_at / e2e_other_device 的语义；以及「群主唯一」的群角色模型、系统管理员跨群旁路、频道纯广播与订阅生命周期、群主解散（消息焚毁）与管理员强制解散（留痕保留）两条解散语义。
- [持久化模型 — 实体、索引与两阶段销毁的数据形态](persistence-model.md) - 把 TypeORM 实体映射到 MySQL 表与关系，说明每个索引服务于哪条查询路径（焚毁扫描、purge 扫描、FULLTEXT 搜索、通话信令扫描、e2e 状态、设备唯一性），记录墓碑/确认/回执三类数据如何支撑两阶段销毁，以及 calls 表刻意不存什么、其实体装饰器与迁移在索引形状上的偏差。
- [实时事件 —— WebSocket 网关与事件目录](realtime-events.md) - 焚信服务端唯一的 WebSocket 出口与全部服务端→客户端事件：user/device 双房间模型、按领域分组的事件目录，以及登录冲突、设备删除、私密会话与通话信令各自真实的投递房间（含 device:removed 三处发射点的房间不对称）。
- [请求管线 —— 鉴权、限流、封套与缓存](request-pipeline.md) - 服务端所有 HTTP 接口共享的横切层：AppModule 注册的守卫/拦截器/过滤器顺序、每 IP 限流与 @Throttle 逐路由收紧（含 /calls 各端点的 10/30/200/6/120 限额）、身份与设备 ID 只来自 JWT、JwtAuthGuard 每请求校验 devices 行存在性（删设备即吊销 token）而缓存命中时这一校验由 AuthCacheService 主动失效兜住、各写入路径的失效点（改密、重置密码、启停用、删账号、删设备、踢人、设备数淘汰）、以及 {code:0} 成功封套、{code:<httpStatus>} 错误封套与业务错误码字符串的真实语义。
- [系统概览 —— NestJS 单体的组装方式](system-overview.md) - 焚信服务端如何被组装成一个 NestJS 单体：AppModule 的模块依赖图（AccountModule / AdminModule / AuthModule 都 import E2eModule，AuthModule 还依赖 KeysModule 与 CallModule）、APP_GUARD 全局提供者链、main.ts 的 bootstrap 顺序、@Global 共享模块、进程内 @Cron，以及位置参数构造函数如何把跨模块依赖外溢到测试替身与「单实例」前提。
