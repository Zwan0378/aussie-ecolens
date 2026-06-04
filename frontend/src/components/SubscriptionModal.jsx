import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../api/client'
import SpeciesSelect from './SpeciesSelect'

function SubscriptionModal({ anchorRect, onClose }) {
  const [tags, setTags] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api
      .getSubscriptions()
      .then((data) => setTags(data.tags || []))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false))
  }, [])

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
          Get an email whenever a new observation is tagged with a species you follow. Pick from the
          list — these are the species the tagger can detect.
        </p>

        {loading ? (
          <div className="edit-tags-empty" style={{ marginBottom: 20 }}>Loading...</div>
        ) : (
          <div style={{ marginBottom: 20 }}>
            <SpeciesSelect
              multiple
              value={tags}
              onChange={setTags}
              placeholder="Search species to follow…"
            />
          </div>
        )}

        <div className="modal-actions">
          <button className="btn-pill btn-pill-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="btn-pill btn-pill-primary" onClick={handleSave} disabled={saving || loading}>
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default SubscriptionModal
