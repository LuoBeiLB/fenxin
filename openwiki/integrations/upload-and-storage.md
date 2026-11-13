---
type: integration
title: 附件与存储 — 本地上传、sharp 缩略图与 OSS 降级链路
description: POST /upload 的完整存储链路：multer 磁盘落盘与 50MB/30 次限流、sharp 生成 480 宽 webp 缩略图、ali-oss 内网上传与外网签名 URL、成功后清理本地副本、任一步失败回退本地 /uploads/，以及双上传原图回填和焚毁阶段的附件物理删除。
tags: [file-upload, multer, sharp, thumbnails, aliyun-oss, signed-url, serve-static, attachment-purge, fallback]
verified:
  - by: openwiki/0.9.0
    at: 2026-11-10T06:51:51.918Z
sources:
  - id: openwiki-source-6f942868211df3b39be930b3
    resource: repo://docs/ENGINEERING_BACKEND.md
  - id: openwiki-source-2af3421ebc474ea55fea8a3b
    resource: repo://openapi.yaml
  - id: openwiki-source-8f7fe5967c33ec70065500a4
    resource: repo://src/app.module.ts
  - id: openwiki-source-a3c579f281152974eebeb291
    resource: repo://src/entities/message.entity.ts
  - id: openwiki-source-d4189bbeecb62806cb297b5a
    resource: repo://src/main.ts
  - id: openwiki-source-3c8f1a9f2ef40d8edbec1e87
    resource: repo://src/modules/e2e/e2e.service.ts
  - id: openwiki-source-7cd0ae86db11d0b3c3dd8376
    resource: repo://src/modules/message/destroy.service.ts
  - id: openwiki-source-bdeb678b9597ba2e24f3f85d
    resource: repo://src/modules/message/dto/index.ts
  - id: openwiki-source-84b4e934c1875b5c6425f125
    resource: repo://src/modules/message/message.controller.ts
  - id: openwiki-source-1472414fc0b326cfe44482d9
    resource: repo://src/modules/message/message.service.ts
  - id: openwiki-source-45362568a8488c3a8ddd0aec
    resource: repo://src/modules/stats/stats.service.ts
  - id: openwiki-source-188b9e89e8257371abee6d58
    resource: repo://src/modules/upload/oss.module.ts
  - id: openwiki-source-4b574c3e0d606d006f85c59f
    resource: repo://src/modules/upload/oss.service.spec.ts
  - id: openwiki-source-da7bcc3d05d542e8cac190bb
    resource: repo://src/modules/upload/oss.service.ts
  - id: openwiki-source-9f138542ac44542cbb8305c6
    resource: repo://src/modules/upload/upload.controller.spec.ts
  - id: openwiki-source-dc3b97dc9d36b6b3b9863ecf
    resource: repo://src/modules/upload/upload.controller.ts
  - id: openwiki-source-9650c0c37ad5cdcf1438bc12
    resource: repo://test/modules/secret-chat/e2e.service.spec.ts
generated: { by: "openwiki/0.9.0", at: "2026-11-10T06:51:51.918Z" }
---

# 附件与存储 — 本地上传、sharp 缩略图与 OSS 降级链路

附件在本系统里有一条**固定的三段式链路**：先落本地磁盘（因为 `sharp` 必须读本地文件），再尝试推 OSS，最后按成功/失败二选一返回「签名 URL」或「本地静态路径」。整条链路的优先级只有一条——**可用性优先**：OSS 挂了、配置缺了、sharp 挂了、删本地副本挂了，都不能让上传或烧信主流程失败。

对外只有一个入口：`POST /api/v1/upload`（`@Controller('upload')` 挂在全局前缀 `api/v1` 下），必须携带 JWT，`multipart/form-data` 字段名固定 `file`。同目录还有两个同级写入者：App 版本模块写 `UPLOAD_DIR/app/`（APK），但附件链路只由 `UploadController` + `OssService` 负责。

## 一次上传的完整决策

<!-- openwiki: mermaid parse failed and this diagram was converted to a text fence so it does not break rendering. Fix the diagram source and restore the mermaid fence. Parser error: Heuristic: a semicolon inside a label breaks rendering; rephrase the label. -->
```text
flowchart TD
    A["POST /upload<br/>multipart 字段 file"] --> B{"文件存在?"}
    B -- "否" --> B1["400 未接收到文件"]
    B -- "是" --> C["multer diskStorage<br/>mkdir UPLOAD_DIR 后落盘<br/>filename = randomUUID + extname"]
    C --> D{"mimetype 是 image/* 且非 gif?"}
    D -- "否" --> E["thumb = null"]
    D -- "是" --> F["sharp resize width 480<br/>withoutEnlargement, webp q75<br/>写 UPLOAD_DIR/thumb/&lt;base&gt;_thumb.webp"]
    F --> G{"生成成功?"}
    G -- "否" --> E
    G -- "是" --> H["thumb = base + absPath"]
    E --> I{"oss.enabled ?"}
    H --> I
    I -- "否" --> L["本地模式返回<br/>url = /uploads/&lt;filename&gt;"]
    I -- "是" --> J["oss.put uploads/&lt;filename&gt;"]
    J --> K{"put 成功?"}
    K -- "否" --> L
    K -- "是" --> M{"有缩略图?"}
    M -- "是" --> N["oss.put uploads/thumb/&lt;base&gt;_thumb.webp"]
    M -- "否" --> O["thumb_url = null"]
    N --> P{"缩略图 put 成功?"}
    P -- "否" --> L
    P -- "是" --> Q["unlink 本地原图 + 本地缩略图<br/>（失败忽略）"]
    O --> Q
    Q --> R["返回签名 URL（外网 https）"]
```

图注：任何一条 `put` 失败都会整批退回本地模式——此时**已落盘的文件保留**，异常被静默吞掉，调用方只看到「一切正常 + 本地路径」。

## 落盘：diskStorage、UUID 文件名与建目录

`FileInterceptor('file', {...})` 的 `diskStorage` 有两个显式回调，各自修一个真实故障：

- **`destination`**：`resolve(process.cwd(), process.env.UPLOAD_DIR || './uploads')`，并在回调里 `fs.mkdirSync(dir, { recursive: true })`。multer 的 `diskStorage` **不会自动建目录**，新服务器首传会直接 `ENOENT`（`app-version.controller.ts` 里对 `UPLOAD_DIR/app/` 有同样的补丁）。`main.ts` 启动时也会建一次根目录，但两层都需要：一层管启动期，一层管运行期目录被外部删掉的场景。
- **`filename`**：`${randomUUID()}${extname(file.originalname)}`。原始文件名**不进磁盘路径**，因此不存在中文/特殊字符/路径穿越问题，同时文件名本身成为天然的内容不可变标识——这正是静态服务敢给长缓存的前提。

限制与限流都写在这个装饰器上：

| 约束 | 值 | 越界行为 |
|---|---|---|
| `limits.fileSize` | `50 * 1024 * 1024`（50MB） | multer 中止写入，返回 413 |
| `@Throttle({ default: { limit: 30, ttl: 60000 } })` | 每 IP 每分钟 30 个文件 | 429 |

30/分钟的出处是注释里的算式：50MB × 30 ≈ 1.5GB/分钟的磁盘写入上限。源码注释同时留下了已知取舍——**限流维度是 IP 而非用户 ID**，公司出口共享公网 IP 时会互相挤占，公网上线前被标记为待评估项。全局限流（每 IP 每分钟 300）在 `ThrottlerModule` 里，这条更紧的覆盖掉它。

### 中文文件名：latin1 → utf8 补正

multer 按 latin1 解码 `originalname`，中文文件名会变乱码。控制器在返回前做一次转码：

```ts
const file_name = Buffer.from(file.originalname, 'latin1').toString('utf8');
```

只影响响应里的 `file_name`（用户可见的展示名），**不参与磁盘命名**，所以转码失败最坏情况只是展示名难看。

## 缩略图：宽 480 webp，失败即放弃

`makeThumb()` 的输入是 multer 的 `Express.Multer.File`，输出 `{ base, absPath } | null`：

- **跳过条件**：`mimetype` 不以 `image/` 开头，或恰为 `image/gif`。gif 被显式排除是为了**保住动图**——转成 webp 只会得到一帧静态图。
- **产出**：`sharp(file.path).resize({ width: 480, withoutEnlargement: true }).webp({ quality: 75 })`，写到 `UPLOAD_DIR/thumb/<去扩展名的 filename>_thumb.webp`。`withoutEnlargement` 保证小图不被放大。注释给出典型体积 30~80KB。
- **失败容错**：整段包在 `try/catch` 里，异常返回 `null`；前端看到 `thumb_url === null` 就回退用原图。**缩略图永远不是上传成功的必要条件。**

`base` 与 `absPath` 是刻意分开返回的：`base` 用于拼 URL 路径（`/uploads/thumb/<base>_thumb.webp` 或 OSS key `uploads/thumb/<base>_thumb.webp`），`absPath` 供 OSS 上传读取与本地副本清理 `unlink`。因为落到 OSS 的 key 与本地相对路径**同构**，两份存储的对象命名天然一致。

## OSS：两个 client、内网上传、外网签名

`OssService` 是 `@Global()` 模块 `OssModule` 的唯一 provider，因此 `UploadController`、`DestroyService`、`E2eService` 都能直接注入，模块文件里看不到 `imports` 边。

### enabled 判定：三缺一即关闭

```ts
const on = (process.env.OSS_ENABLED || 'false') === 'true';
const bucket = process.env.OSS_BUCKET || '';
const ak = process.env.OSS_ACCESS_KEY_ID || '';
const sk = process.env.OSS_ACCESS_KEY_SECRET || '';
this.enabled = on && !!(bucket && ak && sk);
```

`OSS_ENABLED` 是字符串严格比较（`'true'` 之外一律关闭），且**配置不全等价于关闭**——不是启动报错，而是打一行 warn 后整条链路静默走本地。这让「忘了填 AccessKey」退化成「附件存本地」，而不是「上传 500」。关闭分支**根本不 `require('ali-oss')`**，所以未启用时连模块依赖都不会加载。

### 两个客户端实例的分工

| 实例 | 构造参数 | 用途 |
|---|---|---|
| `client` | `region` + `internal`（`OSS_INTERNAL`，默认 `true`）+ `secure: true` | `put` / `delete` |
| `signer` | `region` + `secure: true`，**不带 `internal`** | 仅 `signatureUrl`，生成给前端下载的外网 https 地址 |

内网/外网分离是一条成本约束：同地域 ECS → OSS 走 `oss-*-internal` endpoint **免流量费、不占 ECS 公网出带宽**；而前端必须拿到公网可达的 URL，所以签名必须由外网 endpoint 的 client 生成。`OSS_INTERNAL=false` 是本地开发机的逃生口——开发机不在阿里云机房，连不通内网地址。两个 client 共用 `timeout: 30000`。

`put()` 有三条硬约束，都是为了让调用方只做「成功/异常」二分判断：

1. 未启用时直接 `throw new Error('OSS disabled')`；
2. 成功后**不返回 OSS 的原始 url**，而是返回 `this.signedUrl(key)`——原始 url 是内网地址，前端不可达；
3. `r.url` 缺失也 `throw`（`OSS put 未返回 url（key=...）`），把异常语义统一成「抛 → 上层降级」。

上传时附带 `Cache-Control: public, max-age=31536000, immutable`，与本地静态服务的强缓存语义对齐（见下节）。

### 签名有效期：默认 10 年

```ts
const expires = parseInt(process.env.OSS_URL_EXPIRES || '315360000', 10);
return this.signer.signatureUrl(key, { expires });
```

`315360000` 秒 = 10 年。这个反常的长有效期是**有意的语义对齐**：旧版本地 `/uploads/xxx` 就是「URL 即永久凭证」，一旦签名短命，历史消息里的图片会因过期而裂图，而焚信的产品语义要求历史可见。代价必须写清楚——**bucket 必须保持私有，签名 URL 就是凭证本身**，任何拿到 URL 的人都能访问该对象，直到 10 年后或对象被删除。

## 静态 `/uploads` 路由与两种合法存储值

`ServeStaticModule.forRoot({ rootPath: UPLOAD_DIR, serveRoot: '/uploads', serveStaticOptions: { maxAge: '30d', immutable: true } })` 把本地目录直接挂在 `/uploads` 前缀下，且**不受 JWT 守卫保护**：它由 Nest 的静态中间件在路由层之前处理，不走 `JwtAuthGuard`。这与 OSS 签名 URL「URL 即凭证」的模型完全一致。

因此 `messages.file_url` / `messages.file_original_url` 这两列（各 `length: 500`, nullable）里**两种形态都是合法的**，并且会长期共存：

| 形态 | 例子 | 谁在用 |
|---|---|---|
| 站内相对路径 | `/uploads/<uuid>.pdf`、`/uploads/thumb/<uuid>_thumb.webp` | OSS 关闭时的新上传；OSS 上线前的全部历史消息 |
| 绝对 URL | `https://<bucket>.<region>.aliyuncs.com/uploads/...?Signature=...` | OSS 启用后的新上传 |

前端 `fileURL()` 对 `http(s)` 开头的地址直通、其余拼 baseURL，所以这次 OSS 改造**前端零改动**；同理，任何下游逻辑都不能假设 `file_url` 一定是相对路径。这条「双形态共存」是 `OssService.extractKey()` 存在的原因——它必须能区分「本 bucket 的绝对 URL」和「本地相对路径」，见后文焚毁清理。

## 双上传原图：压缩版先发，原图 PATCH 回填

图片消息走**两次上传**，因为聊天流要秒开、又不能牺牲「下载原图」：

1. 前端压缩图片 → `POST /upload` → 拿 `url`；
2. 立刻 `POST /messages` 发消息，`file_url` = 压缩版地址（聊天流立即可见）；
3. 后台把原图再 `POST /upload` 一次 → 拿 `url`；
4. `PATCH /api/v1/messages/:id/original-file`，body `{ file_original_url }` 回填到 `messages.file_original_url`。

`MessageService.updateOriginalFile()` 有四道校验，缺一不可：

- 消息不存在 → 404；
- `msg.sender_id !== userId` → 403（只有发送者本人能补）；
- `msg.is_recalled || msg.is_destroyed` → 400（已撤回/已焚毁不允许补）；
- `msg.file_original_url` 已非空 → 400（**只允许从 NULL 补填一次**，防覆盖/篡改）。

DTO 侧 `UpdateOriginalFileDto.file_original_url` 只做 `@IsString()` + `@MaxLength(500)`，**不校验前缀形态**——所以回填值同样可以是相对路径或 OSS 绝对 URL。

`file_original_url` 为 `NULL` 有三种正当来源：老消息、纯文本/语音、以及「压缩失败直接传原图」（此时没问题要补）。前端此时回退用 `file_url` 下载。发送时也可以在 `POST /messages` 直接带 `file_original_url`（`SendMessageDto` 支持），从而跳过 PATCH；PATCH 存在的意义是把「发消息」这一步从原图上传的耗时里解耦出来。

## 焚毁阶段的附件物理删除

附件地址只存在于消息行上，所以**删行之后再删附件就等于永久泄漏对象**。两条清理路径都遵守「先删附件、再删行」的顺序：

### `DestroyService.purge()` —— 单条消息真删除

`deleteAttachments()` 遍历 `[file_url, file_original_url]`，按形态分流：

```ts
if (/^https?:/i.test(u)) {
  await this.oss.deleteByUrl(u);   // OSS 对象（失败内部只告警）
  continue;
}
const base = path.basename(u.split('?')[0].split('#')[0]);
fs.unlinkSync(path.join(this.uploadDir, base));
```

两个细节值得注意：

- **本地分支用 `basename` 而非拼接完整路径**，因此 `/uploads/thumb/xxx_thumb.webp` 会被解析成 `xxx_thumb.webp` 并拼到 `UPLOAD_DIR` 根下——这是有意的简化，配上 `try/catch` 后语义就是「尽力删，找不到就算了」。`split('?')[0].split('#')[0]` 先剥掉 query/fragment 再取 basename。
- **整个附件删除在数据库事务之外**（`upsert` 墓碑 → 删确认记录 → 删回执 → 断 `reply_to_id` → 删消息行，这一段在事务里；`deleteAttachments(msg)` 在其后）。理由写在注释里：附件删除失败**绝不能回滚已删的行**，否则一次 I/O 抖动就会让真删除永远做不完。

`OssService.deleteByUrl()` 的容错是三层：未启用直接 return、非本 bucket 的 URL 直接 return、`delete` 抛错只 `logger.warn`。所以 `purge()` 的返回 `true` **不表示附件已被清理干净**，只表示消息行已被删除。

### `E2eService.hardDelete()` —— 私密会话整体销毁

同一套逻辑换了个位置：先查出该会话全部消息的 `id/file_url/file_original_url`，逐条 `oss.deleteByUrl`，**然后**才在事务里删回执/墓碑/消息/设置/成员/会话。注释的第一条就是「附件必须先删（URL 存在消息行上，删行后就拿不到了）」。注意这条路径**只处理 OSS**（本地路径会被 `extractKey` 判为 `null` 并跳过），与 `purge()` 的本地 `unlink` 分支不同。

### 已知缺口：缩略图与 OSS 孤儿对象

| 缺口 | 后果 | 来源 |
|---|---|---|
| 缩略图不清理 | `thumb_url` 从不落库（只在 `POST /upload` 响应里返回），因此删消息时无从得知缩略图 key，`uploads/thumb/*` 永久残留 | 团队决定，`docs/ENGINEERING_BACKEND.md` §「与设计的差异」第 1 条 |
| OSS 孤儿对象 | 原图 put 成功、缩略图 put 失败 → 整体降级本地，但原图对象已在云端，无人引用 | `upload.controller.ts` 注释「存储成本可忽略不计」 |

### `extractKey()`：删除前必须验明正身

```ts
const u = new URL(url);
if (!bucket || !u.hostname.startsWith(`${bucket}.`)) return null;
return decodeURIComponent(u.pathname.replace(/^\//, ''));
```

三道防空删：非 `http(s)`（本地相对路径）返回 `null`；hostname 不以 `${bucket}.` 开头返回 `null`（**防止把别人 bucket 的对象删掉**）；`URL` 解析异常返回 `null`。`decodeURIComponent` 负责还原 URL 编码过的文件名（`thumbnail%20a.webp` → `thumbnail a.webp`）。签名参数（`?Signature=...`）天然被 `pathname` 丢弃，所以「带签名的 URL」与「裸 key」都能正确还原。

一个容易踩的坑：hostname 匹配用的是 `startsWith(`${bucket}.`)`，所以 `fenxin-files-backup.oss-...` 这类同前缀桶名会被放行——bucket 命名应当避免这种前缀包含关系。

## 统计口径：本地目录仍被计入

`/admin/stats` 的 `storage` 字段里，`upload_bytes` / `upload_files` 来自对 `UPLOAD_DIR` 的**递归求和**（目录不存在按 0 处理），再与 `db_bytes` 相加得到 `total_bytes`。这意味着 OSS 启用后这个数字只反映本地残留（历史消息附件 + 降级落盘的文件），**不代表真实存储总量**；OSS 侧的容量需要去云控制台看。

## 配置面

| 变量 | 默认 | 作用 |
|---|---|---|
| `UPLOAD_DIR` | `./uploads` | 本地落盘根目录；`main.ts` 启动建一次、上传时再建一次；Docker 里为 `/app/uploads`，compose 挂命名卷 `app_uploads` |
| `OSS_ENABLED` | `false` | 总开关，字符串严格等于 `'true'` 才生效 |
| `OSS_BUCKET` | 空 | 三者缺一即 `enabled=false`；同时是 `extractKey` 的 hostname 前缀 |
| `OSS_ACCESS_KEY_ID` / `OSS_ACCESS_KEY_SECRET` | 空 | 同上；服务端专有，绝不回传前端 |
| `OSS_REGION` | `oss-cn-hangzhou` | 两个 client 共用 |
| `OSS_INTERNAL` | `true` | `true` = `put`/`delete` 走内网 endpoint；**本地开发机必须设 `false`** |
| `OSS_URL_EXPIRES` | `315360000`（10 年） | 签名有效期（秒） |

配置全貌与部署差异见 [配置总览](../operations/configuration.md) 与 [部署](../operations/deployment.md)。「OSS 已启用」的那一行启动日志会打印 `bucket`、`region` 以及 `上传走内网/外网 endpoint`，这是排查「为什么附件存到了本地」的第一手证据；关闭分支打印 `OSS 未启用（OSS_ENABLED=false 或配置不全）`——注意它**不告诉你缺哪一项**，需要自己核对上表。

## 测试锁定的行为

两个 spec 全量 mock `ali-oss` / `sharp` / `fs`，不碰网络与磁盘。

`src/modules/upload/oss.service.spec.ts`：

- `enabled` 判定：`OSS_ENABLED=false`、缺 `OSS_ACCESS_KEY_SECRET`、缺 `OSS_BUCKET` 三种情况都 `enabled === false` 且 **`ali-oss` 构造函数零调用**；配置齐全时恰好构造 **2 个** client。
- endpoint 选择：未设置或 `OSS_INTERNAL=true` → 第 1 个 client 的 `internal === true`；`=false` → `false`；**第 2 个（signer）的 `internal` 恒为 `undefined` 且 `secure === true`**，证明签名不受 `OSS_INTERNAL` 影响。
- `put`：断言第三个参数是那对 `Cache-Control` 头；返回的是 `signatureUrl` 的结果而非 `put` 原始 url；无 `url`、网络异常、未启用三种情况都 reject。
- `signedUrl`：`OSS_URL_EXPIRES=12345` 时传 `{ expires: 12345 }`；未配置时默认 `315360000`。
- `extractKey`：本 bucket 带编码文件名的 URL → key；**其他 bucket → `null`**；本地 `/uploads/a.png` → `null`；`undefined` → `null`。
- `deleteByUrl`：合法 URL 调 `delete(key)`；本地路径与未启用时**不调**；`delete` 抛错时 **resolve 而不 reject**（不阻塞焚毁主流程）。

`src/modules/upload/upload.controller.spec.ts`：

- OSS 成功路径：`put` 恰好两次、key 分别为 `uploads/<uuid>.png` 与 `uploads/thumb/<uuid>_thumb.webp`、响应为 `{ url, thumb_url, file_name, file_size }`、本地原图与缩略图**各 `unlink` 一次（共 2 次）**。
- 降级路径：`put` reject → `url` / `thumb_url` 匹配 `^\/uploads\//` 与 `^\/uploads\/thumb\//`，且 **`unlink` 零调用**（本地文件必须保留）。
- `oss.enabled === false` → 完全不调 `put`。
- gif / 非图片（`video/mp4`）→ `thumb_url === null`、只 `put` 一次；gif 成功路径下只 `unlink` 一份。
- `sharp` 的 `toFile` reject → 上传仍成功、`thumb_url === null`、只 `unlink` 原图。
- 中文文件名：latin1 字节流 → 返回 `聊天图片.pdf`。
- `file` 缺失 → `BadRequestException`。

焚毁侧的附件删除由 `src/modules/message/destroy.service.spec.ts` 覆盖（OSS 绝对 URL 走 `oss.deleteByUrl`、本地路径走 `unlink` 并容忍不存在）与 `test/modules/secret-chat/e2e.service.spec.ts` 覆盖（连同删除顺序断言「附件先删」）。私有会话销毁的完整生命周期见 [私密会话与设备绑定](../concepts/secret-chat-device-binding.md)，单条消息的焚毁与真删除时序见 [焚毁销毁生命周期](../workflows/burn-destruction-lifecycle.md)。

## 扩展边界

- **新增图片派生产物**（视频封面、音频波形）走同一模式即可：在 `makeThumb` 旁边加一个「返回 `{ base, absPath } | null` 的派生函数」，在 OSS 分支里多一次 `put`，在成功清理里多一次 `unlink`。**注意派生文件的地址目前无处落库**，这是缩略图被永久残留的根本原因；若要让派生件可回收，需要新列（例如 `thumb_url`）或在焚毁时按 `<base>_*` 前缀枚举。
- **换存储后端**（S3 / MinIO / 腾讯 COS）只需替换 `OssService` 内部：`put` / `signedUrl` / `extractKey` / `deleteByUrl` 四个方法的契约（抛异常→降级、URL→key 的单向还原、删除失败只告警）是 `UploadController` 与 `DestroyService` 唯一依赖的面。
- **改限流维度**（IP → 按 userId）只动 `@Throttle` 装饰器与自定义 `ThrottlerGuard`，不影响存储链路；源码注释已把它标为公网上线前的待办。
- **`storePath` 不属于扩展点**：`file_url` 的双形态共存是既定事实，任何新增的附件消费方（预览、转码、审计）都必须用 `^https?:` 判别，而不能假设相对路径。
