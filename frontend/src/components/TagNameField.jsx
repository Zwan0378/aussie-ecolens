import { useState, useRef, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { SPECIES_OPTIONS } from '../data/species'
import '../styles/species-select.css'

// Editable species field for the Edit-tags rows. Unlike SpeciesSelect (chip +
// separate search box), the input ITSELF holds the value, so you can freely
// rename a tag inline — including to a species the model doesn't know. A custom
// two-line suggestion dropdown (scientific over common, like Subscriptions) is
// portaled to <body> so the scrollable edit-rows container can't clip it.
//
// Props: value (string), onChange (next string), exclude (common names to hide).
function TagNameField({ value, onChange, exclude = [] }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [menuStyle, setMenuStyle] = useState({})
  const rootRef = useRef(null)
  const inputRef = useRef(null)

  const q = (value || '').trim().toLowerCase()
  const suggestions = useMemo(() => {
    const ex = new Set(exclude.map((e) => e.toLowerCase()))
    return SPECIES_OPTIONS.filter((o) => {
      if (ex.has(o.common.toLowerCase())) return false
      if (!q) return true
      return (
        o.common.toLowerCase().includes(q) ||
        o.scientificDisplay.toLowerCase().includes(q)
      )
    })
  }, [q, exclude])

  // Pin the portaled menu under the input (the modal doesn't scroll, so a
  // position computed on open/keystroke stays aligned).
  const openMenu = () => {
    const el = inputRef.current
    if (el) {
      const r = el.getBoundingClientRect()
      setMenuStyle({ position: 'fixed', top: r.bottom + 4, left: r.left, width: r.width, right: 'auto' })
    }
    setActive(0)
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e) => {
      const inRoot = rootRef.current && rootRef.current.contains(e.target)
      const inMenu = e.target.closest && e.target.closest('.tnf-menu')
      if (!inRoot && !inMenu) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const pick = (opt) => {
    onChange(opt.common)
    setOpen(false)
    inputRef.current?.focus()
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) openMenu()
      setActive((a) => Math.min(a + 1, suggestions.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      if (open && suggestions[active]) {
        e.preventDefault()
        pick(suggestions[active])
      }
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div className="tnf" ref={rootRef}>
      <input
        ref={inputRef}
        className="edit-input edit-tag-name"
        value={value}
        placeholder="Species…"
        onChange={(e) => {
          onChange(e.target.value)
          openMenu()
        }}
        onFocus={openMenu}
        onKeyDown={onKeyDown}
        aria-label="Species name"
      />
      {open &&
        suggestions.length > 0 &&
        createPortal(
          <div className="sps-menu tnf-menu" style={menuStyle}>
            {suggestions.map((o, i) => (
              <div
                key={o.common}
                className={`sps-option ${i === active ? 'is-active' : ''}`}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault()
                  pick(o)
                }}
              >
                <span className="nm-sci">{o.scientificDisplay}</span>
                <span className="nm-common">{o.common}</span>
              </div>
            ))}
          </div>,
          document.body
        )}
    </div>
  )
}

export default TagNameField
