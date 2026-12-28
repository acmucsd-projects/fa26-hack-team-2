import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './index.css'
import App from './App.jsx'
import './styles/contrast.css' // last: it changes what the other stylesheets set
import { installGlass } from './lib/glass'
import { installTheme } from './lib/theme'

installTheme()
installGlass()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
