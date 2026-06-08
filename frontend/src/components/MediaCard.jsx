import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { api, getViewUrl } from '../api/client'
import { commonToSci } from '../data/species'
import { canEdit, canDelete, isOwner } from '../lib/ownership'
import TagNameField from './TagNameField'

// 1x1 transparent GIF — keeps the <img> sized by CSS (no broken-image icon)
// during the brief moment before the presigned view URL resolves.
const BLANK_IMG =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

// Resolve a stored (private) S3 URL into a short-lived presigned view URL, so
// the media buckets can be private. Returns null until resolved.
function useViewUrl(stableUrl) {
  const [resolved, setResolved] = useState(null)
  useEffect(() => {
    let alive = true
    if (!stableUrl) {
      setResolved(null)
      return
    }
    getViewUrl(stableUrl).then((u) => {
      if (alive) setResolved(u)
    })
    return () => {
      alive = false
    }
  }, [stableUrl])
  return resolved
}

function MediaCard({ media, onDelete, onUpdate, selected = false, onToggleSelect }) {
  const [deleting, setDeleting] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [showEdit, setShowEdit] = useState(false)
  const [originStyle, setOriginStyle] = useState({})
  const [editOriginStyle, setEditOriginStyle] = useState({})
  const [editRows, setEditRows] = useState([]) // [{ id, name, count }] while editing
  const [saving, setSaving] = useState(false)
  const [showLightbox, setShowLightbox] = useState(false)
  const [fullUrl, setFullUrl] = useState(null)
  const [loadingFull, setLoadingFull] = useState(false)
  const [showShare, setShowShare] = useState(false)
  const [shareEmail, setShareEmail] = useState('')
  const [shareEditors, setShareEditors] = useState([])
  const [shareBusy, setShareBusy] = useState(false)
  const [shareError, setShareError] = useState('')
  const [shareOriginStyle, setShareOriginStyle] = useState({})
  const deleteBtnRef = useRef(null)
  const editBtnRef = useRef(null)
  const shareBtnRef = useRef(null)
  const rowIdRef = useRef(0)

  // Videos have no thumbnail (spec §4.3: images return thumbnail URLs, videos
  // return full URLs). Render them as <video> instead of a broken <img>.
  const isVideo = media.type === 'video'

  // Stored URLs point at private buckets — resolve to short-lived presigned
  // view URLs before rendering (gallery thumbnail / video poster).
  const thumbSrc = useViewUrl(isVideo ? null : media.thumbnail)
  const videoSrc = useViewUrl(isVideo ? media.url : null)

  useEffect(() => {
    if (!showLightbox) return
    const onKey = (e) => {
      if (e.key === 'Escape') setShowLightbox(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showLightbox])

  const computeOrigin = (ref) => {
    if (!ref.current) return {}
    const rect = ref.current.getBoundingClientRect()
    const offsetX = rect.left + rect.width / 2 - window.innerWidth / 2
    const offsetY = rect.top + rect.height / 2 - window.innerHeight / 2
    return { '--start-x': `${offsetX}px`, '--start-y': `${offsetY}px` }
  }

  const handleEdit = (e) => {
    e.stopPropagation()
    // Snapshot the current tags as editable rows. Stable ids (not the name) key
    // the rows, so renaming a tag in place never remounts/refocuses its input.
    setEditRows(
      Object.entries(media.tags).map(([name, count]) => ({ id: rowIdRef.current++, name, count }))
    )
    setEditOriginStyle(computeOrigin(editBtnRef))
    setShowEdit(true)
  }

  // Rename a tag in place (type a known species or a free-form custom tag).
  const setRowName = (id, name) =>
    setEditRows((rows) => rows.map((r) => (r.id === id ? { ...r, name } : r)))

  // Keep the raw input value while typing (so the field can be cleared and
  // retyped); counts are floored to 1 on save.
  const setRowCount = (id, count) =>
    setEditRows((rows) => rows.map((r) => (r.id === id ? { ...r, count } : r)))

  const removeRow = (id) => setEditRows((rows) => rows.filter((r) => r.id !== id))

  const addRow = () =>
    setEditRows((rows) => [...rows, { id: rowIdRef.current++, name: '', count: 1 }])

  const handleSaveEdit = async () => {
    setSaving(true)
    try {
      // Collapse the edit rows into a { name: count } map — trim names, drop
      // blanks, floor counts at 1, last write wins on a duplicate name.
      const editTags = {}
      editRows.forEach(({ name, count }) => {
        const n = String(name || '').trim()
        if (!n) return
        const c = parseInt(count, 10)
        editTags[n] = Number.isNaN(c) || c < 1 ? 1 : c
      })

      // Translate the edit into the rubric 2.3.1 binary operations: removed keys
      // -> operation 0, new/changed keys -> operation 1 (the backend SETs the
      // count on add, so a renamed tag is just "remove old + add new", and a
      // changed count is just another add).
      const original = media.tags || {}
      const toRemove = Object.keys(original).filter((k) => !(k in editTags))
      const toAdd = {}
      Object.entries(editTags).forEach(([k, v]) => {
        if (original[k] !== v) toAdd[k] = v
      })

      if (toRemove.length) {
        await api.updateTags({
          urls: [media.url],
          tags: Object.fromEntries(toRemove.map((k) => [k, original[k]])),
          operation: 0,
        })
      }
      if (Object.keys(toAdd).length) {
        await api.updateTags({
          urls: [media.url],
          tags: toAdd,
          operation: 1,
        })
      }

      onUpdate?.({ ...media, tags: editTags })
      setShowEdit(false)
    } catch (err) {
      console.error(err)
      alert('Failed to save tags. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const handleCancelEdit = (e) => {
    e?.stopPropagation()
    setShowEdit(false)
  }

  const handleDeleteClick = (e) => {
    e.stopPropagation()
    setOriginStyle(computeOrigin(deleteBtnRef))
    setShowConfirm(true)
  }

  const handleConfirmDelete = async () => {
    setDeleting(true)
    try {
      await api.deleteFiles([media.url])
      onDelete(media.id)
    } catch (err) {
      console.error(err)
      alert('Delete failed. Please try again.')
      setDeleting(false)
      setShowConfirm(false)
    }
  }

  const handleCancelDelete = (e) => {
    e.stopPropagation()
    setShowConfirm(false)
  }

  const handleOpenShare = (e) => {
    e.stopPropagation()
    setShareEditors(media.editors || [])
    setShareEmail('')
    setShareError('')
    setShareOriginStyle(computeOrigin(shareBtnRef))
    setShowShare(true)
  }

  const handleCloseShare = (e) => {
    e?.stopPropagation()
    setShowShare(false)
  }

  const handleAddEditor = async () => {
    const email = shareEmail.trim().toLowerCase()
    if (!email) return
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setShareError('Enter a valid email address.')
      return
    }
    setShareBusy(true)
    setShareError('')
    try {
      const res = await api.shareMedia({ url: media.url, email, operation: 1 })
      const editors = res?.editors || [...shareEditors, email]
      setShareEditors(editors)
      setShareEmail('')
      onUpdate?.({ ...media, editors })
    } catch (err) {
      console.error(err)
      setShareError('Could not share. Please try again.')
    } finally {
      setShareBusy(false)
    }
  }

  const handleRemoveEditor = async (email) => {
    setShareBusy(true)
    setShareError('')
    try {
      const res = await api.shareMedia({ url: media.url, email, operation: 0 })
      const editors = res?.editors || shareEditors.filter((e) => e !== email)
      setShareEditors(editors)
      onUpdate?.({ ...media, editors })
    } catch (err) {
      console.error(err)
      setShareError('Could not update. Please try again.')
    } finally {
      setShareBusy(false)
    }
  }

  const handleOpenLightbox = async () => {
    setShowLightbox(true)
    setFullUrl(null)
    // Images open instantly on the (already-loaded) thumbnail; the heavy
    // full-size original is fetched on demand via handleViewOriginal, so a click
    // doesn't pull a multi-MB file just to glance (spec §4.3 bandwidth note).
    // Videos have no thumbnail to preview, so load their full URL right away.
    if (isVideo) {
      setLoadingFull(true)
      try {
        setFullUrl(await getViewUrl(media.url))
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingFull(false)
      }
    }
  }

  // "View full resolution": map the thumbnail URL -> full-size image URL (rubric
  // 2.2.2), presign it (private bucket), then swap the preview for the original.
  const handleViewOriginal = async () => {
    setLoadingFull(true)
    try {
      const res = await api.searchByThumbnail(media.thumbnail)
      const stable = res?.url || media.url
      setFullUrl(await getViewUrl(stable))
    } catch (err) {
      console.error(err)
      setFullUrl(await getViewUrl(media.url))
    } finally {
      setLoadingFull(false)
    }
  }

  const tagEntries = Object.entries(media.tags).sort(([, a], [, b]) => b - a)
  // Keep the card compact: show a few tags (scientific name + count; common in
  // the tooltip), collapse the rest behind "+N more" (full list in lightbox/edit).
  const TAG_CAP = 2
  const visibleTags = tagEntries.slice(0, TAG_CAP)
  const hiddenTags = tagEntries.slice(TAG_CAP)

  // Per-item permissions (mirrors the GCP backend; backend re-checks every write).
  const owned = isOwner(media)
  const editable = canEdit(media)
  const deletable = canDelete(media)

  return (
    <>
      <article
        className="card"
        style={{ opacity: deleting ? 0.5 : 1, pointerEvents: deleting ? 'none' : 'auto' }}
      >
        <div className="card-media" onClick={handleOpenLightbox}>
          {onToggleSelect && (
            <button
              className={`card-select ${selected ? 'is-selected' : ''}`}
              onClick={(e) => {
                e.stopPropagation()
                onToggleSelect(media.id)
              }}
              aria-label={selected ? 'Deselect observation' : 'Select observation'}
            >
              {selected && (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              )}
            </button>
          )}
          {isVideo ? (
            <>
              {/* #t=0.1 makes the browser seek to ~0.1s and paint that frame as
                  a poster, so we get a real preview without downloading/playing
                  the whole file (preload="metadata"). */}
              {videoSrc && <video src={`${videoSrc}#t=0.1`} muted playsInline preload="metadata" tabIndex={-1} />}
              <span className="card-media-badge" aria-label="Video">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
            </>
          ) : (
            <img
              src={thumbSrc || BLANK_IMG}
              alt={media.alt}
              loading="lazy"
              onError={(e) => {
                // Belt-and-suspenders: if a presigned URL fails at load time
                // (e.g. expiry / clock skew), swap to the transparent
                // placeholder so the card never shows a broken-image icon.
                if (e.currentTarget.src !== BLANK_IMG) e.currentTarget.src = BLANK_IMG
              }}
            />
          )}
        </div>
        <div className="card-body">
          <div className="card-tags">
            {tagEntries.length === 0 ? (
              <span className="card-tag card-tag-empty">No tags</span>
            ) : (
              <>
                {visibleTags.map(([name, count]) => (
                  <span
                    key={name}
                    className="card-tag"
                    title={commonToSci[name] ? `${commonToSci[name]} (${name})` : name}
                  >
                    {commonToSci[name] ? <i>{commonToSci[name]}</i> : name} · {count}
                  </span>
                ))}
                {hiddenTags.length > 0 && (
                  <span
                    className="card-tag card-tag-more"
                    onClick={handleOpenLightbox}
                    title={hiddenTags
                      .map(([n]) => (commonToSci[n] ? `${commonToSci[n]} (${n})` : n))
                      .join(', ')}
                  >
                    +{hiddenTags.length} more
                  </span>
                )}
              </>
            )}
          </div>
          <div className="card-actions">
            {media.owner_sub && (
              <span
                className={`card-owner ${owned ? 'is-you' : ''}`}
                title={owned ? 'Your upload' : 'Uploaded by another member'}
              >
                {owned ? 'You' : 'Others'}
              </span>
            )}
            {editable && (
              <button ref={editBtnRef} className="card-action" onClick={handleEdit} aria-label="Edit tags">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                </svg>
              </button>
            )}
            {owned && (
              <button ref={shareBtnRef} className="card-action" onClick={handleOpenShare} aria-label="Share editing">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="6" cy="12" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                </svg>
              </button>
            )}
            {deletable && (
              <button
                ref={deleteBtnRef}
                className="card-action card-action-danger"
                onClick={handleDeleteClick}
                aria-label="Delete"
                disabled={deleting}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                  <path d="M10 11v6" />
                  <path d="M14 11v6" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </article>

      {showEdit && (
        <div className="modal-overlay" onClick={handleCancelEdit}>
          <div className="modal-card" style={editOriginStyle} onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">Edit tags</h3>
            <p className="modal-body">
              Rename, re-count, add, or remove species. You can type a species the tagger doesn’t
              know yet — useful when the model missed or mislabelled something.
            </p>

            <div className="edit-rows">
              {editRows.length === 0 && <span className="edit-tags-empty">No tags yet.</span>}
              {editRows.map((row) => (
                <div key={row.id} className="edit-tag-row">
                  <div className="edit-tag-namewrap">
                    {/* Scientific name shown as the prominent label above the
                        editable field (which holds the freely-renamable tag). */}
                    {commonToSci[row.name] && <span className="nm-sci">{commonToSci[row.name]}</span>}
                    <TagNameField
                      value={row.name}
                      onChange={(v) => setRowName(row.id, v)}
                      exclude={editRows.filter((r) => r.id !== row.id).map((r) => r.name).filter(Boolean)}
                    />
                  </div>
                  <input
                    className="edit-input edit-tag-count-input"
                    type="number"
                    min="1"
                    value={row.count}
                    onChange={(e) => setRowCount(row.id, e.target.value)}
                    aria-label={`Count for ${row.name || 'species'}`}
                  />
                  <button
                    className="edit-tag-remove edit-tag-remove-lg"
                    onClick={() => removeRow(row.id)}
                    aria-label={`Remove ${row.name || 'tag'}`}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 6 6 18" />
                      <path d="m6 6 12 12" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>

            <button className="edit-addrow-btn" onClick={addRow}>
              + Add species
            </button>

            <div className="modal-actions">
              <button className="btn-pill btn-pill-secondary" onClick={handleCancelEdit} disabled={saving}>
                Cancel
              </button>
              <button className="btn-pill btn-pill-primary" onClick={handleSaveEdit} disabled={saving}>
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showConfirm && (
        <div className="modal-overlay" onClick={handleCancelDelete}>
          <div className="modal-card" style={originStyle} onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">Delete this observation?</h3>
            <p className="modal-body">
              This action is permanent. The file and all its tags will be removed from the archive.
            </p>
            <div className="modal-actions">
              <button className="btn-pill btn-pill-secondary" onClick={handleCancelDelete} disabled={deleting}>
                Cancel
              </button>
              <button className="btn-pill btn-pill-danger" onClick={handleConfirmDelete} disabled={deleting}>
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showShare && (
        <div className="modal-overlay" onClick={handleCloseShare}>
          <div className="modal-card" style={shareOriginStyle} onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">Share editing</h3>
            <p className="modal-body">
              People you add can edit this observation’s tags. Only you can delete it.
            </p>

            <div className="share-add">
              <input
                className="edit-input share-email-input"
                type="email"
                value={shareEmail}
                placeholder="teammate@example.com"
                onChange={(e) => setShareEmail(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddEditor()}
              />
              <button
                className="btn-pill btn-pill-secondary"
                onClick={handleAddEditor}
                disabled={shareBusy || !shareEmail.trim()}
              >
                {shareBusy ? '…' : 'Add'}
              </button>
            </div>
            {shareError && <p className="share-error">{shareError}</p>}

            <div className="share-list">
              {shareEditors.length === 0 ? (
                <span className="edit-tags-empty">Not shared with anyone yet.</span>
              ) : (
                shareEditors.map((email) => (
                  <div key={email} className="share-row">
                    <span className="share-email">{email}</span>
                    <button
                      className="edit-tag-remove edit-tag-remove-lg"
                      onClick={() => handleRemoveEditor(email)}
                      disabled={shareBusy}
                      aria-label={`Remove ${email}`}
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M18 6 6 18" />
                        <path d="m6 6 12 12" />
                      </svg>
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="modal-actions">
              <button className="btn-pill btn-pill-primary" onClick={handleCloseShare} disabled={shareBusy}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {showLightbox &&
        createPortal(
          <div className="lightbox-overlay" onClick={() => setShowLightbox(false)}>
            <button className="lightbox-close" onClick={() => setShowLightbox(false)} aria-label="Close">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
            <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
              {isVideo ? (
                loadingFull || !fullUrl ? (
                  <div className="lightbox-loading">Loading video…</div>
                ) : (
                  <video className="lightbox-img" src={fullUrl} controls autoPlay playsInline />
                )
              ) : (
                <>
                  {/* Open instantly on the enlarged thumbnail; swap to the
                      full-size original only when the user asks for it. */}
                  <img className="lightbox-img" src={fullUrl || thumbSrc || BLANK_IMG} alt={media.alt} />
                  {fullUrl ? (
                    <span className="lightbox-fulltag">Full resolution</span>
                  ) : (
                    <button
                      className="lightbox-fullbtn"
                      onClick={handleViewOriginal}
                      disabled={loadingFull}
                    >
                      {loadingFull ? (
                        'Loading full image…'
                      ) : (
                        <>
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M15 3h6v6" />
                            <path d="M9 21H3v-6" />
                            <path d="M21 3l-7 7" />
                            <path d="M3 21l7-7" />
                          </svg>
                          View full resolution
                        </>
                      )}
                    </button>
                  )}
                </>
              )}
              <div className="lightbox-tags">
                {tagEntries.map(([name, count]) => (
                  <span key={name} className="lightbox-tag">
                    {commonToSci[name] ? (
                      <>
                        <i>{commonToSci[name]}</i> ({name})
                      </>
                    ) : (
                      name
                    )}{' '}
                    · {count}
                  </span>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}

export default MediaCard