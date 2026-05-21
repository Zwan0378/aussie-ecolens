# Aussie EcoLens — Backend (AWS)

Serverless backend for the Aussie EcoLens multi-cloud wildlife platform.
FIT5225 2026 S1, Assignment 2.

This document describes the AWS backend and **how to deploy it from scratch** in an
AWS Academy account. The backend is split into three Lambda functions plus supporting
services (Cognito, S3, SNS, ECR).

The GCP side (Firestore database, query Cloud Functions, JWT verification) is documented
in the frontend README and is **not** covered here.

---

## 1. Components

| Component | Service | Status |
| --- | --- | --- |
| Authentication | Cognito User Pool | DONE |
| Raw upload storage | S3 `ecolens-uploads-zifan-2026` | DONE |
| Thumbnail + dedup storage | S3 `ecolens-thumbnails-zifan-2026` | DONE |
| Model storage | S3 `ecolens-models-zifan-2026` | DONE |
| Lambda A — presigned upload URL | Lambda (zip, Python 3.12) | DONE |
| Lambda B — ML inference pipeline | Lambda (container image, ECR) | DONE |
| Lambda C — subscription management | Lambda (zip, Python 3.12) | DONE |
| Tag-based notifications | SNS topic `ecolens-notifications` | DONE |
| Write detection results to Firestore | (cross-cloud, in Lambda B) | TODO |

---

## 2. Directory Layout

```
backend/AWS/
  lambdas/
    get-upload-url.py      Lambda A source
    subscriptions.py       Lambda C source
  MachineLearning/
    lambda_function.py     Lambda B source (container)
    Dockerfile             Lambda B container build
    .dockerignore
    requirements.txt       minimal deps (reference)
    requirements-full.txt  full pinned deps (reference)
    batch.py               original ML pipeline (reference)
    config.yaml
    labels.txt
    images/                test images (26 species samples)
```

Model weights (`mdv5a.pt`, `model.pt`) and the Python virtualenv are **not** committed
(see `.gitignore`)

---

## 3. Prerequisites

- AWS Academy lab access (account region: **us-east-1**)
- AWS CLI v2
- Docker Desktop (required for Lambda B container build)
- Python 3.12

Region is `us-east-1` throughout. Replace the account id `162923527008` with the target
account id when deploying to a different account.

---

## 4. AWS CLI Credentials (every lab restart)

AWS Academy rotates credentials each time the lab restarts. Re-configure before any
CLI/Docker operation:

```bash
aws configure set aws_access_key_id <ACCESS_KEY>
aws configure set aws_secret_access_key <SECRET_KEY>
aws configure set aws_session_token <SESSION_TOKEN>
aws configure set region us-east-1
aws sts get-caller-identity        # verify
```

> Never commit credentials. They are temporary and expire when the lab stops.
> Do not click "Reset Lab" — deployed resources persist across normal stop/start,
> but a reset wipes them.

---

## 5. Cognito (Authentication) — DONE

User Pool providing sign-up, email verification, login (Hosted UI), and JWT issuance.

- User Pool ID: `us-east-1_TaE6LNK4o`
- App client ID: `ru3vqmbc34dohpjrcqjfh7heu`
- Hosted UI domain: `https://us-east-1tae6lnk4o.auth.us-east-1.amazoncognito.com`
- Required sign-up attributes: email, given name, family name, password
- App client callback URL: `http://localhost:5173/callback` (add the deployed origin later)
- Scopes: `email openid phone`

The frontend consumes these via its `.env.local`. The id_token is passed as a Bearer
token to all backend and GCP API calls. GCP functions verify it against the Cognito
JWKS endpoint (see frontend README).

---

## 6. S3 Buckets — DONE

Create three buckets in `us-east-1`:

```bash
aws s3 mb s3://ecolens-uploads-zifan-2026 --region us-east-1
aws s3 mb s3://ecolens-thumbnails-zifan-2026 --region us-east-1
aws s3 mb s3://ecolens-models-zifan-2026 --region us-east-1
```

### Uploads bucket — CORS

The frontend uploads directly via presigned PUT, so the uploads bucket needs CORS
allowing the frontend origin:

```json
[
  {
    "AllowedOrigins": ["http://localhost:5173"],
    "AllowedMethods": ["PUT", "GET"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": []
  }
]
```

Apply under the bucket's Permissions tab. Add the deployed frontend origin when hosting.

### Models bucket — upload weights

Upload the two model files to the models bucket root:

```bash
aws s3 cp mdv5a.pt s3://ecolens-models-zifan-2026/mdv5a.pt
aws s3 cp model.pt s3://ecolens-models-zifan-2026/model.pt
```

Lambda B downloads these at runtime, so model weights are swappable without a code
change (set via Lambda env vars `DETECTOR_KEY` / `CLASSIFIER_KEY`).

### Thumbnails bucket — layout

Written by Lambda B:
- `thumbnails/<name>.jpg` — generated thumbnails
- `dedup/<md5>` — empty marker objects used for MD5 deduplication

---

## 7. Lambda A — Presigned Upload URL — DONE

Generates an S3 presigned PUT URL so the client uploads directly to S3.

- Function name: `ecolens-get-upload-url`
- Runtime: Python 3.12, zip (boto3 is provided by the runtime)
- Role: `LabRole`
- Trigger: Function URL (HTTP)
- Source: `lambdas/get-upload-url.py`

Deploy (console): create function (author from scratch, Python 3.12, LabRole), paste
`get-upload-url.py`, Deploy, then create a Function URL (auth type NONE) and enable CORS
for the frontend origin.

The frontend calls it via `VITE_AWS_API_BASE`.

---

## 8. Lambda B — ML Inference Pipeline — DONE

Container-image Lambda triggered by S3 uploads. Pipeline:
detect (MegaDetector) -> crop -> classify (SpeciesNet, 46 AU species) -> thumbnail ->
MD5 dedup -> (video: 1 frame/sec) -> SNS publish per species.

- Function name: `ecolens-process-image`
- Type: **container image** (not zip), x86_64
- Role: `LabRole`
- Memory: 3008 MB, Timeout: 300 s, Ephemeral storage (/tmp): 3072 MB
- Trigger: S3 `ecolens-uploads-zifan-2026`, all object-create events, prefix `uploads/`
- ECR repo: `162923527008.dkr.ecr.us-east-1.amazonaws.com/ecolens-lambda-b`
- Source: `MachineLearning/lambda_function.py`, `MachineLearning/Dockerfile`

### Environment variables

| Key | Value |
| --- | --- |
| `MODELS_BUCKET` | `ecolens-models-zifan-2026` |
| `THUMBNAILS_BUCKET` | `ecolens-thumbnails-zifan-2026` |
| `DETECTOR_KEY` | `mdv5a.pt` |
| `CLASSIFIER_KEY` | `model.pt` |
| `LOWER_CONF` | `0.05` |
| `SNIP_SIZE` | `600` |
| `SNS_TOPIC_ARN` | `arn:aws:sns:us-east-1:162923527008:ecolens-notifications` |

### Build and push the image

```bash
cd backend/AWS/MachineLearning

# 1. Create the ECR repo (first time only)
aws ecr create-repository --repository-name ecolens-lambda-b --region us-east-1

# 2. Authenticate Docker to ECR (re-run if push returns 403)
aws ecr get-login-password --region us-east-1 \
  | docker login --username AWS --password-stdin \
    162923527008.dkr.ecr.us-east-1.amazonaws.com

# 3. Build  (--provenance=false --output type=docker is REQUIRED:
#    Lambda rejects the default OCI manifest of newer Docker versions)
docker build --provenance=false --output type=docker -t ecolens-lambda-b .

# 4. Tag and push
docker tag ecolens-lambda-b:latest \
  162923527008.dkr.ecr.us-east-1.amazonaws.com/ecolens-lambda-b:latest
docker push \
  162923527008.dkr.ecr.us-east-1.amazonaws.com/ecolens-lambda-b:latest
```

### Create / update the function

First deployment (console): create function -> Container image -> select the pushed
image -> role `LabRole` -> create. Then set the memory/timeout/ephemeral-storage and
the environment variables above.

Subsequent code updates (CLI is more reliable than the console "Deploy new image"):

```bash
aws lambda update-function-code \
  --function-name ecolens-process-image \
  --image-uri 162923527008.dkr.ecr.us-east-1.amazonaws.com/ecolens-lambda-b:latest \
  --region us-east-1

# wait until Successful before testing
aws lambda get-function --function-name ecolens-process-image \
  --region us-east-1 --query "Configuration.LastUpdateStatus" --output text

# confirm the resolved image digest actually changed
aws lambda get-function --function-name ecolens-process-image \
  --region us-east-1 --query "Code.ResolvedImageUri" --output text
```

### Add the S3 trigger

Lambda console -> ecolens-process-image -> Add trigger -> S3 ->
bucket `ecolens-uploads-zifan-2026`, all object-create events, prefix `uploads/`,
acknowledge the recursive-invocation warning, Add.

### Build notes (lessons learned)

- The Dockerfile installs `pytest` even though it is not used at runtime — `megadetector`
  imports it transitively, and omitting it causes `No module named 'pytest'` at import.
- `onnx` is pinned to `1.16.1` (prebuilt wheel); the unpinned version resolves to a
  source build that needs cmake.
- `megadetector`, `ultralytics-yolov5==0.1.1`, `onnx2torch` are installed with
  `--no-deps` to avoid re-triggering an onnx source build.
- After any source change, always (1) save the file, (2) rebuild, (3) push,
  (4) `update-function-code`, (5) confirm the digest changed, (6) re-test. A warm
  container may briefly keep running the previous code.

### Behaviour

Returns, per processed file:
```json
{ "key": "...", "thumbnail": "thumbnails/...jpg", "md5": "...",
  "type": "image", "species": [ { "species": "Sus_scrofa",
  "confidence": 1.0, "detection_conf": 0.96 } ] }
```
Folder placeholder events (keys ending in `/`) are skipped. Duplicate files
(same MD5) return `{ "duplicate": true }` without re-processing.

---

## 9. SNS — Tag-based Notifications — DONE

One topic with per-subscription filter policies (fan-out by species attribute).

- Topic ARN: `arn:aws:sns:us-east-1:162923527008:ecolens-notifications`

Create the topic:
```bash
aws sns create-topic --name ecolens-notifications --region us-east-1
```

Lambda B publishes one message per detected species with a `species` message
attribute. Each email subscription carries a filter policy
`{"species": ["<scientific name>", ...]}`, so SNS routes each message only to matching
subscribers. Subscriptions are created and updated by Lambda C (section 10); they are
**not** stored in any database.

A new email subscription requires the recipient to click the confirmation link before
it becomes active.

---

## 10. Lambda C — Subscription Management — DONE

Lightweight Lambda backing the frontend subscription UI. Reads and writes SNS email
subscriptions and their species filter policies.

- Function name: `ecolens-subscriptions`
- Runtime: Python 3.12, zip (boto3 only — no extra deps, no Docker)
- Role: `LabRole`
- Trigger: Function URL (HTTP, auth NONE)
- Source: `lambdas/subscriptions.py`
- Env var: `SNS_TOPIC_ARN` = `arn:aws:sns:us-east-1:162923527008:ecolens-notifications`

Deploy (console): create function (author from scratch, Python 3.12, LabRole), paste
`subscriptions.py`, Deploy, set `SNS_TOPIC_ARN`, create a Function URL (auth NONE,
CORS handled in code so do not also enable console CORS).

The frontend calls it via `VITE_AWS_SUBS_API_BASE`.

### API

```
POST { "action": "get", "email": "user@x.com" }
  -> { "tags": ["Sus_scrofa", ...], "pending": false }

POST { "action": "update", "email": "user@x.com", "tags": ["Sus_scrofa"] }
  -> { "success": true, "tags": [...], "pending": true|false }
     pending=true means a new subscription was created and the user must confirm
     the email before notifications start.
```

Species use scientific names, matching the `species` attribute Lambda B publishes.

---

## 11. End-to-End Verification

1. Frontend signs in via Cognito and obtains an id_token.
2. Upload an image -> Lambda A presigned URL -> client PUTs to
   `s3://ecolens-uploads-zifan-2026/uploads/...`.
3. S3 event triggers Lambda B -> downloads models -> detects + classifies ->
   writes a thumbnail to the thumbnails bucket -> writes an MD5 dedup marker ->
   publishes one SNS message per species.
4. A subscriber whose filter matches a detected species receives an email.
5. (TODO) Lambda B writes the result document to Firestore so the GCP query APIs can
   find it.

---

## 12. Remaining Work — TODO

- **Write detection results to Firestore** from Lambda B (cross-cloud write). Requires
  the Firestore schema and credentials; document shape is in the frontend README.
- GCP query layer, JWT verification, and API routing are outside this backend (see
  frontend README).

---

## 13. Operational Notes

- AWS Academy labs stop automatically (~4 h). Deployed resources persist across normal
  stop/start; only "Reset Lab" wipes them.
- CLI credentials change on every lab restart — re-run section 4.
- Lambda B cold start downloads ~500 MB of model weights and takes 1–3 minutes; warm
  invocations reuse the cached models (~7 s to load).
- Resource names embed the account-specific suffix `-zifan-2026`. When redeploying in a
  different account, choose globally-unique S3 bucket names and update the env vars and
  the frontend `.env.local` accordingly.
