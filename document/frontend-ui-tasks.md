# Frontend Task — UI for full marks (rubric Section 3, 20 pts)

**Owner:** integration/review session. **Frontend-only** — does NOT touch backend deploy. Depends on [`backend/shared/species_names.json`](../backend/shared/species_names.json) for the species dropdown. Best done after baseline so you test on real data.

## Build this shared piece first: `SpeciesSelect` dropdown
A reusable component that reads `species_names.json` and shows each option as **"common (scientific)"** — e.g. `wombat (Vombatus ursinus)`. Used by the query builder, edit-tags, and subscriptions, so users **SELECT** (never type Latin) and can't pick a species the model lacks. It **sends the common name** as the value (matches the DB). This is also where the "common name as face, scientific underneath" design becomes visible.

---

## 3.1 Auth & Upload (6 pts) — mostly done
Current: Cognito session — logout in [Nav.jsx](../frontend/src/components/Nav.jsx) (`handleSignOut`), login via `react-oidc-context` (`useAuth`); drag-drop upload with progress ([UploadBand.jsx](../frontend/src/components/UploadBand.jsx)).
- [ ] **GAP — real deduplication feedback.** Today `UploadBand` only shows `✓ Uploaded` (the S3 PUT succeeded). Dedup runs async in Lambda B. Add a clear per-file result: `duplicate — already in archive` vs `new — tagging…`. Options: match the just-uploaded file by filename/key in `/gcp/media/recent` after a short delay, or (simplest) surface a note that dedup + tagging run server-side. (Note: the recent feed does not currently return the md5 checksum, so client-side md5 matching isn't possible without a backend change.) Tie: rubric 3.1 "clear feedback on deduplication".

## 3.2 Queries UI (6 pts) — biggest UX upgrade
Current: one free-text box in `Nav` (`Search species or {"koala":2}`); thumbnails in grid ✓; click → full-size lightbox ✓ ([MediaCard.jsx](../frontend/src/components/MediaCard.jsx) `handleOpenLightbox`).
- [ ] **Query Builder**: `SpeciesSelect` (multi) + a count input per species → builds `{"wombat":2,"magpie":1}` → `api.searchByTags`. (rubric "complex queries")
- [ ] **Species-only** mode: pick one species → `api.searchBySpecies`.
- [ ] Keep **image search** (already in Nav) and optionally a raw-JSON "advanced" field.
- [ ] Confirm thumbnail preview + click-to-full works against the **real** backend.
- Files: [Nav.jsx](../frontend/src/components/Nav.jsx), [Home.jsx](../frontend/src/pages/Home.jsx) (`runSearch`), new `QueryBuilder.jsx` + `SpeciesSelect.jsx`.

## 3.3 Tag edit & data management (8 pts) — biggest MARKS gap
Current: edit/delete are **per-card** ([MediaCard.jsx](../frontend/src/components/MediaCard.jsx)); the **backend already supports bulk** (`urls` is a list).
- [ ] **Multi-select cards** in [MediaGrid.jsx](../frontend/src/components/MediaGrid.jsx) (checkbox per card) + a **bulk action bar**: "Edit tags (N)" / "Delete (N)".
- [ ] **Bulk edit modal** uses `SpeciesSelect`; sends `{urls:[...many], tags, operation}`. (rubric "bulk")
- [ ] **Use the spec's operation codes**: `MediaCard.handleSaveEdit` currently sends `operation:'set'` — this works at runtime (the backend has a `'set'` branch) but does NOT implement the rubric **2.3.1** binary semantics. Send `1`=add / `0`=remove instead (backend matches Python `== 1` / `== 0`; `JSON.stringify` sends them as JSON numbers).
- [ ] **Bulk delete** uses `api.deleteFiles([...many])`.
- Files: [MediaGrid.jsx](../frontend/src/components/MediaGrid.jsx) (selection), [MediaCard.jsx](../frontend/src/components/MediaCard.jsx) (operation 1/0), new `BulkActionBar.jsx`.

## Also — Subscriptions
- [ ] [SubscriptionModal.jsx](../frontend/src/components/SubscriptionModal.jsx) uses `SpeciesSelect` (currently free-text + `toLowerCase()`), so the followed species matches the common-name tags / SNS attribute.

---

## Verify (per rubric)
- **3.2**: pick `wombat=2` + `magpie=1` → returns AND-matched files with thumbnails; click → full image.
- **3.3**: select 3 cards → bulk add tag `fox` (op `1`) → all 3 updated; select 2 → bulk delete → gone from grid AND DB.
- **3.1**: upload a duplicate file → UI shows "duplicate".

> Note: no UI caps Section 3 at D (14/20). A clean **select-based** UI with working bulk ops targets the full 20.
