# 数据库 ER 图（当前生产 schema）

> 依据：`src/entities/*.entity.ts` + `src/database/migrations/*`（共 16 个迁移）
> 共 **18 张表**：16 张有实体 + `destroy_receipts`（只有迁移，无实体）+ `typeorm_metadata`（TypeORM 簿记）

---

## 0. 先看三条前提

| 前提 | 说明 |
|---|---|
| **没有数据库级外键** | 全库 **0 个 `FOREIGN KEY`**（迁移里从未创建），所有关联都靠代码保证；ER 图里的连线是**逻辑外键** |
| **主键多为 uuid 字符串** | `varchar(36)`，由应用生成；`messages` / `calls` 部分表用自增或 uuid，见各表标注 |
| **删除策略差异大** | 会话/消息走**物理删除**（焚毁、私密会话关闭），账号是**软删除**（`deleted_at`），群是**软解散**（`dissolved_at`） |

---

## 1. 核心通讯域

```mermaid
erDiagram
    app_users ||--o{ devices : "user_id"
    app_users ||--o{ device_keys : "user_id"
    devices ||--o{ device_keys : "device_id"

    app_users ||--o{ conversation_members : "user_id"
    conversations ||--o{ conversation_members : "conversation_id"

    conversations ||--o{ messages : "conversation_id"
    app_users ||--o{ messages : "sender_id"

    messages ||--o{ message_receipts : "message_id"
    app_users ||--o{ message_receipts : "user_id"

    messages ||--o{ message_destroy_acks : "message_id"
    devices ||--o{ message_destroy_acks : "device_id"

    messages ||--o{ destroy_receipts : "message_id"
    conversations ||--o{ destroy_receipts : "conversation_id"

    conversations ||--o{ message_tombstones : "conversation_id"

    conversations ||--o{ calls : "conversation_id"
    app_users ||--o{ calls : "caller_user_id / callee_user_id"

    app_users ||--o{ burn_settings : "owner_id"

    app_users {
        varchar id PK
        varchar phone UK "唯一"
        varchar password_hash
        varchar display_name
        varchar department
        varchar role "user|admin"
        varchar status "active|disabled"
        int default_burn_ttl_seconds
        datetime deleted_at "软删除"
    }

    devices {
        varchar id PK
        varchar user_id FK
        varchar device_id "设备指纹"
        varchar device_name "Edge 157 · Windows"
        varchar device_type "web|android|ios"
        varchar browser
        varchar os
        tinyint is_online
        datetime last_active_at
    }

    device_keys {
        varchar id PK
        varchar user_id FK
        varchar device_id FK
        varchar identity_pubkey "X25519 公钥"
    }

    conversations {
        varchar id PK
        varchar type "private|group|channel"
        varchar name
        varchar owner_id
        int member_count
        datetime last_message_at
        datetime dissolved_at "软解散"
        tinyint e2e_mode "0|1"
        tinyint e2e_state "0|1=pending|2=active"
        varchar user_a FK
        varchar user_b FK
        varchar e2e_device_a FK
        varchar e2e_device_b FK
        varchar e2e_pair_key UK "生成列：pair 唯一"
    }

    conversation_members {
        varchar id PK
        varchar conversation_id FK
        varchar user_id FK
        varchar role "owner|admin|member"
        varchar last_read_message_id "已读位点"
        datetime joined_at
    }

    messages {
        varchar id PK
        varchar conversation_id FK
        varchar sender_id FK
        varchar type "text|image|voice|video|file|call"
        text content
        varchar file_url
        varchar reply_to_id
        tinyint is_destroyed
        datetime destroy_at
        int burn_ttl_seconds
        tinyint is_encrypted
        text cipher_text "私密会话密文"
        varchar sender_ephemeral_pubkey
    }

    message_receipts {
        varchar id PK
        varchar message_id FK
        varchar user_id FK
        tinyint is_read
        datetime read_at
        datetime burn_at "销毁计时起点"
    }

    message_destroy_acks {
        varchar id PK
        varchar message_id FK
        varchar user_id FK
        varchar device_id FK
        datetime acked_at
    }

    destroy_receipts {
        varchar id PK
        varchar message_id FK
        varchar conversation_id FK
        datetime destroyed_at
        varchar destroy_method
        varchar server_signature
    }

    message_tombstones {
        varchar id PK
        varchar conversation_id FK
        varchar sender_id
        varchar type
        datetime destroyed_at
        varchar destroy_reason
    }

    calls {
        varchar id PK
        varchar conversation_id FK
        varchar caller_user_id FK
        varchar caller_device_id FK
        varchar callee_user_id FK
        varchar callee_device_id FK
        varchar kind "audio|video"
        varchar state "ringing|active|ended|rejected|missed"
        varchar end_reason
        datetime accepted_at
        datetime ended_at
    }

    burn_settings {
        varchar id PK
        varchar owner_id FK
        varchar scope_type
        varchar scope_id
        int ttl_seconds
    }
```

---

## 2. 运营与管理域

```mermaid
erDiagram
    app_users ||--o{ announcements : "created_by"
    announcements ||--o{ announcement_reads : "announcement_id"
    app_users ||--o{ announcement_reads : "user_id"
    app_users ||--o{ app_versions : "created_by"
    app_users ||--o{ audit_logs : "user_id"
    app_users ||--o{ feedbacks : "user_id"

    announcements {
        varchar id PK
        varchar title
        text content
        int priority
        varchar target_type
        text target_departments
        varchar created_by FK
        datetime created_at
    }

    announcement_reads {
        varchar id PK
        varchar announcement_id FK
        varchar user_id FK
        datetime read_at
    }

    app_versions {
        varchar id PK
        varchar platform
        int version_code
        varchar version_name
        varchar apk_url
        tinyint force
        tinyint published
    }

    audit_logs {
        varchar id PK
        varchar user_id FK
        varchar action
        varchar target_type
        varchar target_id
        text detail
        varchar ip_address
    }

    feedbacks {
        varchar id PK
        varchar user_id FK
        text content
        varchar status
        text admin_reply
        varchar replied_by
    }

    typeorm_metadata {
        varchar type
        varchar name
        text value
    }
```

> `typeorm_metadata` 是 TypeORM 的簿记表，用来登记生成列 `conversations.e2e_pair_key`；
> 它曾经缺失导致 `DB_SYNC=true` 启动失败，见 `AGENTS.md §3.4`。

---

## 3. 关系明细（逻辑外键）

| 父表 | 子表 | 连接列 | 基数 | 删除语义 |
|---|---|---|---|---|
| `app_users` | `devices` | `devices.user_id` | 1:N | 账号注销 → 删设备（并回收私密会话） |
| `app_users` | `device_keys` | `device_keys.user_id` | 1:N | 设备下线 → 删该设备公钥 |
| `devices` | `device_keys` | `device_keys.device_id` | 1:N | 同上 |
| `conversations` | `conversation_members` | `conversation_members.conversation_id` | 1:N | 会话删除 → 成员级联删（代码删除） |
| `app_users` | `conversation_members` | `conversation_members.user_id` | 1:N | — |
| `conversations` | `messages` | `messages.conversation_id` | 1:N | 焚毁 / 私密会话关闭 → 物理删除 |
| `app_users` | `messages` | `messages.sender_id` | 1:N | — |
| `messages` | `message_receipts` | `message_receipts.message_id` | 1:N | 消息删除 → 回执删除 |
| `app_users` | `message_receipts` | `message_receipts.user_id` | 1:N | — |
| `messages` | `message_destroy_acks` | `message_destroy_acks.message_id` | 1:N | 消息删除 → 确认记录删除 |
| `devices` | `message_destroy_acks` | `message_destroy_acks.device_id` | 1:N | — |
| `messages` | `destroy_receipts` | `destroy_receipts.message_id` | 1:N | **不级联**（审计留痕） |
| `conversations` | `destroy_receipts` | `destroy_receipts.conversation_id` | 1:N | **不级联**（审计留痕） |
| `conversations` | `message_tombstones` | `message_tombstones.conversation_id` | 1:N | **不级联**（墓碑用于审计） |
| `conversations` | `calls` | `calls.conversation_id` | 1:N | 会话删除 → 通话记录随会话一起删 |
| `app_users` | `calls` | `calls.caller_user_id` / `callee_user_id` | 1:N | — |
| `app_users` | `burn_settings` | `burn_settings.owner_id` | 1:N | — |
| `announcements` | `announcement_reads` | `announcement_reads.announcement_id` | 1:N | 公告删除 → 阅读记录删 |
| `app_users` | `announcement_reads` | `announcement_reads.user_id` | 1:N | — |
| `app_users` | `feedbacks` / `audit_logs` | `user_id` | 1:N | 账号软删不影响 |

### 私密会话的特殊结构（一条会话复用 `conversations`）

```
conversations
  e2e_mode  = 1
  e2e_state = 1(pending) | 2(active)
  user_a / user_b               ← 参与双方（按字典序排，保证一对用户只有一行）
  e2e_device_a / e2e_device_b   ← 双方各自绑定的设备（pending 时 b 为 NULL）
  e2e_pair_key  GENERATED ALWAYS AS (...) STORED
      ↑ 只有 state ∈ {1,2} 时才有值 → UNIQUE(uk_e2e_pair)
        实现"同一对用户同时只能有一条 pending/active"
```

---

## 4. 关键索引与唯一约束

| 表 | 索引/约束 | 作用 |
|---|---|---|
| `app_users` | `phone UNIQUE`、`idx_users_department`、`idx_users_status`、`idx_users_deleted_at` | 登录查找、组织筛选 |
| `conversations` | `uk_e2e_pair(e2e_pair_key) UNIQUE` | 一对用户只能有一条私密会话 |
| `conversations` | `idx_e2e_state`、`idx_e2e_devices` | 私密会话列表、设备维度清理 |
| `messages` | `ft_messages_search(content, file_name) WITH PARSER ngram` | 中文全文搜索 |
| `messages` | `idx_messages_conversation_*`（迁移建立） | 历史分页 |
| `message_receipts` | 复合索引（message_id, user_id） | 已读/未读统计 |
| `destroy_receipts` | `idx_receipt_message_id`、`idx_receipt_conversation_id`、`idx_receipt_destroyed_at` | 审计检索 |
| `app_versions` | `uk_app_versions_platform_code(platform, version_code) UNIQUE` | 版本唯一 |
| `announcement_reads` | `idx_announcement_reads_announcement_id`、`_user_id` | 已读统计 |
| `calls` | `idx_calls_conversation`、`idx_calls_caller` | 会话/个人通话记录 |

---

## 5. 表清单速查（18 张）

| # | 表 | 有实体 | 用途 |
|---|---|---|---|
| 1 | `app_users` | ✅ | 账号 |
| 2 | `devices` | ✅ | 设备与在线状态 |
| 3 | `device_keys` | ✅ | 设备级 E2E 公钥 |
| 4 | `conversations` | ✅ | 会话（含私密会话字段） |
| 5 | `conversation_members` | ✅ | 会话成员与已读位点 |
| 6 | `messages` | ✅ | 消息（含密文字段） |
| 7 | `message_receipts` | ✅ | 回执 / 已读 / 焚毁计时 |
| 8 | `message_destroy_acks` | ✅ | 销毁确认（设备维度） |
| 9 | `message_tombstones` | ✅ | 墓碑（审计） |
| 10 | `destroy_receipts` | ❌ | 销毁回执（签名） |
| 11 | `calls` | ✅ | 通话信令与状态 |
| 12 | `burn_settings` | ✅ | 按人/按范围的焚毁默认值 |
| 13 | `announcements` | ✅ | 系统公告 |
| 14 | `announcement_reads` | ✅ | 公告已读 |
| 15 | `app_versions` | ✅ | 客户端版本 |
| 16 | `audit_logs` | ✅ | 审计日志 |
| 17 | `feedbacks` | ✅ | 用户反馈 |
| 18 | `typeorm_metadata` | ❌ | TypeORM 生成列簿记 |
