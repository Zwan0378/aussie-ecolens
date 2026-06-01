from google.cloud import firestore
from flask import jsonify


def _add_cors_headers(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response


def _handle_options():
    response = jsonify({})
    response.status_code = 204
    return _add_cors_headers(response)


def _media_item_from_doc(doc):
    item = doc.to_dict()
    item["id"] = doc.id
    item.setdefault("tags", {})
    item.setdefault("thumbnail", None)
    item.setdefault("url", None)
    item.setdefault("type", "image")
    return item


def recent_media(request):
    """
    GET /gcp/media/recent

    Return all media documents from Firestore.
    """

    if request.method == "OPTIONS":
        return _handle_options()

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