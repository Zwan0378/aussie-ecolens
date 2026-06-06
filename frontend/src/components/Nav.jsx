import { useState, useRef } from 'react'
import { useAuth } from 'react-oidc-context'
import { cognitoDomain, cognitoConfig } from '../config'
import SubscriptionModal from './SubscriptionModal'
import QueryBuilder from './QueryBuilder'
import ThumbnailLookup from './ThumbnailLookup'

function Nav({ searchValue, onSearchChange, onImageSearch, onHome, imageActive }) {
  const auth = useAuth()
  const [showSubs, setShowSubs] = useState(false)
  const [showBuilder, setShowBuilder] = useState(false)
  const [showThumbLookup, setShowThumbLookup] = useState(false)
  const [anchorRect, setAnchorRect] = useState(null)
  const subsBtnRef = useRef(null)
  const fileInputRef = useRef(null)

  // The builder feeds the existing search pipeline: a tags query becomes the
  // JSON string runSearch() already understands; a single species becomes plain
  // text -> searchBySpecies. No extra Home wiring needed.
  const handleRunQuery = ({ tags, species }) => {
    if (tags) onSearchChange(JSON.stringify(tags))
    else if (species) onSearchChange(species)
    setShowBuilder(false)
  }

  const handleOpenSubs = () => {
    if (subsBtnRef.current) {
      setAnchorRect(subsBtnRef.current.getBoundingClientRect())
    }
    setShowSubs(true)
  }

  const handleImagePick = (e) => {
    const file = e.target.files?.[0]
    if (file && onImageSearch) {
      onImageSearch(file)
    }
    e.target.value = ''
  }

  const handleSignOut = () => {
    // IMPORTANT: do NOT call auth.removeUser() here. It flips auth state to
    // unauthenticated and re-renders, which makes the /login auto sign-in fire
    // and silently re-SSO (with the still-valid Cognito cookie) BEFORE we can
    // redirect to Cognito's logout — so logout appeared to do nothing.
    // Instead: purge the stored session synchronously (no re-render), then do a
    // full-page redirect to the Cognito logout endpoint. The page leaves before
    // any re-render, so there's no auto sign-in race; Cognito clears its session
    // cookie and returns to the app, where the next sign-in shows the login form.
    for (const store of [window.localStorage, window.sessionStorage]) {
      for (let i = store.length - 1; i >= 0; i--) {
        const k = store.key(i)
        if (k && k.startsWith('oidc.')) store.removeItem(k)
      }
    }
    window.location.href =
      `${cognitoDomain}/logout` +
      `?client_id=${cognitoConfig.client_id}` +
      `&logout_uri=${encodeURIComponent(window.location.origin)}`
  }

  const email = auth.user?.profile.email || ''
  const initials = email.slice(0, 2).toUpperCase()

  return (
    <nav className="nav">
      <div className="container nav-inner">
        <a
          href="#"
          className="logo"
          onClick={(e) => {
            e.preventDefault()
            onHome?.()
          }}
          title="Back to all observations"
        >
          <span className="logo-mark">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6.5 6.5h.01" />
              <path d="M17.5 6.5h.01" />
              <path d="M12 16c-3 0-5-2-5-4.5 0-1.5 1-2.5 2-2.5s1.5.5 3 .5 2-.5 3-.5 2 1 2 2.5c0 2.5-2 4.5-5 4.5" />
              <path d="M12 16v3" />
            </svg>
          </span>
          EcoLens
        </a>

        <div className="nav-search">
          <span className="nav-search-icon">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          </span>
          <input
            type="text"
            placeholder='Search species or {"koala": 2}'
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {(searchValue || imageActive) && (
            <button
              className="nav-search-clear"
              onClick={() => onHome?.()}
              aria-label="Clear search"
              title="Clear search and return to all observations"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          )}
          <button
            className="nav-img-search nav-img-search-2nd"
            onClick={() => setShowBuilder(true)}
            aria-label="Build a query"
            title="Build a query"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="4" y1="21" x2="4" y2="14" />
              <line x1="4" y1="10" x2="4" y2="3" />
              <line x1="12" y1="21" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12" y2="3" />
              <line x1="20" y1="21" x2="20" y2="16" />
              <line x1="20" y1="12" x2="20" y2="3" />
              <line x1="1" y1="14" x2="7" y2="14" />
              <line x1="9" y1="8" x2="15" y2="8" />
              <line x1="17" y1="16" x2="23" y2="16" />
            </svg>
          </button>
          <button
            className="nav-img-search"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Search by image"
            title="Search by image"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
          </button>
          <button
            className="nav-img-search nav-img-search-3rd"
            onClick={() => setShowThumbLookup(true)}
            aria-label="Find full image by thumbnail URL"
            title="Find full image by thumbnail URL"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
            </svg>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={handleImagePick}
          />
        </div>

        <div className="nav-actions">
          <button ref={subsBtnRef} className="btn-subscribe" onClick={handleOpenSubs} aria-label="Subscription" title="Subscription">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
              <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            </svg>
            <span className="btn-label">Subscription</span>
          </button>
          <div className="avatar" title={email}>{initials}</div>
          <button className="btn-logout" onClick={handleSignOut} aria-label="Log out" title="Log out">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span className="btn-label">Log out</span>
          </button>
        </div>
      </div>

      {showSubs && <SubscriptionModal anchorRect={anchorRect} onClose={() => setShowSubs(false)} />}
      {showBuilder && <QueryBuilder onRunQuery={handleRunQuery} onClose={() => setShowBuilder(false)} />}
      {showThumbLookup && <ThumbnailLookup onClose={() => setShowThumbLookup(false)} />}
    </nav>
  )
}

export default Nav