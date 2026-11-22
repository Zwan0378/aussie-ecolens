# Aussie EcoLens — GCP Backend

The GCP half of the Aussie EcoLens multi-cloud platform: the metadata database (Firestore) and
the Cloud Function that serves all query, tag-edit and delete APIs and verifies the Cognito
JWT. The AWS half (auth, storage, ML pipeline, notifications) is in
[../AWS/Backend-README.md](../AWS/Backend-README.md).

A single HTTP-triggered Cloud Function (`gcp-api`, region `australia-southeast1`, entry point
`gcp_api`) routes all `/gcp/...` paths. It is deployed `--allow-unauthenticated` at the GCP
layer because authentication is enforced **in code**: user requests must carry a valid Cognito
JWT, and the internal cross-cloud calls must carry the shared service key.

## Directory layout

```
functions/
  main.py               Cloud Function entry point + router (gcp_api)
  handlers.py           query / tag-edit / delete / ingest / by-image handlers
  firestore_service.py  Firestore read / write / query helpers
  auth.py               Cognito JWT verification (multi-pool JWKS)
  utils.py              CORS, URL helpers, species → tag conversion
  test_firestore.py     Firestore service tests
  species_names.json    scientific → common name mapping
  requirements.txt
```

## Firestore schema

Collection `media`, one document per stored file:

```json
{
  "type": "image",
  "url": "https://<bucket>.s3.amazonaws.com/uploads/file.jpg",
  "thumbnail": "https://<bucket>.s3.amazonaws.com/thumbnails/file.jpg",
  "md5": "abc123",
  "tags": { "Sus_scrofa": 2, "Felis_catus": 1 },
  "owner_sub": "cognito-user-sub",
  "owner_email": "owner@example.com",
  "editors": ["friend@example.com"]
}
```

| Field | Description |
| --- | --- |
| `type` | `image` or `video` |
| `url` | full-size media URL |
| `thumbnail` | thumbnail URL |
| `md5` | deduplication hash |
| `tags` | species → occurrence count |
| `owner_sub` / `owner_email` | uploader recorded by `claim`; only the owner can delete |
| `editors` | emails the owner shared tag-edit access with |

The S3 buckets are private, so these URLs are canonical identifiers rather than directly
openable links — the SPA views media through the AWS `media-url` presign endpoint.

## Authentication

- **User APIs** (recent, query, tag update, delete, by-image) require a Cognito id token:
  `Authorization: Bearer <id_token>`. `auth.py` checks the signature, issuer, audience and
  expiry against the Cognito JWKS, and supports **multiple pools** (via `COGNITO_POOLS`) so
  different members' pools are all accepted without code changes. An invalid token returns 401
  and the SPA redirects to login.
- **Internal calls** — the `/gcp/internal/media` ingest from Lambda B, and the calls GCP makes
  back to AWS — are authenticated with the shared `INTERNAL_API_KEY`, not a user JWT.

## API endpoints

| Route | Method | Purpose |
| --- | --- | --- |
| `/gcp/media/recent` | GET | recent media (home feed) |
| `/gcp/query/species?name=<sp>` | GET | files containing at least one of a species |
| `/gcp/query/tags` | POST | files matching all species at minimum counts (logical AND) |
| `/gcp/query/thumbnail` | POST | map a thumbnail URL to its full-size URL |
| `/gcp/query/by-image` | POST | detect species in an uploaded sample and return matches |
| `/gcp/tags/update` | POST | bulk add / remove / set tags on a list of URLs |
| `/gcp/files/delete` | POST | delete files (Firestore records + S3 objects via AWS `/ops`) |
| `/gcp/media/claim` | POST | record the uploader as a file's owner (by md5) |
| `/gcp/tags/share` | POST | owner grants / revokes another user's tag-edit access |
| `/gcp/internal/media` | POST | ingest ML results from Lambda B (internal key) |

Species are scientific names (e.g. `Sus_scrofa`) throughout, matching the ML model output. The
exact request/response shapes the frontend expects are documented in
[../../frontend/Frontend-README.md](../../frontend/Frontend-README.md).

Two endpoints worth calling out:

- **`/gcp/files/delete`** removes the Firestore records **and** calls the AWS `/ops` endpoint
  (forwarding the user's JWT plus the shared key) to delete the full image, thumbnail and dedup
  marker from S3 — so a delete clears both the database and storage.
- **`/gcp/query/by-image`** forwards the sample image to the AWS inference Function URL, gets
  back the detected species, and queries Firestore for matches. The sample is downscaled to
  `QUERY_MAX_DIM` before sending and is never stored.

**Ownership.** The uploader is recorded as a file's owner (`claim`); an owner can share
tag-edit access with other users by email (`share`) and is the only one who can delete the file.

## Configuration

| Variable | Purpose |
| --- | --- |
| `COGNITO_REGION` | Cognito region (default `us-east-1`) |
| `COGNITO_POOLS` | Cognito pools accepted during JWT verification (multi-pool) |
| `INTERNAL_API_KEY` | shared GCP↔AWS secret for ingest, delete and inference calls |
| `AWS_INFERENCE_API_URL` | Lambda B Function URL used by query-by-image |
| `AWS_OPS_API_URL` | AWS `/ops` endpoint used by delete (and notify) |
| `QUERY_MAX_DIM` | max dimension the query image is downscaled to (default 1600) |

## Deployment

```bash
cd backend/GCP/functions
gcloud functions deploy gcp-api \
  --gen2 --runtime=python312 --region=australia-southeast1 \
  --source=. --entry-point=gcp_api \
  --trigger-http --allow-unauthenticated
```

Set the environment variables above (`--set-env-vars`) for your deployment. Requires a Google
Cloud project with Firestore enabled.

## Cross-cloud integration

- **Lambda B → `/gcp/internal/media`** — after processing an upload, AWS posts the detection
  result (type, tags, URLs, md5) here with the shared key; the handler dedups by md5 and
  upserts the Firestore document.
- **SPA → GCP** — every user request carries the Cognito JWT, verified via JWKS.
- **GCP → AWS** — delete calls AWS `/ops`, and query-by-image calls the AWS inference URL; both
  use the shared key (delete also forwards the user's JWT through API Gateway).
