import { useCallback, useEffect, useId, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import * as accountApi from '../api/account'
import GoogleButton from '../components/GoogleButton/GoogleButton'
import { SmileySticker } from '../components/Stickers/Stickers'
import { ToastIcon } from '../components/Toast/Toast'
import { useIsDark } from '../lib/theme'
import './Login.css'

// Log in or create an account (route "/login"): one card in the middle of the
// page, with a smiley stuck on its corner.
//   - Log in: email and password (POST /api/auth/login), or "Sign in with
//     Google" (POST /api/auth/google, which also creates the account the
//     first time). "New here? Create an account" switches the card.
//   - Create an account: name, email and password (POST /api/auth/register),
//     or "Sign up with Google". "Already have an account? Log in" switches back.
// Logging in ends on the home screen; a new account goes through /welcome
// first (Onboarding.jsx). Already signed in? Straight to the home screen.
//
// Light or dark follows the app's theme (lib/theme.js), Google's button
// included (Google draws it, so it gets Google's own dark style).
//
// The Google button needs GOOGLE_CLIENT_ID on the backend (GET
// /api/auth/config). Until then it's drawn disabled, with a note.

const MIN_PASSWORD = 8

const COPY = {
  login: {
    title: 'Log in',
    subtitle: 'Welcome back to Triton Tray!',
    submit: 'Log in',
    google: 'signin_with',
    switchText: 'New here?',
    switchTo: 'signup',
    switchLabel: 'Create an account',
  },
  signup: {
    title: 'Create an account',
    subtitle: 'Plan your dining dollars, calories and macros across every UCSD dining hall.',
    submit: 'Create account',
    google: 'signup_with',
    switchText: 'Already have an account?',
    switchTo: 'login',
    switchLabel: 'Log in',
  },
}

function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const dark = useIsDark()
  const [session, setSession] = useState('checking') // checking | signed-out | signed-in
  const [mode, setMode] = useState('login') // login | signup
  const [config, setConfig] = useState({ status: 'loading', googleClientId: null, googleAllowedDomain: null })
  const [googleError, setGoogleError] = useState('')
  const [busy, setBusy] = useState(false)

  const loadConfig = useCallback(
    () =>
      accountApi
        .getAuthConfig()
        .then((data) => setConfig({ status: 'ok', ...data }))
        .catch((failure) => setConfig({ status: 'error', message: failure.message, googleClientId: null, googleAllowedDomain: null })),
    [],
  )

  // The cookie is httpOnly, so ask the backend whether we're signed in.
  useEffect(() => {
    accountApi
      .getMe()
      .then(() => setSession('signed-in'))
      .catch(() => setSession('signed-out'))
    loadConfig()
  }, [loadConfig])

  const copy = COPY[mode]
  const done = ({ created }) =>
    created ? navigate('/welcome', { replace: true, state: { step: 'plan' } }) : navigate('/', { replace: true })

  async function signInWithGoogle(credential) {
    setGoogleError('')
    setBusy(true)
    try {
      const { created } = await accountApi.googleSignIn(credential)
      done({ created })
    } catch (failure) {
      setGoogleError(failure.message)
      setBusy(false)
    }
  }

  function switchMode(next) {
    setMode(next)
    setGoogleError('')
  }

  if (session === 'signed-in') return <Navigate to="/" replace />

  return (
    <div className="login">
      <section className="login-card" aria-labelledby="login-title" aria-busy={busy}>
        <span className="login-sticker" aria-hidden="true">
          <SmileySticker />
        </span>

        {location.state?.signedOut && (
          <p className="login-note is-success" role="status">
            <ToastIcon kind="success" />
            Signed out. See you next meal.
          </p>
        )}

        <header className="login-head">
          <h1 id="login-title" className="login-card-title">
            {copy.title}
          </h1>
          <p className="login-card-subtitle">{copy.subtitle}</p>
        </header>

        <PasswordForm key={mode} mode={mode} copy={copy} busy={busy} setBusy={setBusy} onDone={done} />

        <p className="login-divider">
          <span>or</span>
        </p>

        <div className="login-providers">
          <GoogleButton
            clientId={config.googleClientId}
            text={copy.google}
            theme={dark ? 'filled_black' : 'outline'}
            shape="rectangular"
            onCredential={signInWithGoogle}
            onError={setGoogleError}
          />
          {config.googleAllowedDomain && <p className="login-hint">Use your @{config.googleAllowedDomain} Google account.</p>}
          {config.status === 'ok' && !config.googleClientId && (
            <p className="login-hint">Google sign-in isn’t available right now. Use your email and password.</p>
          )}
          {config.status === 'error' && (
            <p className="login-hint" role="alert">
              {config.message}{' '}
              <button type="button" className="retry" onClick={loadConfig}>
                Retry
              </button>
            </p>
          )}
          {googleError && (
            <p className="login-error" role="alert">
              {googleError}
            </p>
          )}
        </div>

        <p className="login-switch">
          {copy.switchText}{' '}
          <button type="button" onClick={() => switchMode(copy.switchTo)}>
            {copy.switchLabel}
          </button>
        </p>
      </section>
    </div>
  )
}

// Email and password (and a name, to create an account).
function PasswordForm({ mode, copy, busy, setBusy, onDone }) {
  const signingUp = mode === 'signup'
  const id = useId()
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState(null) // { key: the field, or null; text }
  const field = (key) => ({
    id: `${id}-${key}`,
    name: key,
    className: 'login-input',
    value: form[key],
    'aria-invalid': error?.key === key || undefined,
    'aria-describedby': error?.key === key ? `${id}-error` : undefined,
    onChange: (event) => {
      setForm({ ...form, [key]: event.target.value })
      setError(null)
    },
  })

  async function submit(event) {
    event.preventDefault()
    const fail = (key, text) => {
      setError({ key, text })
      event.target.elements[key].focus()
    }
    if (signingUp && !form.name.trim()) return fail('name', 'Enter your name')
    if (!form.email.trim()) return fail('email', 'Enter your email')
    if (signingUp && form.password.length < MIN_PASSWORD) return fail('password', `Use at least ${MIN_PASSWORD} characters for the password`)
    if (!form.password) return fail('password', 'Enter your password')
    setBusy(true)
    try {
      if (signingUp) await accountApi.register({ name: form.name.trim(), email: form.email.trim(), password: form.password })
      else await accountApi.login({ email: form.email.trim(), password: form.password })
      onDone({ created: signingUp })
    } catch (failure) {
      setError({ key: null, text: failure.status === 401 ? 'That email and password don’t match an account' : failure.message })
      setBusy(false)
    }
  }

  return (
    <form className="login-form" onSubmit={submit} noValidate aria-label={signingUp ? 'Create an account with email' : 'Log in with email'}>
      {signingUp && (
        <div className="login-field">
          <label htmlFor={`${id}-name`}>Name</label>
          <input {...field('name')} autoComplete="name" placeholder="Your name" maxLength={80} />
        </div>
      )}
      <div className="login-field">
        <label htmlFor={`${id}-email`}>Email</label>
        <input
          {...field('email')}
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@ucsd.edu"
        />
      </div>
      <div className="login-field">
        <label htmlFor={`${id}-password`}>Password</label>
        <div className="login-password">
          <input
            {...field('password')}
            type={showPassword ? 'text' : 'password'}
            autoComplete={signingUp ? 'new-password' : 'current-password'}
            placeholder={signingUp ? `At least ${MIN_PASSWORD} characters` : undefined}
          />
          <button
            type="button"
            className="login-show"
            aria-controls={`${id}-password`}
            aria-pressed={showPassword}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            onClick={() => setShowPassword(!showPassword)}
          >
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>
      {error && (
        <p className="login-error" id={`${id}-error`} role="alert">
          {error.text}
        </p>
      )}
      <button type="submit" className="login-submit" disabled={busy}>
        {busy ? 'One moment…' : copy.submit}
      </button>
    </form>
  )
}

export default Login
