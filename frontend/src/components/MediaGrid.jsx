import { useState, useEffect } from 'react'
import MediaCard from './MediaCard'
import BulkActionBar from './BulkActionBar'

function MediaGrid({ media, onDelete, onUpdate }) {
  const [selectedIds, setSelectedIds] = useState(() => new Set())

  // Drop selections for items that left the list (after a search or a delete).
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev
      const present = new Set(media.map((m) => m.id))
      const next = new Set()
      prev.forEach((id) => present.has(id) && next.add(id))
      return next.size === prev.size ? prev : next
    })
  }, [media])

  if (!media || media.length === 0) {
    return (
      <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--ink-muted)' }}>
        No results found.
      </div>
    )
  }

  const toggle = (id) =>
    setSelectedIds((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })

  const clear = () => setSelectedIds(new Set())
  const selectedItems = media.filter((m) => selectedIds.has(m.id))

  return (
    <>
      <div className="grid">
        {media.map((item) => (
          <MediaCard
            key={item.id}
            media={item}
            onDelete={onDelete}
            onUpdate={onUpdate}
            selected={selectedIds.has(item.id)}
            onToggleSelect={toggle}
          />
        ))}
      </div>
      {selectedItems.length > 0 && (
        <BulkActionBar items={selectedItems} onClear={clear} onDelete={onDelete} onUpdate={onUpdate} />
      )}
    </>
  )
}

export default MediaGrid
