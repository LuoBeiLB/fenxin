# 文件

- [焚毁语义 — 点开才焚、ttl 优先级与消费窗口](burn-semantics.md) - 阅后即焚的时间模型：时长归属发送方、按人/按会话设置的解析优先级与快照、绝对上限 destroy_at、按回执各自计时的 burn_at、音视频消费窗口，以及服务端生成的通话记录为何没有焚毁时钟、在 E2E 会话中为何是明文摘要例外。
- [通话加密边界 — call_key 派生、fp_mac 与「服务端零密钥」](call-encryption-boundary.md) - 通话子系统的安全不变量：call_key 只由双方客户端用 HKDF-SHA256 在本地派生（salt = conversationId:callerEphPub，info = burnmsg-call-v1），fp_mac 与 eph_pub 服务端只存只转，SDP/ICE 是服务端不解析的 AEAD 密文，因此任何密钥、媒体或 TURN 密码都不该出现在服务端的日志、响应与表里。
- [设备与在线态 — 设备记录、心跳在线判定与设备删除的多条路径](devices-and-presence.md) - devices 行既是 JWT 与 WS 握手的鉴权锚点，也是在线状态的唯一数据源：is_online 由 WS socket_count 与心跳 last_active_at 双轨维护、PresenceScheduler 兜底清扫。删除设备行是全系统统一的会话终止原语，现存七条路径（用户下线、退出登录、单点登录踢人、设备数超限淘汰、管理员强制下线、停用账号、注销账号）共享「先回收私密会话再删行」这一条不变量，其余级联（结束通话、删设备公钥、失效鉴权缓存、WS 通知、审计）逐条衰减。
- [私密会话与设备绑定 — 两台设备独占可见、触发式回收与权限矩阵](secret-chat-device-binding.md) - 私密会话就是一条绑定了 devices.id 一对的 conversations 行：e2e_mode=1 加 e2e_state 决定谁能在会话列表、消息读写、销毁确认、全局搜索与通话里看见它，终止一律物理删除该行（没有 closed/rejected/expired 状态）；关闭权限按 trigger 分层（user/logout/device_change 允许同用户任意设备自服务，device_removed/device_gone 走服务端按设备回收，admin 不限），而每一条删除设备记录的路径都必须调 closeSecretChatsBoundTo 回收会话，否则残留行会留下幽灵绑定点并让同对用户再发起撞上 E2E_PAIR_EXISTS。
