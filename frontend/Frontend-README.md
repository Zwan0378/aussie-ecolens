# Aussie EcoLens — Frontend

The React single-page application — the user interface for the whole Aussie EcoLens platform.
It is a pure client that talks to two clouds over HTTPS: **AWS** (authentication, upload,
media presign, subscriptions) and **GCP** (the metadata database and all query APIs). No
backend code lives here. For the overall system see the [root README](../README.md).

## Tech stack

| Concern | Choice |
| --- | --- |
| Framework | React 19 + Vite |
| Routing | react-router-dom |
| Auth | AWS Cognito via react-oidc-context (OIDC / authorization-code flow) |
| Styling | plain CSS (`src/styles/`, `src/index.css`) |
| State | React hooks (no Redux) |

## Getting started

```bash
cd frontend
npm install
cp .env.example .env.local   # then fill in your cloud resource values
npm run dev                  # http://localhost:5173
```

`.env.local` is git-ignored — fill in your own cloud resource URLs;
`.env.example` is the committed template. Never commit real credentials or URLs.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `VITE_COGNITO_AUTHORITY` | Cognito issuer URL |
| `VITE_COGNITO_CLIENT_ID` | Cognito app client id |
| `VITE_COGNITO_DOMAIN` | Cognito Hosted-UI domain |
| `VITE_AWS_API_BASE` | API Gateway `/upload-url` route (presigned upload) |
| `VITE_AWS_SUBS_API_BASE` | API Gateway `/subscriptions` route |
| `VITE_AWS_MEDIA_API_BASE` | API Gateway `/media-url` route (presigned view) |
| `VITE_GCP_API_BASE` | GCP Cloud Function base URL |

## How the frontend fits

The user signs in through Cognito; every API request then carries
`Authorization: Bearer <id_token>`. Requests are routed to whichever cloud owns the feature:

- **AWS** calls (upload URL, media presign, subscriptions) go straight to the full API Gateway
  route URL configured in the matching `VITE_AWS_*` variable.
- **GCP** calls (queries, tag edits, delete) go to `VITE_GCP_API_BASE` + a `/gcp/...` path; GCP
  verifies the JWT before serving.

Stored media URLs point at private S3 buckets, so they are not directly openable — the UI
fetches a short-lived viewable link through the AWS presign route (`getViewUrl`). The full
multi-cloud architecture diagram is in the [root README](../README.md).

## API calls (`src/api/client.js`)

All calls live in one `api` object. Each attaches the Bearer token, sends/expects JSON
(except image search, which uses `multipart/form-data`), and routes to AWS or GCP.

| `api` method | Cloud / route | Notes |
| --- | --- | --- |
| `listRecent` | GCP `GET /gcp/media/recent` | home feed |
| `searchBySpecies` | GCP `GET /gcp/query/species?name=` | presence (≥1) |
| `searchByTags` | GCP `POST /gcp/query/tags` | logical AND + minimum counts |
| `searchByThumbnail` | GCP `POST /gcp/query/thumbnail` | thumbnail URL → full-size URL |
| `searchByImage` | GCP `POST /gcp/query/by-image` | `multipart/form-data`; query file not stored |
| `updateTags` | GCP `POST /gcp/tags/update` | bulk add / remove / set |
| `deleteFiles` | GCP `POST /gcp/files/delete` | removes storage objects + DB records |
| `claimMedia` | GCP `POST /gcp/media/claim` | record the uploader as a file's owner (by md5) |
| `shareMedia` | GCP `POST /gcp/tags/share` | owner grants / revokes another user's edit access |
| `getUploadUrl` | AWS `POST` (upload-url route) | presigned PUT; an md5 lets the backend short-circuit a known duplicate |
| `getViewUrl` | AWS `POST` (media-url route) | stored (private) URL → short-lived presigned GET |
| `getSubscriptions` / `updateSubscriptions` / `unsubscribe` | AWS `POST` (subscriptions route) | manage the SNS email subscription |

A `401` from any call clears the session and redirects to login.

## GCP API contract

The exact shapes the frontend sends and expects. Species are scientific names
(e.g. `Sus_scrofa`, `Felis_catus`) throughout, matching the ML model output.

```
GET  /gcp/media/recent              -> [ MediaItem, ... ]

GET  /gcp/query/species?name=Sus_scrofa
                                    -> [ MediaItem, ... ]   // contains ≥1 of the species

POST /gcp/query/tags
  body { "Sus_scrofa": 3, "Felis_catus": 1 }
                                    -> [ MediaItem, ... ]   // ≥3 Sus_scrofa AND ≥1 Felis_catus

POST /gcp/query/thumbnail
  body { "url": "<thumbnail url>" } -> { "url": "<full-size url>" }   // or null

POST /gcp/query/by-image           Content-Type: multipart/form-data
  form image=<file>                -> [ MediaItem, ... ]   // query file MUST NOT be stored

POST /gcp/tags/update
  body { "urls": [...], "tags": { "Sus_scrofa": 2 }, "operation": "add" | "remove" | "set" }
                                    -> { "success": true, "modified": <n> }

POST /gcp/files/delete
  body { "urls": [...] }           -> { "success": true, "deleted": <n> }
                                       // also removes S3 objects + thumbnails via AWS /ops

POST /gcp/media/claim
  body { "md5": "<md5>" }          -> records the signed-in user as the owner

POST /gcp/tags/share
  body { "url": "...", "email": "...", "operation": 1 | 0 }   // 1 = grant, 0 = revoke
                                    -> grants/revokes tag-edit access to that user
```

### MediaItem shape (returned by every list endpoint)

```json
{
  "id": "obs_8f3a91",
  "type": "image",                 // "image" | "video"
  "url": "https://.../full.jpg",   // full-size media URL (private; view via getViewUrl)
  "thumbnail": "https://.../thumb.jpg",
  "alt": "optional description",
  "tags": { "Sus_scrofa": 2 }      // species -> count
}
```

## Authentication & JWT

- The user signs in through Cognito; the OIDC tokens are kept in `sessionStorage`.
- Every API call sends `Authorization: Bearer <id_token>`.
- GCP Cloud Functions verify the token against the Cognito JWKS (signature, issuer, audience,
  expiry) before serving, and return `401` if it is invalid — on which the SPA redirects to
  login. This is the secure cross-cloud token passing the design relies on.

## CORS

GCP functions are called from the browser, so they return CORS headers for any origin and
handle the `OPTIONS` preflight:

```
Access-Control-Allow-Origin:  *
Access-Control-Allow-Headers: Content-Type, Authorization
Access-Control-Allow-Methods: GET, POST, OPTIONS
```

## File map

```
src/
  main.jsx        app entry (mounts React + the OIDC provider)
  App.jsx         routes + auth wiring (pushes the signed-in user into the api client)
  config.js       reads env vars -> Cognito config + API_BASE
  api/client.js   all API calls (the api object above)
  pages/          Login, Callback (OIDC redirect handler), Home (search + recent feed)
  components/     Nav, UploadBand, MediaGrid, MediaCard, SubscriptionModal, …
  lib/ utils/ data/   helpers and static data (e.g. species name mapping)
  styles/         CSS
vercel.json       rewrites every route to index.html for Vercel hosting
```
