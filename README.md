# Aussie EcoLens — Multi-Cloud Serverless Wildlife Platform

**FIT5225 2026 S1 · Assignment 2**

Aussie EcoLens is a multi-cloud, serverless platform for uploading, auto-tagging,
searching, and subscribing to Australian wildlife media (images and videos).

Users upload a photo or video; a machine-learning pipeline automatically detects the
species present, generates a thumbnail, deduplicates by checksum, and stores searchable
metadata. Media can then be queried by species, by tag counts, by thumbnail URL, or by
uploading a sample image — and users can subscribe to email alerts for chosen species.
A web UI exposes every feature.

The system is deliberately split across **two cloud providers**:

- **AWS** — authentication (Cognito), media storage (S3), the ML processing pipeline
  (Lambda), the authenticated API edge (API Gateway), and email notifications (SNS).
- **GCP** — the metadata database (Firestore) and all query / tag-edit / delete APIs
  (Cloud Functions).

## Architecture

The full diagram, drawn with official cloud-provider icons, is in
[document/ecolens_architecture.drawio](document/ecolens_architecture.drawio).

```
                          +---------------------+
                          |   React SPA (Vite)  |
                          +----------+----------+
                                     |  Cognito OIDC login -> JWT (sent on every request)
              +----------------------+------------------------+
              v  AWS                                           v  GCP
  +---------------------------------------+      +-------------------------------------+
  | Cognito         sign-up/in/out, JWT   |      | Cloud Function "gcp-api"            |
  | API Gateway     JWT authorizer (edge) |      |   verifies JWT via Cognito JWKS     |
  |   /upload-url   Lambda A presign+dedup |      |   query: by tags (AND + counts)     |
  |   /media-url    presigned GET (view)   |      |   query: by species                 |
  |   /ops          delete S3 + SNS notify |<-----|   query: by thumbnail URL           |
  |   /subscriptions Lambda C  SNS subs    | JWT  |   query: by uploaded image           |
  | S3   uploads / thumbnails / models     |      |   tags: bulk add / remove tags      |
  | SNS  email notifications               |      |   files: delete                     |
  | Lambda B (container)                   |----->| Firestore  metadata (type/tags/URLs)|
  |   dedup, thumbnail, ML tag, video 1fps | write|                                     |
  |   + query-by-image inference           |      |                                     |
  +---------------------------------------+      +-------------------------------------+

Cross-cloud links (the multi-cloud design):
  * SPA       -> GCP        : Cognito JWT, verified via JWKS (multi-pool)
  * Lambda B  -> GCP        : writes tag results to Firestore (service shared key, fail-closed)
  * GCP       -> Lambda B   : query-by-image inference (service shared key, fail-closed)
  * GCP       -> AWS /ops   : delete & notify, forwarding the end-user's Cognito JWT
```

## Features

### Accounts

- Create an account with your email, name and password, confirm it through a verification
  email, then sign in and out securely.
- You have to be signed in to use the app — anyone not logged in is sent to the login page.

### Upload & tagging

- Drag and drop (or browse to) your photos and videos to upload them.
- Upload the same file twice and the app recognises it, so it never keeps a duplicate copy.
- Every upload is tagged automatically: the app identifies the Australian species in it and
  creates a small preview image (a thumbnail) for it.
- Videos are handled too — they're analysed one frame per second, so the species appearing in
  them get tagged as well.

### Search

- **By species** — type a species, e.g. "dingo", to find every photo and video containing it.
- **By count** — find files that contain at least a certain number of each species, for
  example at least 3 koalas and at least 1 magpie.
- **By thumbnail** — give the app a thumbnail (preview image) and it returns the full-size
  original.
- **By example photo** — upload a sample photo and the app finds other files with the same
  species. Your sample is only used for the search and is never saved.

### Organise

- **Edit tags** — select one file or many at once, and add or remove tags on all of them
  together.
- **Sharing** — you own the files you upload; you can let another user edit a file's tags by
  sharing it with their email, and only an owner can delete a file.
- **Delete** — remove files you no longer want; the photo, its thumbnail and its record are
  all deleted.

### Notifications

- Choose the species you care about and get an email whenever new matching photos or videos
  are added — and update or turn the alerts off at any time.

### Web app

- Everything above is available through an easy-to-use web interface.
- Results appear as thumbnail previews — click any one to open the full-size image.

## Repository layout

```
FIT5225_A2/
  backend/
    AWS/
      Backend-README.md            AWS deployment guide
      lambdas/
        get-upload-url.py          Lambda A — presigned PUT URL + pre-upload dedup gate
        media-url.py               presigned GET URL for viewing private media
        ops.py                     delete S3 objects + SNS notify on manual tagging
        subscriptions.py           Lambda C — SNS subscription management (per-species filter)
      MachineLearning/
        lambda_function.py         Lambda B — container: S3 pipeline + query-by-image inference
        Dockerfile, config.yaml, labels.txt, images/   ML build assets & samples
        README.md                  ML model notes / local run
      iam/                         least-privilege IAM policy + trust documents
    GCP/
      GCP_README.md                GCP deployment guide + API contract
      functions/
        main.py                    Cloud Function entry / router
        handlers.py                query, tag-edit and delete handlers
        firestore_service.py       Firestore data access
        auth.py                    Cognito JWKS multi-pool JWT verification
        species_names.json         scientific -> common name mapping
    shared/                        shared assets (species name mapping)
  frontend/
    Frontend-README.md             frontend architecture + GCP API contract
    src/                           React SPA (api/ components/ pages/ lib/ utils/ styles/)
  document/
    ecolens_architecture.drawio    multi-cloud architecture diagram (official icons)
  README.md                        this file
```

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite, react-router-dom, react-oidc-context |
| Auth | AWS Cognito (OIDC) |
| API edge | AWS API Gateway (HTTP API) with a Cognito JWT authorizer |
| Compute | AWS Lambda (Python 3.12; container image for ML), GCP Cloud Functions |
| Storage | AWS S3 (private buckets) |
| Database | GCP Firestore |
| Messaging | AWS SNS |
| ML | MegaDetector (detection) + fine-tuned SpeciesNet (46 Australian species) |
| Packaging | Docker + AWS ECR |

## Getting started

The cloud backend (AWS + GCP) is already deployed, so to run the app you only need to start
the React frontend and point it at the cloud resources. For the frontend architecture and the
full GCP API contract, see [frontend/Frontend-README.md](frontend/Frontend-README.md).

### Prerequisites

- Node.js 20+ and npm
- A modern web browser
- *(Only if you want to redeploy the cloud backend yourself)* AWS CLI, Google Cloud SDK,
  Docker, and Python 3.12 — see the backend guides linked below.

### Run the web app

1. Clone this repository and enter the frontend folder:
   ```bash
   git clone <repository-url>
   cd FIT5225_A2/frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create your local config from the template, then fill in the cloud resource values:
   ```bash
   cp .env.example .env.local
   ```
   `.env.local` holds the Cognito, AWS API and GCP API settings. It is git-ignored — the
   values for our deployed stack are shared with the teaching team in the report and during
   the demo (they are never committed to this repository).
4. Start the development server:
   ```bash
   npm run dev
   ```
5. Open the printed URL (http://localhost:5173) and sign in.

> A demo/test account is provided to the teaching team directly — in the team report and
> during the live demo. Credentials are intentionally **not** committed to this repository.

### Redeploy the cloud backend (optional)

- **AWS** — [backend/AWS/Backend-README.md](backend/AWS/Backend-README.md)
- **GCP** — [backend/GCP/GCP_README.md](backend/GCP/GCP_README.md)
- **ML container** — [backend/AWS/MachineLearning/README.md](backend/AWS/MachineLearning/README.md)

## Security highlights

- Every public entry point requires a valid Cognito JWT; the AWS API Gateway rejects
  unauthenticated requests at the edge (401) before any function executes.
- All S3 buckets are fully private (Block Public Access on); media is served only through
  short-lived presigned URLs.
- IAM roles are scoped per function (least privilege) across both clouds.
- Service-to-service cross-cloud calls use a fail-closed shared secret, so a missing or
  wrong key is always rejected.

---

*Source code: private GitHub repository, shared with the FIT5225 teaching team.*
