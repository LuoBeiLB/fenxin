# 文件

- [离线推送 — 极光集成、脱敏规则与离线判定](push-jpush.md) - 后端如何通过极光 REST 直连给离线用户发 Android 通知：开关与配置、前后端必须逐字一致的 alias 清洗、基于 devices.is_online 的离线筛选、焚毁/加密/私密会话的内容红线，以及推送失败绝不影响发消息的非阻塞契约。
- [附件与存储 — 本地上传、sharp 缩略图与 OSS 降级链路](upload-and-storage.md) - POST /upload 的完整存储链路：multer 磁盘落盘与 50MB/30 次限流、sharp 生成 480 宽 webp 缩略图、ali-oss 内网上传与外网签名 URL、成功后清理本地副本、任一步失败回退本地 /uploads/，以及双上传原图回填和焚毁阶段的附件物理删除。
- [客户端集成契约 — WS 握手、事件消费与对外 API 面](websocket-clients.md) - 客户端要接入焚信需要遵守的外部契约：socket.io 的连接参数与握手鉴权、事件名与 payload 的前端镜像要求、各类事件必须如何渲染（马赛克、墓碑、设备房间），以及 REST 基址、响应封套、OpenAPI 文档面与版本自检接口。
