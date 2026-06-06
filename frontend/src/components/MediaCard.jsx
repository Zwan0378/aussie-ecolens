import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { api, getViewUrl } from '../api/client'
import SpeciesSelect from './SpeciesSelect'
import { commonToSci } from '../data/species'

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
  const [editTags, setEditTags] = useState({})
  const [pickSpecies, setPickSpecies] = useState(null)
  const [newTagCount, setNewTagCount] = useState(1)
  const [saving, setSaving] = useState(false)
  const [showLightbox, setShowLightbox] = useState(false)
  const [fullUrl, setFullUrl] = useState(null)
  const [lightboxLoading, setLightboxLoading] = useState(false)
  const deleteBtnRef = useRef(null)
  const editBtnRef = useRef(null)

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
    setEditTags({ ...media.tags })
    setPickSpecies(null)
    setNewTagCount(1)
    setEditOriginStyle(computeOrigin(editBtnRef))
    setShowEdit(true)
  }

  const handleRemoveTag = (name) => {
    setEditTags((prev) => {
      const next = { ...prev }
      delete next[name]
      return next
    })
  }

  const handleAddTag = () => {
    const name = pickSpecies
    const count = parseInt(newTagCount, 10)
    if (!name || isNaN(count) || count < 1) return
    setEditTags((prev) => ({ ...prev, [name]: count }))
    setPickSpecies(null)
    setNewTagCount(1)
  }

  // Edit the count of a tag that's already on the file (update, not just
  // add/remove). On save this becomes an operation=1 add, which the backend
  // treats as "set the count" — so it updates the existing tag.
  const handleChangeCount = (name, value) => {
    const n = parseInt(value, 10)
    setEditTags((prev) => ({ ...prev, [name]: Number.isNaN(n) || n < 1 ? 1 : n }))
  }

  const handleSaveEdit = async () => {
    setSaving(true)
    try {
      // Translate the edit into the rubric 2.3.1 binary operations: send removed
      // tags with operation 0 and added/changed tags with operation 1 (the
      // backend SETs the count on add, so a changed count is just another add).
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

  const handleOpenLightbox = async () => {
    setShowLightbox(true)
    setLightboxLoading(true)
    setFullUrl(null)
    try {
      // A video has no thumbnail to map; its full URL is media.url (spec §4.3).
      // Images resolve their full-size URL from the thumbnail (rubric 2.2.2).
      let stable = media.url
      if (!isVideo) {
        const res = await api.searchByThumbnail(media.thumbnail)
        stable = res?.url || media.url
      }
      // Stored URL points at a private bucket -> presign before display.
      setFullUrl(await getViewUrl(stable))
    } catch (err) {
      console.error(err)
      setFullUrl(await getViewUrl(media.url))
    } finally {
      setLightboxLoading(false)
    }
  }

  const tagEntries = Object.entries(media.tags).sort(([, a], [, b]) => b - a)
  const editTagEntries = Object.entries(editTags).sort(([, a], [, b]) => b - a)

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
            <img src={thumbSrc || BLANK_IMG} alt={media.alt} loading="lazy" />
          )}
        </div>
        <div className="card-body">
          <div className="card-tags">
            {tagEntries.length === 0 ? (
              <span className="card-tag card-tag-empty">No tags</span>
            ) : (
              tagEntries.map(([name, count]) => (
                <span
                  key={name}
                  className="card-tag"
                  title={commonToSci[name] ? `${name} (${commonToSci[name]})` : name}
                >
                  {name} · {count}
                </span>
              ))
            )}
          </div>
          <div className="card-actions">
            <button ref={editBtnRef} className="card-action" onClick={handleEdit} aria-label="Edit tags">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
              </svg>
            </button>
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
          </div>
        </div>
      </article>

      {showEdit && (
        <div className="modal-overlay" onClick={handleCancelEdit}>
          <div className="modal-card" style={editOriginStyle} onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">Edit tags</h3>
            <p className="modal-body">Add or remove species tags for this observation.</p>

            <div className="edit-tags-list">
              {editTagEntries.length === 0 && (
                <span className="edit-tags-empty">No tags yet.</span>
              )}
              {editTagEntries.map(([name, count]) => (
                <span key={name} className="edit-tag-chip">
                  {name}
                  {commonToSci[name] && <span className="sps-chip-sci"> {commonToSci[name]}</span>}
                  {' · '}
                  <input
                    className="edit-tag-count"
                    type="number"
                    min="1"
                    value={count}
                    onChange={(e) => handleChangeCount(name, e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`Count for ${name}`}
                  />
                  <button
                    className="edit-tag-remove"
                    onClick={() => handleRemoveTag(name)}
                    aria-label={`Remove ${name}`}
                  >
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 6 6 18" />
                      <path d="m6 6 12 12" />
                    </svg>
                  </button>
                </span>
              ))}
            </div>

            <div className="edit-tag-add">
              <div style={{ flex: 1, minWidth: 0 }}>
                <SpeciesSelect
                  value={pickSpecies}
                  onChange={setPickSpecies}
                  exclude={Object.keys(editTags)}
                  placeholder="Add a species…"
                />
              </div>
              <input
                className="edit-input edit-input-count"
                type="number"
                min="1"
                value={newTagCount}
                onChange={(e) => setNewTagCount(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddTag()}
              />
              <button
                className="btn-pill btn-pill-secondary edit-add-btn"
                onClick={handleAddTag}
                disabled={!pickSpecies}
              >
                Add
              </button>
            </div>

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
              {lightboxLoading || !fullUrl ? (
                <div className="lightbox-loading">Loading full image...</div>
              ) : (
                <>
                  {isVideo ? (
                    <video className="lightbox-img" src={fullUrl} controls autoPlay playsInline />
                  ) : (
                    <img className="lightbox-img" src={fullUrl} alt={media.alt} />
                  )}
                  <div className="lightbox-tags">
                    {tagEntries.map(([name, count]) => (
                      <span key={name} className="lightbox-tag">
                        {name} · {count}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  )
}

export default MediaCard