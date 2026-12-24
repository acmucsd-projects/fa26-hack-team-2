import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Button from '../components/Button/Button'
import GoogleButton from '../components/GoogleButton/GoogleButton'
import smileSticker from '../assets/stickers/smile.svg'
import { login, googleSignIn } from '../api/auth'
import './Login.css'

export default function Login() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Both ways of signing in set the session cookie, then go to the Dashboard.
  async function signIn(request) {
    setError('')
    setSubmitting(true)
    try {
      await request()
      navigate('/', { replace: true })
    } catch (err) {
      setError(err.message)
      setSubmitting(false)
    }
  }

  function handleSubmit(e) {
    e.preventDefault()
    signIn(() => login(email, password))
  }

  return (
    <main className="login-page dark-mode-ok">
      <div className="login-card">
        <img className="login-sticker" src={smileSticker} alt="" />

        <header>
          <h1 className="login-title">Log in</h1>
          <p className="login-subtitle">Welcome back! Pick up where you left off.</p>
        </header>

        <form className="login-form" onSubmit={handleSubmit}>
          <div className="login-field">
            <label htmlFor="login-email">Email</label>
            <div className="login-input">
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="you@ucsd.edu"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="login-field">
            <label htmlFor="login-password">Password</label>
            <div className="login-input">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="login-show"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((shown) => !shown)}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {error && <p className="login-error" role="alert">{error}</p>}

          <Button type="submit" disabled={submitting}>
            {submitting ? 'Logging in…' : 'Log in'}
          </Button>
        </form>

        <div className="login-divider">or</div>

        <GoogleButton onCredential={(credential) => signIn(() => googleSignIn(credential))} />

        <p className="login-footer">
          New here? <Link to="/signup">Create an account</Link>
        </p>
      </div>
    </main>
  )
}
