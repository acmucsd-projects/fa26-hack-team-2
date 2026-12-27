// All requests to the backend go through here. Paths are relative, so Vite's
// proxy (vite.config.js) forwards them to the backend, and the sign-in cookie
// (httpOnly, set by the backend) rides along automatically. For a deployed
// build, set VITE_API_URL to the backend's origin.

const BASE_URL = import.meta.env.VITE_API_URL ?? ''

export class ApiError extends Error {
  constructor(message, status, code, options) {
    super(message, options)
    this.status = status
    this.code = code
  }
}

export async function request(method, path, { params = {}, body, signal } = {}) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== '') query.set(key, value)
  }
  const url = BASE_URL + (query.size ? `${path}?${query}` : path)

  let response
  try {
    response = await fetch(url, {
      method,
      signal,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ApiError('Can’t connect. Check your internet and try again.', 0, 'offline', { cause: error })
  }

  const json = await response.json().catch(() => null)
  if (!response.ok || !json || json.error) {
    throw new ApiError(
      json?.error?.message ?? 'Something went wrong on our side. Try again in a moment.',
      response.status,
      json?.error?.code ?? 'unknown',
    )
  }
  return json.data
}

export const get = (path, params, signal) => request('GET', path, { params, signal })

// The old pages' calls, until they're replaced.
export const apiGet = (path, { signal } = {}) => request('GET', `/api${path}`, { signal })
export const apiPost = (path, body, { signal } = {}) => request('POST', `/api${path}`, { body, signal })
export const apiPatch = (path, body, { signal } = {}) => request('PATCH', `/api${path}`, { body, signal })
