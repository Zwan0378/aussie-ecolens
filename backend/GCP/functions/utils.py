import json
import os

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


# --- Scientific <-> common name translation (DB stores the SCIENTIFIC name) ---
# Storage is the canonical scientific (Linnaean) name; we translate at the GCP
# boundary so the frontend + spec queries keep speaking common names. Fail-safe:
# if the bundled map can't be read, both helpers fall back to identity (tags are
# stored/returned exactly as sent) — degraded, but never a crash. This file is a
# deploy-bundled copy of backend/shared/species_names.json (GCP deploys with
# --source=. and can't reach ../../shared); keep the two in sync.
_SPECIES_PATH = os.path.join(os.path.dirname(__file__), "species_names.json")
SCI_TO_COMMON = {}
COMMON_TO_SCI = {}
try:
    with open(_SPECIES_PATH, encoding="utf-8") as _f:
        for _sci, _info in (json.load(_f).get("species", {})).items():
            _common = (_info or {}).get("common")
            if _common:
                SCI_TO_COMMON[_sci] = _common
                COMMON_TO_SCI[_common.strip().lower()] = _sci
except Exception as _e:  # pragma: no cover - defensive, keeps the function alive
    print(f"species_names.json load failed; name translation disabled: {_e}")


def to_scientific(name):
    """Normalize any tag name to the canonical SCIENTIFIC key used in storage:
    a scientific name (underscore or space form) -> itself; a common name -> its
    scientific name; anything unknown (a free-text custom tag) -> unchanged."""
    if not isinstance(name, str):
        return name
    if name in SCI_TO_COMMON:
        return name
    underscored = name.replace(" ", "_")
    if underscored in SCI_TO_COMMON:
        return underscored
    return COMMON_TO_SCI.get(name.strip().lower(), name)


def to_common(name):
    """Present a stored scientific key as its common name; pass through anything
    not in the map (custom tags)."""
    if not isinstance(name, str):
        return name
    return SCI_TO_COMMON.get(name, name)


def scientific_tags(tags):
    """Re-key a {name: count} map to canonical scientific names (storage/match)."""
    out = {}
    for k, v in (tags or {}).items():
        out[to_scientific(k)] = v
    return out


def common_tags(tags):
    """Present a {scientific: count} map as {common: count} for API responses."""
    return {to_common(k): v for k, v in (tags or {}).items()}