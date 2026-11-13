# coturn 本地部署指南（Windows 本机 / 内网 Linux 服务器）

> 版本：V7.1 · 2026-11-13
> 关联：[CALL_ENCRYPTION.md](./CALL_ENCRYPTION.md) · [CALL_FRONTEND_REFERENCE.md](./CALL_FRONTEND_REFERENCE.md)
> 目标：先在**本地**把 TURN 中继跑通，验证通过后再照同一份配置迁到公网服务器。

---

## 0. 先判断：你需要 TURN 吗

| 场景 | 是否需要 TURN |
|---|---|
| 同一台电脑两个标签页 / 同一局域网 | ❌ 不需要（host 候选直连） |
| 跨网（办公网 ↔ 4G）、对称 NAT、企业防火墙封 UDP | ✅ 需要 |
| 只想验证前端通话链路 | ❌ 先不装，直连能通即可 |

coturn 同时提供 **STUN**（免费、无认证）和 **TURN**（需临时凭据），装一次两样都有。

---

## 1. 路线选择

| 环境 | 推荐方式 | 说明 |
|---|---|---|
| **Windows 10/11 本机** | MSYS2 编译原生 `turnserver.exe` | WSL2 在 Win10 是 NAT 模式，**UDP 进不来**，不能给 Windows 浏览器用 |
| **内网 Linux（如 192.168.9.104）** | `apt install coturn` | 最省事，和公网服务器同一套步骤 |
| 公网 Linux | 同上 + TLS + 公网 `external-ip` | 见 §7 |

> 只想快速验证：直接跳到 §2（Linux），5 分钟能出结果。

---

## 2. Linux 部署（内网服务器 / 后续公网同一套）

### 2.1 安装

```bash
# Ubuntu / Debian
sudo apt update && sudo apt install -y coturn

# CentOS / Rocky（需 EPEL）
sudo dnf install -y epel-release && sudo dnf install -y coturn
```

启用服务（Debian 系默认关闭）：

```bash
sudo sed -i 's/^#TURNSERVER_ENABLED=1/TURNSERVER_ENABLED=1/' /etc/default/coturn
```

### 2.2 配置（内网开发版）

```bash
sudo cp /etc/turnserver.conf /etc/turnserver.conf.bak
sudo tee /etc/turnserver.conf > /dev/null <<'EOF'
# ── 监听 ──
listening-port=3478
listening-ip=0.0.0.0

# ── 认证（与后端 TURN_SECRET 完全一致）──
use-auth-secret
static-auth-secret=dev-turn-secret-change-me
realm=burnmsg.local

# ── 中继端口：内网测试缩小范围，方便放行防火墙 ──
min-port=49160
max-port=49200

# ── 本地测试不需要 TLS/DTLS 监听 ──
no-tls
no-dtls
no-cli
fingerprint

# ── 日志 ──
verbose
log-file=/var/log/turnserver.log
EOF
```

> `external-ip` 在内网直连（旁路 NAT）时可以不写；如果这台机器本身在 NAT 后面（如云主机、家用路由器后），必须写 `external-ip=公网IP/内网IP`，否则分配的中继地址不可达。

### 2.3 启动与自检

```bash
sudo systemctl restart coturn
sudo systemctl status coturn --no-pager
sudo ss -ulnp | grep 3478          # 应看到 turnserver 监听 UDP 3478
```

手动前台跑（排错时用，日志直接刷屏）：

```bash
sudo systemctl stop coturn
sudo turnserver -c /etc/turnserver.conf -v
```

### 2.4 防火墙

```bash
# ufw
sudo ufw allow 3478/udp
sudo ufw allow 3478/tcp
sudo ufw allow 49160:49200/udp

# firewalld
sudo firewall-cmd --permanent --add-port=3478/udp --add-port=3478/tcp
sudo firewall-cmd --permanent --add-port=49160-49200/udp
sudo firewall-cmd --reload
```

云主机还要在**安全组**放通同样端口。

---

## 3. Windows 本机部署（无 Docker）

Windows 10 的 WSL2 是 NAT 模式，UDP 无法从 Windows 侧进入，所以给浏览器用的 TURN 必须**原生 exe**。

### 3.1 安装 MSYS2

下载 <https://www.msys2.org/> → 安装到 `C:\msys64` → 打开 **MSYS2 MINGW64**。

```bash
pacman -Syu
pacman -S --needed mingw-w64-x86_64-toolchain mingw-w64-x86_64-cmake \
  mingw-w64-x86_64-libevent mingw-w64-x86_64-openssl make git
```

### 3.2 编译

```bash
cd /c/
git clone https://github.com/coturn/coturn.git
cd coturn && mkdir build && cd build
cmake -G "MSYS Makefiles" -DCMAKE_INSTALL_PREFIX=/mingw64 \
  -DWITH_MYSQL=OFF -DWITH_PGSQL=OFF -DWITH_REDIS=OFF -DWITH_MONGO=OFF ..
make -j4 && make install
```

产物：`C:\msys64\mingw64\bin\turnserver.exe`（同目录还有 `turnutils_uclient.exe`、`turnutils_stunclient.exe`）。

> 依赖 DLL 在同目录；运行时要么在该目录执行，要么把 `C:\msys64\mingw64\bin` 加进 PATH。

### 3.3 配置

`C:\coturn\turnserver.conf`：

```conf
listening-port=3478
listening-ip=0.0.0.0

# 必须写本机局域网 IP（ipconfig 查看），写 127.0.0.1 手机连不上
external-ip=192.168.1.23

use-auth-secret
static-auth-secret=dev-turn-secret-change-me
realm=burnmsg.local

min-port=49160
max-port=49200

no-tls
no-dtls
no-cli
fingerprint
verbose
log-file=C:\coturn\turn.log
```

### 3.4 启动（管理员 CMD）

```cmd
cd C:\msys64\mingw64\bin
turnserver.exe -c C:\coturn\turnserver.conf
```

### 3.5 防火墙（管理员 PowerShell）

```powershell
New-NetFirewallRule -DisplayName "coturn-udp-3478" -Direction Inbound -Protocol UDP -LocalPort 3478 -Action Allow
New-NetFirewallRule -DisplayName "coturn-tcp-3478" -Direction Inbound -Protocol TCP -LocalPort 3478 -Action Allow
New-NetFirewallRule -DisplayName "coturn-relay"    -Direction Inbound -Protocol UDP -LocalPort 49160-49200 -Action Allow
```

### 3.6 常驻运行（可选）

用 NSSM 注册成 Windows 服务：

```powershell
nssm install coturn "C:\msys64\mingw64\bin\turnserver.exe" "-c C:\coturn\turnserver.conf"
nssm set coturn AppDirectory "C:\msys64\mingw64\bin"
nssm start coturn
```

---

## 4. 生成测试凭据（与后端算法一致）

coturn `use-auth-secret` 的规则：

```
username   = "<过期时间戳(秒)>:<userId>"
credential = base64( HMAC-SHA1( TURN_SECRET, username ) )
```

本地没有后端时，用这段 Node 脚本（`node gen-turn-cred.js`）：

```js
const crypto = require('crypto')
const SECRET = 'dev-turn-secret-change-me'   // 与 static-auth-secret 一致
const HOST   = '192.168.1.23'                // Windows 本机：局域网 IP；Linux：服务器 IP
const TTL    = 3600

const username = `${Math.floor(Date.now() / 1000) + TTL}:devuser`
const credential = crypto.createHmac('sha1', SECRET).update(username).digest('base64')

console.log(JSON.stringify({ urls: [`turn:${HOST}:3478`], username, credential, ttl: TTL }, null, 2))
```

---

## 5. 三步自检

```bash
# ① STUN 是否响应
turnutils_stunclient <HOST>

# ② TURN 认证 + 分配（把脚本输出的值填进去）
turnutils_uclient -v -u "<username>" -w "<credential>" -p 3478 <HOST>

# ③ 看日志里的 allocation / relay 地址
grep -iE "allocation|relay" /var/log/turnserver.log     # Linux
type C:\coturn\turn.log | findstr /i "allocation relay" # Windows
```

第 ② 步成功会打印收发字节数；`401` 表示 secret 不一致或 username 已过期。

### 浏览器验证（关键一步）

打开 <https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/>

```
STUN or TURN URI: turn:192.168.1.23:3478
Username:         <脚本输出>
Password:         <脚本输出>
```

点 **Add Server → Gather candidates**，看到 `typ relay` 即成功。

再验证媒体：两个标签页都设 `iceTransportPolicy: 'relay'`，互通音频 → 中继链路彻底打通。

---

## 6. 接入后端

`.env`：

```bash
# STUN 直接复用 coturn 的 3478（不引入任何第三方公共 STUN）
STUN_URLS=stun:192.168.1.23:3478
TURN_URLS=turn:192.168.1.23:3478
TURN_SECRET=dev-turn-secret-change-me
TURN_TTL_SECONDS=3600
```

重启后端后：

```bash
curl -H "Authorization: Bearer <token>" http://127.0.0.1:9091/api/v1/calls/turn-credentials
```

期望（启用 TURN）：

```json
{
  "code": 0,
  "data": {
    "urls": ["stun:192.168.1.23:3478", "turn:192.168.1.23:3478"],
    "username": "1763000000:<userId>",
    "credential": "……",
    "ttl": 3600,
    "turn_enabled": true
  }
}
```

未配置时返回 `turn_enabled: false`、`username/credential: null`、`ttl: 0`（前端提示网络受限但仍尝试直连）。

> 注意：**`STUN_URLS` 不要填 `stun.l.google.com`**。公共 STUN 会拿到用户公网 IP 与呼叫时间（元数据外泄），境内可达性也不稳定。

---

## 7. 迁到公网服务器要改 4 处

| 项 | 本地 | 公网 |
|---|---|---|
| `external-ip` | 局域网 IP | 公网 IP；NAT 后写 `公网IP/内网IP` |
| `static-auth-secret` | dev 值 | 32 字节强随机（`openssl rand -base64 32`） |
| 端口段 | 49160-49200 | 49152-65535（或按并发裁剪） |
| TLS | `no-tls` | 去掉，配证书并开 5349（必要时 443 兜底） |

公网配置示例：

```conf
listening-port=3478
tls-listening-port=5349
external-ip=47.x.x.x/10.0.0.5

use-auth-secret
static-auth-secret=<强随机>
realm=turn.example.com

min-port=49152
max-port=65535

cert=/etc/letsencrypt/live/turn.example.com/fullchain.pem
pkey=/etc/letsencrypt/live/turn.example.com/privkey.pem

fingerprint
no-cli
stale-nonce=600

# 生产建议：限速与配额，防被刷
total-quota=200
bps-capacity=0
```

对外端口：`3478/udp`、`3478/tcp`、`5349/tcp+udp`、`49152-65535/udp`。

---

## 8. 安全建议

| 项 | 做法 |
|---|---|
| secret | ≥32 字节随机；泄露后立即轮换（旧凭据 1 小时内自然失效） |
| 限速 | `total-quota`（并发分配数）、`max-bps`（单会话带宽） |
| 禁止滥用 | 公网部署可加 `no-multicast-peers`；按需 `denied-peer-ip` 屏蔽内网段（**本地测试不要加，会拦住内网中继**） |
| 关闭管理口 | `no-cli` |
| 日志 | 只记录连接元数据；不要开 `--log-binding` 等调试开关到生产 |
| 证书 | `turns:` 用 Let's Encrypt，配自动续期 |

---

## 9. 排错对照表

| 现象 | 原因 | 处理 |
|---|---|---|
| `401 Unauthorized` | secret 不一致 / username 过期 | 对齐 `static-auth-secret` 与后端；确认时间戳在未来 |
| 分配超时 | 防火墙未放 UDP / `external-ip` 错 | 查 `ss -ulnp`、安全组、iptables |
| 有 `relay` 候选但连不上 | 中继地址不可达（NAT/回环） | `external-ip` 写真实可达 IP |
| 同机两标签页能通、手机不行 | 主机防火墙 | 放行 3478 与中继端口段 |
| 服务启动即退出 | 端口被占 / 配置语法错 | `netstat -ano \| findstr :3478`；前台 `-v` 看报错 |
| Windows 报缺 DLL | 不在 `mingw64\bin` 目录 | 在该目录运行或加 PATH |
| STUN 通、TURN 不通 | 未开 `use-auth-secret` 或没配 `static-auth-secret` | 检查两行是否都在配置里 |
| 浏览器看不到 relay | `external-ip` 为 127.0.0.1 | 改局域网/公网 IP |

---

## 10. 验收清单

- [ ] `turnutils_stunclient <HOST>` 返回成功
- [ ] `turnutils_uclient` 能分配并收发
- [ ] trickle-ice 页面出现 `typ relay`（UDP）
- [ ] 两个标签页强制 `relay` 能通音频
- [ ] 手机（同 WiFi）能通过 TURN 通话
- [ ] 后端 `/calls/turn-credentials` 返回 `turn_enabled: true`
- [ ] 日志里无 `401`、无 `allocation timeout`
