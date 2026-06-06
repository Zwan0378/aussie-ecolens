# Aussie EcoLens — Multi-Cloud Wildlife Platform

FIT5225 2026 S1, Assignment 2.

A multi-cloud serverless platform for storing, auto-tagging, querying, and subscribing to wildlife media (images and videos). Users upload media, which is automatically tagged with detected Australian species by a machine-learning pipeline, stored with searchable metadata, and made available through a set of query APIs and a web UI. Users can also subscribe to email notifications for specific species.

The system spans two clouds: **AWS** handles authentication, storage, ML processing, and notifications; **GCP** handles the metadata database and all query APIs.

## Repository Layout

```
FIT5225_A2/
  backend/
    AWS/
      lambdas/
        get-upload-url.py      Lambda A — presigned upload URL
        subscriptions.py       Lambda C — subscription management
      MachineLearning/
        lambda_function.py     Lambda B — ML inference pipeline (container)
        Dockerfile
        ...
      README.md                AWS backend deployment guide
  frontend/
    src/                       React single-page application
    README.md                  frontend architecture + GCP API contract
  document/                    architecture diagram
  README.md                    this file
```

## Architecture

```
                         +-------------------+
                         |   React frontend  |
                         +---------+---------+
                                   |
              Cognito JWT (Bearer) | every request carries the id_token
                                   |
        +--------------------------+--------------------------+
        |                                                     |
        v   AWS                                                v   GCP
+-------------------------------+                     +-----------------------------+
| Cognito       authentication  |                     | Firestore   metadata DB     |
| S3 (uploads)  raw media       |                     | CF: query by tags           |
| S3 (thumbs)   thumbnails+dedup|                     | CF: query by species        |
| Lambda A      presigned URL   |                     | CF: query by thumbnail url  |
| Lambda B      ML + thumb +    |   writes results    | CF: query by image (upload) |
|               dedup + video + |  ---------------->  | CF: add/remove tags         |
|               SNS publish     |   (cross-cloud)     | CF: delete files            |
| Lambda C      subscriptions   |                     | CF: media/recent (listing)  |
| SNS           email alerts    |                     | JWT verification (JWKS)     |
+-------------------------------+                     +-----------------------------+
```

For backend deployment see `backend/AWS/Backend-README.md`. For the frontend and the full GCP API contract see `frontend/Frontend-README.md`.

## Progress

Legend: **DONE** = implemented and verified · **TODO** = not yet started · **PARTIAL** = frontend + contract ready, backend pending.

### Section 3 — Authentication & Authorisation (10%)

| Item | Status |
| --- | --- |
| AWS Cognito User Pool | DONE |
| User sign-up (email, first name, last name, password) | DONE |
| Email verification flow | DONE |
| Hosted UI login page + branding | DONE |
| Login / logout / protected routes | DONE |
| JWT handling (frontend attaches token to API calls) | DONE |
| Cross-cloud JWT verification (GCP verifies via Cognito JWKS) | DONE |

### Section 4 — Core Functionality (50%)

**4.1 Model handling**

| Item | Status |
| --- | --- |
| Model deployed independently (weights in S3, swappable via env vars, no code change) | DONE |

**4.2 File handling**

| Item | Status |
| --- | --- |
| S3 upload bucket + CORS | DONE |
| Lambda A — presigned URL | DONE |
| Client direct upload to S3 | DONE |
| S3 event triggers Lambda B | DONE |
| ML species detection (MegaDetector + SpeciesNet) | DONE |
| Thumbnail generation to S3 | DONE |
| MD5 deduplication (verified) | DONE |
| Video frame extraction (code complete, untested for lack of sample) | DONE |
| Folder-event + matplotlib fixes | DONE |
| Write detection results to Firestore (cross-cloud, verified) | DONE |

**4.3 Query APIs (six)** — implemented as GCP Cloud Functions, wired to the frontend and verified end-to-end.

| Item | Status |
| --- | --- |
| Query by tags + minimum counts (logical AND) | DONE |
| Query by species | DONE |
| Query by thumbnail URL (return full-size) | DONE |
| Query by image (find files with same species; query file not persisted) | DONE |
| Add / remove tags (bulk, operation 1=add / 0=remove) | DONE |
| Delete files (removes S3 objects + thumbnails AND DB entries) | DONE |

**4.4 Tag-based notifications**

| Item | Status |
| --- | --- |
| SNS topic | DONE |
| Lambda B publishes per-species notification (with species attribute) | DONE |
| SNS filter policy routes by species | DONE |
| Email delivery | DONE |
| Lambda C subscription management API (get / update) | DONE |
| Frontend subscription popover wired to Lambda C | DONE |
| User self-service subscribe + email confirm + filter active (full loop) | DONE |

### Section 5 — User Interface (20%)

| Item | Status |
| --- | --- |
| React + Vite frontend | DONE |
| Upload UI (drag-drop + button) | DONE |
| Query results display (dynamic card grid) | DONE |
| Species search + tag JSON search | DONE |
| Image-search entry point | DONE |
| Edit-tags modal | DONE |
| Delete confirmation modal | DONE |
| Subscription popover (wired to real backend) | DONE |
| Full-size lightbox | DONE |
| Avatar / loading / empty states | DONE |
| Frontend deployed to cloud (S3 static hosting) | TODO |

### Section 6 — Demo & Reports (20%)

| Item | Status |
| --- | --- |
| Multi-cloud architecture diagram (official icons) | DONE (may be revised) |
| Frontend README (architecture + division of work + GCP API contract) | DONE |
| Backend README (AWS deployment guide) | DONE |
| Demo (Zoom, final week) | TODO |
| Team report (max 1000 words + contribution table) | TODO |
| Individual report (500 words) | TODO |
| User testing guide (part of team report) | TODO |

## Division of Work

| Cloud | Responsibilities | Status |
| --- | --- | --- |
| AWS | Cognito auth, S3 storage, Lambda A (upload URL), Lambda B (ML pipeline), Lambda C (subscriptions), SNS notifications, full React UI, architecture diagram, documentation | DONE |
| GCP | Firestore database, 6 query Cloud Functions, JWT verification (JWKS), API routing | DONE |

Two cross-cloud links demonstrate the multi-cloud design: the frontend passes the Cognito JWT to GCP endpoints for verification, and Lambda B (AWS) writes detection results into Firestore (GCP).

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite 8, react-router-dom 7, react-oidc-context |
| Auth | AWS Cognito (OIDC) |
| Compute | AWS Lambda (Python 3.12; container image for ML), GCP Cloud Functions |
| Storage | AWS S3 |
| Database | GCP Firestore |
| Messaging | AWS SNS |
| ML | MegaDetector (detection) + SpeciesNet (46 AU species classification) |
| Container | Docker + AWS ECR |

## Getting Started

- Frontend: see `frontend/Frontend-README.md`
- AWS backend deployment: see `backend/AWS/Backend-README.md`

Each team member redeploys the cloud resources in their own AWS Academy account; resource URLs are configured per-member via the frontend `.env.local`.
