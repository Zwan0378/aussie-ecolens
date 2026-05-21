# Aussie EcoLens — Frontend

Multi-cloud serverless wildlife media platform. FIT5225 2026 S1, Assignment 2. This is the React single-page application that serves as the user interface for the whole system. It talks to two clouds: AWS (authentication, upload, ML processing, notifications) and GCP (database and all query APIs). This document describes the current architecture, what is already built, and exactly what each teammate needs to deliver next.

## Tech Stack

| Concern | Choice |
| --- | --- |
| Framework | React 19 + Vite 8 |
| Routing | react-router-dom 7 |
| Auth | AWS Cognito via react-oidc-context (OIDC / Authorization Code flow) |
| Styling | Plain CSS (src/styles/home.css, src/index.css) |
| State | React hooks (no Redux) |

No backend code lives here — the frontend is a pure client that calls cloud APIs over HTTPS.

## Getting Started

```bash
cd frontend
npm install
cp .env.example .env.local   # then fill in your own values
npm run dev                  # http://localhost:5173
```

.env.local is git-ignored — each member fills in their own cloud resource URLs. .env.example is the committed template. Never commit real credentials or URLs.

### Environment variables

| Variable | Owner | Purpose |
| --- | --- | --- |
| VITE_COGNITO_AUTHORITY | AWS (done) | Cognito issuer URL |
| VITE_COGNITO_CLIENT_ID | AWS (done) | Cognito app client id |
| VITE_COGNITO_DOMAIN | AWS (done) | Cognito hosted-UI domain |
| VITE_AWS_API_BASE | AWS (done) | Lambda A function URL (upload) |
| VITE_AWS_SUBS_API_BASE | AWS (done) | Lambda C function URL (subscriptions) |
| VITE_GCP_API_BASE | GCP (TODO) | Base URL of the GCP API gateway / cloud functions |
| VITE_USE_MOCK | both | true = use in-memory mock data; false = call real APIs |

While GCP is not yet deployed, set VITE_USE_MOCK=true to run the UI end-to-end against mock data. Once GCP endpoints exist, set it to false.

## Architecture Overview

```
                         +-------------------+
                         |   React frontend  |   (this repo)
                         +---------+---------+
                                   |
              Cognito JWT (Bearer) | every request carries the id_token
                                   |
        +--------------------------+--------------------------+
        |                                                     |
        v   AWS (Zifan DONE)                                   v   GCP (TODO)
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

Two cross-cloud links prove the multi-cloud design:

1. The frontend passes the Cognito JWT to GCP endpoints, which must verify it.
2. Lambda B (AWS) writes detection results into Firestore (GCP) after processing.

## Division of Work

| Area | Owner | Status |
| --- | --- | --- |
| Cognito auth (sign-up, login, hosted UI, JWT) | AWS | DONE |
| S3 buckets + CORS | AWS | DONE |
| Lambda A — presigned upload URL | AWS | DONE |
| Lambda B — ML detect, thumbnail, dedup, video, SNS publish | AWS | DONE |
| Lambda C — subscription management | AWS | DONE |
| SNS topic + tag-based email notifications | AWS | DONE |
| Entire React UI (upload, search, edit, delete, subscribe, lightbox) | AWS | DONE |
| Multi-cloud architecture diagram | AWS | DONE |
| Firestore schema + database | GCP | TODO |
| 6 query Cloud Functions (see section 6) | GCP | TODO |
| JWT verification on GCP side | GCP | TODO |
| API gateway / routing for GCP functions | GCP | TODO |
| Reports (team + individual), demo | all | TODO |

The AWS side and the full UI are complete. The remaining core functionality is the GCP query layer + database, which is the read side of the system.

## How the Frontend Calls APIs

All calls go through src/api/client.js. It exposes one object, api, which is either the mock implementation (mockApi.js) or the real one, selected by VITE_USE_MOCK. Every real call:

- attaches Authorization: Bearer <id_token> (Cognito),
- sends/expects JSON (except image-search, which uses multipart/form-data),
- routes to AWS or GCP depending on the endpoint.

```js
// AWS (already wired)
getUploadUrl        -> VITE_AWS_API_BASE        (Lambda A)
getSubscriptions    -> VITE_AWS_SUBS_API_BASE   (Lambda C)
updateSubscriptions -> VITE_AWS_SUBS_API_BASE   (Lambda C)

// GCP (TODO — these currently point at /gcp/... paths)
searchByTags        -> POST   /gcp/query/tags
searchBySpecies     -> GET    /gcp/query/species?name=...
searchByThumbnail   -> POST   /gcp/query/thumbnail
searchByImage       -> POST   /gcp/query/by-image   (multipart/form-data)
updateTags          -> POST   /gcp/tags/update
deleteFiles         -> POST   /gcp/files/delete
listRecent          -> GET    /gcp/media/recent
```

The GCP base URL is prepended from VITE_GCP_API_BASE. Teammates can keep these paths or change them — if you change a path, update client.js to match.

## GCP API Contract (must build)

These are the exact request/response shapes the frontend already expects. Build the Cloud Functions to match these, and the UI will work with zero frontend changes.

Naming convention: species are scientific names (e.g. Sus_scrofa, Felis_catus, Macropus_giganteus). The ML model (Lambda B) only outputs scientific names, so tags, queries, and subscriptions all use scientific names. The mock data still uses common names as placeholders — ignore that; production is scientific names.

### 6.1 Query by tags (logical AND, with minimum counts)

```
POST {GCP}/gcp/query/tags
Body:     { "Sus_scrofa": 3, "Felis_catus": 1 }
Returns:  [ MediaItem, ... ]   // files with >=3 Sus_scrofa AND >=1 Felis_catus
```

### 6.2 Query by species (presence, no count)

```
GET {GCP}/gcp/query/species?name=Sus_scrofa
Returns:  [ MediaItem, ... ]   // files containing at least one Sus_scrofa
```

### 6.3 Query by thumbnail URL -> full-size URL

```
POST {GCP}/gcp/query/thumbnail
Body:     { "url": "<thumbnail url>" }
Returns:  { "url": "<full-size url>" }   // or null if not found
```

### 6.4 Query by image (upload a file, find files with the same species)

```
POST {GCP}/gcp/query/by-image      Content-Type: multipart/form-data
Form field: image=<file>
Returns:  [ MediaItem, ... ]
Note: the uploaded query file MUST NOT be stored or added to the database.
```

### 6.5 Add / remove tags (bulk)

```
POST {GCP}/gcp/tags/update
Body:     { "urls": [...], "tags": { "Sus_scrofa": 2 }, "operation": "set" }
Returns:  { "success": true, "modified": <n> }
```

The frontend currently sends operation: "set" (replace the tag set). The assignment also specifies add (1) and remove (0) semantics — agree on the final encoding and keep frontend + function consistent.

### 6.6 Delete files

```
POST {GCP}/gcp/files/delete
Body:     { "urls": [...] }
Returns:  { "success": true, "deleted": <n> }
Effect:   remove the files, their thumbnails, and all DB entries.
```

### 6.7 List recent media (home page default view)

```
GET {GCP}/gcp/media/recent
Returns:  [ MediaItem, ... ]
```

### MediaItem shape (returned by all list endpoints)

```json
{
  "id": "obs_8f3a91",
  "type": "image",                 // "image" | "video"
  "url": "https://.../full.jpg",   // full-size media URL
  "thumbnail": "https://.../thumb.jpg",
  "alt": "optional description",
  "tags": { "Sus_scrofa": 2 }      // species -> count
}
```

This is the single most important contract: every query endpoint returns a list of MediaItem (or, for thumbnail lookup, a single {url}). Match these field names exactly.

## Authentication & JWT (for GCP functions)

- The frontend signs users in through Cognito and stores the OIDC tokens in sessionStorage.
- Every API call includes Authorization: Bearer <id_token>.
- GCP Cloud Functions must verify this JWT before serving a request:

1. Fetch Cognito's public keys (JWKS): https://cognito-idp.us-east-1.amazonaws.com/<USER_POOL_ID>/.well-known/jwks.json
2. Verify the token signature, iss, aud (client id), and expiry.
3. Reject with HTTP 401 if invalid — the frontend will redirect to login on 401.

This is the "secure cross-cloud token passing" the assignment requires.

## CORS

GCP functions are called from the browser, so they must return CORS headers allowing the frontend origin (http://localhost:5173 during dev, and the deployed origin later). Handle OPTIONS preflight and return:

```
Access-Control-Allow-Origin: <frontend origin or *>
Access-Control-Allow-Headers: Content-Type, Authorization
Access-Control-Allow-Methods: GET, POST, OPTIONS
```

## Frontend File Map

```
src/
  api/
    client.js              real + mock switch; all API calls live here
    mockApi.js             in-memory mock for offline/dev
  components/
    Nav.jsx                top bar: search box, image-search, subscribe button
    UploadBand.jsx         drag-drop upload (Lambda A presigned PUT to S3)
    MediaGrid.jsx          grid of cards
    MediaCard.jsx          one item: edit-tags, delete, lightbox (thumbnail->full)
    SubscriptionModal.jsx  subscribe popover (Lambda C)
  pages/
    Login.jsx              Cognito sign-in
    Callback.jsx           OIDC redirect handler
    Home.jsx               search orchestration + recent feed
  config.js                reads env vars, exposes API_BASE + cognito config
  data/mockMedia.js        sample data for mock mode
  styles/home.css          all UI styles
```
