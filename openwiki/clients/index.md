# 文件

- [设备公钥服务 — (user_id, device_id) 公钥行与对端查询](keys-service.md) - 记录 keys 模块的服务端契约：按 (user_id, device_id) 存 X25519 identity 公钥、base64 尾部填充归一化以规避误判密钥轮换、对端公钥必须经私密会话绑定关系反查；该公钥同时是客户端派生通话 call_key 的唯一输入来源，因此 call_key 继承消息 E2E 的 TOFU 信任边界。
