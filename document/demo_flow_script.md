# EcoLens — Demo Flow 文字稿 + Label 速查

> 配合架构图 `ecolens_architecture_diagrams.png` 练习。
> 箭头方向 = **谁发起这次调用**;红 = 跨云 (AWS↔GCP);虚线 = 校验/只读/helper;1–7 = 演示顺序。

---

## 一、组件清单（图上每个框是什么）

| 图上显示名 | 真实服务 | 一句话作用 |
|---|---|---|
| End user | 用户 | 真人 |
| Web app (browser) — React SPA | React 单页应用 | 前端,跑在浏览器里 |
| Amazon Cognito — User authentication (JWT + JWKS) | AWS Cognito | 登录 + 发 JWT 令牌 + 提供 JWKS 核验公钥 |
| Amazon API Gateway — HTTP API + JWT authorizer | AWS API Gateway | AWS 这侧的 API 前门,带 JWT 校验 |
| Upload service — presigned PUT + dedup | AWS Lambda | 签发上传用预签名 URL + checksum 查重 |
| View & download media — presigned GET | AWS Lambda | 签发查看用预签名 URL |
| Manage subscriptions — SNS filter policy | AWS Lambda | 设置/管理标签订阅(SNS filter policy) |
| Delete & notify — delete S3 + publish | AWS Lambda (`ops`) | 删文件 + 手动改标签后发通知 |
| AI image & video processing — thumbnail / video 1fps / ML tags | AWS Lambda (`process-image`) | 缩略图 / 视频抽帧 / ML 打标签 / 入库 |
| Query-by-image (AI inference) — query file not persisted | AWS Lambda (`ecolens-inference`) | 按图搜图专用 ML 推理(查询图不存) |
| Amazon S3 — Original media storage | S3 私有桶 | 存原图/原视频 |
| Amazon S3 — Thumbnail storage (+ dedup markers) | S3 私有桶 | 存缩略图 + `dedup/{md5}` 查重标记 |
| Amazon S3 — AI model storage (env-swappable) | S3 私有桶 | 存 ML 模型（路径用 env 配置,可换模型不改代码） |
| Amazon SNS — Per-species email notifications | AWS SNS | 按物种标签订阅 → 发邮件 |
| Cloud Functions — Search & data API | GCP Cloud Functions | GCP 这侧的 API:查询/改标签/删除/JWKS 核验入口 |
| Cloud Firestore — Tags + URLs metadata DB | GCP Firestore | 元数据库:type / tags / 图片+缩略图 URL |
| Subscriber email | 邮箱 | 收通知的订阅者 |

---

## 二、主流程 1–7（照这个顺序讲 / 演）

**0. uses** — 用户用浏览器打开 React SPA。

**1. Login**（SPA → Cognito）
> "用户点登录,跳到 Cognito Hosted UI 输账号密码,Cognito 验证通过后**发回一张 JWT 令牌**给浏览器。"
→ 对应 **1.1 注册/登录/登出**。

**2. AWS API requests (signed in)**（SPA → API Gateway）
> "登录后,SPA 每次调 AWS 后端都把 JWT 放进 `Authorization: Bearer` 头。请求先到 API Gateway,它的 **JWT authorizer** 先核验令牌(虚线 verify JWT → Cognito),通过才放行,否则 401。"
→ 对应 **1.2 访问控制** + **1.3 IAM**。

**3. PUT file using presigned URL**（SPA → S3 Original media storage）
> "上传分**两步**:① 浏览器先经 API Gateway 向 **Upload service** 要一个**预签名 URL**(presigned URL),Upload service 顺手做 **checksum 查重**(读**缩略图桶**里的 `dedup/{md5}` 标记);② 浏览器拿这个 URL **把文件直接 PUT 进私有 S3**。**文件全程不经过 Lambda** —— 既绕开 Lambda 6MB 限制,也是 AWS 推荐的安全上传方式。"
→ 对应 **2.1.1 上传 + checksum dedup**。
> 💡 易错点:Lambda 只"签票 + 查重",**不搬文件**;返回的那张 URL 是 Lambda→浏览器的**响应**,按约定不画。

**4. New-file event**（S3 → AI image & video processing）
> "S3 一收到新文件就**触发事件**,自动调用 AI 处理 Lambda。它做四件事:生成**缩略图**(保持比例+压缩,写进 Thumbnail storage)、视频**每秒抽 1 帧**、**加载 ML 模型**(从 AI model storage 读)、跑 **ML 打标签**。"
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
> "按图搜图分**两步、跨两云**:① **认图** —— GCP 把查询图**跨云外包**给 AWS 的 Query-by-image 推理 Lambda 跑模型,拿回标签;② **匹配** —— GCP 拿标签在自己的 **Firestore** 里找出匹配的已存图。SPA 只跟 GCP 一个入口对话(和第 6 步同一个查询 API)。**查询图谁都不存**(AWS 推理用完即弃、GCP 不持久化)。"
→ 对应 **2.2.3 按图搜图(关键:不持久化查询图)**。

---

## 三、支撑连线（非编号,被 Q&A 问到时能答）

| 连线 (label) | 从 → 到 | 含义 / 得分点 |
|---|---|---|
| verify JWT（虚线） | API Gateway → Cognito | authorizer 核验令牌 (1.2/1.3) |
| request presigned PUT URL + dedup | API Gateway → Upload service | 浏览器来要"上传票" + 触发查重 (2.1.1) |
| request presigned GET | API Gateway → View & download | 来要"查看票" |
| manage subscriptions | API Gateway → Manage subscriptions | 管理订阅入口 (2.3.3) |
| delete / notify | API Gateway → Delete & notify | 删除/通知入口 (2.3.2/2.3.3) |
| read dedup/{md5} marker（虚线） | Upload service → Thumbnail S3 | 按 checksum 查重,标记存在缩略图桶 (2.1.1) |
| issue view links（虚线） | View&download → Original / Thumbnail S3 | 发查看预签名 URL（私有桶,1.3） |
| set subscription / filter | Manage subscriptions → SNS | 设标签订阅 + filter policy (2.3.3) |
| delete original | Delete&notify → Original S3 | 删原图 (2.3.2) |
| delete thumbnail | Delete&notify → Thumbnail S3 | 删缩略图 (2.3.2) |
| notify on tag-add | Delete&notify → SNS | 手动**加**标签后通知 (2.3.3) |
| write thumbnail | AI processing → Thumbnail S3 | 写缩略图 (2.1.2) |
| read model（虚线） | AI processing → Model S3 | 读 ML 模型（env 配置；inference 也用到,图上简化为 1 条） |
| notify on upload | AI processing → SNS | 上传打标签命中订阅时通知 (2.3.3) |
| email | SNS → Subscriber email | 发邮件给订阅者 (2.3.3) |
| read / write / delete metadata | Cloud Functions → Firestore | GCP 读写删数据库 |
| delete / notify (forwards JWT)（红） | Cloud Functions → API Gateway | GCP 跨云调回 AWS,转发 JWT (1.3/2.3.2/2.3.3) |
| verify JWT (JWKS)（红虚线） | Cloud Functions → Cognito | GCP 拿 JWKS 公钥核验 JWT (1.3 跨云) |

---

## 四、Label 速查表（图上每个字什么意思）

- **uses** — 用户使用前端
- **1. Login** — 登录换 JWT
- **2. AWS API requests (signed in)** — 带令牌调 AWS API
- **3. PUT file using presigned URL** — 浏览器用预签名 URL 把文件**直传** S3(不经 Lambda)
- **4. New-file event** — S3 新文件触发处理
- **5. Save tags & links** — 处理结果跨云入库 Firestore
- **6. Search / edit tags / delete** — 查询/改标签/删除
- **7. Search by image** — 按图搜图(GCP 借 AWS 认图,再在 Firestore 匹配)
- **presigned URL（预签名 URL）** — Lambda **本地签出**的限时通行证;浏览器拿它**直连 S3**,文件不经 Lambda
- **dedup/{md5} marker** — 按 **checksum** 存的查重标记(放在缩略图桶)
- **X-Internal-Key** — 服务间共享密钥（不是用户令牌;保护跨云内部调用,fail-closed）
- **JWT** — 登录后拿到的身份令牌(`Authorization: Bearer`)
- **JWKS** — Cognito 的公钥端点,别人拿它来验 JWT 签名
- **verify JWT** — 核验令牌真伪
- **forwards JWT** — GCP 把用户令牌转发回 AWS,让 AWS 也能验身份

---

## 五、图例（legend，照念）

- **箭头** = 发起方 → 目标(请求/事件/写入/通知);返回不画
- **红色** = 跨云调用 (AWS ↔ GCP)
- **虚线** = JWT 核验 / 只读 / helper 访问
- **1–7** = 演示讲解顺序

---

## 六、一句话总览（开场可用）

> "EcoLens 是多云无服务器架构:**AWS** 负责身份(Cognito)、上传与 AI 处理(Lambda + S3)、通知(SNS);**GCP** 负责查询与数据(Cloud Functions + Firestore)。同一套 Cognito 身份**跨两云共用**,跨云调用用 **JWT + 共享密钥**双重保护。"
