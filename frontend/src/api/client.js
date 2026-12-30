// All requests to the backend go through here. Paths are relative, so the
// sign-in cookie rides along: Vite's proxy (vite.config.js) in development,
// and Express serving this app in production. Set VITE_API_URL to call an API
// on another origin.

const BASE_URL = import.meta.env.VITE_API_URL ?? ''

export class ApiError extends Error {
  constructor(message, status, code, options) {
    super(message, options)
    this.status = status
    this.code = code
  }
}

// withStatus: gives back { data, status } instead of the data alone.
export async function request(method, path, { params = {}, body, signal, withStatus = false } = {}) {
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
  return withStatus ? { data: json.data, status: response.status } : json.data
}

export const get = (path, params, signal) => request('GET', path, { params, signal })
