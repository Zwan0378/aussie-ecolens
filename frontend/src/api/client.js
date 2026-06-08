import { API_BASE, cognitoConfig } from '../config'

// Single source of truth for the signed-in user: react-oidc-context. App.jsx
// pushes auth.user here via setApiUser() whenever it changes, so the API client
// never has to know WHERE the token is stored. The sessionStorage read below is
// only a fallback for the brief window before the first sync (and keeps things
// working if an api call ever fires outside the React tree).
let _user = null
export function setApiUser(user) {
  _user = user || null
}

function readUserFromStorage() {
  const key = `oidc.user:${cognitoConfig.authority}:${cognitoConfig.client_id}`
  const raw = sessionStorage.getItem(key)
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function getIdToken() {
  return _user?.id_token ?? readUserFromStorage()?.id_token ?? null
}

export function getUserEmail() {
  if (_user?.profile?.email) return _user.profile.email
  const token = getIdToken()
  if (!token) return null
  try {
    const payload = JSON.parse(atob(token.split('.')[1]))
    return payload.email || null
  } catch {
    return null
  }
}

// Cognito user id (the JWT `sub`). Stable per user — the ownership key the
// backend stores (owner_sub) comes from this same claim on the verified token.
export function getUserSub() {
  if (_user?.profile?.sub) return _user.profile.sub
  const token = getIdToken()
  if (!token) return null
  try {
    const payload = JSON.parse(atob(token.split('.')[1]))
    return payload.sub || null
  } catch {
    return null
  }
}

async function apiCall(endpoint, options = {}) {
  const token = getIdToken()
  if (!token) {
    window.location.href = '/login'
    return
  }

  const base = endpoint.startsWith('/aws') ? API_BASE.AWS : API_BASE.GCP
  const url = endpoint.startsWith('http') ? endpoint : `${base}${endpoint}`

  const isFormData = options.body instanceof FormData
  const headers = {
    Authorization: `Bearer ${token}`,
    ...options.headers,
  }
  if (!isFormData) {
    headers['Content-Type'] = 'application/json'
  }

  const res = await fetch(url, { ...options, headers })

  if (res.status === 401) {
    sessionStorage.clear()
    window.location.href = '/login'
    return
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`API ${res.status}: ${text || res.statusText}`)
  }

  return res.json()
}

// Resolve a stored (private) S3 object URL into a short-lived viewable URL via
// the presign endpoint, so the media buckets can stay private. Cached per URL
// (presigned URLs are valid ~1h).
//
// Retries with short backoff: a whole grid of thumbnails fires its presign
// requests at once on first paint, and the presign Lambda can cold-start —
// a single transient failure used to leave that card blank for the whole
// session (no retry). On total failure we return null (NOT the stored private
// URL, which the browser can't open → broken-image icon), so the <img> shows
// its transparent placeholder instead.
const _viewCache = new Map()
const _delay = (ms) => new Promise((r) => setTimeout(r, ms))
export async function getViewUrl(stableUrl) {
  if (!stableUrl || !API_BASE.AWS_MEDIA) return stableUrl
  const hit = _viewCache.get(stableUrl)
  if (hit && hit.exp > Date.now()) return hit.url
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await apiCall(API_BASE.AWS_MEDIA, {
        method: 'POST',
        body: JSON.stringify({ url: stableUrl }),
      })
      const presigned = res?.url
      if (presigned) {
        _viewCache.set(stableUrl, { url: presigned, exp: Date.now() + 50 * 60 * 1000 })
        return presigned
      }
    } catch {
      // transient — fall through to backoff + retry
    }
    if (attempt < 2) await _delay(300 * (attempt + 1))
  }
  return null
}

const realApi = {
  searchByTags: (tags) =>
    apiCall('/gcp/query/tags', { method: 'POST', body: JSON.stringify(tags) }),

  searchBySpecies: (species) =>
    apiCall(`/gcp/query/species?name=${encodeURIComponent(species)}`),

  searchByThumbnail: (thumbnailUrl) =>
    apiCall('/gcp/query/thumbnail', {
      method: 'POST',
      body: JSON.stringify({ url: thumbnailUrl }),
    }),

  searchByImage: (formData) =>
    apiCall('/gcp/query/by-image', { method: 'POST', body: formData }),

  updateTags: ({ urls, tags, operation }) =>
    apiCall('/gcp/tags/update', {
      method: 'POST',
      body: JSON.stringify({ urls, tags, operation }),
    }),

  deleteFiles: (urls) =>
    apiCall('/gcp/files/delete', {
      method: 'POST',
      body: JSON.stringify({ urls }),
    }),

  // Record the signed-in user as the owner of the file they just uploaded
  // (by checksum). Called right after a successful S3 PUT — see UploadBand.
  claimMedia: (md5) =>
    apiCall('/gcp/media/claim', {
      method: 'POST',
      body: JSON.stringify({ md5 }),
    }),

  // Owner-only: grant (operation 1) / revoke (operation 0) another user's
  // permission to edit a file's tags, by email.
  shareMedia: ({ url, email, operation }) =>
    apiCall('/gcp/tags/share', {
      method: 'POST',
      body: JSON.stringify({ url, email, operation }),
    }),

  getUploadUrl: ({ filename, contentType, md5 }) =>
    apiCall(API_BASE.AWS, {
      method: 'POST',
      // md5 (optional) lets the backend short-circuit a known duplicate before
      // issuing a presigned URL — returns { duplicate: true } instead. Omitted
      // when the browser couldn't hash the file, so upload proceeds normally.
      body: JSON.stringify({ filename, contentType, md5 }),
    }),

  getSubscriptions: () =>
    apiCall(API_BASE.AWS_SUBS, {
      method: 'POST',
      body: JSON.stringify({ action: 'get', email: getUserEmail() }),
    }),

  updateSubscriptions: (tags) =>
    apiCall(API_BASE.AWS_SUBS, {
      method: 'POST',
      body: JSON.stringify({ action: 'update', email: getUserEmail(), tags }),
    }),

  // Global opt-out: remove the SNS email subscription entirely (re-subscribing
  // later requires confirming the email again). Distinct from clearing tags,
  // which only silences delivery while keeping the confirmed subscription.
  unsubscribe: () =>
    apiCall(API_BASE.AWS_SUBS, {
      method: 'POST',
      body: JSON.stringify({ action: 'unsubscribe', email: getUserEmail() }),
    }),

  listRecent: () => apiCall('/gcp/media/recent'),
}

export const api = realApi