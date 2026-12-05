# 文件

- [初始化与管理后台 — 种子管理员、账号生命周期、强制下线与审计](bootstrap-and-admin.md) - 运维视角的启动与管理端手册：SeedService 如何在首次部署时产出唯一入口管理员并强制改密；开通/重置/停用/注销账号的实际副作用顺序（先回收设备绑定的私密会话、再批量删设备行吊销令牌、再失效鉴权缓存、最后落审计，注销还级联解散群主群）；管理端强制下线设备的完整链路与它和用户自助下线的差异；AdminModule/AccountModule 的模块边界与暴露面，以及审计非阻断契约和设计文档与实现的偏差。
- [配置与环境变量 — 认证策略、设备上限、私密会话与运行参数](configuration.md) - 按子系统编目本服务读取的每个环境变量，给出默认值、源码里的读取文件与函数、非法值回退方式，以及改动对登录、设备淘汰、私密会话、推送、通话与数据生命周期的影响，并标出 .env.example 与代码/compose 的偏差。
- [部署与发布 — Docker 构建、健康检查与运行时形态](deployment.md) - 本服务的镜像如何分两阶段构建（builder/runner、npm ci、非 root、tini）、docker-compose 定义的两个服务与卷/网络/健康依赖拓扑、coturn 为何完全在 compose 之外、compose 与 .env.example 在密钥必填/DB_SYNC/SWAGGER_ENABLED/通话变量等处的实际差异，以及健康探针、端口与反代假设、日志输出模式、V7.0 发布中「16 个迁移先于镜像」的排序约束、回滚边界与冒烟脚本的已知过期断言。
- [数据库迁移 — 幂等迁移规范、执行与生产回填](migrations-and-schema.md) - 本服务如何用 TypeORM 迁移独占表结构所有权：当前 16 个迁移的命名与 13 位时间戳约定、强制的 information_schema 幂等探测（以最后一个 AddCalls 为例）、down() 与分批回填要求、CLI DataSource 与运行时 DataSource 的差异、typeorm_migrations 记账与 DB_SYNC 事故的真实后果及自愈方式，以及从未跑过迁移的生产库如何执行、验证与回滚。
