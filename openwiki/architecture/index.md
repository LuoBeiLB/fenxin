# 文件

- [会话、群聊与频道 — 会话列表查询模型与可见性过滤](conversations-groups-channels.md) - 会话域的数据与查询模型：private/group/channel 三类会话的创建与成员模型、会话列表从 N+1 改为固定次数批量查询后的返回字段（unread_count、is_bound_device、peer_device_id、e2e_expires_at、e2e_other_device）与按设备可见性过滤语义，以及群主权限与双语义解散。
- [持久化模型 — 18 张表、无外键约定与删除策略差异](persistence-model.md) - 数据库 schema 的权威说明：18 张表的构成（16 张有实体 + destroy_receipts 仅迁移 + typeorm_metadata 簿记）、uuid 主键与「全库无 FOREIGN KEY、关联靠应用保证」的前提、物理删除/软删除/软解散三类删除策略的落地位置，以及每个索引服务哪条查询路径、两阶段销毁的数据形态与 calls 表刻意不存什么。
- [实时事件网关 — socket.io 房间模型与事件契约](realtime-events.md) - 焚信服务端唯一的 WebSocket 出口：握手鉴权复用 JWT 语义、user/device 双房间模型、以 events.types.ts 为唯一事实来源的事件目录与 payload 映射表，以及登录冲突踢人、设备删除与私密会话关闭三条通知链路的真实注入点。
- [请求管线 — 限流、JWT 设备校验、鉴权缓存与统一响应](request-pipeline.md) - 服务端所有 HTTP 接口共享的横切层：AppModule 注册的守卫/拦截器/过滤器顺序、每 IP 限流与 @Throttle 逐路由收紧（含 /calls 各端点的 10/30/200/6/120 限额）、JwtAuthGuard 如何靠「账号 active + 设备行存在」在每请求吊销 token、AuthCacheService 的 30s 窗口与必须主动失效缓存的业务动作（含目前缺失的一处管理端强制下线），以及 {code:0} 成功封套、{code:<httpStatus>} 错误封套与业务错误码字符串的真实语义。
- [系统总览 — NestJS 模块拓扑、依赖方向与全局管线](system-overview.md) - 焚信服务端作为单个 NestJS 应用的模块拓扑：AppModule 平铺的 24 个模块类、12 条单向跨模块 imports 边（谁 import 谁、为什么），Auth/Account/Admin 三个「删设备」入口为何都反过来源依赖 E2eModule 却不构成循环，以及 HTTP 请求管线（AppModule.providers 的全局守卫/拦截器/过滤器）与 WS 推送管线（@Global EventsModule 的 EventsGateway）在模块图上的落位。
