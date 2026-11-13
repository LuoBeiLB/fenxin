# 通话前端接入参考实现（call_key / 指纹校验 / PeerConnection）

> 配套：[CALL_ENCRYPTION.md](./CALL_ENCRYPTION.md)（后端契约）· [websocket-events.md](./websocket-events.md)
> 本文件是给前端仓库（`fenxin`）的**参考实现**，不是本仓库的运行代码。

---

## 1. call_key 派生

与消息 E2E 同一套 X25519 双路 ECDH，只换 `info`：

```js
// utils/callCrypto.js
import { loadIdentity, genKeyPair, dh, unb64, b64 } from './e2e'   // 需从 e2e.js 导出

const enc = new TextEncoder()

/**
 * @param conversationId 会话 ID
 * @param callerEphPub   主叫临时公钥（base64）—— 被叫从 call:incoming.eph_pub 拿
 *
 * salt = conversationId + ":" + callerEphPub
 * 双方都能算，且每通电话唯一；服务端不校验 salt。
 */
export async function deriveCallKey(ephPair, peerIKPubB64, conversationId, callerEphPub) {
  const peerPub = unb64(peerIKPubB64)
  const s1 = await dh(ephPair, peerPub)          // X25519(eph, IK_peer)
  const s2 = await dh(loadIdentity(), peerPub)   // X25519(IK_self, IK_peer)
  const ikm = new Uint8Array(64)
  ikm.set(s1, 0); ikm.set(s2, 32)

  const hk = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF', hash: 'SHA-256',
      salt: enc.encode(`${conversationId}:${callerEphPub}`),
      info: enc.encode('burnmsg-call-v1'),
    },
    hk,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
```

- **只有双方**能算出来：服务端没有 `IK` 私钥；
- salt 绑定「会话 + 主叫临时公钥」，每通电话唯一（前向保密）；
- 主叫**发请求前**就能算（不需要服务端先给 `call_id`），被叫从 `call:incoming.eph_pub` 也能算。

---

## 2. DTLS 指纹 MAC（防信令服务器 MITM）

```js
export async function fingerprintMac(callKey, fingerprint) {
  const raw = await crypto.subtle.exportKey('raw', callKey)
  const k = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode('fp:' + fingerprint))
  return b64(new Uint8Array(sig))          // 44 字符
}

export async function verifyFingerprintMac(callKey, fingerprint, macB64) {
  const expect = await fingerprintMac(callKey, fingerprint)
  if (expect.length !== macB64.length) return false
  let diff = 0
  for (let i = 0; i < expect.length; i++) diff |= expect.charCodeAt(i) ^ macB64.charCodeAt(i)
  return diff === 0
}
```

`fingerprint` 从 SDP 里取：

```js
function dtlsFingerprintOf(sdp) {
  // a=fingerprint:sha-256 AB:CD:...
  const m = /a=fingerprint:(\S+)\s+(\S+)/.exec(sdp || '')
  return m ? `${m[1]} ${m[2]}` : null
}
```

---

## 3. SDP / ICE 加解密

服务端只透传，所以自己也加一层 AEAD（12B nonce + 密文 + 16B tag，base64）：

```js
const NONCE_LEN = 12, TAG_LEN = 16

export async function seal(callKey, text) {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_LEN))
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce }, callKey, enc.encode(text)))
  const out = new Uint8Array(NONCE_LEN + ct.length)
  out.set(nonce, 0); out.set(ct, NONCE_LEN)
  return b64(out)
}

export async function open(callKey, b64blob) {
  const buf = unb64(b64blob)
  const nonce = buf.slice(0, NONCE_LEN)
  const ct = buf.slice(NONCE_LEN)
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, callKey, ct)
  return new TextDecoder().decode(pt)
}
```

`payload` 上限 64KB（base64 后约 87KB），正常 SDP 只有几 KB。

---

## 4. 主叫：发起

```js
export async function startCall({ conversationId, peerIKPub, kind }) {
  const turn = await api.getTurnCredentials()          // GET /calls/turn-credentials

  const eph = await genKeyPair()
  const ephPub = b64(eph.pub)                          // 43 字符，去填充，与后端正则一致
  // salt 用「会话 + 主叫临时公钥」：发请求前就能算，不需要等服务端返回 call_id
  const callKey = await deriveCallKey(eph, peerIKPub, conversationId, ephPub)

  const pc = new RTCPeerConnection({
    iceServers: [{ urls: turn.urls, username: turn.username, credential: turn.credential }],
    bundlePolicy: 'max-bundle',
    iceTransportPolicy: 'all',
  })

  const stream = await navigator.mediaDevices.getUserMedia(
    kind === 'video' ? { audio: true, video: { width: 1280, height: 720 } } : { audio: true },
  )
  stream.getTracks().forEach((t) => pc.addTrack(t, stream))

  const offer = await pc.createOffer()
  await pc.setLocalDescription(offer)
  await iceGatheringComplete(pc)                       // 或 trickle：每收一个 candidate 就调 /ice

  const fp = dtlsFingerprintOf(pc.localDescription.sdp)
  const res = await api.startCall({
    conversation_id: conversationId,
    kind,
    eph_pub: ephPub,
    fp_mac: await fingerprintMac(callKey, fp),
    payload: await seal(callKey, pc.localDescription.sdp),
  })

  return { pc, callKey, callId: res.call_id, stream }
}
```

> 注意：`call_key` 的 salt 与 `call_id` 无关（用 `conversationId + ':' + 主叫 eph_pub`），
> 所以主叫可以在 `POST /calls` **之前**就完成加密；服务端返回的 `call_id` 只用于后续
> `accept / hangup / ice` 的路径参数。

---

## 5. 被叫：接听

```js
export async function acceptCall(incoming, peerIKPub) {
  const eph = await genKeyPair()
  // 用 incoming.eph_pub（主叫临时公钥）复算同一个 salt
  const callKey = await deriveCallKey(eph, peerIKPub, incoming.conversation_id, incoming.eph_pub)

  // ① 先校验主叫指纹 MAC —— 失败直接挂断
  if (!(await verifyFingerprintMac(callKey, incoming.fp, incoming.fp_mac))) {
    await api.hangup(incoming.call_id, { reason: 'hangup' })
    throw new Error('通话密钥校验失败（可能存在中间人）')
  }

  const turn = await api.getTurnCredentials()
  const pc = new RTCPeerConnection({
    iceServers: [{ urls: turn.urls, username: turn.username, credential: turn.credential }],
  })
  const stream = await navigator.mediaDevices.getUserMedia(
    incoming.kind === 'video' ? { audio: true, video: true } : { audio: true },
  )
  stream.getTracks().forEach((t) => pc.addTrack(t, stream))

  await pc.setRemoteDescription({ type: 'offer', sdp: await open(callKey, incoming.payload) })
  const answer = await pc.createAnswer()
  await pc.setLocalDescription(answer)
  await iceGatheringComplete(pc)

  await api.acceptCall(incoming.call_id, {
    eph_pub: b64(eph.pub),
    fp_mac: await fingerprintMac(callKey, dtlsFingerprintOf(pc.localDescription.sdp)),
    payload: await seal(callKey, pc.localDescription.sdp),
  })

  return { pc, callKey, stream }
}
```

---

## 6. WS 事件处理

```js
ws.on('call:accepted', async (p) => {
  const sdp = await open(ctx.callKey, p.payload)
  if (!(await verifyFingerprintMac(ctx.callKey, dtlsFingerprintOf(sdp), p.fp_mac))) {
    return hangup('auth_failed')                    // 指纹不匹配：挂断
  }
  await ctx.pc.setRemoteDescription({ type: 'answer', sdp })
})

ws.on('call:ice', async (p) => {
  const cand = JSON.parse(await open(ctx.callKey, p.payload))
  await ctx.pc.addIceCandidate(cand).catch(() => ctx.pendingIce.push(cand))
})

ws.on('call:rejected', ({ reason }) => {
  toast({ decline: '对方已拒接', busy: '对方忙线中', timeout: '无人接听' }[reason])
  cleanup()
})

ws.on('call:ended', () => cleanup())                // 释放轨道 + close pc
```

---

## 7. 必须做对的几件事

| # | 事项 | 原因 |
|---|---|---|
| 1 | **校验 `fp_mac` 后才能 `setRemoteDescription`** | 否则信令服务器可替换指纹做 MITM |
| 2 | `call_key` 的 salt 用 `conversationId + ':' + 主叫 eph_pub` | 两端一致；不依赖服务端先发 `call_id`（否则死循环） |
| 3 | 私密会话只用绑定设备接听 | 后端已按 `e2e_device_a/b` 推 `call:incoming` |
| 4 | 挂断 / ended 时 `pc.close()` + `track.stop()` + `revokeObjectURL` | 防麦克风/摄像头常驻 |
| 5 | ICE 候选乱序时先缓存，`setRemoteDescription` 后补齐 | 弱网常见 |
| 6 | 移动端后台需要原生保活（Capacitor 插件） | WebView 后台会被挂起 |
