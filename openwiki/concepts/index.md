# 文件

- [焚毁语义 — 点开才焚、ttl 优先级与消费窗口](burn-semantics.md) - 阅后即焚的时间模型：时长归属发送方、按人/按会话设置的解析优先级与快照、绝对上限 destroy_at、按回执各自计时的 burn_at、音视频消费窗口，以及服务端生成的通话记录为何没有焚毁时钟、在 E2E 会话中为何是明文摘要例外。
- [通话加密边界 — call_key 派生、fp_mac 与「服务端零密钥」](call-encryption-boundary.md) - 通话子系统的安全不变量：call_key 只由双方客户端用 HKDF-SHA256 在本地派生（salt = conversationId:callerEphPub，info = burnmsg-call-v1），fp_mac 与 eph_pub 服务端只存只转，SDP/ICE 是服务端不解析的 AEAD 密文，因此任何密钥、媒体或 TURN 密码都不该出现在服务端的日志、响应与表里。
- [设备与在线状态 — 双轨 is_online、心跳与下线级联](devices-and-presence.md) - devices 行既是 JWT 与 WS 握手的鉴权锚点，也是在线状态的唯一数据源：is_online 由 WS socket_count 与心跳 last_active_at 双轨维护、PresenceScheduler 兜底清扫，而在线判定又直接决定通话能否振铃；删行即吊销，全仓库七条删除入口都必须先回收设备绑定的私密会话，但只有 AuthService.removeDevice 会结束通话、删设备公钥并精准失效鉴权缓存。
- [私密会话与设备绑定 — e2e_mode/e2e_state 的可见性、设备级隔离与跨设备角标](secret-chat-device-binding.md) - 私密会话就是一条绑定了 devices.id 一对的 conversations 行，e2e_mode=1 加 e2e_state 决定谁能在会话列表、消息读写、销毁确认、全局搜索与通话里看见它；因为 active 会话对本设备压根不可见，跨设备角标改按对端用户聚合（e2e_other_device）；终止一律物理删除该行，因此没有 closed/rejected/expired 状态，而删除设备记录的每条路径都必须先回收会话，否则残留行会让同对用户重新发起时撞 409 E2E_PAIR_EXISTS；通话侧只有 e2e_device_a/b 能建立通话（pending 直接 409 CALL_STATE_INVALID），被叫恒为「不是主叫的那台」另一台绑定设备（V7.1 修正反向呼叫）。
