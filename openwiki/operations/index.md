# 文件

- [首次启动与管理端能力 — 初始管理员、账号管理与数据总览](bootstrap-and-admin.md) - 运维视角的启动与管理端手册：SeedService 如何在首次部署时创建唯一入口管理员并强制改密，管理员如何开通/导入/停用/软删除账号（含群主级联解散），如何检索消息与焚毁记录、监控在线并强制下线、发布公告与 APK，以及 admin 鉴权面、审计非阻断契约与保留策略只读的原因。
- [配置与环境变量 — 生效位置、默认值与危险开关](configuration.md) - 按子系统编目本服务读取的全部环境变量（服务、MySQL、JWT、CORS、上传与 OSS、焚毁与真删除时序、鉴权缓存、会话策略、推送、在线状态、日志、初始管理员、Swagger），给出默认值、在代码里被消费的位置、派生关系与解析容错，并重点说明 DB_SYNC、SWAGGER_ENABLED、CORS_ORIGINS、保留策略开关与 AUTH_CACHE_TTL_MS 的真实爆炸半径。
- [部署与发布 — Docker 构建、健康检查与运行时形态](deployment.md) - 本服务的镜像如何分两阶段构建（builder/runner、npm ci、非 root、tini）、docker-compose 定义的两个服务与卷/网络/健康依赖拓扑、compose 与 .env.example 在 DB_SYNC/SWAGGER_ENABLED/密钥必填等处的行为差异，以及健康探针、端口与反代假设、日志输出模式、发布交接与回滚演练的实际内容。
- [数据库迁移 — 幂等迁移规范、执行与生产回填](migrations-and-schema.md) - 本服务如何用 TypeORM 迁移独占表结构所有权：迁移文件命名与 13 位时间戳约定、强制的 information_schema 幂等探测、down() 与分批回填要求、CLI DataSource 与运行时 DataSource 的差异、typeorm_migrations 记账与 DB_SYNC 事故的真实后果及自愈方式，以及生产执行/验证/回滚流程。
