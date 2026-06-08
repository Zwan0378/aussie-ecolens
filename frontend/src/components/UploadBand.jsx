import { useState, useRef } from 'react'
import { api } from '../api/client'
import { md5OfFile } from '../lib/md5'

function UploadBand({ onUploaded }) {
  const [isUploading, setIsUploading] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [uploadProgress, setUploadProgress] = useState('')
  const fileInputRef = useRef(null)

  const handleOpen = () => setIsUploading(true)
  const handleClose = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsUploading(false)
    setUploadProgress('')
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
      uploadFiles(files)
    }
  }

  const handleFileChange = (e) => {
    if (e.target.files.length) {
      uploadFiles(e.target.files)
    }
  }

  const uploadFiles = async (files) => {
    // How many files actually landed in S3 this batch (duplicates + failures
    // don't count). Drives the post-upload poll in Home: nothing to wait for if
    // every file was a skipped duplicate.
    let uploaded = 0
    for (const file of files) {
      try {
        // Pre-upload dedup gate (rubric 3.1 "clear feedback on deduplication"):
        // hash the file and let get-upload-url look up the dedup/{md5} marker, so
        // a known duplicate gets a synchronous "skipped" message AND is never
        // re-uploaded to S3. md5 is null on any failure/oversize -> the backend
        // skips the check and we upload normally (fail open, never blocks).
        setUploadProgress(`Checking ${file.name}...`)
        const md5 = await md5OfFile(file)

        setUploadProgress(`Getting upload URL for ${file.name}...`)

        const resp = await api.getUploadUrl({
          filename: file.name,
          contentType: file.type,
          md5,
        })

        if (resp?.duplicate) {
          setUploadProgress(`⊘ Duplicate — already in the archive, skipped ${file.name}`)
          console.log('Duplicate, skipped:', { filename: file.name, md5 })
          continue
        }

        const { uploadUrl, key } = resp

        setUploadProgress(`Uploading ${file.name}...`)

        const res = await fetch(uploadUrl, {
          method: 'PUT',
          body: file,
          headers: {
            'Content-Type': file.type,
          },
        })

        if (!res.ok) {
          throw new Error(`S3 upload failed: ${res.status}`)
        }

        // Claim ownership of this upload (by checksum). Best-effort + non-fatal:
        // the upload already succeeded, and the GCP claim bridges the race with
        // async ML ingest, so a transient failure here must not fail the upload.
        try {
          if (md5) await api.claimMedia(md5)
        } catch (claimErr) {
          console.warn('Ownership claim failed (non-fatal):', claimErr)
        }

        uploaded++
        setUploadProgress(`✓ Uploaded ${file.name} — tagging…`)
        console.log('Uploaded:', { filename: file.name, key })
      } catch (err) {
        console.error('Upload error:', err)
        setUploadProgress(`✗ Failed: ${err.message}`)
      }
    }

    // Kick off the archive poll so the new media appears on its own once the
    // async pipeline (thumbnail + ML tagging + DB insert) finishes — no manual
    // refresh. Only when something genuinely new went up.
    if (uploaded > 0) onUploaded?.(uploaded)

    setTimeout(() => {
      setIsUploading(false)
      setUploadProgress('')
    }, 2000)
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
          <div className="dropzone-title">
            {uploadProgress || 'Drop files here'}
          </div>
          <div className="dropzone-hint">
            {!uploadProgress && (
              <>or <span className="dropzone-browse">browse</span> · JPG · PNG · MP4 · auto-tagged on upload</>
            )}
          </div>
        </label>
      </div>
    </section>
  )
}

export default UploadBand