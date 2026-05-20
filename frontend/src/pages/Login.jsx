import { useAuth } from 'react-oidc-context'

function Login() {
  const auth = useAuth()

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#F5F1EA',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <div
        style={{
          background: '#FFFFFF',
          padding: '48px 56px',
          borderRadius: 28,
          border: '1px solid rgba(26, 24, 21, 0.08)',
          maxWidth: 420,
          width: '90%',
          textAlign: 'center',
        }}
      >
        <h1 style={{ margin: '0 0 12px', color: '#1A1815', fontSize: 28 }}>
          Aussie EcoLens
        </h1>
        <p style={{ margin: '0 0 32px', color: '#5C564E', fontSize: 15 }}>
          Sign in to continue to the wildlife archive.
        </p>
        <button
          onClick={() => auth.signinRedirect()}
          style={{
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
          }}
        >
          Sign in with Cognito
        </button>
      </div>
    </div>
  )
}

export default Login