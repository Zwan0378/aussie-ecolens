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
> dashed = verification / read-only access; 1–7 = demo walkthrough order.*

## 3. Components (service name + purpose; official icons)

### Client
- **End user**
- **Web app (browser)** — React SPA

### AWS Cloud
| Service name | Purpose |
|---|---|
| **Amazon Cognito** | User authentication (sign-up / sign-in, JWT) |
| **Amazon API Gateway** | HTTP API + JWT authorizer |
| **Amazon SNS** | Email notifications |
| **Amazon S3** | Original media storage |
| **Amazon S3** | Thumbnail storage |
| **Amazon S3** | AI model storage |

**Boundary `AWS Lambda functions`** (service name shown once on the boundary; each box = role only):
- **Upload service**
- **View & download media**
- **Manage subscriptions**
- **Delete & notify**
- **AI image & video processing**
- **Query-by-image (AI inference)**

### GCP Cloud
| Service name | Purpose |
|---|---|
| **Cloud Functions** | Search & data API |
| **Cloud Firestore** | Image database (tags & URLs) |

### External
- **Subscriber email**

> 17 component boxes + 3 boundaries (`AWS Cloud`, `GCP Cloud`, and `AWS Lambda functions` inside AWS).
> All are real, deployed resources — nothing invented.

## 4. Connections

### Main flow 1–7 (demo walkthrough)
| # | From → To | label |
|---|---|---|
| 1 | Web app → Amazon Cognito | Login |
| 2 | Web app → Amazon API Gateway | API requests (signed in) |
| 3 | Web app → S3 Original media storage | Upload media |
| 4 | S3 Original media storage → AI image & video processing | New-file event |
| 5 | AI image & video processing → Search & data API | Save tags & links (X-Internal-Key) 🔴 |
| 6 | Web app → Search & data API | Search / edit tags / delete |
| 7 | Search & data API → Query-by-image (AI inference) | Search by image (X-Internal-Key) 🔴 |

### Supporting
| From → To | label |
|---|---|
| End user → Web app | uses |
| Amazon API Gateway → Amazon Cognito | verify JWT ┄ |
| Amazon API Gateway → Upload / View / Manage subs / Delete&notify | (4 invoke routes) |
| Upload service → S3 Original media storage | issue upload link |
| View & download media → S3 Original + Thumbnail | issue view links ┄ |
| Manage subscriptions → Amazon SNS | set subscription |
| Delete & notify → S3 Original + Thumbnail | delete |
| Delete & notify → Amazon SNS | notify |
| AI image & video processing → S3 Thumbnail storage | write thumbnail |
| AI image & video processing → S3 AI model storage | read model ┄ |
| AI image & video processing → Amazon SNS | notify (on upload) |
| Query-by-image (AI inference) → S3 AI model storage | read model ┄ |
| Amazon SNS → Subscriber email | email |
| Search & data API → Cloud Firestore | read / write / delete |
| Search & data API → Amazon API Gateway | delete / notify (forwards JWT) 🔴 |
| Search & data API → Amazon Cognito | verify JWT (JWKS) 🔴 ┄ |

## 5. Arrow semantics & legend

**Arrow meaning:** each arrow points from the side that **initiates** the interaction to its
target (a request, event, write or notification). It is **not** pure data-flow; **responses /
returned data are not drawn**.

**Legend (place on the figure):**
```
Legend
arrow  = initiating side → target (request / event / write / notify); responses not drawn
red    = cross-cloud call (AWS ↔ GCP)
dashed = JWT verification or read-only access
1–7    = demo walkthrough order
```

### Line classification
- **🔴 Red (cross-cloud):** 5 ingest, 7 query-by-image, Search&data API→API Gateway (delete/notify),
  Search&data API→Cognito (verify).
- **┄ Dashed (verify / read-only):** verify JWT (×2), read model (×2), issue view links.
- **Solid (neutral):** everything else (1/2/3/6, 4 event, issue upload link, write thumbnail,
  notify, email, Firestore read/write/delete, the 4 API-GW→Lambda invokes).

## 6. References (for the report)
- C4 model — Notation & FAQ: https://c4model.com/
- AWS Architecture Icons: https://aws.amazon.com/architecture/icons/
- Google Cloud Icons: https://cloud.google.com/icons
