# EcoLens — Demo Flow 文字稿 + Label 速查

> 配合架构图 `ecolens_architecture_diagrams.png` 练习。
> 箭头方向 = **谁发起这次调用**;红 = 跨云 (AWS↔GCP);虚线 = 校验/只读;1–7 = 演示顺序。

---

## 一、组件清单（图上每个框是什么）

| 图上显示名 | 真实服务 | 一句话作用 |
|---|---|---|
| End user | 用户 | 真人 |
| Web app (browser) — React SPA | React 单页应用 | 前端,跑在浏览器里 |
| Amazon Cognito — User authentication (JWT) | AWS Cognito | 登录 + 发 JWT 令牌 + 提供核验公钥 |
| Amazon API Gateway — HTTP API + JWT authorizer | AWS API Gateway | AWS 这侧的 API 前门,带 JWT 校验 |
| Upload service | AWS Lambda | 发上传用的预签名 URL（含查重 dedup） |
| View & download media | AWS Lambda | 发查看用的预签名 URL |
| Manage subscriptions | AWS Lambda | 设置/管理标签订阅 |
| Delete & notify | AWS Lambda (`ops`) | 删文件 + 手动改标签后发通知 |
| AI image & video processing | AWS Lambda (`process-image`) | 缩略图 / 视频抽帧 / ML 打标签 / 入库 |
| Query-by-image (AI inference) | AWS Lambda (`ecolens-inference`) | 按图搜图专用的 ML 推理 |
| Amazon S3 — Original media storage | S3 私有桶 | 存原图/原视频 |
| Amazon S3 — Thumbnail storage | S3 私有桶 | 存缩略图 |
| Amazon S3 — AI model storage | S3 私有桶 | 存 ML 模型（路径用 env 配置,可换模型不改代码） |
| Amazon SNS — Email notifications | AWS SNS | 按标签订阅 → 发邮件 |
| Cloud Functions — Search & data API | GCP Cloud Functions | GCP 这侧的 API:查询/改标签/删除入口 |
| Cloud Firestore — Image database (tags & URLs) | GCP Firestore | 图片数据库:type / tags / 图片+缩略图 URL |
| Subscriber email | 邮箱 | 收通知的订阅者 |

---

## 二、主流程 1–7（照这个顺序讲 / 演）

**0. uses** — 用户用浏览器打开 React SPA。

**1. Login**（SPA → Cognito）
> "用户点登录,跳到 Cognito Hosted UI 输账号密码,Cognito 验证通过后**发回一张 JWT 令牌**给浏览器。"
→ 对应 **1.1 注册/登录/登出**。

**2. API requests (signed in)**（SPA → API Gateway）
> "登录后,SPA 每次调 AWS 后端都把 JWT 放进 `Authorization: Bearer` 头。请求先到 API Gateway,它的 **JWT authorizer** 先核验令牌(虚线 verify JWT → Cognito),通过才放行,否则 401。"
→ 对应 **1.2 访问控制** + **1.3 IAM**。

**3. Upload media**（SPA → S3 Original media storage）
> "用户上传图片/视频。Upload service Lambda 先发一个**预签名 URL**(issue upload link),浏览器再直接把原文件 PUT 进私有 S3。上传时按 **checksum 查重**,重复文件不重复存。"
→ 对应 **2.1.1 上传 + dedup**。

**4. New-file event**（S3 → AI image & video processing）
> "S3 一收到新文件就**触发事件**,自动调用 AI 处理 Lambda。它做四件事:生成**缩略图**(保持比例+压缩,写进 Thumbnail storage)、视频**每秒抽 1 帧**、**读模型**(read model ← AI model storage)、跑 **ML 打标签**。"
→ 对应 **2.1.2 缩略图/视频** + **2.1.3 ML 打标签**。

**5. Save tags & links (X-Internal-Key)**（处理 Lambda → GCP Cloud Functions,**红线跨云**）
> "处理完,把 type、tags、原图+缩略图 URL **跨云**写进 GCP 的 Firestore(经 Cloud Functions)。这条红线是服务间调用,用共享密钥 **X-Internal-Key** 保护(fail-closed)。同时若命中订阅,会 notify → SNS 发邮件。"
→ 对应 **2.1.3 入库** + **1.3 跨云** + **2.3.3 通知**。

**6. Search / edit tags / delete**（SPA → GCP Cloud Functions）
> "查询、改标签、删除这些操作,SPA **直接打 GCP** 的 Search & data API。"
> - 查询:按 **tag(逻辑 AND + 最小数量)** / 按物种;按**缩略图 URL → 原图 URL**。
> - 改标签:`operation` **1=加 / 0=删**,可批量。
> - 删除:GCP 再**调回 AWS**(红线 delete/notify, 转发 JWT)删 S3 原图+缩略图,并删 Firestore 记录。
> - GCP 凭什么信任请求?它拿浏览器转发来的同一张 JWT,去 Cognito **拉 JWKS 公钥核验**(红虚线 verify JWT JWKS)。
→ 对应 **2.2.1 / 2.2.2 / 2.3.1 / 2.3.2** + **1.3 跨云令牌**。

**7. Search by image (X-Internal-Key)**（GCP Cloud Functions → Query-by-image Lambda,**红线跨云**）
> "按图搜图:SPA 把查询图发给 GCP,GCP **跨云调** AWS 的 Query-by-image 推理 Lambda 跑模型识别,拿到标签后回 Firestore 按标签匹配出结果。**查询图不入库、不永久保存**。"
→ 对应 **2.2.3 按图搜图(关键:不持久化查询图)**。

---

## 三、支撑连线（非编号,被 Q&A 问到时能答）

| 连线 (label) | 从 → 到 | 含义 / 得分点 |
|---|---|---|
| verify JWT（虚线） | API Gateway → Cognito | authorizer 核验令牌 (1.2/1.3) |
| (无字 4 条) | API Gateway → 4 个请求 Lambda | 路由到 upload/view/subscriptions/delete&notify |
| issue upload link | Upload service → Original S3 | 发上传预签名 URL (2.1.1) |
| issue view links（虚线） | View&download → Original / Thumbnail S3 | 发查看预签名 URL（私有桶,1.3） |
| set subscription | Manage subscriptions → SNS | 设标签订阅 (2.3.3) |
| delete | Delete&notify → Original / Thumbnail S3 | 删原图+缩略图 (2.3.2) |
| notify | Delete&notify → SNS | 手动**加**标签后通知 (2.3.3) |
| write thumbnail | AI processing → Thumbnail S3 | 写缩略图 (2.1.2) |
| read model（虚线） | AI processing → Model S3 | 读 ML 模型（env 配置路径；inference 也用到,图上简化为 1 条） |
| notify (on upload) | AI processing → SNS | 上传打标签命中订阅时通知 (2.3.3) |
| email | SNS → Subscriber email | 发邮件给订阅者 (2.3.3) |
| read / write / delete | Cloud Functions → Firestore | GCP 读写删数据库 |
| delete / notify (forwards JWT)（红） | Cloud Functions → API Gateway | GCP 跨云调回 AWS,转发 JWT (1.3) |
| verify JWT (JWKS)（红虚线） | Cloud Functions → Cognito | GCP 拿 JWKS 公钥核验 JWT (1.3 跨云) |

---

## 四、Label 速查表（图上每个字什么意思）

- **uses** — 用户使用前端
- **1. Login** — 登录换 JWT
- **2. API requests (signed in)** — 带令牌调 AWS API
- **3. Upload media** — 上传原文件到 S3
- **4. New-file event** — S3 新文件触发处理
- **5. Save tags & links** — 处理结果跨云入库 Firestore
- **6. Search / edit tags / delete** — 查询/改标签/删除
- **7. Search by image** — 按图搜图
- **X-Internal-Key** — 服务间共享密钥（不是用户令牌;保护跨云内部调用,fail-closed）
- **JWT** — 登录后拿到的身份令牌(`Authorization: Bearer`)
- **JWKS** — Cognito 的公钥端点,别人拿它来验 JWT 签名
- **verify JWT** — 核验令牌真伪
- **issue upload/view link** — 发 S3 预签名 URL（私有桶,临时授权访问）
- **forwards JWT** — GCP 把用户令牌转发回 AWS,让 AWS 也能验身份

---

## 五、图例（legend，照念）

- **箭头** = 发起方 → 目标(请求/事件/写入/通知);返回不画
- **红色** = 跨云调用 (AWS ↔ GCP)
- **虚线** = JWT 核验 或 只读访问
- **1–7** = 演示讲解顺序

---

## 六、一句话总览（开场可用）

> "EcoLens 是多云无服务器架构:**AWS** 负责身份(Cognito)、上传与 AI 处理(Lambda + S3)、通知(SNS);**GCP** 负责查询与数据(Cloud Functions + Firestore)。同一套 Cognito 身份**跨两云共用**,跨云调用用 JWT + 共享密钥双重保护。"
