import { getUserSub, getUserEmail } from '../api/client'

// Per-item permission checks, mirroring the GCP backend (_can_edit / _can_delete
// in firestore_service.py). These drive which buttons a card shows; the backend
// re-checks on every write, so this is UX, not the security boundary.
//
// Legacy items uploaded before ownership existed have no owner_sub — they stay
// fully open (anyone authenticated may edit/delete), so old data keeps working.

// Strictly the uploader (not legacy-open). Used to show the Share control, which
// only makes sense for a file you actually own.
export function isOwner(item) {
  const sub = getUserSub()
  return !!item?.owner_sub && !!sub && item.owner_sub === sub
}

// May edit tags: owner, or an email the owner shared with, or unowned/legacy.
export function canEdit(item) {
  if (!item?.owner_sub) return true
  if (isOwner(item)) return true
  const email = (getUserEmail() || '').trim().toLowerCase()
  return !!email && (item.editors || []).includes(email)
}

// May delete: owner only (delete is destructive), or unowned/legacy.
export function canDelete(item) {
  if (!item?.owner_sub) return true
  return isOwner(item)
}
