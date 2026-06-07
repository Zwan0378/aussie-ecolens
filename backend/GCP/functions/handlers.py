import os
import base64
from io import BytesIO
import requests
from flask import jsonify

try:
    from PIL import Image
    _RESAMPLE = getattr(Image, "Resampling", Image).LANCZOS
except ImportError:  # Pillow missing -> query-by-image still works, just no pre-shrink
    Image = None
    _RESAMPLE = None

from auth import require_auth, get_caller
from utils import add_cors_headers, handle_options, build_public_s3_url, tags_from_species_list
from firestore_service import (
    list_recent_media,
    query_media_by_species,
    query_media_by_tags,
    find_full_url_by_thumbnail,
    update_media_tags,
    delete_media_by_urls,
    upsert_media_by_md5,
    claim_media_by_md5,
    set_media_editor,
)

AWS_INFERENCE_API_URL = os.environ.get("AWS_INFERENCE_API_URL")
# Delete/notify need no ML, so they go to a dedicated ops route on the SAME API
# Gateway (POST /ops), gated by the Cognito JWT authorizer. GCP forwards the
# end-user's JWT (see below) — no service secret, no public endpoint. If
# AWS_OPS_API_URL is unset, delete/notify no-op (logged).
AWS_OPS_API_URL = os.environ.get("AWS_OPS_API_URL")

# AWS Lambda's synchronous invoke caps the event at 6 MB and base64 inflates it
# ~33%, so the raw bytes we forward must stay under ~4.5 MB or the GCP->Lambda
# hop 413s. Detection needs no full resolution, so shrink oversized query images
# first; only images above the byte budget pay the decode/re-encode cost.
QUERY_MAX_DIM = int(os.environ.get("QUERY_MAX_DIM", "1600"))
_INFERENCE_BYTE_BUDGET = 4 * 1024 * 1024   # above this -> attempt to shrink
_MAX_RAW_BYTES = 4_500_000                 # ~4.5MB raw -> ~6MB base64; hard ceiling


def _shrink_for_inference(raw):
    """Shrink an oversized query image so the base64 body fits AWS Lambda's 6 MB
    sync-invoke cap. Returns the (possibly shrunk) bytes, or None when the image
    is too large AND could not be decoded/shrunk (caller -> friendly 413 instead
    of a cryptic AWS one). The query file is never stored either way (2.2.3)."""
    data = raw
    if Image is not None and len(raw) > _INFERENCE_BYTE_BUDGET:
        try:
            img = Image.open(BytesIO(raw)).convert("RGB")
            img.thumbnail((QUERY_MAX_DIM, QUERY_MAX_DIM), _RESAMPLE)
            buf = BytesIO()
            img.save(buf, format="JPEG", quality=85)
            data = buf.getvalue()
        except Exception as e:
            print(f"query image shrink failed: {e}")  # fall through to size guard
    if len(data) > _MAX_RAW_BYTES:
        return None
    return data


def _delete_s3_objects(urls, md5s=None, user_auth=None):
    """Cross-cloud delete: ask the AWS ops function to remove the S3 objects (full
    images + thumbnails) AND the dedup markers (dedup/{md5}) so a delete clears
    storage too, not just Firestore (rubric 2.3.2). Clearing the dedup marker is
    what lets a re-upload of a previously-deleted file be processed again instead
    of silently skipped as a duplicate. Auth: forwards the end-user's Cognito JWT
    so the AWS API Gateway authorizer validates it before the ops Lambda runs."""
    if not urls and not md5s:
        return
    if not AWS_OPS_API_URL:
        print("S3 delete skipped: AWS_OPS_API_URL not set")
        return
    try:
        headers = {"Content-Type": "application/json"}
        if user_auth:
            headers["Authorization"] = user_auth
        # Service-to-service secret so only the GCP backend (which has already run
        # the owner/editor check) can reach /ops — an end-user can't call it
        # directly to delete files they don't own. Same shared key as B<->GCP.
        internal_key = os.environ.get("INTERNAL_API_KEY")
        if internal_key:
            headers["X-Internal-Key"] = internal_key
        resp = requests.post(
            AWS_OPS_API_URL,
            json={"action": "delete", "urls": urls or [], "md5s": md5s or []},
            headers=headers,
            timeout=30,
        )
        # Best-effort: a failed S3 delete must not fail the Firestore delete, but a
        # silent non-2xx must still be visible in the logs (it isn't right now).
        if resp.ok:
            print(f"S3 delete ok: resp={resp.text[:300]}")
        else:
            print(f"S3 delete failed: /ops {resp.status_code} {resp.text[:300]}")
    except Exception as e:
        print(f"S3 delete call failed: {e}")


def _notify_species(species, ref=None, user_auth=None):
    """Cross-cloud notify: ask the AWS ops function to publish SNS email
    notifications for species manually added to files, so the tag-edit path
    triggers alerts too (spec 4.4: notify when watched species are "added or
    updated"). Auth: forwards the end-user's Cognito JWT (same as _delete_s3_objects).
    Per-species SNS FilterPolicy decides who actually gets emailed."""
    if not species:
        return
    if not AWS_OPS_API_URL:
        print("SNS notify skipped: AWS_OPS_API_URL not set")
        return
    try:
        headers = {"Content-Type": "application/json"}
        if user_auth:
            headers["Authorization"] = user_auth
        # Service-to-service secret so only the GCP backend can reach /ops (same
        # shared key as B<->GCP); blocks an end-user from calling /ops directly.
        internal_key = os.environ.get("INTERNAL_API_KEY")
        if internal_key:
            headers["X-Internal-Key"] = internal_key
        resp = requests.post(
            AWS_OPS_API_URL,
            json={"action": "notify", "species": species, "ref": ref},
            headers=headers,
            timeout=30,
        )
        # Best-effort: a failed notification must NOT fail the tag edit (the tags
        # were already written). But a silent non-2xx — e.g. the forwarded JWT
        # being rejected at the gateway — is exactly what made this impossible to
        # diagnose, so always log the outcome.
        if resp.ok:
            print(f"SNS notify ok: species={species} resp={resp.text[:300]}")
        else:
            print(f"SNS notify failed: /ops {resp.status_code} {resp.text[:300]}")
    except Exception as e:
        print(f"SNS notify call failed: {e}")


def recent_media(request):
    if request.method == "OPTIONS":
        return handle_options()

    auth_error = require_auth(request)
    if auth_error:
        return auth_error

    response = jsonify(list_recent_media())
    return add_cors_headers(response)


def query_species(request):
    if request.method == "OPTIONS":
        return handle_options()

    auth_error = require_auth(request)
    if auth_error:
        return auth_error

    species = request.args.get("name")
    if not species:
        response = jsonify({"error": "Missing required query parameter: name"})
        response.status_code = 400
        return add_cors_headers(response)

    response = jsonify(query_media_by_species(species))
    return add_cors_headers(response)


def query_tags(request):
    if request.method == "OPTIONS":
        return handle_options()

    auth_error = require_auth(request)
    if auth_error:
        return auth_error

    tags_query = request.get_json(silent=True)
    if not tags_query or not isinstance(tags_query, dict):
        response = jsonify({"error": "Missing or invalid tag query"})
        response.status_code = 400
        return add_cors_headers(response)

    try:
        results = query_media_by_tags(tags_query)
    except ValueError as e:
        response = jsonify({"error": str(e)})
        response.status_code = 400
        return add_cors_headers(response)

    response = jsonify(results)
    return add_cors_headers(response)


def query_thumbnail(request):
    if request.method == "OPTIONS":
        return handle_options()

    auth_error = require_auth(request)
    if auth_error:
        return auth_error

    body = request.get_json(silent=True) or {}
    thumbnail = body.get("url") or body.get("thumbnail")

    if not thumbnail:
        response = jsonify({"error": "Missing thumbnail"})
        response.status_code = 400
        return add_cors_headers(response)

    full_url = find_full_url_by_thumbnail(thumbnail)

    if full_url is None:
        response = jsonify({"error": "Thumbnail not found"})
        response.status_code = 404
        return add_cors_headers(response)

    response = jsonify({"url": full_url})
    return add_cors_headers(response)


def update_tags(request):
    if request.method == "OPTIONS":
        return handle_options()

    auth_error = require_auth(request)
    if auth_error:
        return auth_error

    caller = get_caller(request)
    body = request.get_json(silent=True) or {}
    urls = body.get("urls", [])
    new_tags = body.get("tags", {})
    operation = body.get("operation", "set")

    if not urls or not isinstance(urls, list):
        response = jsonify({"error": "Missing or invalid urls"})
        response.status_code = 400
        return add_cors_headers(response)

    if not isinstance(new_tags, dict):
        response = jsonify({"error": "Missing or invalid tags"})
        response.status_code = 400
        return add_cors_headers(response)

    try:
        modified = update_media_tags(urls, new_tags, operation, caller=caller)
    except ValueError as e:
        response = jsonify({"error": str(e)})
        response.status_code = 400
        return add_cors_headers(response)

    # Spec 4.4: notify when watched species are "added or updated". The S3-upload
    # path notifies on auto ML tagging (the "added" case); manual tag-adds
    # (operation 1 / "add") are the "updated" case, handled here. SNS per-species
    # FilterPolicy still gates who receives an email.
    if modified and operation in (1, "1", "add"):
        _notify_species(list(new_tags.keys()), ref=f"{len(urls)} file(s)",
                        user_auth=request.headers.get("Authorization", ""))
    elif operation in (1, "1", "add"):
        # "add" was requested but modified==0, so notify is intentionally skipped:
        # nothing was actually added to notify subscribers about. The usual cause
        # is the ownership gate (none of the urls were editable by this caller, so
        # _can_edit skipped them all) — log it so "added a tag but got no email"
        # is diagnosable instead of silent.
        print(f"notify skipped: add requested but 0 files modified "
              f"(urls={len(urls)}, caller={caller}); likely ownership gate")

    response = jsonify({"success": True, "modified": modified})
    return add_cors_headers(response)


def delete_files(request):
    if request.method == "OPTIONS":
        return handle_options()

    auth_error = require_auth(request)
    if auth_error:
        return auth_error

    caller = get_caller(request)
    body = request.get_json(silent=True) or {}
    urls = body.get("urls", [])

    if not urls or not isinstance(urls, list):
        response = jsonify({"error": "Missing or invalid urls"})
        response.status_code = 400
        return add_cors_headers(response)

    deleted, s3_targets, md5s = delete_media_by_urls(urls, caller=caller)
    _delete_s3_objects(s3_targets, md5s, request.headers.get("Authorization", ""))

    response = jsonify({"success": True, "deleted": deleted})
    return add_cors_headers(response)


def claim_media(request):
    """Record the caller as the owner of the file they just uploaded (by md5).
    Called by the frontend right after a successful S3 PUT. Owner capture can't
    happen at ingest time because ML ingest runs service-to-service with no
    end-user token — see claim_media_by_md5 for the create/race handling."""
    if request.method == "OPTIONS":
        return handle_options()

    auth_error = require_auth(request)
    if auth_error:
        return auth_error

    caller = get_caller(request)
    if not caller or not caller.get("sub"):
        response = jsonify({"error": "No caller identity in token"})
        response.status_code = 401
        return add_cors_headers(response)

    body = request.get_json(silent=True) or {}
    md5 = body.get("md5")
    if not md5:
        response = jsonify({"error": "Missing md5"})
        response.status_code = 400
        return add_cors_headers(response)

    status = claim_media_by_md5(md5, caller["sub"], caller.get("email"))
    response = jsonify({"success": True, "status": status})
    return add_cors_headers(response)


def share_media(request):
    """Owner-only: grant (operation 1) or revoke (operation 0) another user's
    permission to EDIT a file's tags, by email. Delete stays owner-only. The
    tutor's "users should have the option to share / allow others to edit"."""
    if request.method == "OPTIONS":
        return handle_options()

    auth_error = require_auth(request)
    if auth_error:
        return auth_error

    caller = get_caller(request)
    body = request.get_json(silent=True) or {}
    url = body.get("url")
    email = body.get("email")
    operation = body.get("operation", 1)

    if not url or not email:
        response = jsonify({"error": "Missing url or email"})
        response.status_code = 400
        return add_cors_headers(response)

    try:
        editors = set_media_editor(url, email, operation, caller)
    except PermissionError as e:
        response = jsonify({"error": str(e)})
        response.status_code = 403
        return add_cors_headers(response)
    except ValueError as e:
        response = jsonify({"error": str(e)})
        response.status_code = 400
        return add_cors_headers(response)

    response = jsonify({"success": True, "editors": editors})
    return add_cors_headers(response)


def ingest_media(request):
    if request.method == "OPTIONS":
        return handle_options()

    # Internal endpoint called by AWS Lambda B (service-to-service). It
    # authenticates with a shared secret header instead of a Cognito user
    # token, because Lambda B has no end-user JWT.
    expected_key = os.environ.get("INTERNAL_API_KEY")
    provided_key = request.headers.get("X-Internal-Key", "")
    if not expected_key or provided_key != expected_key:
        response = jsonify({"error": "Invalid internal key"})
        response.status_code = 401
        return add_cors_headers(response)

    body = request.get_json(silent=True) or {}

    key = body.get("key")
    md5 = body.get("md5")
    media_type = body.get("type", "image")
    species_list = body.get("species", [])

    bucket = body.get("bucket")
    thumbnail_bucket = body.get("thumbnail_bucket")
    thumbnail_key = body.get("thumbnail")

    if not key or not md5:
        response = jsonify({"error": "Missing required fields: key and md5"})
        response.status_code = 400
        return add_cors_headers(response)

    url = body.get("url") or build_public_s3_url(bucket, key)
    thumbnail = body.get("thumbnail_url") or build_public_s3_url(
        thumbnail_bucket,
        thumbnail_key,
    )

    tags = body.get("tags") or tags_from_species_list(species_list)

    document = {
        "type": media_type,
        "url": url,
        "thumbnail": thumbnail,
        "md5": md5,
        "tags": tags,
    }

    doc_id, created = upsert_media_by_md5(document)

    response = jsonify({
        "success": True,
        "id": doc_id,
        "created": created,
        "item": {
            "id": doc_id,
            **document,
        },
    })
    return add_cors_headers(response)


def query_by_image(request):
    if request.method == "OPTIONS":
        return handle_options()

    auth_error = require_auth(request)
    if auth_error:
        return auth_error

    if not AWS_INFERENCE_API_URL:
        response = jsonify({
            "error": "AWS inference endpoint is not configured",
            "message": (
                "Set AWS_INFERENCE_API_URL for /gcp/query/by-image. "
                "This endpoint should accept multipart/form-data with field 'image' "
                "and return either {'tags': {...}} or {'species': [...]}."
            ),
        })
        response.status_code = 501
        return add_cors_headers(response)

    image = request.files.get("image")
    if image is None:
        response = jsonify({"error": "Missing form-data field: image"})
        response.status_code = 400
        return add_cors_headers(response)

    try:
        raw = _shrink_for_inference(image.read())
        if raw is None:
            response = jsonify({
                "error": "Query image too large",
                "message": (
                    "This image is too large to search by. Please use a smaller "
                    "or more compressed image (under ~4 MB)."
                ),
            })
            response.status_code = 413
            return add_cors_headers(response)
        img_b64 = base64.b64encode(raw).decode("utf-8")
        request_headers = {"Content-Type": "application/json"}
        internal_key = os.environ.get("INTERNAL_API_KEY")
        if internal_key:
            request_headers["X-Internal-Key"] = internal_key

        aws_response = requests.post(
            AWS_INFERENCE_API_URL,
            json={"image_b64": img_b64},
            headers=request_headers,
            timeout=90,
        )

        if aws_response.status_code >= 400:
            response = jsonify({
                "error": "AWS inference failed",
                "status": aws_response.status_code,
                "details": aws_response.text,
            })
            response.status_code = 502
            return add_cors_headers(response)

        inference_result = aws_response.json()

        tags_query = inference_result.get("tags")
        if not tags_query:
            tags_query = tags_from_species_list(inference_result.get("species", []))

        if not tags_query:
            response = jsonify([])
            return add_cors_headers(response)

        response = jsonify(query_media_by_tags(tags_query))
        return add_cors_headers(response)

    except Exception as e:
        response = jsonify({
            "error": "Failed to process query image",
            "details": str(e),
        })
        response.status_code = 500
        return add_cors_headers(response)