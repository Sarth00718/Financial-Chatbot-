import axios from 'axios'
const baseURL = import.meta.env.VITE_API_URL?.replace(/\/$/, '') || '/api/v1'
export const GOOGLE_AUTH_URL =
  (import.meta.env.VITE_BACKEND_ORIGIN
    ? import.meta.env.VITE_BACKEND_ORIGIN + '/api/v1'
    : baseURL) + '/auth/google'
const api = axios.create({ baseURL, withCredentials: true, timeout: 20000 })
let refresh
api.interceptors.response.use(
  (r) => (r.config.url === '/analytics/export' ? r.data : r.data.data),
  async (error) => {
    const config = error.config
    if (
      error.response?.status !== 401 ||
      !config ||
      config.retried ||
      (config.url.startsWith('/auth/') &&
        !['/auth/me', '/auth/profile', '/auth/logout', '/auth/change-password'].includes(
          config.url,
        ))
    )
      throw error
    config.retried = true
    try {
      if (!refresh)
        refresh = api.post('/auth/refresh').finally(() => {
          refresh = null
        })
      await refresh
    } catch (err) {
      if ([401, 403].includes(err.response?.status))
        window.dispatchEvent(new Event('session-expired'))
      throw err
    }
    return api(config)
  },
)
export function errorText(err) {
  if (err?.response?.data?.errors?.[0]?.message) return err.response.data.errors[0].message
  if (axios.isCancel(err)) return 'Request cancelled.'
  if (err?.code === 'ECONNABORTED') return 'Request timed out. Try again.'
  if (err?.message === 'reindex') return 'Open the document library and rebuild the selected index.'
  if (err?.message === 'stream') return 'Response interrupted. Retry to reconnect.'
  return (
    {
      400: 'Check your entries and try again.',
      401: 'Check your sign-in details or sign in again.',
      403: 'You don’t have access to this resource.',
      404: 'This item is no longer available.',
      409: 'This item already exists or is in use.',
      413: 'The upload exceeds the file size limit.',
      429: 'Too many requests. Wait a few minutes and retry.',
      502: 'The AI service is unavailable. Try again shortly.',
      503: 'Service unavailable. Please try again later.',
    }[err?.response?.status] ||
    (err?.response
      ? 'The request failed. Try again shortly.'
      : 'Could not connect. Check your connection and try again.')
  )
}
export const auth = {
  profile: () => api.get('/auth/me'),
  login: (d) => api.post('/auth/login', d),
  register: (d) => api.post('/auth/register', d),
  logout: () => api.post('/auth/logout'),
  forgot: (d) => api.post('/auth/forgot-password', d),
  reset: (d) => api.post('/auth/reset-password', d),
  update: (d) => api.patch('/auth/profile', d),
  password: (d) => api.post('/auth/change-password', d),
  options: () => api.get('/auth/options'),
}
export const chats = {
  list: (signal) => api.get('/conversations', { signal }),
  get: (id, signal) => api.get('/conversations/' + id, { signal }),
  create: (data) => api.post('/conversations', data),
  update: (id, data) => api.patch('/conversations/' + id, data),
  remove: (id) => api.delete('/conversations/' + id),
  search: (q, signal) => api.get('/conversations/search', { params: { q, limit: 100 }, signal }),
  models: () => api.get('/conversations/models'),
  rate: (id, feedback) => api.patch('/messages/' + id + '/feedback', { feedback }),
  async stream(id, data, signal, onEvent) {
    let reindex = false
    let invalid = false
    let offset = 0,
      done
    const consume = (text) => {
      if (typeof text !== 'string') return
      let end
      while ((end = text.indexOf('\n', offset)) !== -1) {
        let event
        try {
          event = JSON.parse(text.slice(offset, end))
        } catch {
          invalid = true
          return
        }
        offset = end + 1
        if (event.code === 'REINDEX_REQUIRED') reindex = true
        if (event.error) invalid = true
        else if (event.result) done = event.result
        else onEvent(event)
      }
    }
    const response = await api.post('/conversations/' + id + '/stream', data, {
      signal,
      timeout: 180000,
      responseType: 'text',
      transformResponse: [(s) => ({ data: s })],
      onDownloadProgress: ({ event }) => {
        if (
          event.target.status === 200 &&
          event.target.getResponseHeader('content-type')?.includes('ndjson')
        )
          consume(event.target.responseText)
      },
    })
    consume(response)
    if (reindex) throw Error('reindex')
    if (invalid || !done) throw Error('stream')
    return done
  },
}
export const docs = {
  list: () => api.get('/documents'),
  checkDuplicates: (files, signal) =>
    api.post('/documents/check-duplicates', { files }, { signal }),
  upload: (conversationId, files, progress, signal) => {
    const data = new FormData()
    data.set('conversationId', conversationId)
    files.forEach((f) => data.append('documents', f))
    return api.post('/documents/upload', data, {
      timeout: 300000,
      signal,
      onUploadProgress: (e) => progress(e.total ? Math.round((100 * e.loaded) / e.total) : null),
    })
  },
  rename: (id, fileName) => api.patch('/documents/' + id, { fileName }),
  retry: (id, reindex = false) => api.post('/documents/' + id + '/retry', { reindex }),
  file: (id, signal) =>
    api.get('/documents/' + id + '/file', {
      signal,
      responseType: 'blob',
      timeout: 90000,
      transformResponse: [(data) => ({ data })],
    }),
  remove: (id) => api.delete('/documents/' + id),
}
export const analysis = {
  usage: () => api.get('/analytics/user'),
  run: (data, signal) => api.post('/enterprise/analyze', data, { signal, timeout: 120000 }),
  audit: (documentIds, provider, signal) =>
    api.post('/enterprise/audit-summary', { documentIds, provider }, { signal, timeout: 120000 }),
  export: () => api.get('/analytics/export', { params: { format: 'json' } }),
}
export const admin = {
  stats: () => api.get('/admin/statistics'),
  health: () => api.get('/admin/health'),
  users: (params, signal) => api.get('/admin/users', { params, signal }),
  role: (id, role) => api.patch('/admin/users/' + id + '/role', { role }),
  status: (id, isActive) => api.patch('/admin/users/' + id + '/status', { isActive }),
  remove: (id) => api.delete('/admin/users/' + id),
}
