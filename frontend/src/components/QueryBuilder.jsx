import { useState } from 'react'
import { createPortal } from 'react-dom'
import SpeciesSelect from './SpeciesSelect'
import { commonToSci } from '../data/species'

// Select-based query builder (rubric 3.2 "complex queries"). Users pick species
// from the dropdown (or type a custom tag) and the builder emits either:
//   { tags: { wombat: 2, magpie: 1 } }   -> searchByTags (logical AND + counts)
//   { species: 'wombat' }                -> searchBySpecies (at least one)
function QueryBuilder({ onRunQuery, onClose }) {
  const [mode, setMode] = useState('tags')
  const [tagSpecies, setTagSpecies] = useState([])
  const [counts, setCounts] = useState({})
  const [single, setSingle] = useState(null)

  const setCount = (name, val) => setCounts((c) => ({ ...c, [name]: val }))

  const removeSpecies = (name) => {
    setTagSpecies((list) => list.filter((s) => s !== name))
    setCounts((c) => {
      const next = { ...c }
      delete next[name]
      return next
    })
  }

  const canRun = mode === 'tags' ? tagSpecies.length > 0 : !!single

  const run = () => {
    if (mode === 'tags') {
      const tags = {}
      tagSpecies.forEach((s) => {
        const n = parseInt(counts[s], 10)
        tags[s] = !n || n < 1 ? 1 : n
      })
      if (!Object.keys(tags).length) return
      onRunQuery({ tags })
    } else {
      if (!single) return
      onRunQuery({ species: single })
    }
    onClose?.()
  }

  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 460, width: '92%' }} onClick={(e) => e.stopPropagation()}>
        <h3 className="modal-title">Build a query</h3>

        <div className="qb-modes">
          <button
            className={`qb-mode ${mode === 'tags' ? 'is-active' : ''}`}
            onClick={() => setMode('tags')}
          >
            Match all tags (AND)
          </button>
          <button
            className={`qb-mode ${mode === 'species' ? 'is-active' : ''}`}
            onClick={() => setMode('species')}
          >
            Any one species
          </button>
        </div>

        {mode === 'tags' ? (
          <>
            <SpeciesSelect
              multiple
              hideChips
              allowCustom
              value={tagSpecies}
              onChange={setTagSpecies}
              placeholder="Add species to match…"
            />
            {tagSpecies.length === 0 ? (
              <p className="qb-hint">
                Pick one or more species, then set a minimum count for each. Results must contain
                <em> all</em> of them (logical AND).
              </p>
            ) : (
              <div className="qb-counts">
                {tagSpecies.map((name) => (
                  <div key={name} className="qb-count-row">
                    <span className="qb-count-label">
                      <span className="qb-count-common">{name}</span>
                      {commonToSci[name] && <span className="qb-count-sci">{commonToSci[name]}</span>}
                    </span>
                    <span className="qb-count-prefix">at least</span>
                    <input
                      className="qb-count-input"
                      type="number"
                      min="1"
                      value={counts[name] ?? 1}
                      onChange={(e) => setCount(name, e.target.value)}
                    />
                    <button className="qb-row-remove" onClick={() => removeSpecies(name)} aria-label={`Remove ${name}`}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M18 6 6 18" />
                        <path d="m6 6 12 12" />
                      </svg>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <SpeciesSelect value={single} onChange={setSingle} allowCustom placeholder="Pick a species…" />
            <p className="qb-hint">Returns every observation containing at least one of this species.</p>
          </>
        )}

        <div className="modal-actions">
          <button className="btn-pill btn-pill-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-pill btn-pill-primary" onClick={run} disabled={!canRun}>
            Search
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default QueryBuilder
