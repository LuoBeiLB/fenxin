# 文件

- [会话、群组与频道 — 会话列表查询计划、群主权限、双语义解散与广播模型](conversations-groups-channels.md) - 除私密会话之外的会话域：私聊去重、会话列表的固定查询数计划（V7.2 批量对端查询、单条未读聚合、MySQL 可移植排序、e2e_other_device 角标与设备维度字段）、群组成员与「群主唯一」管理模型、系统管理员跨群旁路、群主转让与主动退群、频道广播与订阅生命周期，以及「群主解散（消息焚毁）」与「管理员强制解散（留痕保留）」两条解散语义。
- [持久化模型 — 实体、索引与两阶段销毁的数据形态](persistence-model.md) - 把 TypeORM 实体映射到 MySQL 表与关系，说明每个索引服务于哪条查询路径（焚毁扫描、purge 扫描、FULLTEXT 搜索、通话信令扫描、e2e 状态、设备唯一性），记录墓碑/确认/回执三类数据如何支撑两阶段销毁，以及 calls 表刻意不存什么、其实体装饰器与迁移在索引形状上的偏差。
- [实时事件网关 — socket.io 房间模型与事件契约](realtime-events.md) - 焚信服务端唯一的 WebSocket 出口：握手鉴权复用 JWT 语义、user/device 双房间模型、按领域分组的服务端→客户端事件目录（含 5 个 call:* 通话信令事件及其设备定向规则），以及「推送失败绝不影响 REST」的隔离规则。设备治理事件（single 踢人、设备数超限淘汰、管理端强制下线）一律先把被处置设备的私密会话回收、再删设备行、最后才推送 session:conflict / device:removed。
- [请求管线 — 鉴权、限流、响应封套与错误码](request-pipeline.md) - 服务端所有 HTTP 接口共享的横切层：AppModule 注册的守卫/拦截器/过滤器顺序、每 IP 限流与 @Throttle 逐路由收紧（含 /calls 各端点的 10/30/200/6/120 限额）、身份与设备 ID 只来自 JWT、ValidationPipe 层的 DTO 尺寸上限、{code:0} 成功封套与 {code:<httpStatus>} 错误封套，以及 AuthCache 的 30s 窗口、主动失效钩子与「设备行存在性即令牌有效性」决定的删除顺序。
- [系统概览 — NestJS 单体、模块边界与运行时拓扑](system-overview.md) - 焚信服务端如何被组装成一个 NestJS 单体：AppModule 的依赖图与全局提供者链（限流 → JWT → 角色 → 封套 → 异常）、main.ts 的 bootstrap 顺序（/api/v1 前缀、ValidationPipe、CORS、Swagger）、@Global 共享模块、12 条跨模块单向依赖（含 Auth/Account/Admin 三处 import E2eModule 的设备清理路径）、进程内定时任务（含通话超时清扫），以及「单实例」这一隐含前提在多实例部署下具体会碎在哪里。
