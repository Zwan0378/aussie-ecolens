import MediaCard from './MediaCard'

function MediaGrid({ media, onDelete, onUpdate }) {
  if (!media || media.length === 0) {
    return (
      <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--ink-muted)' }}>
        No results found.
      </div>
    )
  }

  return (
    <div className="grid">
      {media.map((item) => (
        <MediaCard key={item.id} media={item} onDelete={onDelete} onUpdate={onUpdate} />
      ))}
    </div>
  )
}

export default MediaGrid