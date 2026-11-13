# 文件

- [焚毁语义 — 「点开才焚」计时模型与按人设置](burn-semantics.md) - 解释阅后即焚的领域语义：时长归属发送方、按人/按会话设置的解析优先级、ttl 快照到 messages.burn_ttl_seconds、绝对上限 destroy_at、按回执各自计时的 burn_at，以及音视频消费窗口公式与相关环境变量。
- [设备与在线状态 — 吊销语义、心跳与 socket_count](devices-and-presence.md) - 设备是认证的第一类主体：devices 行既承载 (user_id, device_id) 唯一性与 UA 派生的展示信息，也是 JWT 校验与吊销的锚点；is_online 由 socket_count、心跳与 PresenceScheduler 三方共同维护，且离线判定的延迟会直接决定离线推送是否发出。
- [私密会话（Secret Chat）— 设备配对、可见性与关闭即物理删除](secret-chat-device-binding.md) - 私密会话把一条 chat 绑定到「发起设备 ↔ 接受设备」这一对 devices.id 上：e2e_mode=1 + e2e_state（1 pending / 2 active）决定谁看得见，终止动作一律是物理删除行而非改状态，因此系统里根本不存在 closed/rejected/expired 这类墓碑状态。
