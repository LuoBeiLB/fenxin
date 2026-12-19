# 文件

- [焚毁语义 — 点开才焚、ttl 优先级与消费窗口](burn-semantics.md) - 阅后即焚的时间模型：时长归属发送方、按人/按会话设置的解析优先级与快照、绝对上限 destroy_at、按回执各自计时的 burn_at、音视频消费窗口，以及服务端生成的通话记录为何没有焚毁时钟、在 E2E 会话中为何是明文摘要例外。
- [通话加密边界 — call_key 派生、fp_mac 与「服务端零密钥」](call-encryption-boundary.md) - 通话子系统的安全不变量：call_key 只由双方客户端用 HKDF-SHA256 在本地派生（salt = conversationId:callerEphPub，info = burnmsg-call-v1），fp_mac 与 eph_pub 服务端只存只转，SDP/ICE 是服务端不解析的 AEAD 密文，因此任何密钥、媒体或 TURN 密码都不该出现在服务端的日志、响应与表里。
- [设备与在线状态 — 吊销、级联回收与在线读路径](devices-and-presence.md) - devices 行既是 JWT 与 WS 握手的鉴权锚点，也是在线状态的唯一数据源：is_online 由 WS socket_count 与心跳 last_active_at 双轨维护、PresenceScheduler 兜底清扫，is_online/last_active_at 又直接决定通话能否振铃；删除设备行则是全系统统一的会话终止原语，六条删除路径（removeDevice、logout、single 踢人、超限淘汰、账号停用/注销、管理员强制下线）现在都会在删行前回收私密会话，但结束通话、删设备公钥、失效鉴权缓存三项仍有明确缺口。
- [私密会话与设备绑定 — e2e 状态机与设备级可见性](secret-chat-device-binding.md) - 私密会话就是一条绑定了 devices.id 一对的 conversations 行，e2e_mode=1 加 e2e_state 决定谁能在会话列表、消息读写、销毁确认、全局搜索与通话里看见它；终止一律物理删除该行，因此没有 closed/rejected/expired 状态；会话列表还会按「对端用户」聚合出 V7.2 的 e2e_other_device 角标（我与该对端的进行中加密会话绑在我的另一台设备上），而任何删设备路径都必须在删行前 closeSecretChatsBoundTo，否则会话行变僵尸并对双方不可见、同对用户再撞 E2E_PAIR_EXISTS。
