import { useAuth } from 'react-oidc-context'
import { cognitoDomain, cognitoConfig } from '../config'

function Home() {
  const auth = useAuth()

  const handleSignOut = () => {
    auth.removeUser()
    const logoutUrl =
      `${cognitoDomain}/logout` +
      `?client_id=${cognitoConfig.client_id}` +
      `&logout_uri=${encodeURIComponent(cognitoConfig.post_logout_redirect_uri)}`
    window.location.href = logoutUrl
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#F5F1EA',
        padding: 40,
        fontFamily: 'system-ui, sans-serif',
        color: '#1A1815',
      }}
    >
      <div style={{ maxWidth: 1000, margin: '0 auto' }}>
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 40,
          }}
        >
          <h1 style={{ margin: 0, fontSize: 24 }}>Aussie EcoLens</h1>
          <button
            onClick={handleSignOut}
            style={{
              padding: '10px 20px',
              background: '#FFFFFF',
              color: '#1A1815',
              border: '1px solid rgba(26, 24, 21, 0.18)',
              borderRadius: 999,
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Sign out
          </button>
        </header>

        <div
          style={{
            background: '#FFFFFF',
            padding: 32,
            borderRadius: 18,
            border: '1px solid rgba(26, 24, 21, 0.08)',
          }}
        >
          <h2 style={{ margin: '0 0 16px', fontSize: 20 }}>
            Welcome, {auth.user?.profile.email}
          </h2>
          <p style={{ margin: '0 0 12px', color: '#5C564E', fontSize: 14 }}>
            You are now signed in. Below is your authentication info (for debugging only — will be hidden in production).
          </p>
          <details style={{ marginTop: 16 }}>
            <summary style={{ cursor: 'pointer', color: '#5C564E', fontSize: 13 }}>
              Show ID token
            </summary>
            <pre
              style={{
                background: '#F5F1EA',
                padding: 12,
                borderRadius: 8,
                fontSize: 11,
                overflow: 'auto',
                marginTop: 8,
              }}
            >
              {auth.user?.id_token}
            </pre>
          </details>
        </div>
      </div>
    </div>
  )
}

export default Home