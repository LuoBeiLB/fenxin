import { Message } from '../../entities/message.entity';

/**
 * 服务端 → 客户端的 WebSocket 事件名。
 * 与前端 fenxin-app/src/services/ws.ts 中的 WS_EVENTS 保持一致，勿单独改动一侧。
 */
export const WS_EVENTS = {
  /** 新消息（含完整消息体） */
  MESSAGE_NEW: 'message:new',
  /** 消息被编辑（含编辑后的完整消息体） */
  MESSAGE_EDITED: 'message:edited',
  /** 消息被撤回 */
  MESSAGE_RECALLED: 'message:recalled',
  /** 音视频焚毁消息被消费（v5.8.9 播完才焚）：前端播放完成/放弃调 consume，对端与本人其他设备实时切「已焚毁」态 */
  MESSAGE_CONSUMED: 'message:consumed',
  /** 消息被标记焚毁（V6.0 两阶段销毁·阶段①）：全体成员就地切「已焚毁」墓碑，不再依赖 4 秒轮询 */
  MESSAGE_DESTROYED: 'message:destroyed',
  /** 已读回执（谁读到了哪条消息） */
  RECEIPT_READ: 'receipt:read',
  /** 会话列表刷新信号（新建会话 / last_message_at 变化 / 成员变动） */
  CONVERSATION_UPDATED: 'conversation:updated',
  /** 紧急公告（priority=urgent 时实时弹窗推送；普通公告不发 WS，仅进公告中心） */
  ANNOUNCEMENT_NEW: 'announcement:new',
  /** 同账号新设备登录通知（推给该用户全部设备，payload 带新设备信息，客户端自行忽略本设备） */
  DEVICE_ADDED: 'device:added',
  /** 设备被下线通知 */
  DEVICE_REMOVED: 'device:removed',
  /**
   * 登录冲突（V6.0，SESSION_POLICY=notify|single）：
   * 同账号在新设备登录 → 推给该账号其他在线设备。
   * notify 模式下只提醒、不踢人；single 模式下被踢设备随后 401。
   */
  SESSION_CONFLICT: 'session:conflict',
  /** 设备上线（WS 连上）：{ device_id, online_at } */
  DEVICE_ONLINE: 'device:online',
  /** 设备离线（WS 全断开且心跳超时，由 PresenceScheduler 判定）：{ device_id, offline_at } */
  DEVICE_OFFLINE: 'device:offline',
  /** 身份公钥变更通知（TOFU）：某用户轮换了 identity 公钥，通知其共同会话用户重新比对本地缓存 */
  KEY_CHANGED: 'key:changed',
  /** App 新版本发布（V5.8 自更新）：管理员发布/恢复发布/切换强更时推给全部在线用户，客户端弹更新提示 */
  APP_UPDATE: 'app:update',
  /* ===== 设备配对私密会话（Secret Chat，V6.2）===== */
  /** 收到私密聊天请求（推给目标用户的全部设备） */
  E2E_REQUESTED: 'e2e:requested',
  /** 请求已被接受（推给两台绑定设备） */
  E2E_ACCEPTED: 'e2e:accepted',
  /** 请求被拒绝（推给发起设备） */
  E2E_REJECTED: 'e2e:rejected',
  /** 请求失效：已接受/已拒绝/已过期/已撤回（推给该用户其他设备，让它们把请求从列表移除） */
  E2E_REQUEST_GONE: 'e2e:request_gone',
  /** 私密会话已结束（推给两台绑定设备） */
  E2E_CLOSED: 'e2e:closed',
  /* ===== 语音 / 视频通话（V7.0）===== */
  /** 来电振铃（只推给被叫的绑定设备） */
  CALL_INCOMING: 'call:incoming',
  /** 对方已接听（推给主叫设备） */
  CALL_ACCEPTED: 'call:accepted',
  /** 对方拒接 / 忙线（推给主叫设备） */
  CALL_REJECTED: 'call:rejected',
  /** 转发 ICE 候选（加密 blob，推给对端设备） */
  CALL_ICE: 'call:ice',
  /** 通话结束（推给双方设备） */
  CALL_ENDED: 'call:ended',
} as const;

export type WsServerEvent = (typeof WS_EVENTS)[keyof typeof WS_EVENTS];

/** message:new / message:edited 的 payload */
export interface WsMessagePayload {
  /** 事件所属会话，前端据此判断是否是当前打开的聊天页 */
  conversation_id: string;
  /** 完整消息实体（JSON 序列化后 Date 字段变为 ISO8601 字符串） */
  message: Message;
}

/** message:recalled 的 payload */
export interface WsMessageRecalledPayload {
  conversation_id: string;
  message_id: string;
  /** 撤回时间（ISO8601） */
  recalled_at: string;
}

/** message:consumed 的 payload（v5.8.9 播完才焚：音视频焚毁消息被消费） */
export interface WsMessageConsumedPayload {
  conversation_id: string;
  message_id: string;
  /** 执行消费的用户 ID（谁的这份被焚了） */
  user_id: string;
  /** 消费时间（ISO8601） */
  consumed_at: string;
}

/**
 * message:destroyed 的 payload（V6.0 两阶段销毁·阶段①：服务端已标记焚毁）。
 * 前端收到后应把对应消息就地切成「已焚毁」墓碑，并删除本地倒计时。
 */
export interface WsMessageDestroyedPayload {
  conversation_id: string;
  /** 本批被标记焚毁的消息 ID 列表（调度器按批处理，通常 1~500 条） */
  message_ids: string[];
  /** 焚毁原因：fallback_expired=兜底到期 / all_read=阅读完成 / owner_dissolve / admin_dissolve / manual */
  reason: 'fallback_expired' | 'all_read' | 'owner_dissolve' | 'admin_dissolve' | 'manual';
  /** 标记时间（ISO8601） */
  destroyed_at: string;
}

/** receipt:read 的 payload */
export interface WsReceiptReadPayload {
  conversation_id: string;
  /** 执行已读标记的用户 ID */
  user_id: string;
  /** 该用户读到的最新消息 ID（标记时刻会话内的最后一条消息） */
  last_read_message_id: string | null;
  /** 标记时间（ISO8601） */
  read_at: string;
}

/** conversation:updated 的 payload */
export interface WsConversationUpdatedPayload {
  conversation_id: string;
  /**
   * 触发原因：message=新消息/last_message_at 更新；created=新建会话；members=成员变动；
   * info=群资料变更；dissolved=群被解散；owner_changed=群主转让；
   * updated=频道资料变更（v5.8.6）；subscribed=订阅频道/退订频道（v5.8.6，频道从我的会话列表出现/消失）
   * 前端对未识别的 reason 按默认逻辑刷新会话列表即可，无需单独适配
   */
  reason:
    | 'message'
    | 'created'
    | 'members'
    | 'info'
    | 'dissolved'
    | 'owner_changed'
    | 'updated'
    | 'subscribed'
    | 'unsubscribed';
  /** 当 reason=owner_changed 时携带：新群主用户 ID（UUIDv4） */
  new_owner_id?: string;
}

/** announcement:new 的 payload（仅紧急公告） */
export interface WsAnnouncementNewPayload {
  id: string;
  title: string;
  content: string;
  priority: 'normal' | 'urgent';
  /** 发布时间（ISO8601） */
  created_at: string;
}

/** device:added 的 payload */
export interface WsDeviceAddedPayload {
  device_id: string;
  device_name: string;
  device_type: string;
  /** 登录时间（ISO8601） */
  logged_in_at: string;
  ip?: string;
}

/** device:removed 的 payload */
export interface WsDeviceRemovedPayload {
  device_id: string;
}

/**
 * session:conflict 的 payload（V6.0 登录冲突）。
 *
 * 两种原因：
 *  - `new_device_login`（SESSION_POLICY=notify）：同账号在新设备登录，旧设备收到提醒。
 *    前端应弹**可关闭**弹窗"账号在另一台设备登录"，不强制退出。
 *  - `kicked_by_new_login`（SESSION_POLICY=single）：旧设备已被踢，其 devices 行已删除，
 *    下次 HTTP 请求即 401。前端应弹**阻断式**弹窗并跳登录页。
 */
export interface WsSessionConflictPayload {
  reason: 'new_device_login' | 'kicked_by_new_login';
  /** 触发本次冲突的新设备信息（前端可按 id 判断是不是自己） */
  new_device?: {
    id: string;
    name: string;
    /** 登录来源 IP（可能为空） */
    ip: string | null;
    /** 登录时间（ISO8601） */
    at: string;
  };
  /** 事件时间（ISO8601） */
  at: string;
}

/** device:online 的 payload（WS 连上） */
export interface WsDeviceOnlinePayload {
  device_id: string;
  /** 上线时间（ISO8601） */
  online_at: string;
}

/** device:offline 的 payload（WS 全断开 + 心跳超时，由清扫任务判定） */
export interface WsDeviceOfflinePayload {
  device_id: string;
  /** 下线时间（ISO8601） */
  offline_at: string;
}

/**
 * key:changed 的 payload（TOFU 支撑）。
 * 只带 user_id + updated_at，不带公钥本体：客户端收到后自行 GET /keys/:userId
 * 与本地钉住的公钥比对，不一致才告警 —— 保证所有公钥都走同一条 TOFU 比对路径。
 */
export interface WsKeyChangedPayload {
  /** 轮换了公钥的用户 ID */
  user_id: string;
  /** 服务端记录的公钥更新时间（ISO8601） */
  updated_at: string;
}

/**
 * app:update 的 payload（V5.8 App 自更新）。
 * 版本判定用整数 version_code：客户端比自己的 versionCode 小才提示更新，
 * 不要用 version_name 字符串比较（"5.10" < "5.9" 的字符串比较是错的）。
 */
export interface WsAppUpdatePayload {
  /** 平台：android / ios（客户端按自己的平台过滤，另一平台的事件忽略） */
  platform: string;
  /** 新版本的 Android versionCode / iOS build number（整数） */
  version_code: number;
  /** 展示用版本名，如 "5.8" */
  version_name: string;
  /** APK 下载地址（相对路径 /uploads/app/xxx.apk，客户端拼 baseURL） */
  apk_url: string;
  /** APK 文件大小（字节） */
  file_size: number;
  /** 是否强制更新（true 时客户端弹窗不给"下次再说"） */
  force: boolean;
  /** 更新说明 */
  notes: string;
  /** 发布时间（ISO8601） */
  published_at: string;
}

/* ===== 设备配对私密会话（Secret Chat，V6.2）===== */

/**
 * e2e:requested 的 payload —— 收到私密聊天请求。
 * 推给目标用户的**全部设备**：任何一台都可以接受，谁接受谁成为绑定设备。
 */
export interface WsE2ERequestedPayload {
  conversation_id: string;
  /** 发起人（不带公钥，客户端需要时自行拉取） */
  from_user: { id: string; display_name: string | null };
  /** 请求过期时间（ISO8601，默认 7 天） */
  expires_at: string;
  at: string;
}

/** e2e:accepted 的 payload —— 已开启，绑定两台设备 */
export interface WsE2EAcceptedPayload {
  conversation_id: string;
  /** 对方绑定的设备 ID（本端据此拉对方公钥） */
  peer_device_id: string;
  at: string;
}

/** e2e:rejected 的 payload —— 被拒绝（推给发起设备） */
export interface WsE2ERejectedPayload {
  conversation_id: string;
  at: string;
}

/**
 * e2e:request_gone 的 payload —— 请求失效。
 * 推给该用户的**其他设备**：让它们把这条 pending 从列表里移除。
 */
export interface WsE2ERequestGonePayload {
  conversation_id: string;
  reason: 'accepted' | 'rejected' | 'expired' | 'cancelled';
  at: string;
}

/** e2e:closed 的 payload —— 私密会话已结束（服务端已物理删除，客户端需清本地缓存） */
export interface WsE2EClosedPayload {
  conversation_id: string;
  /** 结束原因（V6.2.1 新增 logout / device_change / device_gone） */
  trigger: 'user' | 'device_removed' | 'admin' | 'logout' | 'device_change' | 'device_gone';
  at: string;
}

/* ===== 语音 / 视频通话（V7.0） ===== */

/**
 * call:incoming —— 来电振铃。
 * 只推给被叫用户的**绑定设备**（私密会话）或全部在线设备（普通会话）。
 * payload 里的 sdp 是客户端用 call_key 加密的，服务端不解析。
 */
export interface WsCallIncomingPayload {
  call_id: string;
  conversation_id: string;
  kind: 'audio' | 'video';
  from_user: { id: string; display_name: string | null };
  /** 主叫临时 X25519 公钥（base64） */
  eph_pub: string;
  /** 主叫对自身 DTLS 指纹的 HMAC，被叫必须校验 */
  fp_mac: string;
  /** 加密后的 offer SDP（base64） */
  payload: string;
  created_at: string;
}

/** call:accepted —— 对方已接听（推给主叫设备） */
export interface WsCallAcceptedPayload {
  call_id: string;
  /** 被叫临时 X25519 公钥 */
  eph_pub: string;
  /** 被叫对自身 DTLS 指纹的 HMAC，主叫必须校验 */
  fp_mac: string;
  /** 加密后的 answer SDP */
  payload: string;
  at: string;
}

/** call:rejected —— 拒接 / 忙线 / 振铃超时 */
export interface WsCallRejectedPayload {
  call_id: string;
  reason: 'decline' | 'busy' | 'timeout';
  at: string;
}

/** call:ice —— ICE 候选转发（payload 同样是加密 blob） */
export interface WsCallIcePayload {
  call_id: string;
  from_device_id: string;
  payload: string;
  at: string;
}

/** call:ended —— 通话结束（推给双方） */
export interface WsCallEndedPayload {
  call_id: string;
  reason: 'hangup' | 'reject' | 'timeout' | 'peer_offline' | 'session_closed';
  /** 已接通时长（秒）；未接通为 null */
  duration_seconds: number | null;
  at: string;
}

/** 事件名 → payload 类型映射，供 emitToUsers 做类型约束 */
export interface WsEventPayloadMap {
  'message:new': WsMessagePayload;
  'message:edited': WsMessagePayload;
  'message:recalled': WsMessageRecalledPayload;
  'message:consumed': WsMessageConsumedPayload;
  'message:destroyed': WsMessageDestroyedPayload;
  'receipt:read': WsReceiptReadPayload;
  'conversation:updated': WsConversationUpdatedPayload;
  'announcement:new': WsAnnouncementNewPayload;
  'device:added': WsDeviceAddedPayload;
  'device:removed': WsDeviceRemovedPayload;
  'session:conflict': WsSessionConflictPayload;
  'device:online': WsDeviceOnlinePayload;
  'device:offline': WsDeviceOfflinePayload;
  'key:changed': WsKeyChangedPayload;
  'app:update': WsAppUpdatePayload;
  'e2e:requested': WsE2ERequestedPayload;
  'e2e:accepted': WsE2EAcceptedPayload;
  'e2e:rejected': WsE2ERejectedPayload;
  'e2e:request_gone': WsE2ERequestGonePayload;
  'e2e:closed': WsE2EClosedPayload;
  'call:incoming': WsCallIncomingPayload;
  'call:accepted': WsCallAcceptedPayload;
  'call:rejected': WsCallRejectedPayload;
  'call:ice': WsCallIcePayload;
  'call:ended': WsCallEndedPayload;
}

/** 每个用户专属的房间名：同一用户的所有在线设备（socket）都会加入该房间 */
export function userRoom(userId: string): string {
  return `user:${userId}`;
}
/** 单台设备专属房间名：用于"只推给某一台设备"（如登录冲突踢人） */
export function deviceRoom(deviceId: string): string {
  return `device:${deviceId}`;
}
