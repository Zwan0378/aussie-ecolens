function MediaCard({ media }) {
  const handleEdit = (e) => {
    e.stopPropagation()
    // TODO: edit tag modal
    console.log('Edit tags for:', media.id)
  }

  const handleDelete = (e) => {
    e.stopPropagation()
    // TODO: delete API
    console.log('Delete:', media.id)
  }

  const handleClick = () => {
    // TODO: open for detail
    console.log('Open:', media.id)
  }

  const tagEntries = Object.entries(media.tags).sort(([, a], [, b]) => b - a)

  return (
    <article className="card" onClick={handleClick}>
      <div className="card-media">
        <img src={media.thumbnail} alt={media.alt} loading="lazy" />
        <div className="card-tags">
          {tagEntries.map(([name, count]) => (
            <span key={name} className="card-tag">
              {name} · {count}
            </span>
          ))}
        </div>
      </div>
      <div className="card-body">
        <button className="card-action" onClick={handleEdit} aria-label="Edit tags">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
          </svg>
        </button>
        <button className="card-action card-action-danger" onClick={handleDelete} aria-label="Delete">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
            <path d="M10 11v6" />
            <path d="M14 11v6" />
          </svg>
        </button>
      </div>
    </article>
  )
}

export default MediaCard