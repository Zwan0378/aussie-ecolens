import { useState } from 'react'
import { commonToSci } from '../data/species'

// Client-side browse/filter bar for the landing (Recent observations) view.
// Purely presentational: Home owns the data + filter state and derives the
// counts/chips, so this never touches the API — toggling is instant and adds no
// new failure modes to the demo.
const TYPES = [
  { key: 'all', label: 'All' },
  { key: 'image', label: 'Images' },
  { key: 'video', label: 'Videos' },
]

const MAX_CHIPS = 8

function BrowseBar({
  typeFilter,
  onTypeChange,
  typeCounts,
  speciesChips,
  speciesFilter,
  onSpeciesChange,
  ownerFilter = 'all',
  onOwnerChange,
  myCount = 0,
}) {
  const [showAll, setShowAll] = useState(false)
  const visible = showAll ? speciesChips : speciesChips.slice(0, MAX_CHIPS)
  const hidden = speciesChips.length - visible.length

  return (
    <div className="browse-bar">
      {myCount > 0 && onOwnerChange && (
        <>
          <div className="browse-types" role="group" aria-label="Filter by owner">
            <button
              className={`browse-type ${ownerFilter === 'mine' ? 'is-active' : ''}`}
              onClick={() => onOwnerChange(ownerFilter === 'mine' ? 'all' : 'mine')}
              aria-pressed={ownerFilter === 'mine'}
              title="Show only the observations you uploaded"
            >
              Yours
              <span className="browse-type-count">{myCount}</span>
            </button>
          </div>
          <span className="browse-divider" aria-hidden="true" />
        </>
      )}

      <div className="browse-types" role="group" aria-label="Filter by media type">
        {TYPES.map((t) => (
          <button
            key={t.key}
            className={`browse-type ${typeFilter === t.key ? 'is-active' : ''}`}
            onClick={() => onTypeChange(t.key)}
            disabled={t.key !== 'all' && typeCounts[t.key] === 0}
            aria-pressed={typeFilter === t.key}
          >
            {t.label}
            <span className="browse-type-count">{typeCounts[t.key]}</span>
          </button>
        ))}
      </div>

      {speciesChips.length > 0 && (
        <>
          <span className="browse-divider" aria-hidden="true" />
          <div className="browse-species" role="group" aria-label="Filter by species">
            {visible.map(({ name, count }) => (
              <button
                key={name}
                className={`browse-chip ${speciesFilter === name ? 'is-active' : ''}`}
                onClick={() => onSpeciesChange(name)}
                title={commonToSci[name] ? `${name} (${commonToSci[name]})` : name}
                aria-pressed={speciesFilter === name}
              >
                {name}
                <span className="browse-chip-count">{count}</span>
              </button>
            ))}
            {hidden > 0 && (
              <button className="browse-more" onClick={() => setShowAll(true)}>
                +{hidden} more
              </button>
            )}
            {showAll && speciesChips.length > MAX_CHIPS && (
              <button className="browse-more" onClick={() => setShowAll(false)}>
                Show less
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export default BrowseBar
