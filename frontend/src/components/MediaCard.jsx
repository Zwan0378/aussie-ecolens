import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../api/client'

function MediaCard({ media, onDelete, onUpdate }) {
  const [deleting, setDeleting] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [showEdit, setShowEdit] = useState(false)
  const [originStyle, setOriginStyle] = useState({})
  const [editOriginStyle, setEditOriginStyle] = useState({})
  const [editTags, setEditTags] = useState({})
  const [newTagName, setNewTagName] = useState('')
  const [newTagCount, setNewTagCount] = useState(1)
  const [saving, setSaving] = useState(false)
  const [showLightbox, setShowLightbox] = useState(false)
  const [fullUrl, setFullUrl] = useState(null)
  const [lightboxLoading, setLightboxLoading] = useState(false)
  const deleteBtnRef = useRef(null)
  const editBtnRef = useRef(null)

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
    setNewTagName('')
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
    const name = newTagName.trim().toLowerCase()
    const count = parseInt(newTagCount, 10)
    if (!name || isNaN(count) || count < 1) return
    setEditTags((prev) => ({ ...prev, [name]: count }))
    setNewTagName('')
    setNewTagCount(1)
  }

  const handleSaveEdit = async () => {
    setSaving(true)
    try {
      await api.updateTags({
        urls: [media.url],
        tags: editTags,
        operation: 'set',
      })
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
      const res = await api.searchByThumbnail(media.thumbnail)
      setFullUrl(res?.url || media.url)
    } catch (err) {
      console.error(err)
      setFullUrl(media.url)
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
          <img src={media.thumbnail} alt={media.alt} loading="lazy" />
          <div className="card-tags">
            {tagEntries.map(([name, count]) => (
              <span key={name} className="card-tag">
                {name} · {count}
              </span>
            ))}
          </div>
        </div>
        <div className="card-body">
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
                  {name} · {count}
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
              <input
                className="edit-input edit-input-name"
                type="text"
                placeholder="Species (e.g. dingo)"
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddTag()}
              />
              <input
                className="edit-input edit-input-count"
                type="number"
                min="1"
                value={newTagCount}
                onChange={(e) => setNewTagCount(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddTag()}
              />
              <button className="btn-pill btn-pill-secondary edit-add-btn" onClick={handleAddTag}>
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
                  <img className="lightbox-img" src={fullUrl} alt={media.alt} />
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