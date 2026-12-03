---
type: integration
title: TURN/STUN 与通话媒体路径 — ICE 凭据签发与 coturn 对接
description: 后端在通话媒体平面上只做一件事——用 TURN_SECRET 现算 coturn use-auth-secret 兼容的临时凭据并下发 ICE 服务器列表；本页说明凭据格式、四种配置状态下的降级矩阵（未配置返回 200 且 turn_enabled=false，而非 503）、不内置第三方 STUN 的安全红线，以及 coturn 侧必须匹配的 static-auth-secret、中继端口段、external-ip、TLS 5349 与 WSL2 NAT 约束。
tags: [turn, stun, coturn, webrtc, ice, hmac, media-path, call]
verified:
  - by: openwiki/0.9.0
    at: 2026-12-02T05:22:49.699Z
sources:
  - id: openwiki-source-5f5b95b3d6a215fa02ceb945
    resource: repo://.env.example
  - id: openwiki-source-b79fbbd921df689b4bbdc82f
    resource: repo://docker-compose.yml
  - id: openwiki-source-cc0b101db5f3a323263f5adc
    resource: repo://docs/CALL_ENCRYPTION.md
  - id: openwiki-source-1d96c2b50ef6bb0f059ed314
    resource: repo://docs/COTURN_SETUP.md
  - id: openwiki-source-2af3421ebc474ea55fea8a3b
    resource: repo://openapi.yaml
  - id: openwiki-source-e18a142351fdc06d175ff04f
    resource: repo://src/entities/call.entity.ts
  - id: openwiki-source-e00680ea691cefc47e6be250
    resource: repo://src/modules/call/call.constants.ts
  - id: openwiki-source-e4cde3030979011109e061e9
    resource: repo://src/modules/call/call.controller.ts
  - id: openwiki-source-4afaea5a4d511c8241974098
    resource: repo://src/modules/call/call.module.ts
  - id: openwiki-source-6bbb399204232e4bdcf3fae2
    resource: repo://src/modules/call/dto/response.ts
  - id: openwiki-source-c34a6d1fbba74a443ee6112f
    resource: repo://src/modules/call/turn.service.ts
  - id: openwiki-source-78f73fe3efd74421674e534c
    resource: repo://test/modules/call/turn.service.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-12-02T05:22:49.699Z" }
---

# TURN/STUN 与通话媒体路径 — ICE 凭据签发与 coturn 对接

通话的**媒体平面不经过这个后端**。音频/视频由 WebRTC DTLS-SRTP 端到端加密，两端直连、或经 TURN 中继中转，服务端既不解析也不转发 RTP；它能做的只有两件事：

1. 把加密后的 SDP 与 ICE 候选转发给对方（`POST /calls/:id/ice`，见 [通话信令](../workflows/call-signaling.md)）；
2. 在客户端创建 `RTCPeerConnection` 之前，发一份 ICE 服务器列表与 TURN 临时凭据。

第 2 件事就是 `TurnService` 的全部职责：**一次 HMAC 计算，无状态、不落库、不缓存**。本页讲的是这条链路的契约边界与它的 coturn 对端。媒体加密与"密钥不落服务端"的不变量见 [通话加密边界](../concepts/call-encryption-boundary.md)。

## 职责边界：唯一入口，只签发不中转

| 项 | 事实 |
|---|---|
| 接口 | `GET /api/v1/calls/turn-credentials` |
| 身份来源 | JWT 里的 `user.userId`（**不含 device id**，同一用户所有设备共用一套签发逻辑） |
| 限流 | `@Throttle({ default: { limit: 6, ttl: 60000 } })`，即 6 次/分钟 |
| 响应类型 | `TurnCredentialsView`：`urls` / `username` / `credential` / `ttl` / `turn_enabled` |
| 调用点 | `CallController.turnCredentials()` 是 `TurnService` 的**唯一**调用者；`TurnService` 在 `CallModule` 里注册为 provider 但**不导出**，其它模块拿不到签发能力 |
| 状态 | 每次请求现算，无表、无列、无缓存（`calls` 表刻意没有 TURN 密码列） |

路由顺序是个隐藏约束：`turn-credentials` 必须声明在 `GET :id` **之前**，否则会被 `:id` 吞掉、拿字面量 `"turn-credentials"` 当通话 ID 去查库，最终变成 404。这条约束的完整分析在 [请求管线](../architecture/request-pipeline.md)。

```mermaid
sequenceDiagram
    participant C as 客户端
    participant Ctrl as CallController
    participant TS as TurnService
    participant T as coturn
    participant P as 对端客户端
    C->>Ctrl: GET /api/v1/calls/turn-credentials
    Ctrl->>TS: issue user.userId
    TS-->>Ctrl: urls, username, credential, ttl, turn_enabled
    Ctrl-->>C: 200 统一封套
    C->>T: Allocate 携带 username 与 credential
    T-->>C: relay 候选 typ relay
    C->>P: 加密 SDP 与 ICE 候选经信令接口转发
    Note over C,P: 媒体走 DTLS-SRTP 直连或经 coturn 中继，不经过本服务
    C->>P: SRTP 媒体
```

上图是唯一的一条链路：后端只参与上半段的凭据签发和信令转发，下半段的媒体与自己无关。

## 降级矩阵：四种配置状态

`issue()` 只读四个环境变量：`STUN_URLS`、`TURN_URLS`、`TURN_SECRET`、`TURN_TTL_SECONDS`。地址串先按逗号切分、`trim`、丢弃空项，所以尾逗号和多馀空格都无害。

| 配置 | `urls` | `username` / `credential` | `ttl` | `turn_enabled` |
|---|---|---|---|---|
| 四项全空 | `[]`（只剩 host 候选） | `null` / `null` | `0` | `false` |
| 只有 `STUN_URLS` | 仅 STUN 地址 | `null` / `null` | `0` | `false` |
| `TURN_URLS` 里有 `stun:` 条目、无 `TURN_SECRET` | 仅其中 `stun:` 开头的条目 | `null` / `null` | `0` | `false` |
| `TURN_URLS` 有地址但无 `TURN_SECRET` | 不含 `turn:` / `turns:` 条目（可能为空数组） | `null` / `null` | `0` | `false` |
| `TURN_URLS` + `TURN_SECRET`（`STUN_URLS` 可有可无） | 去重(`STUN_URLS` ∪ `TURN_URLS` 全部条目) | `<expiresAt>:<userId>` / HMAC 派生值 | `TURN_TTL_SECONDS` 或 3600 | `true` |

两条容易看漏的行为：

- **启用判定是 `TURN_SECRET && TURN_URLS 非空`**（`enabled()` 与 `issue()` 的前置判断是同一条，二者目前是重复实现；`enabled()` 只被单测调用）。缺 secret 不算错误，直接走降级分支。
- **未启用时只挑 `stun:` 前缀**：`TURN_URLS` 里混着的 `turn:` / `turns:` 条目会被**丢弃**。否则客户端会拿到一个没有配套口令的中继地址，连接时只会得到 coturn 的 `401`，比"没有中继地址"更难排查。
- 四项全空时额外打一条诊断日志 `no STUN/TURN configured, only host candidates available`（不含任何地址或密钥），其余情况静默。

### 为什么是 200 + `turn_enabled=false`，而不是 503

V7.1 之前这里返回 503。问题在于**语义错位**：TURN 是可选能力，缺它并不表示接口坏了。503 会被前端当成服务端故障——告警、重试、甚至拦住用户进入通话页；而未配置 TURN 时同网段/可打洞场景仍然能通话。

现在的契约是：

- HTTP 状态只表达"服务本身健康与否"，该接口在鉴权通过、未超限流时永远 200；唯一可能的失败仍是 401/403 与 429 限流。
- 能力缺失移到数据字段 `turn_enabled: false`，前端据此提示「当前网络可能无法建立通话」，但**仍应继续尝试直连**（STUN/host）。
- 因此调用方必须能处理 `urls: []`（空 ICE 列表）与 `username/credential: null`——把这三个字段当可空值处理，不要假设它们非空。

## 凭据格式：与 coturn `use-auth-secret` 逐字对齐

`issue()` 的启用分支只做一次派生：

```ts
const parsed = parseInt(process.env.TURN_TTL_SECONDS || '3600', 10);
const ttl = Number.isFinite(parsed) && parsed > 0 ? parsed : 3600;

const expiresAt = Math.floor(Date.now() / 1000) + ttl;
const username = `${expiresAt}:${userId}`;
const credential = crypto.createHmac('sha1', secret).update(username).digest('base64');
```

要点：

- `username` 的冒号左边是**秒级 Unix 过期时间戳**（`now + ttl`），右边是 JWT 里的 `userId`；两者顺序不能反。
- `credential` 的 HMAC **key 是 `TURN_SECRET`**，message 是 `username` 字符串本身，输出 base64。反过来算（key=username、message=secret）在 coturn 侧一定 `401`。
- 算法是 HMAC-**SHA1**，不是 SHA256——这是 coturn `use-auth-secret` 的既有算法，别"顺手升级"。
- `TURN_TTL_SECONDS` 非数字、`0`、负数、空值一律回落到 3600；`ttl` 字段回给客户端的就是**实际生效值**。
- 凭据本身不含 realm、不含 nonce。realm 与 nonce 是 coturn 侧的事：后端不读也不校验，所以两边**不需要**把 `realm` 配成一致。

### 过期语义与最长通话的错位

`ttl` 约束的是"这套凭据何时还能通过认证去新建/刷新分配"，而不是"已经在途的中继何时断流"。默认 `TURN_TTL_SECONDS=3600` 而 `CALL_MAX_HOURS` 默认 4 小时（14400 秒），两者刻意不等：超过 1 小时的通话如果发生 ICE restart、或需要重新分配中继，客户端必须**重新拉取**一次凭据。`docs/COTURN_SETUP.md` 的排错表把 `401` 归因于「secret 不一致 / username 过期」，也正是这个校验点。

因此前端正确的用法是「建连前取一次，需要新分配时再取一次」，而不是进程启动时取一次长期缓存。

## 安全不变量：`TURN_SECRET` 不出进程

- `TURN_SECRET` 只在 `issue()` 的栈内参与 HMAC 计算：**不落库、不缓存、不进日志、不进任何响应字段、不进异常 message**。响应里唯一的机密是本次现算的 `credential`，且只回给请求者本人（`userId` 取自他自己的 JWT）。
- 这与 [通话加密边界](../concepts/call-encryption-boundary.md) 的"不写日志/不回显"规则同源：改这个服务时，任何新增的 `logger.*` 都不得把 `secret` 或 `credential` 拼进消息。
- `credential` 是 bearer 性质的短期口令：拿到它的人可以用你的 `userId` 消耗中继带宽与配额。所以它不能出现在 URL query、不能写进通话记录消息、不能进任何统计上报。
- 轮换方式：同时改后端 `TURN_SECRET` 与 coturn 的 `static-auth-secret`。旧凭据最迟 `ttl` 秒后自然失效，**不需要吊销列表**——这正是选 `use-auth-secret` 而不是长期用户名/密码的理由。

## 安全红线：不内置任何第三方公共 STUN

代码里没有任何硬编码 STUN 默认值（单测直接断言响应 JSON 不含 `google`）。`STUN_URLS` 默认空串，`@ApiProperty` 与 `.env.example` 都把"未配置 → 空数组 → 仅 host 候选"写进了契约。

两条理由，一条是隐私一条是可用性：

1. **元数据外泄**：公共 STUN 能看到用户的公网 IP、端口与呼叫时间——对一款主打阅后即焚/端到端加密的产品，这属于把最敏感的元数据交给第三方。
2. **可达性不稳**：境内对公共 STUN 的连通性不可依赖，配了也未必生效，反而让故障归因变复杂。

代价必须说清楚：**什么都不配时客户端只有 host 候选，跨网段（对称 NAT、企业防火墙封 UDP）一定打不通。** 部署方必须显式配 `STUN_URLS`，推荐直接复用自建 coturn 的 `3478`——一份服务同时提供 STUN 与 TURN，端口只需放通一次。

> 维护提示：`docs/CALL_ENCRYPTION.md` §13 的环境变量表把 `TURN_URLS` 的默认值写成「stun 公共服务器」，与实现不符（代码默认空，且未启用时只挑 `stun:` 前缀条目）。以实现、`.env.example` 与 OpenAPI 描述为准。

## 与 coturn 对齐：真正会踩到的五项

以下是后端行为与 coturn 配置之间**必须匹配**的部分。完整部署步骤（含 Windows 编译、自检脚本、排错表）在仓库的 `docs/COTURN_SETUP.md`，此处只保留与本服务相关的约束。

| 后端侧 | coturn 侧 | 不匹配的症状 |
|---|---|---|
| `TURN_SECRET` | `use-auth-secret` + `static-auth-secret=<同一个值>` | 逐字不一致（含首尾空格、换行）→ `401 Unauthorized` |
| `TURN_URLS` 里的 `host:port` | `listening-port=3478` + `listening-ip` | 地址指向不对 → STUN 都不通 |
| `TURN_URLS` 里出现 `turns:...:5349` | `tls-listening-port=5349` + `cert` / `pkey` | 只写了 `turns:` 却没开 TLS → 该地址必然失败（前端会逐个尝试，表现为"部分候选不可用"） |
| 中继端口段 | `min-port` / `max-port`（本地常用 `49160-49200`，公网 `49152-65535`） | 这段 **UDP** 未在防火墙/云安全组放通 → 分配成功但媒体不通 |
| 对端可达的公网地址 | `external-ip` | 机器在 NAT 后（云主机、家用路由）须写 `公网IP/内网IP`；Windows 本机写局域网 IP，写 `127.0.0.1` 手机连不上 |

另外两点边界：

- **配额是 coturn 的事，不是后端的事。** 后端只有 6 次/分钟的取凭据限流，不限制中继带宽与并发分配；公网部署必须在 coturn 侧配 `total-quota` / `max-bps`，否则被刷的后果直接体现为流量账单。
- **`realm` 不必对齐**。`realm=...` 只影响 coturn 报文与日志，凭据里不含它。

### WSL2 的 NAT 坑

Windows 10/11 上的 WSL2 默认 NAT 模式，**UDP 无法从 Windows 侧进入**，所以给 Windows 浏览器用的 coturn 必须跑原生 `turnserver.exe`（MSYS2 编译），不能跑在 WSL2 里。内网 Linux 服务器则 `apt install coturn` 即可。这一条是"本地明明配了 TURN 却始终只能直连"的最常见原因。

## 部署路径上的坑：容器里默认是关闭的

`docker-compose.yml` 的 `app.environment` **没有** `STUN_URLS` / `TURN_URLS` / `TURN_SECRET` / `TURN_TTL_SECONDS`，也没有 `env_file`。也就是说按 compose 起容器时这四个变量全部走代码默认值，`GET /api/v1/calls/turn-credentials` 会以 `turn_enabled=false` 返回（STUN 通常也为空 → 客户端只剩 host 候选）。

`.env.example` 里已经把这四项连注释列好了（`STUN_URLS` / `TURN_URLS` / `TURN_SECRET` / `TURN_TTL_SECONDS`，均默认空，`TURN_TTL_SECONDS=3600`），但 compose 不读 `.env` 的任意键——必须显式加进 `app.environment` 才会进容器。这与其它可选能力（`JPUSH_*`）的处理方式一致，后果见 [配置](../operations/configuration.md) 与 [部署](../operations/deployment.md)。

还要注意 TURN 是**独立进程**，不跑在 `app` 容器里：端口放通与 `app` 的 `ports:` 映射无关，防火墙/安全组要按 coturn 自己的监听端口和中继端口段配置。

## 验证

自动化覆盖在 `test/modules/call/turn.service.spec.ts`（直接 `new TurnService()`，用例前后保存/清除四个环境变量）：全空降级且不含 `google`、只配 STUN、STUN+TURN 的凭据派生与 `ttl`、`TURN_URLS` 里只有 `stun:` 条目、有地址无 secret 不抛错、`enabled()` 仅两项齐备时为真。凭据用例会独立重算一遍 `base64(HMAC-SHA1(secret, username))` 来比对，等于把 coturn 的算法钉进了测试。

手工自检三步（细节见 `docs/COTURN_SETUP.md`）：

1. `curl -H "Authorization: Bearer <token>" http://127.0.0.1:9091/api/v1/calls/turn-credentials` → `turn_enabled: true`，`username` 形如 `1763000000:<userId>`；
2. `turnutils_uclient -u "<username>" -w "<credential>" -p 3478 <HOST>` → 能分配并收发；`401` 就是 secret 不一致或 username 已过期；
3. 浏览器 trickle-ice 页面看到 `typ relay`，再用两个标签页设 `iceTransportPolicy: 'relay'` 跑通音频——这一步才真正验证了中继媒体路径。

## 改动这个服务时要守住的边界

- 不要给 `TurnCredentialsView` 加任何回显 secret 的字段；`urls` 里也不要把 secret 拼进 query 形式。
- 不要在本服务里引入"缓存凭据"：现算成本是一次 HMAC，缓存只会带来轮换失效与泄露面。
- 不要改 `username` 的格式而不同步 coturn/客户端——`<expiresAt>:<userId>` 是 `use-auth-secret` 的解析契约。
- 不要放开"内置一个公共 STUN 兜底"的口子，那正是 V7.1 明确移除的设计。
- 不要把 `GET turn-credentials` 挪到 `GET :id` 之后。
