# Backend Task — Species name translation (scientific → common)

**Owner:** the deployment session (building/deploying Lambda B + the query-by-image inference endpoint).
**When:** AFTER the baseline (upload → ML → Firestore → query) is verified. **Bundle it into the Lambda B build** so you don't rebuild twice. Do NOT let the review session edit `lambda_function.py` in parallel.

## Goal
Emit/store **common names** everywhere → Firestore, SNS, and queries all speak human names (matches rubric 2.2.1 examples). The model outputs scientific names; translate **once at the AWS boundary**. Source of truth: [`backend/shared/species_names.json`](../backend/shared/species_names.json) (scientific → common; 46/46 complete, 1:1).

## How to ship the dictionary into the Lambda container
- **(Recommended)** Embed it: generate a plain `SCI_TO_COMMON` dict in code from the JSON and paste it into `lambda_function.py`. No file-packaging worries.
- Or `COPY backend/shared/species_names.json` into the image (Dockerfile) and load at runtime.

## Where to apply (in `backend/AWS/MachineLearning/lambda_function.py`)

1. Add a helper:
   ```python
   SCI_TO_COMMON = { "Vombatus_ursinus": "wombat", ... }   # from species_names.json
   def to_common(sci):
       return SCI_TO_COMMON.get(sci, sci)   # fallback to raw; map is complete so rarely hit
   ```
2. In `lambda_handler`, translate each result's `species` field **after the video/image if-else that builds `species`** (so it covers BOTH branches — place it after the `if is_video: … else: …` block, before `publish_notifications` and `post_to_gcp`):
   ```python
   if is_video:
       species = process_video(local_file)
   else:
       thumb_key = generate_thumbnail(local_file, key)
       species = detect_and_classify(local_file)

   for r in species:                      # <-- add AFTER the if/else, covers both branches
       r['species'] = to_common(r['species'])
   ```
   This single change makes BOTH `publish_notifications` (SNS species attribute) AND `post_to_gcp` (Firestore tags) use common names. `tags_from_species_list` on GCP just counts → stores common names. **No GCP code change needed.**
3. **Query-by-image inference endpoint** (the new Lambda Function URL): apply the SAME `to_common` to the species it returns, so GCP receives common-name tags. Confirm it does NOT persist the query file (rubric 2.2.3).

## What does NOT change
- **GCP functions** (`handlers.py` / `firestore_service.py`): already receive common names; no change.
- **Frontend display**: cards show whatever the DB holds → now common names; no change.
- **Scientific name "underneath"**: common→scientific is 1:1, so the frontend can reverse-map `species_names.json` for a tooltip/subtitle — no need to store scientific in Firestore.

## Verify (per rubric)
- Upload `backend/AWS/MachineLearning/images/Bos_taurus_1.JPG` → Firestore tag `{"cattle": 1}` (NOT `"Bos_taurus"`) → card shows `cattle` → query `{"cattle":1}` returns it. (2.1.3, 2.2.1)
- Upload a `Canis_dingo` image → tag `dingo`; a domestic-dog image → tag `domestic dog` (NOT both `dingo`).
- Subscribe to `cattle` → upload cattle → email arrives. (4.4)
- query-by-image with a wombat photo → returns wombat files; the query photo is not stored. (2.2.3)

> Design rationale (for the report): the ML model emits Latin/scientific class labels; we map them to common names at the AWS boundary for usability and to match how users (researchers/students/enthusiasts) query. We deliberately separate `Canis_familiaris`=domestic dog from `Canis_dingo`=dingo — **resolving a known taxonomic ambiguity** (do NOT call it "fixing a dataset error"; AMTC/IUCN actually classify the dingo as `Canis familiaris`).
