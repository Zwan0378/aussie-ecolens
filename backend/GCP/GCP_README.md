# GCP Backend - Aussie EcoLens

## Overview

This directory contains the Google Cloud Platform (GCP) backend implementation for the Aussie EcoLens multi-cloud project.

The GCP backend is responsible for:

* Storing media metadata in Firestore
* Providing media query APIs
* Managing tag updates and deletions
* Verifying AWS Cognito JWT tokens
* Receiving ML detection results from AWS Lambda B
* Supporting future image-based search integration

The architecture follows a multi-cloud design where:

* AWS handles authentication, file upload, and machine learning inference
* GCP handles metadata storage and query services

---

# Folder Structure

```text
functions/
├── main.py
├── handlers.py
├── firestore_service.py
├── auth.py
├── utils.py
├── requirements.txt
├── test_firestore.py
```

### main.py

Cloud Function entry point and API router.

### handlers.py

Contains all API endpoint handlers.

### firestore_service.py

Firestore read/write/query helper functions.

### auth.py

AWS Cognito JWT validation using JWKS.

### utils.py

Common utility functions:

* CORS handling
* S3 URL generation
* Species-to-tag conversion

### requirements.txt

Python dependencies for deployment.

### test_firestore.py

Simple Firestore connectivity test script.

---

# Firestore Schema

Collection:

```text
media
```

Document example:

```json
{
  "type": "image",
  "url": "https://bucket.s3.amazonaws.com/file.jpg",
  "thumbnail": "https://bucket.s3.amazonaws.com/thumb.jpg",
  "md5": "abc123",
  "tags": {
    "Sus_scrofa": 2,
    "Felis_catus": 1
  }
}
```

Field descriptions:

| Field     | Description               |
| --------- | ------------------------- |
| type      | image or video            |
| url       | Original media URL        |
| thumbnail | Thumbnail URL             |
| md5       | Deduplication hash        |
| tags      | Species occurrence counts |

---

# Authentication

The GCP backend validates AWS Cognito JWT tokens.

Authentication flow:

```text
User
  ↓
AWS Cognito
  ↓
JWT Token
  ↓
Frontend
  ↓
GCP API
  ↓
JWKS Verification
```

Protected APIs require:

```http
Authorization: Bearer <id_token>
```

Validation uses:

* Cognito User Pool JWKS
* Issuer validation
* Audience validation
* Signature validation

All public and internal GCP endpoints currently require
a valid Cognito JWT token.

---

# API Endpoints

## GET /gcp/media/recent

Returns all media records stored in Firestore.

---

## GET /gcp/query/species

Query media by species.

Example:

```http
GET /gcp/query/species?name=Sus_scrofa
```

---

## POST /gcp/query/tags

Query media using multiple species and minimum counts.

Example:

```json
{
  "Sus_scrofa": 2,
  "Felis_catus": 1
}
```

---

## POST /gcp/query/thumbnail

Retrieve original media URL from a thumbnail URL.

Example:

```json
{
  "url": "thumbnail_url"
}
```

Response:

```json
{
  "url": "full_media_url"
}
```

---

## POST /gcp/tags/update

Update tags for selected media items.

Example:

```json
{
  "urls": ["media_url"],
  "tags": {
    "Sus_scrofa": 3
  },
  "operation": "set"
}
```

Supported operations:

```text
set
add
remove
```

---

## POST /gcp/files/delete

Delete Firestore records associated with specified media URLs.

Example:

```json
{
  "urls": ["media_url"]
}
```

---

## POST /gcp/internal/media

Internal endpoint used by AWS Lambda B.

Receives ML detection results and stores them in Firestore.

Example:

```json
{
  "bucket": "upload-bucket",
  "key": "uploads/image.jpg",
  "thumbnail_bucket": "thumb-bucket",
  "thumbnail": "thumbs/image.jpg",
  "md5": "abc123",
  "type": "image",
  "species": [
    {
      "species": "Sus_scrofa",
      "confidence": 0.91
    }
  ]
}
```

This endpoint automatically:

* Builds public S3 URLs
* Converts species list into tags
* Performs MD5-based deduplication
* Inserts or updates Firestore documents

---

## POST /gcp/query/by-image

Image-based search integration endpoint.

Current implementation:

1. Receives a temporary query image
2. Forwards the image to an AWS inference service
3. Receives species tags
4. Queries Firestore using the returned tags
5. Returns matching media records

Note:

This endpoint currently returns HTTP 501 until
AWS_INFERENCE_API_URL is configured.

---

# Deployment

Deploy the Cloud Function:

```bash
gcloud functions deploy gcp-api \
  --gen2 \
  --runtime=python312 \
  --region=australia-southeast1 \
  --source=. \
  --entry-point=gcp_api \
  --trigger-http \
  --allow-unauthenticated
```

Requirements:

* Google Cloud Project
* Firestore database
* Python 3.12 runtime

---

# Cross-Cloud Integration

## Cognito → GCP

```text
AWS Cognito
  ↓
JWT
  ↓
GCP APIs
```

All public and internal APIs require valid Cognito authentication.

---

## Lambda B → Firestore

```text
AWS Lambda B
  ↓
POST /gcp/internal/media
  ↓
Firestore
```

Lambda B is expected to send ML detection results to the GCP backend after processing uploaded files.

---

## Query By Image

```text
Frontend
  ↓
GCP /query/by-image
  ↓
AWS Inference Endpoint
  ↓
Firestore Query
```

---

# Known Limitations

## delete_files

Currently removes Firestore records only.

Actual S3 object deletion should be performed by AWS-side services.

---

## query_by_image

Requires an AWS inference endpoint.

Environment variable:

```text
AWS_INFERENCE_API_URL
```

must be configured before full image-based search functionality becomes available.

---

# Status

Completed:

* Firestore schema
* JWT verification
* API routing
* Recent media API
* Species query API
* Tag query API
* Thumbnail lookup API
* Tag update API
* Delete API
* Firestore ingest API
* Query-by-image API skeleton
* Modular code structure

Pending external integration:

* AWS Lambda B integration
* AWS inference endpoint integration
* End-to-end multi-cloud deployment validation
