from google.cloud import firestore

from utils import scientific_tags, to_scientific, common_tags


def _present(item):
    """Stored tags are the canonical SCIENTIFIC name; present them as common names
    in API responses (the frontend + spec query examples speak common). Custom
    tags pass through unchanged."""
    item["tags"] = common_tags(item.get("tags"))
    return item


def media_item_from_doc(doc):
    item = doc.to_dict() or {}  # an empty/corrupt doc -> {} (never crash a query)
    item["id"] = doc.id
    item.setdefault("tags", {})
    item.setdefault("thumbnail", None)
    item.setdefault("url", None)
    item.setdefault("type", "image")
    # Ownership/sharing. Legacy docs predate this and have no owner_sub -> they
    # stay "open" (anyone authenticated may edit/delete), preserving the original
    # shared-archive behaviour. New uploads get an owner via claim_media.
    item.setdefault("owner_sub", None)
    item.setdefault("owner_email", None)
    item.setdefault("editors", [])
    return item


def _can_edit(item, caller):
    """Who may edit tags: the owner, an email the owner shared with, or anyone
    when the item is unowned (legacy). caller is {"sub","email"} or None."""
    owner_sub = item.get("owner_sub")
    if not owner_sub:
        return True  # unowned / legacy -> open
    if not caller:
        return False  # owned, but caller identity unknown -> deny
    if caller.get("sub") and caller["sub"] == owner_sub:
        return True
    email = (caller.get("email") or "").strip().lower()
    return bool(email) and email in (item.get("editors") or [])


def _can_delete(item, caller):
    """Who may delete: only the owner (delete is destructive, so editors can't),
    or anyone when the item is unowned (legacy)."""
    owner_sub = item.get("owner_sub")
    if not owner_sub:
        return True
    if not caller:
        return False  # owned, but caller identity unknown -> deny
    return bool(caller.get("sub")) and caller["sub"] == owner_sub


def list_recent_media():
    db = firestore.Client()
    docs = db.collection("media").stream()
    return [_present(media_item_from_doc(doc)) for doc in docs]


def query_media_by_species(species):
    db = firestore.Client()
    docs = db.collection("media").stream()

    # Accept a common OR scientific name: normalize to the stored scientific key.
    species = to_scientific(species)
    results = []

    for doc in docs:
        item = media_item_from_doc(doc)
        tags = item.get("tags", {})

        if tags.get(species, 0) >= 1:
            results.append(_present(item))

    return results


def query_media_by_tags(tags_query):
    db = firestore.Client()
    docs = db.collection("media").stream()

    # Accept common OR scientific keys: normalize to the stored scientific keys.
    tags_query = scientific_tags(tags_query)

    # Coerce minimum counts to ints up-front: a numeric string ("3") is accepted,
    # but a non-numeric value (None, "abc", a nested object) raises -> the handler
    # turns it into a clean 400 instead of a 500 mid-comparison. Counts are
    # positive integers per the spec ({"wombat": 2}).
    try:
        tags_query = {k: int(v) for k, v in tags_query.items()}
    except (TypeError, ValueError):
        raise ValueError('Tag counts must be integers, e.g. {"wombat": 2}')

    results = []

    for doc in docs:
        item = media_item_from_doc(doc)
        tags = item.get("tags", {})

        matched = True
        for species, minimum_count in tags_query.items():
            if tags.get(species, 0) < minimum_count:
                matched = False
                break

        if matched:
            results.append(_present(item))

    return results


def find_full_url_by_thumbnail(thumbnail):
    db = firestore.Client()
    docs = db.collection("media").stream()

    for doc in docs:
        item = media_item_from_doc(doc)

        if item.get("thumbnail") == thumbnail:
            return item.get("url")

    return None


def update_media_tags(urls, new_tags, operation="set", caller=None):
    db = firestore.Client()
    docs = db.collection("media").stream()

    # Store under the canonical scientific name whether the client sent a common
    # or scientific name (free-text custom tags pass through unchanged).
    new_tags = scientific_tags(new_tags)

    modified = 0

    for doc in docs:
        item = media_item_from_doc(doc)

        if item.get("url") not in urls:
            continue

        # Ownership gate: edit only what you own or were shared on (unowned/legacy
        # stays open). Non-permitted targets are silently skipped.
        if not _can_edit(item, caller):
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
            raise ValueError("Invalid operation")

        db.collection("media").document(doc.id).update({
            "tags": updated_tags
        })

        modified += 1

    return modified


def delete_media_by_urls(urls, caller=None):
    """Delete matching Firestore docs and return (count, s3_targets, md5s) where
    s3_targets is the list of S3 object URLs (full image + thumbnail) and md5s is
    the list of content checksums, both of which the caller should also remove
    from storage so a delete is complete (rubric 2.3.2). The md5s let AWS clear
    each file's dedup marker, so re-uploading a deleted file is not silently
    skipped as a duplicate. Owner-only: items the caller doesn't own are skipped
    (unowned/legacy items stay deletable by anyone)."""
    db = firestore.Client()
    docs = db.collection("media").stream()

    deleted = 0
    s3_targets = []
    md5s = []

    for doc in docs:
        item = media_item_from_doc(doc)

        if item.get("url") in urls:
            if not _can_delete(item, caller):
                continue
            for obj_url in (item.get("url"), item.get("thumbnail")):
                if obj_url:
                    s3_targets.append(obj_url)
            if item.get("md5"):
                md5s.append(item["md5"])
            db.collection("media").document(doc.id).delete()
            deleted += 1

    return deleted, s3_targets, md5s


def upsert_media_by_md5(document):
    db = firestore.Client()

    # Store tags under the canonical scientific name (ingest forwards common names
    # from Lambda B; custom tags pass through unchanged).
    document = dict(document)
    document["tags"] = scientific_tags(document.get("tags"))

    md5 = document.get("md5")
    existing = db.collection("media").where("md5", "==", md5).limit(1).stream()
    existing_docs = list(existing)

    if existing_docs:
        doc_ref = db.collection("media").document(existing_docs[0].id)
        # A dedup re-ingest must NOT wipe ownership/sharing set earlier — carry
        # owner_sub/owner_email/editors over from the existing doc.
        prev = existing_docs[0].to_dict() or {}
        merged = dict(document)
        for field in ("owner_sub", "owner_email", "editors"):
            if prev.get(field) is not None:
                merged[field] = prev[field]
        doc_ref.set(merged)
        return existing_docs[0].id, False

    # New doc: apply any ownership the uploader claimed before ML ingest ran
    # (claim_media stashes it under pending_owners/{md5} to bridge that race).
    pending = _pop_pending_owner(db, md5)
    if pending:
        document = dict(document)
        document["owner_sub"] = pending.get("sub")
        document["owner_email"] = pending.get("email")
        document.setdefault("editors", [])

    doc_ref = db.collection("media").document()
    doc_ref.set(document)
    return doc_ref.id, True


def _pop_pending_owner(db, md5):
    """Read-and-delete a pending ownership claim for this checksum, if any."""
    if not md5:
        return None
    ref = db.collection("pending_owners").document(md5)
    snap = ref.get()
    if not snap.exists:
        return None
    data = snap.to_dict()
    ref.delete()
    return data


def claim_media_by_md5(md5, sub, email):
    """First-claim-wins ownership for an upload. If the media doc already exists
    and is unowned, set its owner; if it's already owned, leave it. If the doc
    doesn't exist yet (ML ingest hasn't run), stash a pending claim that ingest
    will apply. Returns "claimed" | "already-owned" | "pending"."""
    db = firestore.Client()
    existing = list(
        db.collection("media").where("md5", "==", md5).limit(1).stream()
    )
    if existing:
        doc = existing[0]
        data = doc.to_dict() or {}
        if data.get("owner_sub"):
            return "already-owned"
        db.collection("media").document(doc.id).update({
            "owner_sub": sub,
            "owner_email": email,
            "editors": data.get("editors", []),
        })
        return "claimed"

    db.collection("pending_owners").document(md5).set({"sub": sub, "email": email})
    return "pending"


def set_media_editor(url, editor_email, operation, caller):
    """Owner-only: add (operation 1/"add") or remove (0/"remove") an editor email
    on the media item identified by url. Returns the updated editors list. Raises
    ValueError (not found / bad input) or PermissionError (caller not the owner).
    Legacy/unowned items can't be shared (nobody owns them)."""
    db = firestore.Client()
    found = list(db.collection("media").where("url", "==", url).limit(1).stream())
    if not found:
        raise ValueError("Media not found")

    doc = found[0]
    data = doc.to_dict() or {}
    owner_sub = data.get("owner_sub")
    if not owner_sub or not caller or caller.get("sub") != owner_sub:
        raise PermissionError("Only the owner can change sharing")

    e = (editor_email or "").strip().lower()
    if not e:
        raise ValueError("Missing editor email")

    editors = list(data.get("editors") or [])
    if operation in (1, "1", "add"):
        if e not in editors:
            editors.append(e)
    elif operation in (0, "0", "remove"):
        editors = [x for x in editors if x != e]
    else:
        raise ValueError("Invalid operation")

    db.collection("media").document(doc.id).update({"editors": editors})
    return editors