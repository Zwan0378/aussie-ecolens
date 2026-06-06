import { useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../api/client'
import SpeciesSelect from './SpeciesSelect'
import { commonToSci } from '../data/species'
import { canEdit, canDelete } from '../lib/ownership'

// Bulk actions over the selected cards (rubric 3.3 + 2.3.1 binary ops). One API
// call carries many urls: { urls:[...], tags, operation } with operation 1=add,
// 0=remove; delete sends the same url list to api.deleteFiles.
function BulkActionBar({ items, onClear, onDelete, onUpdate }) {
  const [mode, setMode] = useState(null) // null | 'edit' | 'delete'
  const [operation, setOperation] = useState(1) // 1 = add, 0 = remove
  const [species, setSpecies] = useState([])
  const [counts, setCounts] = useState({})
  const [busy, setBusy] = useState(false)

  // Ownership: bulk-edit only items you own or were shared on; bulk-delete only
  // items you own (unowned/legacy stay open). A mixed selection touches just the
  // allowed subset — matching the backend, so the optimistic UI never claims a
  // change the server actually skipped.
  const editableItems = items.filter(canEdit)
  const deletableItems = items.filter(canDelete)

  const reset = () => {
    setMode(null)
    setSpecies([])
    setCounts({})
    setOperation(1)
  }

  const applyEdit = async () => {
    if (!species.length || !editableItems.length) return
    setBusy(true)
    try {
      const tags = {}
      species.forEach((s) => {
        const n = parseInt(counts[s], 10)
        tags[s] = operation === 1 ? (!n || n < 1 ? 1 : n) : 1
      })
      await api.updateTags({ urls: editableItems.map((i) => i.url), tags, operation })
      editableItems.forEach((it) => {
        const next = { ...(it.tags || {}) }
        if (operation === 1) species.forEach((s) => (next[s] = tags[s]))
        else species.forEach((s) => delete next[s])
        onUpdate?.({ ...it, tags: next })
      })
      reset()
      onClear()
    } catch (e) {
      console.error(e)
      alert('Bulk tag update failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const applyDelete = async () => {
    if (!deletableItems.length) return
    setBusy(true)
    try {
      await api.deleteFiles(deletableItems.map((i) => i.url))
      deletableItems.forEach((it) => onDelete?.(it.id))
      reset()
      onClear()
    } catch (e) {
      console.error(e)
      alert('Bulk delete failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="bulk-bar">
        <span className="bulk-bar-count">{items.length} selected</span>
        <div className="bulk-bar-actions">
          <button className="bulk-btn" onClick={() => setMode('edit')}>
            Edit tags
          </button>
          <button className="bulk-btn bulk-btn-danger" onClick={() => setMode('delete')}>
            Delete
          </button>
          <button className="bulk-btn bulk-btn-ghost" onClick={onClear}>
            Clear
          </button>
        </div>
      </div>

      {mode === 'edit' &&
        createPortal(
          <div className="modal-overlay" onClick={reset}>
            <div className="modal-card" style={{ maxWidth: 460, width: '92%' }} onClick={(e) => e.stopPropagation()}>
              <h3 className="modal-title">Edit tags · {items.length} files</h3>

              <div className="qb-modes">
                <button className={`qb-mode ${operation === 1 ? 'is-active' : ''}`} onClick={() => setOperation(1)}>
                  Add tags
                </button>
                <button className={`qb-mode ${operation === 0 ? 'is-active' : ''}`} onClick={() => setOperation(0)}>
                  Remove tags
                </button>
              </div>

              <SpeciesSelect
                multiple
                hideChips
                allowCustom
                value={species}
                onChange={setSpecies}
                placeholder={operation === 1 ? 'Species to add…' : 'Species to remove…'}
              />

              {species.length > 0 && (
                <div className="qb-counts">
                  {species.map((name) => (
                    <div key={name} className="qb-count-row">
                      <span className="qb-count-label">
                        <span className="qb-count-common">{name}</span>
                        {commonToSci[name] && <span className="qb-count-sci">{commonToSci[name]}</span>}
                      </span>
                      {operation === 1 && (
                        <>
                          <span className="qb-count-prefix">count</span>
                          <input
                            className="qb-count-input"
                            type="number"
                            min="1"
                            value={counts[name] ?? 1}
                            onChange={(e) => setCounts((c) => ({ ...c, [name]: e.target.value }))}
                          />
                        </>
                      )}
                      <button className="qb-row-remove" onClick={() => setSpecies((l) => l.filter((s) => s !== name))} aria-label={`Remove ${name}`}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M18 6 6 18" />
                          <path d="m6 6 12 12" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <p className="qb-hint">
                {operation === 1
                  ? 'Adds (or updates the count of) these species on all selected files.'
                  : 'Removes these species from all selected files (ignored where not present).'}
                {editableItems.length < items.length && (
                  <>
                    {' '}
                    <strong>
                      {editableItems.length === 0
                        ? 'None of these are yours to edit.'
                        : `Only ${editableItems.length} of ${items.length} are yours to edit — the rest are skipped.`}
                    </strong>
                  </>
                )}
              </p>

              <div className="modal-actions">
                <button className="btn-pill btn-pill-secondary" onClick={reset} disabled={busy}>
                  Cancel
                </button>
                <button className="btn-pill btn-pill-primary" onClick={applyEdit} disabled={busy || !species.length || !editableItems.length}>
                  {busy ? 'Saving…' : 'Apply'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {mode === 'delete' &&
        createPortal(
          <div className="modal-overlay" onClick={reset}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <h3 className="modal-title">Delete {items.length} observations?</h3>
              <p className="modal-body">
                This permanently removes the selected files, their thumbnails, and all their tags from the archive.
                {deletableItems.length < items.length && (
                  <>
                    {' '}
                    {deletableItems.length === 0
                      ? 'None of the selected files are yours to delete.'
                      : `Only ${deletableItems.length} of ${items.length} are yours to delete; the rest stay.`}
                  </>
                )}
              </p>
              <div className="modal-actions">
                <button className="btn-pill btn-pill-secondary" onClick={reset} disabled={busy}>
                  Cancel
                </button>
                <button className="btn-pill btn-pill-danger" onClick={applyDelete} disabled={busy || !deletableItems.length}>
                  {busy ? 'Deleting…' : deletableItems.length < items.length ? `Delete ${deletableItems.length}` : 'Delete all'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}

export default BulkActionBar
