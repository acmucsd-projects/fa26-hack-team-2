import { useNavigate } from 'react-router-dom'
import './Login.css'

// Any address the app doesn't have.
export default function E404() {
  const navigate = useNavigate()
  return (
    <div className="login login-404">
      <section className="login-card">
        <h1 className="login-card-title">Page not found</h1>
        <p className="login-card-subtitle">There’s nothing on the menu at this address.</p>
        <button type="button" className="goals-save login-submit" onClick={() => navigate('/')}>
          Go to today
        </button>
      </section>
    </div>
  )
}
