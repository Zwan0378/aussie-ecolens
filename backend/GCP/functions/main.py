import os
import requests
import jwt

from google.cloud import firestore
from flask import jsonify
from jwt import PyJWKClient


COGNITO_REGION = "us-east-1"
COGNITO_USER_POOL_ID = "us-east-1_TaE6LNK4o"
COGNITO_APP_CLIENT_ID = "ru3vqmbc34dohpjrcqjfh7heu"

COGNITO_ISSUER = (
    f"https://cognito-idp.{COGNITO_REGION}.amazonaws.com/"
    f"{COGNITO_USER_POOL_ID}"
)

JWKS_URL = f"{COGNITO_ISSUER}/.well-known/jwks.json"
_jwks_client = PyJWKClient(JWKS_URL)


AWS_INFERENCE_API_URL = os.environ.get("AWS_INFERENCE_API_URL")


def _add_cors_headers(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response


def _handle_options():
    response = jsonify({})
    response.status_code = 204
    return _add_cors_headers(response)


def _unauthorized(message="Unauthorized"):
    response = jsonify({"error": message})
    response.status_code = 401
    return _add_cors_headers(response)


def _require_auth(request):
    """
    Verify AWS Cognito id_token from:
    Authorization: Bearer <token>

    Returns:
      None if valid
      401 response if invalid
    """

    auth_header = request.headers.get("Authorization", "")

    if not auth_header.startswith("Bearer "):
        return _unauthorized("Missing Bearer token")

    token = auth_header.split(" ", 1)[1]

    try:
        signing_key = _jwks_client.get_signing_key_from_jwt(token)

        jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            audience=COGNITO_APP_CLIENT_ID,
            issuer=COGNITO_ISSUER,
        )

        return None

    except Exception as e:
        return _unauthorized(f"Invalid token: {str(e)}")


def _media_item_from_doc(doc):
    item = doc.to_dict()
    item["id"] = doc.id
    item.setdefault("tags", {})
    item.setdefault("thumbnail", None)
    item.setdefault("url", None)
    item.setdefault("type", "image")
    return item


def _tags_from_species_list(species_list):
    tags = {}

    for item in species_list:
        if isinstance(item, str):
            species_name = item
        else:
            species_name = item.get("species")

        if not species_name:
            continue

        tags[species_name] = tags.get(species_name, 0) + 1

    return tags


def _build_public_s3_url(bucket, key):
    if not bucket or not key:
        return None
    return f"https://{bucket}.s3.amazonaws.com/{key}"


def _query_media_by_tags_map(tags_query):
    db = firestore.Client()
    docs = db.collection("media").stream()

    results = []

    for doc in docs:
        item = _media_item_from_doc(doc)
        tags = item.get("tags", {})

        matched = True
        for species, minimum_count in tags_query.items():
            if tags.get(species, 0) < minimum_count:
                matched = False
                break

        if matched:
            results.append(item)

    return results


def recent_media(request):
    """
    GET /gcp/media/recent

    Return all media documents from Firestore.
    """

    if request.method == "OPTIONS":
        return _handle_options()

    auth_error = _require_auth(request)
    if auth_error:
        return auth_error
    
    db = firestore.Client()
    docs = db.collection("media").stream()

    results = [_media_item_from_doc(doc) for doc in docs]

    response = jsonify(results)
    return _add_cors_headers(response)


def query_species(request):
    """
    GET /gcp/query/species?name=Sus_scrofa

    Return all media documents that contain at least one instance
    of the requested species.
    """

    if request.method == "OPTIONS":
        return _handle_options()

    auth_error = _require_auth(request)
    if auth_error:
        return auth_error
    
    species = request.args.get("name")

    if not species:
        response = jsonify({"error": "Missing required query parameter: name"})
        response.status_code = 400
        return _add_cors_headers(response)

    db = firestore.Client()
    docs = db.collection("media").stream()

    results = []

    for doc in docs:
        item = _media_item_from_doc(doc)
        tags = item.get("tags", {})

        if tags.get(species, 0) >= 1:
            results.append(item)

    response = jsonify(results)
    return _add_cors_headers(response)

def query_tags(request):

    if request.method == "OPTIONS":
        return _handle_options()
    
    auth_error = _require_auth(request)
    if auth_error:
        return auth_error

    query_tags = request.get_json(silent=True)

    if not query_tags:
        response = jsonify({"error": "Missing tag query"})
        response.status_code = 400
        return _add_cors_headers(response)

    db = firestore.Client()
    docs = db.collection("media").stream()

    results = []

    for doc in docs:

        item = _media_item_from_doc(doc)

        tags = item.get("tags", {})

        matched = True

        for species, minimum_count in query_tags.items():

            if tags.get(species, 0) < minimum_count:
                matched = False
                break

        if matched:
            results.append(item)

    response = jsonify(results)

    return _add_cors_headers(response)

def query_thumbnail(request):

    if request.method == "OPTIONS":
        return _handle_options()
    
    auth_error = _require_auth(request)
    if auth_error:
        return auth_error

    body = request.get_json(silent=True)

    thumbnail = body.get("url") or body.get("thumbnail")

    if not thumbnail:
        response = jsonify({"error": "Missing thumbnail"})
        response.status_code = 400
        return _add_cors_headers(response)

    db = firestore.Client()

    docs = db.collection("media").stream()

    for doc in docs:

        item = _media_item_from_doc(doc)

        if item.get("thumbnail") == thumbnail:

            response = jsonify({
                "url": item.get("url")
            })

            return _add_cors_headers(response)

    response = jsonify({
        "error": "Thumbnail not found"
    })

    response.status_code = 404

    return _add_cors_headers(response)

def update_tags(request):
    """
    POST /gcp/tags/update

    Body:
    {
        "urls": ["https://..."],
        "tags": {"Sus_scrofa": 2},
        "operation": "set" | "add" | "remove" | 1 | 0
    }
    """

    if request.method == "OPTIONS":
        return _handle_options()
    
    auth_error = _require_auth(request)
    if auth_error:
        return auth_error

    body = request.get_json(silent=True) or {}

    urls = body.get("urls", [])
    new_tags = body.get("tags", {})
    operation = body.get("operation", "set")

    if not urls or not isinstance(urls, list):
        response = jsonify({"error": "Missing or invalid urls"})
        response.status_code = 400
        return _add_cors_headers(response)

    if not isinstance(new_tags, dict):
        response = jsonify({"error": "Missing or invalid tags"})
        response.status_code = 400
        return _add_cors_headers(response)

    db = firestore.Client()
    docs = db.collection("media").stream()

    modified = 0

    for doc in docs:
        item = _media_item_from_doc(doc)

        if item.get("url") not in urls:
            continue

        current_tags = item.get("tags", {})

        if operation == "set":
            updated_tags = dict(new_tags)

        elif operation == "add" or operation == 1:
            updated_tags = dict(current_tags)
            for species, count in new_tags.items():
                updated_tags[species] = count

        elif operation == "remove" or operation == 0:
            updated_tags = dict(current_tags)
            for species in new_tags.keys():
                updated_tags.pop(species, None)

        else:
            response = jsonify({"error": "Invalid operation"})
            response.status_code = 400
            return _add_cors_headers(response)

        db.collection("media").document(doc.id).update({
            "tags": updated_tags
        })

        modified += 1

    response = jsonify({
        "success": True,
        "modified": modified
    })

    return _add_cors_headers(response)

def delete_files(request):
    """
    POST /gcp/files/delete

    Body:
    {
        "urls": ["https://..."]
    }

    Delete media documents from Firestore by full-size media URLs.
    """

    if request.method == "OPTIONS":
        return _handle_options()
    
    auth_error = _require_auth(request)
    if auth_error:
        return auth_error

    body = request.get_json(silent=True) or {}
    urls = body.get("urls", [])

    if not urls or not isinstance(urls, list):
        response = jsonify({"error": "Missing or invalid urls"})
        response.status_code = 400
        return _add_cors_headers(response)

    db = firestore.Client()
    docs = db.collection("media").stream()

    deleted = 0

    for doc in docs:
        item = _media_item_from_doc(doc)

        if item.get("url") in urls:
            db.collection("media").document(doc.id).delete()
            deleted += 1

    response = jsonify({
        "success": True,
        "deleted": deleted
    })

    return _add_cors_headers(response)


def ingest_media(request):
    """
    POST /gcp/internal/media

    Called by AWS Lambda B after ML processing.

    Expected body:
    {
        "bucket": "ecolens-uploads-zifan-2026",
        "key": "uploads/2026/...",
        "thumbnail_bucket": "ecolens-thumbnails-zifan-2026",
        "thumbnail": "thumbnails/xxx.jpg",
        "md5": "...",
        "type": "image",
        "species": [
            {"species": "Sus_scrofa", "confidence": 0.9},
            {"species": "Felis_catus", "confidence": 0.8}
        ]
    }
    """

    if request.method == "OPTIONS":
        return _handle_options()

    auth_error = _require_auth(request)
    if auth_error:
        return auth_error

    body = request.get_json(silent=True) or {}

    key = body.get("key")
    md5 = body.get("md5")
    media_type = body.get("type", "image")
    species_list = body.get("species", [])

    bucket = body.get("bucket")
    thumbnail_bucket = body.get("thumbnail_bucket")
    thumbnail_key = body.get("thumbnail")

    url = body.get("url") or _build_public_s3_url(bucket, key)
    thumbnail = body.get("thumbnail_url") or _build_public_s3_url(
        thumbnail_bucket,
        thumbnail_key
    )

    if not key or not md5:
        response = jsonify({"error": "Missing required fields: key and md5"})
        response.status_code = 400
        return _add_cors_headers(response)

    tags = body.get("tags") or _tags_from_species_list(species_list)

    document = {
        "type": media_type,
        "url": url,
        "thumbnail": thumbnail,
        "md5": md5,
        "tags": tags,
    }

    db = firestore.Client()

    # Avoid duplicate Firestore records for the same md5
    existing = db.collection("media").where("md5", "==", md5).limit(1).stream()
    existing_docs = list(existing)

    if existing_docs:
        doc_ref = db.collection("media").document(existing_docs[0].id)
        doc_ref.set(document)
        doc_id = existing_docs[0].id
        created = False
    else:
        doc_ref = db.collection("media").document()
        doc_ref.set(document)
        doc_id = doc_ref.id
        created = True

    response = jsonify({
        "success": True,
        "id": doc_id,
        "created": created,
        "item": {
            "id": doc_id,
            **document
        }
    })

    return _add_cors_headers(response)


def query_by_image(request):
    """
    POST /gcp/query/by-image

    Receives a temporary query image, forwards it to an AWS inference endpoint,
    then queries Firestore using the returned species tags.

    The uploaded query image is not stored in Firestore.
    """

    if request.method == "OPTIONS":
        return _handle_options()

    auth_error = _require_auth(request)
    if auth_error:
        return auth_error

    if not AWS_INFERENCE_API_URL:
        response = jsonify({
            "error": "AWS inference endpoint is not configured",
            "message": (
                "Set AWS_INFERENCE_API_URL for /gcp/query/by-image. "
                "This endpoint should accept multipart/form-data with field 'image' "
                "and return either {'tags': {...}} or {'species': [...]}."
            )
        })
        response.status_code = 501
        return _add_cors_headers(response)

    image = request.files.get("image")

    if image is None:
        response = jsonify({"error": "Missing form-data field: image"})
        response.status_code = 400
        return _add_cors_headers(response)

    try:
        files = {
            "image": (
                image.filename,
                image.stream,
                image.content_type or "application/octet-stream",
            )
        }

        aws_response = requests.post(
            AWS_INFERENCE_API_URL,
            files=files,
            timeout=60,
        )

        if aws_response.status_code >= 400:
            response = jsonify({
                "error": "AWS inference failed",
                "status": aws_response.status_code,
                "details": aws_response.text,
            })
            response.status_code = 502
            return _add_cors_headers(response)

        inference_result = aws_response.json()

        tags_query = inference_result.get("tags")

        if not tags_query:
            species_list = inference_result.get("species", [])
            tags_query = _tags_from_species_list(species_list)

        if not tags_query:
            response = jsonify([])
            return _add_cors_headers(response)

        results = _query_media_by_tags_map(tags_query)

        response = jsonify(results)
        return _add_cors_headers(response)

    except Exception as e:
        response = jsonify({
            "error": "Failed to process query image",
            "details": str(e),
        })
        response.status_code = 500
        return _add_cors_headers(response)


def gcp_api(request):
    """
    Unified GCP API router.

    Expected frontend paths:
    /gcp/media/recent
    /gcp/query/species
    /gcp/query/tags
    /gcp/query/thumbnail
    /gcp/tags/update
    /gcp/files/delete
    """

    path = request.path.rstrip("/")

    if path.endswith("/gcp/media/recent"):
        return recent_media(request)
    
    if path.endswith("/gcp/internal/media"):
        return ingest_media(request)

    if path.endswith("/gcp/query/species"):
        return query_species(request)

    if path.endswith("/gcp/query/tags"):
        return query_tags(request)

    if path.endswith("/gcp/query/thumbnail"):
        return query_thumbnail(request)

    if path.endswith("/gcp/query/by-image"):
        return query_by_image(request)

    if path.endswith("/gcp/tags/update"):
        return update_tags(request)

    if path.endswith("/gcp/files/delete"):
        return delete_files(request)

    response = jsonify({
        "error": "Route not found",
        "path": request.path
    })
    response.status_code = 404
    return _add_cors_headers(response)