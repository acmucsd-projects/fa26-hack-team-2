import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './components/SettingsModal/SettingsModal.css' // form fields and the main button, shared by every page
import Dashboard from './pages/Dashboard'
import E404 from './pages/E404'
import Login from './pages/Login'
import Onboarding from './pages/Onboarding'

// Routes:
//   /         the home screen (needs a signed-in account; otherwise sends you to /login)
//   /login    sign in or create an account
//   /welcome  the steps right after creating an account
//   *         page not found
// Settings, Add food and the calendar are popups on the home screen.
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/login" element={<Login />} />
        <Route path="/welcome" element={<Onboarding />} />
        <Route path="*" element={<E404 />} />
      </Routes>
    </BrowserRouter>
  )
}
