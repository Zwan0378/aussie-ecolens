import { useState, useEffect, useRef, useMemo } from 'react'
import Nav from '../components/Nav'
import UploadBand from '../components/UploadBand'
import MediaGrid from '../components/MediaGrid'
import BrowseBar from '../components/BrowseBar'
import { api } from '../api/client'
import { isOwner } from '../lib/ownership'
import { downscaleImage } from '../utils/image'
import '../styles/home.css'

// Backoff schedule for the post-upload poll (ms to WAIT before each attempt,
// cumulative ~60s). Sized to the measured pipeline latency: nothing lands before
// ~8-9s even warm, so the first poll waits 10s rather than firing into a
// guaranteed-empty archive; cold starts (~25-30s) are caught by attempts 3-4;
// the long tail / S3 retries by the 60s cap. Hit-and-stop means a warm upload
// usually resolves on the very first poll, so the later delays rarely run.
const POLL_DELAYS = [10000, 6000, 8000, 9000, 12000, 15000]

function Home() {
  const [searchQuery, setSearchQuery] = useState('')
  const [activeQuery, setActiveQuery] = useState('')
  const [media, setMedia] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [imageSearch, setImageSearch] = useState(false)
  // Client-side browse filters for the Recent view (no extra API calls).
  const [typeFilter, setTypeFilter] = useState('all') // 'all' | 'image' | 'video'
  const [speciesFilter, setSpeciesFilter] = useState(null)
  const [ownerFilter, setOwnerFilter] = useState('all') // 'all' | 'mine'
  const imageModeRef = useRef(false)
  // True while a post-upload poll is waiting for the pipeline to finish — drives
  // the "processing…" hint so the 10s+ wait never looks like a dead UI.
  const [processing, setProcessing] = useState(false)
  const pollRef = useRef(null) // active poll's cancel token ({ cancelled })
  const isRecentViewRef = useRef(true) // latest isRecentView, read inside the poll

  useEffect(() => {
    loadRecent()
  }, [])

  // Stop any in-flight poll if the page unmounts (avoids setState-after-unmount).
  useEffect(() => () => {
    if (pollRef.current) pollRef.current.cancelled = true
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
    setTypeFilter('all') // any return to Recent starts unfiltered
    setSpeciesFilter(null)
    setOwnerFilter('all')
    api
      .listRecent()
      .then((data) => setMedia(data))
      .catch((err) => {
        console.error(err)
        setError('Failed to load media.')
      })
      .finally(() => setLoading(false))
  }

  // After an upload, poll the archive until the new media has been processed and
  // inserted, then surface it on its own — no manual refresh (the pipeline is
  // async: thumbnail + ML tagging + DB insert take seconds). `expected` is how
  // many genuinely-new files went up (UploadBand excludes duplicates).
  //
  // Only runs on the archive view: if the user is mid-search when their upload
  // lands we leave their results untouched — the new item is in the archive when
  // they return to it (loadRecent reloads fresh). The archive list has no time
  // order, so we detect new items by id-diff against a pre-upload snapshot and
  // prepend them so they're visible at the top, not buried mid-list.
  const pollForNewMedia = (expected) => {
    if (!isRecentViewRef.current) return // don't disrupt an active search

    if (pollRef.current) pollRef.current.cancelled = true // supersede a prior poll
    const token = { cancelled: false }
    pollRef.current = token

    const knownIds = new Set(media.map((m) => m.id))
    setProcessing(true)
    let attempt = 0

    const stop = () => {
      if (pollRef.current === token) pollRef.current = null
      setProcessing(false)
    }

    const tick = async () => {
      if (token.cancelled) return
      try {
        const data = await api.listRecent()
        if (token.cancelled) return
        const fresh = data.filter((m) => !knownIds.has(m.id))
        if (fresh.length > 0 && isRecentViewRef.current) {
          // New items first, the rest after — full list, deduped by id.
          const rest = data.filter((m) => !fresh.some((f) => f.id === m.id))
          setMedia([...fresh, ...rest])
        }
        if (fresh.length >= expected) return stop() // hit-and-stop
      } catch {
        // transient — keep polling on the schedule
      }
      if (attempt >= POLL_DELAYS.length) return stop() // give up past the cap
      setTimeout(tick, POLL_DELAYS[attempt++])
    }

    setTimeout(tick, POLL_DELAYS[attempt++])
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

  // Reset back to the landing view (the archive). Used by the EcoLens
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
    // Landing view: the full browsable collection. Not "Recent" — there's no
    // timestamp to sort by, and the browse bar makes this an archive view, not
    // a latest-first feed. "archive" matches the upload band + empty-state copy.
    if (!activeQuery) return 'The archive'
    if (activeQuery.startsWith('{')) return 'Tag search results'
    return `Results for "${activeQuery}"`
  }

  // The browse bar + filters only apply on the landing (Recent) view; searches
  // show their own result set untouched.
  const isRecentView = !activeQuery && !imageSearch
  isRecentViewRef.current = isRecentView // keep the poll's view-check current

  // How many of the loaded items are mine (drives the "Yours" toggle; always
  // over the full set so the count is stable whether or not the filter is on).
  const myCount = useMemo(() => media.filter((m) => isOwner(m)).length, [media])

  // Ownership scope is applied first, so the type counts + species chips below
  // reflect just your items when "Yours" is active.
  const ownerScoped = useMemo(
    () => (ownerFilter === 'mine' ? media.filter((m) => isOwner(m)) : media),
    [media, ownerFilter]
  )

  const typeCounts = useMemo(
    () => ({
      all: ownerScoped.length,
      image: ownerScoped.filter((m) => m.type !== 'video').length,
      video: ownerScoped.filter((m) => m.type === 'video').length,
    }),
    [ownerScoped]
  )

  const typeFiltered = useMemo(() => {
    if (typeFilter === 'video') return ownerScoped.filter((m) => m.type === 'video')
    if (typeFilter === 'image') return ownerScoped.filter((m) => m.type !== 'video')
    return ownerScoped
  }, [ownerScoped, typeFilter])

  // Species chips: how many observations in the current type view contain each
  // species, most common first.
  const speciesChips = useMemo(() => {
    const tally = {}
    typeFiltered.forEach((m) =>
      Object.keys(m.tags || {}).forEach((name) => {
        tally[name] = (tally[name] || 0) + 1
      })
    )
    return Object.entries(tally)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  }, [typeFiltered])

  const speciesCount = useMemo(() => {
    const set = new Set()
    ownerScoped.forEach((m) => Object.keys(m.tags || {}).forEach((n) => set.add(n)))
    return set.size
  }, [ownerScoped])

  const displayedMedia = useMemo(() => {
    if (!isRecentView) return media
    if (!speciesFilter) return typeFiltered
    return typeFiltered.filter((m) => m.tags && speciesFilter in m.tags)
  }, [isRecentView, media, typeFiltered, speciesFilter])

  const filterActive = typeFilter !== 'all' || !!speciesFilter || ownerFilter !== 'all'

  const handleTypeChange = (t) => {
    setTypeFilter(t)
    setSpeciesFilter(null) // species available differ per type — reset for clarity
  }
  const handleSpeciesChange = (name) =>
    setSpeciesFilter((cur) => (cur === name ? null : name))
  const handleOwnerChange = (v) => {
    setOwnerFilter(v)
    setSpeciesFilter(null) // species available differ between all/yours — reset
  }
  const clearFilters = () => {
    setTypeFilter('all')
    setSpeciesFilter(null)
    setOwnerFilter('all')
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
        <UploadBand onUploaded={pollForNewMedia} />

        <header className="section-header">
          <h2 className="section-title">{getSectionTitle()}</h2>
          {processing && isRecentView ? (
            <span className="section-meta section-meta-processing">
              Processing new upload — auto-refreshing…
            </span>
          ) : (
            !loading && isRecentView && media.length > 0 && (
              <span className="section-meta">
                {filterActive
                  ? `${displayedMedia.length} of ${media.length} observations`
                  : `${media.length} observations · ${speciesCount} species`}
              </span>
            )
          )}
        </header>

        {error ? (
          <div className="state-block">
            <div className="state-text" style={{ color: '#A32D2D' }}>{error}</div>
          </div>
        ) : loading ? (
          <div className="state-block">
            <div className="state-text">Loading…</div>
          </div>
        ) : (
          <>
            {isRecentView && media.length > 0 && (
              <BrowseBar
                typeFilter={typeFilter}
                onTypeChange={handleTypeChange}
                typeCounts={typeCounts}
                speciesChips={speciesChips}
                speciesFilter={speciesFilter}
                onSpeciesChange={handleSpeciesChange}
                ownerFilter={ownerFilter}
                onOwnerChange={handleOwnerChange}
                myCount={myCount}
              />
            )}

            {isRecentView && media.length === 0 ? (
              <div className="state-block">
                <span className="state-icon">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <polyline points="21 15 16 10 5 21" />
                  </svg>
                </span>
                <div className="state-title">Your archive is empty</div>
                <div className="state-text">
                  Upload images or video above — they’re auto-tagged with the species detected, then appear here.
                </div>
              </div>
            ) : displayedMedia.length === 0 ? (
              isRecentView ? (
                <div className="state-block">
                  <span className="state-icon">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="11" cy="11" r="8" />
                      <path d="m21 21-4.3-4.3" />
                    </svg>
                  </span>
                  <div className="state-title">No matches</div>
                  <div className="state-text">No observations match the current filter.</div>
                  <button className="btn-pill btn-pill-secondary state-action" onClick={clearFilters}>
                    Clear filters
                  </button>
                </div>
              ) : (
                <div className="state-block">
                  <span className="state-icon">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="11" cy="11" r="8" />
                      <path d="m21 21-4.3-4.3" />
                    </svg>
                  </span>
                  <div className="state-title">No results found</div>
                  <div className="state-text">Nothing matched this query. Try another species or tag.</div>
                </div>
              )
            ) : (
              <MediaGrid media={displayedMedia} onDelete={handleDelete} onUpdate={handleUpdate} />
            )}
          </>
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