import { useEffect } from 'react'
import { useAuth } from 'react-oidc-context'
import { useNavigate } from 'react-router-dom'

function Callback() {
  const auth = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (auth.isAuthenticated) {
      navigate('/', { replace: true })
    }
  }, [auth.isAuthenticated, navigate])

  if (auth.error) {
    return (
      <div style={{ padding: 40, fontFamily: 'system-ui' }}>
        <h2>Login error</h2>
        <p>{auth.error.message}</p>
      </div>
    )
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#F5F1EA',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'system-ui',
        color: '#5C564E',
      }}
    >
      Signing you in...
    </div>
  )
}

export default Callback