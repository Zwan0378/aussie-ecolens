# EcoLens Architecture Diagram — Final Spec
> Locked component list, connections, arrow semantics and legend for the multi-cloud
> architecture figure (team report §4.2.1 + demo §4.1.1). Reflects the **post-split**
> architecture: **6 Lambda functions** (query-by-image inference is its own function).

## 1. Diagram type
**Cloud Solution Architecture Diagram (C4 container-level view)**, using **official AWS +
Google Cloud icons**. Hybrid: cloud boundaries + official icons (solution/deployment) at
service/container granularity (C4 container level). Not pure C4, not pure deployment.

## 2. Caption (under the figure)
> *Figure X. Aussie EcoLens — Cloud Solution Architecture Diagram (C4 container-level view).
> Official AWS and Google Cloud icons. Arrows show runtime interactions in the
> initiating-side → target direction (responses not drawn); red = cross-cloud calls;
> dashed = verification / read-only / helper access; 1–7 = demo walkthrough order.*

## 3. Components (service name + purpose; official icons)

### Client
- **End user**
- **Web app (browser)** — React SPA

### AWS Cloud
| Service name | Purpose |
|---|---|
| **Amazon Cognito** | User authentication (JWT + JWKS) |
| **Amazon API Gateway** | HTTP API + JWT authorizer |
| **Amazon SNS** | Per-species email notifications |
| **Amazon S3** | Original media storage |
| **Amazon S3** | Thumbnail storage (+ dedup markers) |
| **Amazon S3** | AI model storage (env-swappable) |

**Boundary `AWS Lambda functions`** (service name on the boundary; each box = role + short purpose):
- **Upload service** — presigned PUT + checksum dedup
- **View & download media** — presigned GET for private media
- **Manage subscriptions** — SNS filter policy
- **Delete & notify** — delete S3 + publish
- **AI image & video processing** — thumbnail / video 1fps / ML tags
- **Query-by-image (AI inference)** — temporary query file; not persisted

### GCP Cloud
| Service name | Purpose |
|---|---|
| **Cloud Functions** | Search & data API (queries / tag edit / delete / JWKS verify) |
| **Cloud Firestore** | Tags + URLs metadata DB |

### External
- **Subscriber email**

> 17 component boxes + 3 boundaries (`AWS Cloud`, `GCP Cloud`, and `AWS Lambda functions` inside AWS).
> All are real, deployed resources — nothing invented.

## 4. Connections

### Main flow 1–7 (demo walkthrough)
| # | From → To | label |
|---|---|---|
| 1 | Web app → Amazon Cognito | Login |
| 2 | Web app → Amazon API Gateway | AWS API requests (signed in) |
| 3 | Web app → S3 Original media storage | PUT file using presigned URL |
| 4 | S3 Original media storage → AI image & video processing | New-file event |
| 5 | AI image & video processing → Search & data API | Save tags & links (X-Internal-Key) 🔴 |
| 6 | Web app → Search & data API | Search / edit tags / delete |
| 7 | Search & data API → Query-by-image (AI inference) | Search by image (X-Internal-Key) 🔴 |

### Upload sub-flow (must NOT imply the Lambda moves the file bytes)
- The browser asks the Upload service (via API Gateway) for a **presigned PUT URL** and the
  Upload service runs the **checksum dedup gate** (reads the `dedup/{md5}` marker, which lives
  in the **thumbnail** bucket). The browser then **PUTs the file directly to S3** (step 3).
  **No file bytes ever pass through the Lambda.** No solid `Upload service → Original` line.

### Supporting
| From → To | label |
|---|---|
| End user → Web app | uses |
| Amazon API Gateway → Amazon Cognito | verify JWT ┄ |
| Amazon API Gateway → Upload service | request presigned PUT URL + dedup |
| Amazon API Gateway → View & download media | request presigned GET |
| Amazon API Gateway → Manage subscriptions | manage subscriptions |
| Amazon API Gateway → Delete & notify | delete / notify |
| Upload service → S3 Thumbnail storage | read dedup/{md5} marker ┄ |
| View & download media → S3 Original + Thumbnail | issue view links ┄ |
| Manage subscriptions → Amazon SNS | set subscription / filter |
| Delete & notify → S3 Original media storage | delete original |
| Delete & notify → S3 Thumbnail storage | delete thumbnail |
| Delete & notify → Amazon SNS | notify on tag-add |
| AI image & video processing → S3 Thumbnail storage | write thumbnail |
| AI image & video processing → S3 AI model storage | read model ┄ |
| AI image & video processing → Amazon SNS | notify on upload |
| Amazon SNS → Subscriber email | email |
| Search & data API → Cloud Firestore | read / write / delete metadata |
| Search & data API → Amazon API Gateway | delete / notify (forwards JWT) 🔴 |
| Search & data API → Amazon Cognito | verify JWT (JWKS) 🔴 ┄ |

> **read model** is drawn once (from AI processing). The Query-by-image function also loads the
> same env-driven model; merged to one line to cut clutter (state verbally if asked).

## 5. Arrow semantics & legend

**Arrow meaning:** each arrow points from the side that **initiates** the interaction to its
target (a request, event, write or notification). It is **not** pure data-flow; **responses /
returned data are not drawn**.

**Legend (place on the figure):**
```
Legend
arrow  = initiating side → target (request / event / write / notify); responses not drawn
red    = cross-cloud call (AWS ↔ GCP)
dashed = JWT verification or read-only / helper access
1–7    = demo walkthrough order
```

### Line classification
- **🔴 Red (cross-cloud):** 5 ingest, 7 query-by-image, Search&data API→API Gateway (delete/notify),
  Search&data API→Cognito (verify JWKS).
- **┄ Dashed (verify / read-only / helper):** verify JWT, read dedup/{md5} marker, issue view links,
  read model, verify JWT (JWKS).
- **Solid (neutral):** everything else (1/2/3/6, 4 event, the 4 API-GW→Lambda invokes, set subscription,
  delete original/thumbnail, write thumbnail, notify ×2, email, Firestore read/write/delete).

## 6. Maps to rubric (why each element earns marks)
- 4.2.1 official multi-cloud diagram · 4.1.1 clear 3–5 min walkthrough (1–7)
- 1.3 cross-cloud token handling — the two red lines to API Gateway / Cognito (forwards JWT, JWKS verify)
- 2.1.1 upload + checksum dedup — presigned PUT + `read dedup/{md5} marker`
- 2.1.2 thumbnails + video 1fps — `write thumbnail`, AI processing purpose label
- 2.1.3 ML tagging + DB insertion — step 4 → step 5 (Save tags & links → Firestore)
- 2.2.3 query-by-image not persisted — Query-by-image purpose label
- 2.3.2 delete original + thumbnail + DB — `delete original` + `delete thumbnail` + Firestore delete
- 2.3.3 tag-based SNS notifications — set subscription / filter, notify ×2, email

## 7. References (for the report)
- C4 model — Notation & FAQ: https://c4model.com/
- AWS Architecture Icons: https://aws.amazon.com/architecture/icons/
- Google Cloud Icons: https://cloud.google.com/icons
