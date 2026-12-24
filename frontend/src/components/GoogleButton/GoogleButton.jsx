import { useEffect, useRef, useState } from 'react'
import { getAuthConfig } from '../../api/auth'
import './GoogleButton.css'

const SCRIPT_URL = 'https://accounts.google.com/gsi/client'

let scriptPromise
function loadGoogleScript() {
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT_URL
    script.onload = resolve
    script.onerror = () => {
      scriptPromise = undefined
      reject(new Error("Couldn't load Google sign-in"))
    }
    document.head.append(script)
  })
  return scriptPromise
}

// Google draws this button itself (in an iframe) and gives us an ID token,
// which the backend checks in POST /api/auth/google.
function GoogleButton({ onCredential }) {
  const container = useRef(null)
  const latestCallback = useRef(onCredential)
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    latestCallback.current = onCredential
  }, [onCredential])

  useEffect(() => {
    let cancelled = false

    async function setUp() {
      try {
        const [{ googleClientId }] = await Promise.all([getAuthConfig(), loadGoogleScript()])
        if (cancelled) return
        if (!googleClientId) {
          setUnavailable(true)
          return
        }
        const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: ({ credential }) => latestCallback.current(credential),
        })
        window.google.accounts.id.renderButton(container.current, {
          theme: isDark ? 'filled_black' : 'outline',
          size: 'large',
          text: 'signin_with',
          logo_alignment: 'center',
          width: Math.min(container.current.offsetWidth, 400),
        })
      } catch {
        if (!cancelled) setUnavailable(true)
      }
    }

    setUp()
    return () => {
      cancelled = true
    }
  }, [])

  if (unavailable) return <p className="google-button-note">Google sign-in isn’t available right now.</p>
  return <div ref={container} className="google-button" />
}

export default GoogleButton
