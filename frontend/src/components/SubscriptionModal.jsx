import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../api/client'

function SubscriptionModal({ anchorRect, onClose }) {
  const [tags, setTags] = useState([])
  const [newTag, setNewTag] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api
      .getSubscriptions()
      .then((data) => setTags(data.tags || []))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false))
  }, [])

  const handleRemove = (name) => {
    setTags((prev) => prev.filter((t) => t !== name))
  }

  const handleAdd = () => {
    const name = newTag.trim().toLowerCase()
    if (!name || tags.includes(name)) {
      setNewTag('')
      return
    }
    setTags((prev) => [...prev, name])
    setNewTag('')
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await api.updateSubscriptions(tags)
      onClose()
    } catch (err) {
      console.error(err)
      alert('Failed to save subscriptions. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const popoverStyle = anchorRect
    ? {
        top: anchorRect.bottom + 10,
        right: Math.max(16, window.innerWidth - (anchorRect.left + anchorRect.right) / 2),
      }
    : { top: 80, right: 32 }

  return createPortal(
    <div className="subs-overlay" onClick={onClose}>
      <div className="subs-popover" style={popoverStyle} onClick={(e) => e.stopPropagation()}>
        <h3 className="modal-title">Subscriptions</h3>
        <p className="modal-body">
          Get an email whenever a new observation is tagged with a species you follow.
        </p>

        {loading ? (
          <div className="edit-tags-empty" style={{ marginBottom: 20 }}>Loading...</div>
        ) : (
          <div className="edit-tags-list">
            {tags.length === 0 && (
              <span className="edit-tags-empty">No subscriptions yet.</span>
            )}
            {tags.map((name) => (
              <span key={name} className="edit-tag-chip">
                {name}
                <button
                  className="edit-tag-remove"
                  onClick={() => handleRemove(name)}
                  aria-label={`Unsubscribe ${name}`}
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </svg>
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="edit-tag-add">
          <input
            className="edit-input edit-input-name"
            type="text"
            placeholder="Species to follow (e.g. wombat)"
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
          />
          <button className="btn-pill btn-pill-secondary edit-add-btn" onClick={handleAdd}>
            Add
          </button>
        </div>

        <div className="modal-actions">
          <button className="btn-pill btn-pill-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="btn-pill btn-pill-primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default SubscriptionModal