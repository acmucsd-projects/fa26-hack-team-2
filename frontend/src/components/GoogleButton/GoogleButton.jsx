import { useEffect, useRef, useState } from 'react'
import './GoogleButton.css'

// The "Continue with Google" button.
//
// With a client ID, it's Google's own button (Google Identity Services):
// Google draws it in a frame inside our page, as its branding rules ask. When
// the person picks an account, onCredential gets an ID token, a short-lived
// proof of who they are, which the backend checks (POST /api/auth/google).
//
// Until Google's button has loaded, or when there's no client ID (Google
// sign-in not set up), a look-alike stands in its place, disabled, so the
// page doesn't jump and the button is never missing.
//
// text: 'continue_with' ("Continue with Google"), 'signup_with' ("Sign up
// with Google") or 'signin_with' ("Sign in with Google").
// theme: 'outline' (white, for light pages) or 'filled_black' (for dark ones).
// shape: 'pill' or 'rectangular'.

const SCRIPT_URL = 'https://accounts.google.com/gsi/client'
const LABELS = { continue_with: 'Continue with Google', signup_with: 'Sign up with Google', signin_with: 'Sign in with Google' }

let scriptPromise
function loadGoogleScript() {
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT_URL
    script.async = true
    script.onload = () => resolve(window.google)
    script.onerror = () => {
      scriptPromise = null
      reject(new Error('Couldn’t reach Google. Check your connection and try again.'))
    }
    document.head.append(script)
  })
  return scriptPromise
}

// Google's script is set up once per client ID; the latest onCredential gets
// the token (only one button is on screen at a time).
let initializedFor = null
let handleCredential = () => {}

function GoogleButton({ clientId, text = 'continue_with', theme = 'outline', shape = 'pill', onCredential, onError }) {
  const holder = useRef(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    handleCredential = onCredential
  })

  useEffect(() => {
    if (!clientId) return undefined
    let cancelled = false
    loadGoogleScript()
      .then((google) => {
        if (cancelled || !holder.current) return
        if (initializedFor !== clientId) {
          google.accounts.id.initialize({
            client_id: clientId,
            callback: (response) => handleCredential(response.credential),
            ux_mode: 'popup',
          })
          initializedFor = clientId
        }
        holder.current.replaceChildren()
        google.accounts.id.renderButton(holder.current, {
          type: 'standard',
          theme,
          size: 'large',
          shape,
          text,
          logo_alignment: 'left',
          // Google's button is 200–400 px wide; fill the card, within that.
          width: Math.max(200, Math.min(400, Math.round(holder.current.parentElement.offsetWidth || 340))),
        })
        setReady(true)
      })
      .catch((error) => !cancelled && onError?.(error.message))
    return () => {
      cancelled = true
      setReady(false)
    }
    // onError is only for reporting; the button doesn't need redrawing for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, text, theme, shape])

  return (
    <div className={`google-button is-${shape} is-${theme}${ready ? ' is-ready' : ''}`}>
      <div className="google-button-frame" ref={holder} />
      {!ready && (
        <button type="button" className="google-button-standin" disabled>
          <GoogleLogo />
          <span>{LABELS[text] ?? LABELS.continue_with}</span>
        </button>
      )}
    </div>
  )
}

// Google's "G", as on its own button.
function GoogleLogo() {
  return (
    <svg className="google-button-logo" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

export default GoogleButton
