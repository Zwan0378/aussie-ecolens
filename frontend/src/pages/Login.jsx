import { useEffect } from 'react'
import { useAuth } from 'react-oidc-context'

// Unauthenticated users land here and are sent STRAIGHT to the Cognito Hosted UI
// (the combined sign-in / sign-up page) — no extra click. Self sign-up is enabled
// on the pool (email + given_name + family_name, with email verification), so new
// users create an account there and returning users sign in.
// spec §3: block unauthenticated access + redirect; the Hosted UI is the login /
// sign-up page (the spec explicitly allows using the Hosted UI).
function Login() {
  const auth = useAuth()

  useEffect(() => {
    if (!auth.isLoading && !auth.isAuthenticated && !auth.activeNavigator && !auth.error) {
      auth.signinRedirect()
    }
  }, [auth.isLoading, auth.isAuthenticated, auth.activeNavigator, auth.error])

  // If a previous attempt left orphaned OIDC state, clear it and retry cleanly.
  const retry = () => {
    for (const store of [window.localStorage, window.sessionStorage]) {
      for (let i = store.length - 1; i >= 0; i--) {
        const k = store.key(i)
        if (k && k.startsWith('oidc.')) store.removeItem(k)
      }
    }
    auth.signinRedirect()
  }

  return (
    <div style={shell}>
      <div style={card}>
        <h1 style={{ margin: '0 0 12px', color: '#1A1815', fontSize: 28 }}>
          Aussie EcoLens
        </h1>
        {auth.error ? (
          <>
            <p style={{ margin: '0 0 28px', color: '#5C564E', fontSize: 15 }}>
              Something interrupted sign-in — no need to clear anything yourself.
            </p>
            <button onClick={retry} style={button}>
              Continue to sign in / sign up
            </button>
          </>
        ) : (
          <p style={{ margin: 0, color: '#5C564E', fontSize: 15 }}>
            Taking you to sign in / sign up…
          </p>
        )}
      </div>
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
  maxWidth: 420,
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

export default Login
