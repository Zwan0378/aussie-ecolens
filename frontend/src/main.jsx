import { createRoot } from 'react-dom/client'
import { AuthProvider } from 'react-oidc-context'
import { BrowserRouter } from 'react-router-dom'
import { cognitoConfig } from './config'
import './index.css'
import App from './App.jsx'

// NOTE: React.StrictMode is intentionally NOT used. In dev it double-invokes effects,
// which makes react-oidc-context process the Cognito callback twice and throw
// "No matching state found in storage". Removing it has no production impact.
createRoot(document.getElementById('root')).render(
  <AuthProvider {...cognitoConfig}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </AuthProvider>,
)