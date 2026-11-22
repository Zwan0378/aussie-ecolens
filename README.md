# Aussie EcoLens — Multi-Cloud Serverless Wildlife Platform

**Group project · Monash University**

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

![Aussie EcoLens multi-cloud architecture](document/Digram.png)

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
aussie-ecolens/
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
        batch.py                   local demo of the detect -> crop -> classify pipeline
        test_process_video.py      unit test for video frame tag counting
        Dockerfile, config.yaml, labels.txt   ML build assets
        README.md                  ML model notes / local run
      iam/                         least-privilege IAM policy + trust documents
    GCP/
      GCP_README.md                GCP deployment guide + API contract
      functions/
        main.py                    Cloud Function entry / router
        handlers.py                query, tag-edit and delete handlers
        firestore_service.py       Firestore data access
        auth.py                    Cognito JWKS multi-pool JWT verification
        utils.py                   CORS, URL helpers, species -> tag conversion
        test_firestore.py          Firestore service tests
        species_names.json         scientific -> common name mapping
    shared/                        shared assets (species name mapping)
  frontend/
    Frontend-README.md             frontend architecture + GCP API contract
    src/                           React SPA (api/ components/ pages/ lib/ utils/ styles/)
    vercel.json                    SPA rewrites for Vercel hosting
  document/
    Digram.png                     multi-cloud architecture diagram
  test_images/videos/              sample video for testing the video pipeline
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

The app is a React frontend backed by serverless services on AWS and GCP. To run it, deploy
the cloud backend first (see [Deploy the cloud backend](#deploy-the-cloud-backend)), then start
the frontend and point it at your cloud resources. For the frontend architecture and the
full GCP API contract, see [frontend/Frontend-README.md](frontend/Frontend-README.md).

### Prerequisites

- Node.js 20+ and npm
- A modern web browser
- For the cloud backend: an AWS account, a Google Cloud project, AWS CLI, Google Cloud SDK,
  Docker, and Python 3.12 — see the backend guides linked below.

### Run the web app

1. Clone this repository and enter the frontend folder:
   ```bash
   git clone https://github.com/Zwan0378/aussie-ecolens.git
   cd aussie-ecolens/frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create your local config from the template, then fill in the cloud resource values:
   ```bash
   cp .env.example .env.local
   ```
   `.env.local` holds the Cognito, AWS API and GCP API settings. It is git-ignored, so real
   values are never committed.
4. Start the development server:
   ```bash
   npm run dev
   ```
5. Open the printed URL (http://localhost:5173), then create an account or sign in.

### Deploy the cloud backend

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
