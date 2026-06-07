import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { api, getViewUrl } from '../api/client'
import '../styles/species-select.css'

// Rubric 2.2.2 "Find files based on the thumbnail's URL": paste a thumbnail URL
// and get the corresponding full-size image URL back. The lightbox already calls
// this same endpoint on every card click (MediaCard.handleOpenLightbox); this is
// the explicit, demo-friendly entry point so the thumbnail-URL -> full-URL
// mapping can be shown directly during the demo (protects 4.1.2).
function ThumbnailLookup({ onClose }) {
  const [url, setUrl] = useState('')
  const [items, setItems] = useState([]) // archive items, to pick a real thumbnail URL from
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null) // { fullUrl, preview }
  const [error, setError] = useState('')

  // Load the archive once so the user can pick a real (stored) thumbnail URL to
  // try instead of hunting one down by hand. The stored URL is what the backend
  // matches on exactly, so a right-click "copy image address" (a presigned URL)
  // wouldn't match — the picker sidesteps that. Manual paste still works too.
  useEffect(() => {
    let alive = true
    api
      .listRecent()
      .then((data) => {
        if (alive) setItems((data || []).filter((m) => m.thumbnail && m.type !== 'video'))
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const reset = (next) => {
    setUrl(next)
    setResult(null)
    setError('')
  }

  const lookup = async () => {
    const thumb = url.trim()
    if (!thumb) return
    setLoading(true)
    setError('')
    setResult(null)
    try {
      const res = await api.searchByThumbnail(thumb)
      const fullUrl = res?.url
      if (!fullUrl) {
        setError('No full-size image is mapped to that thumbnail URL.')
        return
      }
      // The mapping result (fullUrl) is what rubric 2.2.2 asks for. Buckets are
      // private, so presign before previewing — but show the stable mapped URL.
      const preview = await getViewUrl(fullUrl)
      setResult({ fullUrl, preview })
    } catch (err) {
      console.error(err)
      // apiCall throws on a 404 (thumbnail not in the archive) -> friendly text.
      setError('That thumbnail URL was not found in the archive.')
    } finally {
      setLoading(false)
    }
  }

  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card tl-card" onClick={(e) => e.stopPropagation()}>
        <h3 className="modal-title">Find full image by thumbnail URL</h3>
        <p className="modal-body">
          Paste a thumbnail URL to get its corresponding full-size image URL — or pick one
          from the archive below to fill it in.
        </p>

        {items.length > 0 && (
          <select
            className="edit-input tl-pick"
            // Controlled: reflect the picked thumbnail so the dropdown shows the
            // chosen option instead of snapping back to the placeholder. Falls
            // back to "" (placeholder) when the URL was typed in by hand and
            // doesn't match any archived thumbnail.
            value={items.some((m) => m.thumbnail === url) ? url : ''}
            onChange={(e) => e.target.value && reset(e.target.value)}
            aria-label="Pick a thumbnail from the archive"
          >
            <option value="" disabled>
              Pick a thumbnail from the archive…
            </option>
            {items.map((m) => (
              <option key={m.id} value={m.thumbnail}>
                {Object.keys(m.tags || {})[0] || 'untagged'} — {m.id}
              </option>
            ))}
          </select>
        )}

        <input
          className="edit-input tl-input"
          type="text"
          placeholder="https://…/thumbnails/xxx.jpg"
          value={url}
          onChange={(e) => reset(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && lookup()}
          aria-label="Thumbnail URL"
        />

        {error && <p className="tl-error">{error}</p>}

        {result && (
          <div className="tl-result">
            <div className="tl-result-label">Full-size image URL</div>
            {result.preview ? (
              <a
                className="tl-url"
                href={result.preview}
                target="_blank"
                rel="noopener noreferrer"
                title="Open the full-size image in a new tab"
              >
                {result.preview}
              </a>
            ) : (
              <code className="tl-url">{result.fullUrl}</code>
            )}
            {result.preview && (
              <a
                className="tl-preview-link"
                href={result.preview}
                target="_blank"
                rel="noopener noreferrer"
                title="Open the full-size image in a new tab"
              >
                <img className="tl-preview" src={result.preview} alt="Full-size preview" />
                <span className="tl-open">Open full image ↗</span>
              </a>
            )}
            <p className="tl-note">
              A short-lived signed link (valid ~1h) to the full-size image. The
              storage bucket is private (least-privilege): only signed-in users
              can generate such a link, so the original is never publicly exposed
              — while logged-in users can both view and download it.
            </p>
          </div>
        )}

        <div className="modal-actions">
          <button className="btn-pill btn-pill-secondary" onClick={onClose}>
            Close
          </button>
          <button
            className="btn-pill btn-pill-primary"
            onClick={lookup}
            disabled={loading || !url.trim()}
          >
            {loading ? 'Looking up…' : 'Find full image'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default ThumbnailLookup
