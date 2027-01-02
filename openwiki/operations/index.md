# 文件

- [首次启动与管理端能力 — 初始管理员、账号管理与数据总览](bootstrap-and-admin.md) - 运维视角的启动与管理端手册：SeedService 如何创建唯一入口管理员并强制改密、带外脚本 reset-admin-password.js 的副作用，管理员如何开通/导入/停用/软删除账号（含群主级联解散与设备绑定加密会话回收）、检索消息与焚毁记录、监控在线并强制下线，以及每个管理动作真正删了哪些行、结束了哪些会话、失效了哪些缓存、写了哪条审计。
- [配置与环境变量 — 生效位置、默认值与危险开关](configuration.md) - 按子系统编目本服务读取的全部环境变量（运行环境、MySQL、JWT、CORS、上传与 OSS、焚毁与真删除时序、鉴权缓存、会话策略、在线状态、推送、通话与 ICE/TURN、日志、初始管理员、Swagger），给出默认值、消费位置与解析容错，并说明 DB_SYNC、SWAGGER_ENABLED、CORS_ORIGINS、保留策略开关、AUTH_CACHE_TTL_MS 与 TURN 配置的真实爆炸半径，以及这些变量与「删除设备记录 / 回收私密会话 / 鉴权缓存失效」治理路径的耦合关系。
- [部署与发布 — Docker 构建、健康检查与运行时形态](deployment.md) - 本服务的镜像如何分两阶段构建（builder/runner、npm ci、非 root、tini）、docker-compose 定义的两个服务与卷/网络/健康依赖拓扑、coturn 为何完全在 compose 之外、compose 与 .env.example 在密钥必填/DB_SYNC/SWAGGER_ENABLED/通话变量等处的实际差异，以及健康探针、端口与反代假设、日志输出模式、V7.0 发布中「16 个迁移先于镜像」的排序约束、回滚边界与冒烟脚本的已知过期断言。
- [数据库迁移 — 幂等迁移规范、执行与生产回填](migrations-and-schema.md) - 本服务如何用 TypeORM 迁移独占表结构所有权：当前 16 个迁移的命名与 13 位时间戳约定、强制的 information_schema 幂等探测（以最后一个 AddCalls 为例）、down() 与分批回填要求、CLI DataSource 与运行时 DataSource 的差异、typeorm_migrations 记账与 DB_SYNC 事故的真实后果及自愈方式，以及从未跑过迁移的生产库如何执行、验证与回滚。
