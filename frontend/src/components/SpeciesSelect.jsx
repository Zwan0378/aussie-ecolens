import { useState, useRef, useEffect, useMemo } from 'react'
import { SPECIES_OPTIONS, commonToSci } from '../data/species'
import '../styles/species-select.css'

// Reusable species picker. Reads the canonical vocabulary, shows each option as
// "common (Scientific name)", and emits the COMMON name(s) — never Latin typed by
// hand, and never a species the model lacks. Used by the query builder, tag edit,
// bulk edit, and subscriptions.
//
// Props:
//   value      multiple ? string[] : (string | null)
//   onChange   (next) => void   // array when multiple, else string | null
//   multiple   boolean
//   placeholder, exclude (string[] of common names to hide)
function SpeciesSelect({ value, onChange, multiple = false, placeholder = 'Search species…', exclude = [], hideChips = false }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const rootRef = useRef(null)
  const inputRef = useRef(null)

  const selected = multiple ? value || [] : value ? [value] : []

  useEffect(() => {
    if (!open) return
    const onDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const hidden = new Set([...(multiple ? selected : []), ...exclude])
    return SPECIES_OPTIONS.filter((o) => {
      if (hidden.has(o.common)) return false
      if (!q) return true
      return (
        o.common.toLowerCase().includes(q) ||
        o.scientificDisplay.toLowerCase().includes(q)
      )
    })
  }, [query, selected, exclude, multiple])

  const choose = (opt) => {
    if (multiple) {
      onChange([...(value || []), opt.common])
      setQuery('')
      setActive(0)
      inputRef.current?.focus()
    } else {
      onChange(opt.common)
      setQuery('')
      setOpen(false)
    }
  }

  const removeChip = (name) => {
    if (multiple) onChange((value || []).filter((v) => v !== name))
    else onChange(null)
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((a) => Math.min(a + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (open && filtered[active]) choose(filtered[active])
    } else if (e.key === 'Escape') {
      setOpen(false)
    } else if (e.key === 'Backspace' && !query && selected.length) {
      removeChip(selected[selected.length - 1])
    }
  }

  return (
    <div className="sps" ref={rootRef}>
      <div
        className={`sps-control ${open ? 'is-open' : ''}`}
        onClick={() => {
          setOpen(true)
          inputRef.current?.focus()
        }}
      >
        {!hideChips && selected.map((name) => (
          <span key={name} className="sps-chip">
            {name}
            {commonToSci[name] && <span className="sps-chip-sci">{commonToSci[name]}</span>}
            <button
              type="button"
              className="sps-chip-remove"
              onClick={(e) => {
                e.stopPropagation()
                removeChip(name)
              }}
              aria-label={`Remove ${name}`}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          className="sps-input"
          type="text"
          value={query}
          placeholder={!multiple && selected.length ? '' : placeholder}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
            setActive(0)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
      </div>

      {open && (
        <div className="sps-menu">
          {filtered.length === 0 ? (
            <div className="sps-empty">No species match “{query}”.</div>
          ) : (
            filtered.map((o, i) => (
              <div
                key={o.common}
                className={`sps-option ${i === active ? 'is-active' : ''}`}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault()
                  choose(o)
                }}
              >
                <span className="sps-option-common">{o.common}</span>
                <span className="sps-option-sci">{o.scientificDisplay}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default SpeciesSelect
