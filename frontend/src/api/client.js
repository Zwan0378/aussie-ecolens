import { USE_MOCK, API_BASE, cognitoConfig } from '../config'
import { mockApi } from './mockApi'

function getIdToken() {
  const key = `oidc.user:${cognitoConfig.authority}:${cognitoConfig.client_id}`
  const raw = sessionStorage.getItem(key)
  if (!raw) return null
  try {
    return JSON.parse(raw).id_token
  } catch {
    return null
  }
}

function getUserEmail() {
  const token = getIdToken()
  if (!token) return null
  try {
    const payload = JSON.parse(atob(token.split('.')[1]))
    return payload.email || null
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

  getUploadUrl: ({ filename, contentType }) =>
    apiCall(API_BASE.AWS + '/', {
      method: 'POST',
      body: JSON.stringify({ filename, contentType }),
    }),

  getSubscriptions: () =>
    apiCall(API_BASE.AWS_SUBS + '/', {
      method: 'POST',
      body: JSON.stringify({ action: 'get', email: getUserEmail() }),
    }),

  updateSubscriptions: (tags) =>
    apiCall(API_BASE.AWS_SUBS + '/', {
      method: 'POST',
      body: JSON.stringify({ action: 'update', email: getUserEmail(), tags }),
    }),

  listRecent: () => apiCall('/gcp/media/recent'),
}

export const api = USE_MOCK ? mockApi : realApi