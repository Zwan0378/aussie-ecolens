import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'

// The canonical species table lives at backend/shared/species_names.json — a
// single source of truth shared by the backend translation, the frontend
// dropdown, and the report appendix. It sits OUTSIDE frontend/, so we (a) alias
// it for clean imports and (b) widen the dev server's fs allow-list to the repo
// root so Vite will serve it in dev (it is bundled normally by `vite build`).
const repoRoot = fileURLToPath(new URL('..', import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('../backend/shared', import.meta.url)),
    },
  },
  server: {
    // Pin the dev port. Cognito only allows http://localhost:5173/callback as a
    // redirect URI, so a silent drift to 5174 (default Vite behaviour when 5173
    // is busy) breaks the OIDC login ("Sign-in didn't complete"). strictPort
    // makes Vite fail loudly instead of drifting — kill the stray server.
    port: 5173,
    strictPort: true,
    fs: {
      allow: [repoRoot],
    },
  },
})
