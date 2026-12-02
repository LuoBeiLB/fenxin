# 文件

- [Workflow — 登录、设备注册与多端会话策略](auth-and-device-sessions.md) - 从 POST /auth/login 到设备落库、会话策略处置、token 对签发，再到 refresh、强制改密门、心跳、设备列表、下线设备与幂等退出登录的完整认证生命周期；removeDevice/logout 现在还会结束该设备进行中的通话（peer_offline），AuthService 的位置依赖清单（末位是 CallService）决定测试替身怎么写。
- [Workflow — 两阶段销毁：标记、确认与唯一真删入口](burn-destruction-lifecycle.md) - 焚毁消息从 active 到 marked destroyed（阶段①每分钟两条规则标记 + WS 广播）再到 confirmed/timeout 与 purged（阶段② DestroyService.purge 是焚毁链路上唯一的物理删除入口）的完整生命周期，含幂等守卫、按会话类型的确认策略、每小时兜底清理，以及 type='call' 通话记录因 burn_ttl_seconds 与 destroy_at 恒为 NULL 而永远进不了两条扫描查询的后果。
- [通话信令工作流 — 1:1 语音/视频的建单、状态迁移与拆除](call-signaling.md) - 1:1 音视频通话的端到端执行路径：7 个 HTTP 信令接口与限流、ringing→active→ended/rejected/missed 状态机及其 409 守卫、发起时的八道有序闸门（会话存在 / 成员 / 未解散 / 仅 1:1 / 私密会话已建立 / 绑定设备 / 被叫设备选择含 V7.1 反向呼叫修复 / 忙线）、5 个 call:* WS 事件的设备房间扇出、每分钟超时清理与设备下线/私密会话关闭两条强制拆除入口，以及结束时落库的 type='call' 摘要消息与错误码词汇表。
- [消息发送闸门、回执扇出与焚毁计时 — 端到端流程](message-send-and-burn.md) - 从 POST /messages 到列表、搜索、已读、reveal 的完整链路：controller 侧 ttl 解析、service 侧校验闸门清单（含 type='call' 通话摘要的两处例外与文案格式）、回执扇出、WS 广播的房间选择与马赛克契约、推送脱敏、分页与墓碑合并、全局搜索降级，以及路由与查询构造中的已知陷阱。
- [私密会话生命周期 — 发起 / 接受 / 关闭 / 清理](secret-chat-e2e.md) - 设备配对私密会话从 e2e-request 建 pending 行、广播到目标用户全部设备，到接受端绑定 e2e_device_b 变 active，再到六种 trigger 触发的物理删除——删除前第 ⓪ 步先把会话上进行中的通话以 session_closed 收尾；含强制加密发送、设备公钥获取、以及 logout / 移除设备 / pending 过期 / 僵尸扫描四条清理通道的运行顺序与失败语义。
