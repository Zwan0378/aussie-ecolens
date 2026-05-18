import { useState, useRef } from 'react'

function UploadBand() {
  const [isUploading, setIsUploading] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef(null)

  const handleOpen = () => setIsUploading(true)
  const handleClose = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsUploading(false)
  }

  const handleDragOver = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(true)
  }

  const handleDragLeave = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
    const files = e.dataTransfer.files
    if (files.length) {
      // TODO
      console.log('Dropped files:', files)
    }
  }

  const handleFileChange = (e) => {
    if (e.target.files.length) {
      // TODO
      console.log('Selected files:', e.target.files)
    }
  }

  return (
    <section className={`upload-band ${isUploading ? 'is-uploading' : ''}`}>
      <div className="upload-state upload-state-default">
        <div className="upload-band-text">
          <h2>Contribute to the archive.</h2>
          <p>Drag in images or video. We deduplicate, generate thumbnails, and tag species automatically — usually within seconds.</p>
        </div>
        <button className="btn-light" onClick={handleOpen}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          Upload media
        </button>
      </div>

      <div className="upload-state upload-state-active">
        <button className="dropzone-close" onClick={handleClose} aria-label="Cancel">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
          Cancel
        </button>
        <label
          className={`dropzone ${isDragging ? 'is-dragging' : ''}`}
          onDragOver={handleDragOver}
          onDragEnter={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <input
            type="file"
            ref={fileInputRef}
            multiple
            accept="image/*,video/*"
            hidden
            onChange={handleFileChange}
          />
          <span className="dropzone-icon">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
          </span>
          <div className="dropzone-title">Drop files here</div>
          <div className="dropzone-hint">
            or <span className="dropzone-browse">browse</span> · JPG · PNG · MP4 · auto-tagged on upload
          </div>
        </label>
      </div>
    </section>
  )
}

export default UploadBand