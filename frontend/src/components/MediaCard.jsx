import { useState, useRef } from 'react'
import { api } from '../api/client'

function MediaCard({ media, onDelete }) {
  const [deleting, setDeleting] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [originStyle, setOriginStyle] = useState({})
  const deleteBtnRef = useRef(null)

  const handleEdit = (e) => {
    e.stopPropagation()
    console.log('Edit tags for:', media.id)
  }

  const handleDeleteClick = (e) => {
    e.stopPropagation()
    if (deleteBtnRef.current) {
      const rect = deleteBtnRef.current.getBoundingClientRect()
      const btnCenterX = rect.left + rect.width / 2
      const btnCenterY = rect.top + rect.height / 2

      const screenCenterX = window.innerWidth / 2
      const screenCenterY = window.innerHeight / 2

      const offsetX = btnCenterX - screenCenterX
      const offsetY = btnCenterY - screenCenterY

      setOriginStyle({
        '--start-x': `${offsetX}px`,
        '--start-y': `${offsetY}px`,
      })
    }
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

  const handleClick = () => {
    console.log('Open:', media.id)
  }

  const tagEntries = Object.entries(media.tags).sort(([, a], [, b]) => b - a)

  return (
    <>
      <article
        className="card"
        onClick={handleClick}
        style={{ opacity: deleting ? 0.5 : 1, pointerEvents: deleting ? 'none' : 'auto' }}
      >
        <div className="card-media">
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
          <button className="card-action" onClick={handleEdit} aria-label="Edit tags">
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

      {showConfirm && (
        <div className="modal-overlay" onClick={handleCancelDelete}>
          <div
            className="modal-card"
            style={originStyle}
            onClick={(e) => e.stopPropagation()}
          >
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
    </>
  )
}

export default MediaCard