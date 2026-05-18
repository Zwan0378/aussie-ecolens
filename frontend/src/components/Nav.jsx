import { useAuth } from 'react-oidc-context'
import { cognitoDomain, cognitoConfig } from '../config'

function Nav({ searchValue, onSearchChange, onSearchSubmit }) {
  const auth = useAuth()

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

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      onSearchSubmit()
    }
  }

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
            onKeyDown={handleKeyDown}
          />
        </div>

        <div className="nav-actions">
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
    </nav>
  )
}

export default Nav