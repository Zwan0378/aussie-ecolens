from flask import jsonify


def add_cors_headers(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response


def handle_options():
    response = jsonify({})
    response.status_code = 204
    return add_cors_headers(response)


def build_public_s3_url(bucket, key):
    if not bucket or not key:
        return None
    return f"https://{bucket}.s3.amazonaws.com/{key}"


def tags_from_species_list(species_list):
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