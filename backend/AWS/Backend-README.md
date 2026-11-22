# Aussie EcoLens — AWS Backend

The AWS half of the Aussie EcoLens multi-cloud platform. It provides authentication, media
storage, the machine-learning processing pipeline, the authenticated API edge, and email
notifications. The GCP half (Firestore + query APIs) is documented in
[../GCP/GCP_README.md](../GCP/GCP_README.md).

All resources live in region **us-east-1**. Account-specific values (account id, bucket
names, Cognito ids, the cross-cloud shared key) are supplied through environment variables and
are never committed — each team member can deploy the stack into their own account.

## Architecture

There are two paths through the backend:

- **Synchronous (user → AWS).** The SPA calls an **API Gateway HTTP API** whose **Cognito JWT
  authorizer** rejects unauthenticated requests at the edge (401) before any function runs.
  Four `POST` routes, each backed by a small Lambda.
- **Asynchronous (upload → processing).** An S3 upload event triggers the container Lambda,
  which deduplicates, builds a thumbnail, runs the ML model, samples video at one frame per
  second, publishes notifications, and writes the result across to GCP Firestore.

| Piece | Service | Purpose |
| --- | --- | --- |
| API edge | API Gateway (HTTP API) + Cognito JWT authorizer | the single authenticated entry; 401s at the edge |
| `get-upload-url` (Lambda A) | Lambda (zip, Python 3.12) | returns a presigned S3 PUT URL and checks the dedup marker before allowing an upload |
| `media-url` | Lambda (zip, Python 3.12) | turns a stored (private) S3 URL into a short-lived presigned GET URL for viewing |
| `ops` | Lambda (zip, Python 3.12) | deletes S3 objects (and dedup markers) and publishes notifications on manual tagging; called by GCP with the shared key |
| `subscriptions` (Lambda C) | Lambda (zip, Python 3.12) | manages SNS email subscriptions and their per-species filter policies |
| `process-image` (Lambda B) | Lambda (container image, ECR) | S3-triggered pipeline (dedup, thumbnail, ML tagging, video 1 fps) plus a Function-URL inference entry for query-by-image |
| uploads / thumbnails / models | three S3 buckets (private) | raw media / thumbnails + dedup markers / model weights |
| notifications | SNS topic | per-species email fan-out |
| identity | Cognito user pool | sign-up, verification, login, JWT issuance |

Routes: `POST /upload-url`, `POST /media-url`, `POST /ops`, `POST /subscriptions` — all behind
the JWT authorizer. Lambda B's inference entry is a separate Function URL protected in code by
an internal shared key (see [Cross-cloud integration](#cross-cloud-integration)).

## Directory layout

```
backend/AWS/
  lambdas/
    get-upload-url.py   Lambda A — presigned PUT URL + dedup gate
    media-url.py        presigned GET URL for viewing private media
    ops.py              delete S3 objects + notify on manual tagging
    subscriptions.py    Lambda C — SNS subscription management
  MachineLearning/
    lambda_function.py  Lambda B — container handler (pipeline + inference)
    Dockerfile          Lambda B container build
    config.yaml         ML parameters    labels.txt  species classes
    batch.py            local ML demo
    test_process_video.py  unit test for video frame tag counting
    README.md           ML model notes / local run
  iam/
    ops-role-policy.json, ops-role-trust.json   example least-privilege role
```

Model weights (`mdv5a.pt`, `model.pt`) and any local virtualenv are not committed.

## Prerequisites

- An AWS account (region us-east-1)
- AWS CLI v2
- Docker (for the Lambda B container build)
- Python 3.12

## Configuration

Every function reads its settings from environment variables — no account-specific value is
hardcoded. Set your own bucket names / ARNs / keys.

**`get-upload-url`**

| Variable | Purpose |
| --- | --- |
| `UPLOAD_BUCKET` | uploads bucket name |
| `THUMBNAILS_BUCKET` | thumbnails bucket (also holds the `dedup/<md5>` markers) |

**`media-url`**

| Variable | Purpose |
| --- | --- |
| `ALLOWED_BUCKETS` | comma-separated allowlist of buckets that may be presigned |
| `PRESIGN_EXPIRES` | presigned-URL lifetime in seconds (default 3600) |

**`ops`**

| Variable | Purpose |
| --- | --- |
| `THUMBNAILS_BUCKET` | thumbnails bucket (to clear dedup markers on delete) |
| `SNS_TOPIC_ARN` | notifications topic |
| `INTERNAL_API_KEY` | shared GCP↔AWS secret; `/ops` rejects any caller without it |

**`subscriptions`**

| Variable | Purpose |
| --- | --- |
| `SNS_TOPIC_ARN` | notifications topic |

**`process-image` (Lambda B)**

| Variable | Purpose |
| --- | --- |
| `MODELS_BUCKET` | bucket holding the model weights |
| `THUMBNAILS_BUCKET` | thumbnails + dedup markers |
| `DETECTOR_KEY` / `CLASSIFIER_KEY` | model object keys (default `mdv5a.pt` / `model.pt`) — swap the model without code changes |
| `LOWER_CONF` / `SNIP_SIZE` / `THUMB_SIZE` | detection threshold / crop size / thumbnail size |
| `SNS_TOPIC_ARN` | notifications topic (publishing is skipped if unset) |
| `GCP_INGEST_URL` | GCP endpoint that stores results in Firestore |
| `INTERNAL_API_KEY` | shared GCP↔AWS secret for the ingest and inference calls |

## Deployment

1. **S3 buckets** — create three private buckets (Block Public Access on) in us-east-1, then
   upload the model weights:
   ```bash
   aws s3 mb s3://ecolens-uploads-<suffix>    --region us-east-1
   aws s3 mb s3://ecolens-thumbnails-<suffix> --region us-east-1
   aws s3 mb s3://ecolens-models-<suffix>     --region us-east-1
   aws s3 cp mdv5a.pt s3://ecolens-models-<suffix>/mdv5a.pt
   aws s3 cp model.pt s3://ecolens-models-<suffix>/model.pt
   ```
   Add CORS on the uploads bucket (the SPA uploads via presigned PUT) allowing your frontend
   origin with `PUT, GET`.

2. **Cognito** — create a user pool with sign-up attributes email, given name, family name and
   password, plus email verification. Add an app client (authorization-code flow, scopes
   `email openid phone`, callback `http://localhost:5173/callback` for local dev). Keep the
   user-pool id and app-client id for the API Gateway authorizer and the frontend `.env.local`.

3. **Zip Lambdas** (`get-upload-url`, `media-url`, `ops`, `subscriptions`) — Python 3.12,
   boto3 only (no extra dependencies). Create each function, paste the source from `lambdas/`,
   set the environment variables above, and give each its own least-privilege role (see IAM).

4. **Lambda B container** — build, push, and deploy the image:
   ```bash
   cd backend/AWS/MachineLearning
   aws ecr create-repository --repository-name ecolens-lambda-b --region us-east-1   # first time

   aws ecr get-login-password --region us-east-1 \
     | docker login --username AWS --password-stdin <account-id>.dkr.ecr.us-east-1.amazonaws.com

   # --provenance=false --output type=docker is required: Lambda rejects the default
   # OCI manifest produced by newer Docker / buildx versions.
   docker build --provenance=false --output type=docker -t ecolens-lambda-b .
   docker tag  ecolens-lambda-b:latest <account-id>.dkr.ecr.us-east-1.amazonaws.com/ecolens-lambda-b:latest
   docker push <account-id>.dkr.ecr.us-east-1.amazonaws.com/ecolens-lambda-b:latest

   aws lambda update-function-code --function-name ecolens-process-image \
     --image-uri <account-id>.dkr.ecr.us-east-1.amazonaws.com/ecolens-lambda-b:latest \
     --region us-east-1
   ```
   Configure memory 3008 MB, timeout 300 s, `/tmp` 3072 MB, and the env vars above. Add an
   **S3 trigger** on the uploads bucket (all object-create events, prefix `uploads/`), and a
   **Function URL** (auth type NONE) for the query-by-image inference entry — it is protected in
   code by `INTERNAL_API_KEY`, not by the URL.

5. **SNS** — create the `ecolens-notifications` topic. Lambda B and `ops` publish to it;
   `subscriptions` manages the email subscriptions and their per-species filter policies. A new
   email subscription only becomes active after the recipient clicks the confirmation link.

6. **API Gateway** — create an HTTP API with a **JWT authorizer** (issuer
   `https://cognito-idp.us-east-1.amazonaws.com/<user-pool-id>`, audience `<app-client-id>`).
   Add the four `POST` routes — `/upload-url`, `/media-url`, `/ops`, `/subscriptions` — each
   integrated with its Lambda and protected by the authorizer.

### IAM (least privilege)

Each Lambda runs under its own role scoped to exactly what it needs. For example the `ops`
role ([iam/ops-role-policy.json](iam/ops-role-policy.json)) grants only `s3:DeleteObject` on the
two media buckets, `sns:Publish` on the topic, and CloudWatch Logs — nothing else. Keep every
role this tight; do not attach broad managed policies.

## Cross-cloud integration

| Link | Direction | Credential |
| --- | --- | --- |
| Store results in Firestore | Lambda B → GCP | `INTERNAL_API_KEY` (shared secret, fail-closed) |
| Query-by-image inference | GCP → Lambda B Function URL | `INTERNAL_API_KEY` (fail-closed) |
| Delete & notify | GCP → API Gateway `/ops` | forwards the end-user's Cognito JWT, plus `INTERNAL_API_KEY` |
| All user APIs | SPA → API Gateway | Cognito JWT (verified by the authorizer) |

## Operational notes

- Lambda B's cold start downloads the model weights and takes a minute or two; warm
  invocations reuse the cached models.
- After any Lambda B code change: rebuild → push → `update-function-code` → confirm
  `Code.ResolvedImageUri` actually changed → re-test (a warm container may briefly run the old
  image).
- Redeploying in another account: choose globally-unique bucket names and update every
  function's environment variables and the frontend `.env.local` accordingly.
- On AWS Academy, lab credentials rotate on each restart — re-run `aws configure` before any
  CLI / Docker operation, and avoid "Reset Lab" (it wipes deployed resources).
