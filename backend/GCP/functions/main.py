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

def query_tags(request):

    if request.method == "OPTIONS":
        return _handle_options()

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

    body = request.get_json(silent=True)

    thumbnail = body.get("thumbnail")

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