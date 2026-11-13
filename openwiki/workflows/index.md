# 文件

- [Workflow — 登录、token 刷新、会话策略、心跳与退出登录](auth-and-device-sessions.md) - 从 POST /auth/login 到设备落库、会话策略处置、token 对签发，再到 refresh、强制改密门、心跳、设备下线与幂等退出登录的完整认证生命周期，以及每一步的失败与幂等语义、缓存失效与 WS 通知。
- [Workflow — 两阶段销毁：标记、确认与唯一真删入口](burn-destruction-lifecycle.md) - 焚毁消息从 active 到 marked destroyed（阶段①每分钟标记 + WS 广播）再到 confirmed/timeout 与 purged（阶段② DestroyService.purge 唯一物理删除入口）的完整生命周期，含幂等守卫、按会话类型的确认策略与每小时兜底清理。
- [消息发送、投递、已读与 reveal — 端到端流程](message-send-and-burn.md) - 从 POST /messages 到列表、搜索、已读、reveal 的完整链路：controller 侧 ttl 解析、service 侧校验闸门（成员/设备绑定/加密三态/频道广播/提及过滤）、回执扇出、WS 广播的房间选择与马赛克契约、推送脱敏、分页与墓碑合并、全局搜索的 FULLTEXT→LIKE 降级，以及路由与查询构造中的已知陷阱。
- [私密会话生命周期 — 发起 / 接受 / 关闭 / 清理](secret-chat-e2e.md) - 设备配对私密会话从 e2e-request 建 pending 行、广播到目标用户全部设备，到接受端绑定 e2e_device_b 变 active，再到六种 trigger 触发的物理删除；含强制加密发送、设备公钥获取、以及 logout / 移除设备 / pending 过期 / 僵尸扫描四条清理通道的运行顺序与失败语义。
