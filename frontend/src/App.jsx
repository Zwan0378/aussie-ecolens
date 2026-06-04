import { useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from 'react-oidc-context'
import Login from './pages/Login'
import Callback from './pages/Callback'
import Home from './pages/Home'
import { setApiUser } from './api/client'

function ProtectedRoute({ children }) {
  const auth = useAuth()

  if (auth.isLoading) {
    return <div style={{ padding: 40 }}>Loading...</div>
  }

  if (!auth.isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  return children
}

function App() {
  const auth = useAuth()

  // Keep the API client's token in sync with the auth context (single source of
  // truth) so it never has to hand-read the token out of web storage.
  useEffect(() => {
    setApiUser(auth.user)
  }, [auth.user])

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/callback" element={<Callback />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Home />
          </ProtectedRoute>
        }
      />
    </Routes>
  )
}

export default App