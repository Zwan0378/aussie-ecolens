from flask import jsonify

from utils import add_cors_headers
from handlers import (
    recent_media,
    ingest_media,
    query_species,
    query_tags,
    query_thumbnail,
    query_by_image,
    update_tags,
    delete_files,
    claim_media,
    share_media,
)


def gcp_api(request):
    """
    Unified GCP API router.

    Expected frontend paths:
    /gcp/media/recent
    /gcp/internal/media
    /gcp/query/species
    /gcp/query/tags
    /gcp/query/thumbnail
    /gcp/query/by-image
    /gcp/tags/update
    /gcp/tags/share
    /gcp/files/delete
    /gcp/media/claim
    """

    path = request.path.rstrip("/")

    if path.endswith("/gcp/media/recent"):
        return recent_media(request)

    if path.endswith("/gcp/media/claim"):
        return claim_media(request)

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

    if path.endswith("/gcp/tags/share"):
        return share_media(request)

    if path.endswith("/gcp/files/delete"):
        return delete_files(request)

    response = jsonify({
        "error": "Route not found",
        "path": request.path,
    })
    response.status_code = 404
    return add_cors_headers(response)