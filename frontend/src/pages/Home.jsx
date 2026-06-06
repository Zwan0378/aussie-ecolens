import { useState, useEffect, useRef } from 'react'
import Nav from '../components/Nav'
import UploadBand from '../components/UploadBand'
import MediaGrid from '../components/MediaGrid'
import { api } from '../api/client'
import { downscaleImage } from '../utils/image'
import '../styles/home.css'

function Home() {
  const [searchQuery, setSearchQuery] = useState('')
  const [activeQuery, setActiveQuery] = useState('')
  const [media, setMedia] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [imageSearch, setImageSearch] = useState(false)
  const imageModeRef = useRef(false)

  useEffect(() => {
    loadRecent()
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      if (imageModeRef.current) return
      runSearch(searchQuery)
    }, 350)

    return () => clearTimeout(timer)
  }, [searchQuery])

  const loadRecent = () => {
    setLoading(true)
    setError('')
    api
      .listRecent()
      .then((data) => setMedia(data))
      .catch((err) => {
        console.error(err)
        setError('Failed to load media.')
      })
      .finally(() => setLoading(false))
  }

  const handleDelete = (deletedId) => {
    setMedia((prev) => prev.filter((item) => item.id !== deletedId))
  }

  const handleUpdate = (updatedMedia) => {
    setMedia((prev) =>
      prev.map((item) => (item.id === updatedMedia.id ? updatedMedia : item))
    )
  }

  const handleSearchChange = (val) => {
    imageModeRef.current = false
    setImageSearch(false)
    setSearchQuery(val)
  }

  // Reset back to the landing view (Recent observations). Used by the EcoLens
  // logo and the search-box clear (×) button so there's always a one-click way
  // out of any search — including image search, where the box is already empty
  // and clearing text alone wouldn't trigger a reload.
  const goHome = () => {
    imageModeRef.current = false
    setImageSearch(false)
    setActiveQuery('')
    setError('')
    if (searchQuery) {
      setSearchQuery('') // debounce effect re-runs and reloads Recent
    } else {
      loadRecent() // image-search mode: box is already empty, reload now
    }
  }

  const handleImageSearch = async (file) => {
    imageModeRef.current = true
    setImageSearch(true)
    setSearchQuery('')
    setActiveQuery('')
    setLoading(true)
    setError('')
    try {
      // Shrink large photos so the GCP->AWS Lambda hop stays under the 6 MB
      // synchronous-invoke limit (the query file is never stored — rubric 2.2.3).
      const resized = await downscaleImage(file)
      const formData = new FormData()
      formData.append('image', resized)
      const result = await api.searchByImage(formData)
      setMedia(result || [])
    } catch (err) {
      console.error(err)
      setError('Image search failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const runSearch = async (rawQuery) => {
    const q = rawQuery.trim()

    if (!q) {
      setActiveQuery('')
      setError('')
      loadRecent()
      return
    }

    setLoading(true)
    setError('')
    setActiveQuery(q)

    try {
      let result
      if (q.startsWith('{')) {
        let tags
        try {
          tags = JSON.parse(q)
        } catch {
          setError('Invalid JSON format. Example: {"koala": 2}')
          setLoading(false)
          return
        }
        result = await api.searchByTags(tags)
      } else {
        result = await api.searchBySpecies(q)
      }
      setMedia(result || [])
    } catch (err) {
      console.error(err)
      setError('Search failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const getSectionTitle = () => {
    if (imageSearch) return 'Similar observations'
    if (!activeQuery) return 'Recent observations'
    if (activeQuery.startsWith('{')) return 'Tag search results'
    return `Results for "${activeQuery}"`
  }

  return (
    <div className="home-page">
      <Nav
        searchValue={searchQuery}
        onSearchChange={handleSearchChange}
        onImageSearch={handleImageSearch}
        onHome={goHome}
        imageActive={imageSearch}
      />

      <main className="container page-top">
        <UploadBand />

        <header className="section-header">
          <h2 className="section-title">{getSectionTitle()}</h2>
        </header>

        {error ? (
          <div style={{ padding: '60px 0', textAlign: 'center', color: '#A32D2D' }}>
            {error}
          </div>
        ) : loading ? (
          <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--ink-muted)' }}>
            Loading...
          </div>
        ) : (
          <MediaGrid media={media} onDelete={handleDelete} onUpdate={handleUpdate} />
        )}

        <footer className="footer">
          <div className="footer-brand">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6.5 6.5h.01" />
              <path d="M17.5 6.5h.01" />
              <path d="M12 16c-3 0-5-2-5-4.5 0-1.5 1-2.5 2-2.5s1.5.5 3 .5 2-.5 3-.5 2 1 2 2.5c0 2.5-2 4.5-5 4.5" />
            </svg>
            Aussie EcoLens · FIT5225 2026 S1
          </div>
          <div>Multi-cloud · AWS + GCP · Serverless</div>
        </footer>
      </main>
    </div>
  )
}

export default Home