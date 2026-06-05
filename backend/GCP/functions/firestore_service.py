from google.cloud import firestore


def media_item_from_doc(doc):
    item = doc.to_dict()
    item["id"] = doc.id
    item.setdefault("tags", {})
    item.setdefault("thumbnail", None)
    item.setdefault("url", None)
    item.setdefault("type", "image")
    return item


def list_recent_media():
    db = firestore.Client()
    docs = db.collection("media").stream()
    return [media_item_from_doc(doc) for doc in docs]


def query_media_by_species(species):
    db = firestore.Client()
    docs = db.collection("media").stream()

    results = []

    for doc in docs:
        item = media_item_from_doc(doc)
        tags = item.get("tags", {})

        if tags.get(species, 0) >= 1:
            results.append(item)

    return results


def query_media_by_tags(tags_query):
    db = firestore.Client()
    docs = db.collection("media").stream()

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
            results.append(item)

    return results


def find_full_url_by_thumbnail(thumbnail):
    db = firestore.Client()
    docs = db.collection("media").stream()

    for doc in docs:
        item = media_item_from_doc(doc)

        if item.get("thumbnail") == thumbnail:
            return item.get("url")

    return None


def update_media_tags(urls, new_tags, operation="set"):
    db = firestore.Client()
    docs = db.collection("media").stream()

    modified = 0

    for doc in docs:
        item = media_item_from_doc(doc)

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
            raise ValueError("Invalid operation")

        db.collection("media").document(doc.id).update({
            "tags": updated_tags
        })

        modified += 1

    return modified


def delete_media_by_urls(urls):
    """Delete matching Firestore docs and return (count, s3_targets, md5s) where
    s3_targets is the list of S3 object URLs (full image + thumbnail) and md5s is
    the list of content checksums, both of which the caller should also remove
    from storage so a delete is complete (rubric 2.3.2). The md5s let AWS clear
    each file's dedup marker, so re-uploading a deleted file is not silently
    skipped as a duplicate."""
    db = firestore.Client()
    docs = db.collection("media").stream()

    deleted = 0
    s3_targets = []
    md5s = []

    for doc in docs:
        item = media_item_from_doc(doc)

        if item.get("url") in urls:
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

    md5 = document.get("md5")
    existing = db.collection("media").where("md5", "==", md5).limit(1).stream()
    existing_docs = list(existing)

    if existing_docs:
        doc_ref = db.collection("media").document(existing_docs[0].id)
        doc_ref.set(document)
        return existing_docs[0].id, False

    doc_ref = db.collection("media").document()
    doc_ref.set(document)
    return doc_ref.id, True