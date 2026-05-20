import { useState, useRef } from 'react'
import { useAuth } from 'react-oidc-context'
import { cognitoDomain, cognitoConfig } from '../config'
import SubscriptionModal from './SubscriptionModal'

function Nav({ searchValue, onSearchChange, onImageSearch }) {
  const auth = useAuth()
  const [showSubs, setShowSubs] = useState(false)
  const [anchorRect, setAnchorRect] = useState(null)
  const subsBtnRef = useRef(null)
  const fileInputRef = useRef(null)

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
    auth.removeUser()
    const logoutUrl =
      `${cognitoDomain}/logout` +
      `?client_id=${cognitoConfig.client_id}` +
      `&logout_uri=${encodeURIComponent(cognitoConfig.post_logout_redirect_uri)}`
    window.location.href = logoutUrl
  }

  const email = auth.user?.profile.email || ''
  const initials = email.slice(0, 2).toUpperCase()

  return (
    <nav className="nav">
      <div className="container nav-inner">
        <a href="#" className="logo">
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
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={handleImagePick}
          />
        </div>

        <div className="nav-actions">
          <button ref={subsBtnRef} className="btn-subscribe" onClick={handleOpenSubs}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
              <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            </svg>
            Subscription
          </button>
          <div className="avatar" title={email}>{initials}</div>
          <button className="btn-logout" onClick={handleSignOut} aria-label="Log out">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            Log out
          </button>
        </div>
      </div>

      {showSubs && <SubscriptionModal anchorRect={anchorRect} onClose={() => setShowSubs(false)} />}
    </nav>
  )
}

export default Nav