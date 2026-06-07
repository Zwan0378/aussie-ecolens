import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../api/client'
import SpeciesSelect from './SpeciesSelect'

function SubscriptionModal({ anchorRect, onClose }) {
  const [tags, setTags] = useState([])
  const [existingTags, setExistingTags] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [subscribed, setSubscribed] = useState(false)
  const [unsubscribing, setUnsubscribing] = useState(false)

  useEffect(() => {
    api
      .getSubscriptions()
      .then((data) => {
        setTags(data.tags || [])
        setSubscribed(!!data.subscribed)
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false))

    // Build the follow-able vocabulary: the model species (always offered by
    // SpeciesSelect) PLUS any tag already used in the archive, so users can
    // follow real custom tags — not just the 46 the tagger auto-detects. Fetch
    // the full archive (not Home's possibly-filtered view) for the global tag
    // set. Best-effort: on failure the picker still offers the 46 species.
    api
      .listRecent()
      .then((media) => {
        const set = new Set()
        ;(media || []).forEach((m) =>
          Object.keys(m.tags || {}).forEach((t) => set.add(t))
        )
        setExistingTags([...set])
      })
      .catch((err) => console.error(err))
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

  const handleUnsubscribe = async () => {
    if (
      !window.confirm(
        'Turn off all email notifications? This unsubscribes your email entirely. ' +
          'You can subscribe again anytime, but it will ask you to confirm your email once more.'
      )
    )
      return
    setUnsubscribing(true)
    try {
      await api.unsubscribe()
      setTags([])
      setSubscribed(false)
      onClose()
    } catch (err) {
      console.error(err)
      alert('Failed to turn off notifications. Please try again.')
    } finally {
      setUnsubscribing(false)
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
          Get an email whenever a new observation is tagged with something you follow. Pick any
          species the tagger detects, or a tag already used in the archive.
        </p>

        {loading ? (
          <div className="edit-tags-empty" style={{ marginBottom: 20 }}>Loading...</div>
        ) : (
          <div style={{ marginBottom: 20 }}>
            <SpeciesSelect
              multiple
              value={tags}
              onChange={setTags}
              extraOptions={existingTags}
              placeholder="Search species or tags to follow…"
            />
          </div>
        )}

        <div className="modal-actions">
          <button
            className="btn-pill btn-pill-secondary"
            onClick={onClose}
            disabled={saving || unsubscribing}
          >
            Cancel
          </button>
          <button
            className="btn-pill btn-pill-primary"
            onClick={handleSave}
            disabled={saving || loading || unsubscribing}
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>

        {subscribed && !loading && (
          <button
            type="button"
            onClick={handleUnsubscribe}
            disabled={saving || unsubscribing}
            style={{
              display: 'block',
              margin: '14px auto 0',
              background: 'none',
              border: 'none',
              padding: 4,
              color: '#b42318',
              fontSize: 13,
              textDecoration: 'underline',
              cursor: saving || unsubscribing ? 'default' : 'pointer',
              opacity: saving || unsubscribing ? 0.6 : 1,
            }}
          >
            {unsubscribing ? 'Turning off…' : 'Turn off all email notifications'}
          </button>
        )}
      </div>
    </div>,
    document.body
  )
}

export default SubscriptionModal
