# 文件

- [焚毁语义 — 点开才焚、ttl 优先级与消费窗口](burn-semantics.md) - 阅后即焚的时间模型：时长归属发送方、按人/按会话设置的解析优先级与快照、绝对上限 destroy_at、按回执各自计时的 burn_at、音视频消费窗口，以及服务端生成的通话记录为何没有焚毁时钟、在 E2E 会话中为何是明文摘要例外。
- [通话加密边界 — call_key 派生、fp_mac 与「服务端零密钥」](call-encryption-boundary.md) - 通话子系统的安全不变量：call_key 只由双方客户端用 HKDF-SHA256 在本地派生（salt = conversationId:callerEphPub，info = burnmsg-call-v1），fp_mac 与 eph_pub 服务端只存只转，SDP/ICE 是服务端不解析的 AEAD 密文，因此任何密钥、媒体或 TURN 密码都不该出现在服务端的日志、响应与表里。
- [设备与在线态 — 设备指纹、房间与在线判定，以及五条删除设备路径的级联责任](devices-and-presence.md) - devices 行既是令牌有效性的校验对象（JwtAuthGuard 每请求看行是否还在，删行即吊销），也是私密会话可见性的载体，同时承载在线态；本页给出 is_online 的维护与读口径，并逐条列出会删除设备记录的五个路径族（七个具体入口）各自必须同步执行的清理动作、执行顺序契约与仍然存在的缺口。
- [私密会话与设备绑定 — 可见性、僵尸会话与「设备消失即回收」不变量](secret-chat-device-binding.md) - 一条私密会话就是 conversations 行上绑定的一对 devices.id：pending 对双方所有设备可见但不可用，active 只对两台绑定设备可见，因此设备行一旦消失，会话必然变成谁也看不见、却仍占着 uk_e2e_pair 的僵尸行；本页给出五个回收调用点与六种 trigger 的唯一矩阵、各自的顺序与失败语义，以及「关闭 = 物理删除」的删除顺序与残余痕迹。
