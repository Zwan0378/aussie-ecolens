import { useEffect } from 'react'
import { useAuth } from 'react-oidc-context'
import { useNavigate } from 'react-router-dom'

// Remove any leftover oidc.* entries (an orphaned signin "state" or a stale user)
// from both web storages. Orphaned state is exactly what triggers
// "No matching state found in storage" on a replayed/stale callback.
function clearStaleOidc() {
  for (const store of [window.localStorage, window.sessionStorage]) {
    for (let i = store.length - 1; i >= 0; i--) {
      const key = store.key(i)
      if (key && key.startsWith('oidc.')) store.removeItem(key)
    }
  }
}

function Callback() {
  const auth = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (auth.isAuthenticated) {
      navigate('/', { replace: true })
    }
  }, [auth.isAuthenticated, navigate])

  const handleRetry = () => {
    clearStaleOidc()
    auth.signinRedirect()
  }

  // Graceful recovery instead of a raw, dead-end error message.
  if (auth.error) {
    return (
      <div style={shell}>
        <div style={card}>
          <h1 style={{ margin: '0 0 12px', color: '#1A1815', fontSize: 24 }}>
            Sign-in didn&apos;t complete
          </h1>
          <p style={{ margin: '0 0 28px', color: '#5C564E', fontSize: 15 }}>
            Something interrupted the login. Let&apos;s try again — no need to clear anything yourself.
          </p>
          <button onClick={handleRetry} style={button}>
            Try signing in again
          </button>
        </div>
      </div>
    )
  }

  return (
    <div style={{ ...shell, color: '#5C564E', fontFamily: 'system-ui' }}>
      Signing you in...
    </div>
  )
}

const shell = {
  minHeight: '100vh',
  background: '#F5F1EA',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontFamily: 'system-ui, sans-serif',
}

const card = {
  background: '#FFFFFF',
  padding: '48px 56px',
  borderRadius: 28,
  border: '1px solid rgba(26, 24, 21, 0.08)',
  maxWidth: 440,
  width: '90%',
  textAlign: 'center',
}

const button = {
  height: 48,
  padding: '0 24px',
  background: '#1A1815',
  color: '#FFFFFF',
  border: 'none',
  borderRadius: 999,
  fontSize: 15,
  fontWeight: 500,
  cursor: 'pointer',
  width: '100%',
}

export default Callback
