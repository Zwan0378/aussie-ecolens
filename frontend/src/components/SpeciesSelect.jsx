import { useState, useRef, useEffect, useMemo } from 'react'
import { SPECIES_OPTIONS, commonToSci } from '../data/species'
import '../styles/species-select.css'

// Reusable species picker. Reads the canonical vocabulary, shows each option
// scientific-name-first (italic) with the common name beneath, and emits the
// COMMON name(s) (the backend accepts common OR scientific). By default it only
// lets you pick a species the model knows; pass allowCustom to also offer the
// typed text as a free-form tag — for manual tagging of species the model missed
// or mislabelled (spec §4.3 manual tag edit). Used by the query builder, tag
// edit, bulk edit, and subscriptions.
//
// Props:
//   value       multiple ? string[] : (string | null)
//   onChange    (next) => void   // array when multiple, else string | null
//   multiple    boolean
//   allowCustom boolean          // offer the typed text as a custom tag
//   placeholder, exclude (string[] of common names to hide)
//   extraOptions string[]      // extra selectable tags to offer alongside the 46
//                              // model species (e.g. custom tags already used in
//                              // the archive). Rendered name-only (no scientific
//                              // name). Used by Subscriptions so users can follow
//                              // real custom tags without free-typing arbitrary text.
function SpeciesSelect({ value, onChange, multiple = false, placeholder = 'Search species…', exclude = [], hideChips = false, allowCustom = false, extraOptions = [] }) {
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

  // Base vocabulary: the 46 model species, plus any caller-supplied existing tags
  // that aren't already a known species. Extras carry no scientific name, so they
  // render name-only and are deduped (case-insensitive) against species + each other.
  const allOptions = useMemo(() => {
    if (!extraOptions || extraOptions.length === 0) return SPECIES_OPTIONS
    const known = new Set(SPECIES_OPTIONS.map((o) => o.common.toLowerCase()))
    const seen = new Set()
    const extras = []
    for (const t of extraOptions) {
      const l = (t || '').trim().toLowerCase()
      if (!l || known.has(l) || seen.has(l)) continue
      seen.add(l)
      extras.push({ common: t })
    }
    return [...SPECIES_OPTIONS, ...extras]
  }, [extraOptions])

  const options = useMemo(() => {
    const q = query.trim().toLowerCase()
    const hidden = new Set([...(multiple ? selected : []), ...exclude])
    const matches = allOptions.filter((o) => {
      if (hidden.has(o.common)) return false
      if (!q) return true
      return (
        o.common.toLowerCase().includes(q) ||
        (o.scientificDisplay && o.scientificDisplay.toLowerCase().includes(q))
      )
    })
    // With allowCustom, offer the typed text as a free-form tag — unless it's
    // blank, already a known species/tag, or already chosen/excluded.
    if (allowCustom) {
      const trimmed = query.trim()
      const lower = trimmed.toLowerCase()
      const taken = new Set([
        ...selected.map((s) => s.toLowerCase()),
        ...exclude.map((e) => e.toLowerCase()),
        ...allOptions.map((o) => o.common.toLowerCase()),
      ])
      if (trimmed && !taken.has(lower)) {
        return [...matches, { common: trimmed, custom: true }]
      }
    }
    return matches
  }, [query, selected, exclude, multiple, allowCustom, allOptions])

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
      setActive((a) => Math.min(a + 1, options.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (open && options[active]) choose(options[active])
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
            <span className="sps-chip-sciname">{commonToSci[name] || name}</span>
            {commonToSci[name] && <span className="sps-chip-sci">{name}</span>}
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
          {options.length === 0 ? (
            <div className="sps-empty">No species match “{query}”.</div>
          ) : (
            options.map((o, i) => (
              <div
                key={o.custom ? `__custom__${o.common}` : o.common}
                className={`sps-option ${i === active ? 'is-active' : ''} ${o.custom ? 'sps-option-custom' : ''}`}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault()
                  choose(o)
                }}
              >
                {o.custom ? (
                  <span className="sps-option-common">+ Use “{o.common}” as a custom tag</span>
                ) : o.scientificDisplay ? (
                  <>
                    <span className="nm-sci">{o.scientificDisplay}</span>
                    <span className="nm-common">{o.common}</span>
                  </>
                ) : (
                  <span className="nm-common">{o.common}</span>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default SpeciesSelect
