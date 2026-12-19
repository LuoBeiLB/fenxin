# 文件

- [离线推送 — 极光集成、脱敏规则与离线判定](push-jpush.md) - 后端如何通过极光 REST 直连给离线用户发 Android 通知：开关与配置、前后端必须逐字一致的 alias 清洗、基于 devices.is_online 的离线筛选（同一状态位也决定通话被叫设备）、焚毁/加密/私密会话的内容红线、通话记录落入默认分支的锁屏暴露面，以及推送失败绝不影响发消息的非阻塞契约。
- [TURN/STUN 与通话媒体路径 — ICE 凭据签发与 coturn 对接](turn-stun-coturn.md) - 后端在通话媒体平面上只做一件事——用 TURN_SECRET 现算 coturn use-auth-secret 兼容的临时凭据并下发 ICE 服务器列表；本页说明凭据格式、四种配置状态下的降级矩阵（未配置返回 200 且 turn_enabled=false，而非 503）、不内置第三方 STUN 的安全红线，以及 coturn 侧必须匹配的 static-auth-secret、中继端口段、external-ip、TLS 5349 与 WSL2 NAT 约束。
- [附件与存储 — 本地上传、sharp 缩略图、OSS 外置存储与通话数据边界](upload-and-storage.md) - POST /upload 的完整存储链路：multer 磁盘落盘与 50MB/30 次限流、sharp 生成 480 宽 webp 缩略图、ali-oss 内网上传与外网签名 URL、成功后清理本地副本、任一步失败回退本地 /uploads/，双上传原图回填、焚毁阶段的附件物理删除（含私密会话 hardDelete 的先后顺序），以及通话媒体与 SDP/ICE 信令永不进入该链路的边界。
- [客户端集成契约 — WS 握手、事件消费与对外 API 面](websocket-clients.md) - 客户端接入焚信必须遵守的外部契约：socket.io 握手鉴权与房间、25 个事件名与 payload 的镜像要求、device:removed / session:conflict 的全部发射点与收端建议、会话列表 V7.2 的 e2e_other_device 角标、五个 call 信令事件的处理顺序（先验 fp_mac 再 setRemoteDescription）、/calls REST 面与限流，以及 openapi.yaml（3.0.0）作为契约记录的边界与已知错位。
