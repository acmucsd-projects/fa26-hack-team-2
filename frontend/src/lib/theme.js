import { useSyncExternalStore } from 'react'

// How the app looks: light or dark. Settings > Display sets it, or it follows
// the computer ('system', the default); the choice is kept in this browser.
//
// The theme in use is written on <html data-theme="light|dark">, which is what
// styles/tokens.css looks at. index.html sets it before the first paint, with
// the same key, so a page never flashes the wrong colors.

const DARK = '(prefers-color-scheme: dark)'
const KEY = 'ht2-theme'

export const THEMES = [
  { id: 'system', label: 'Match device' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
]

function load() {
  try {
    const saved = localStorage.getItem(KEY)
    if (THEMES.some((theme) => theme.id === saved)) return saved
  } catch {
    // Storage can be blocked; follow the computer.
  }
  return 'system'
}

let choice = load()
const listeners = new Set()

function themeInUse() {
  if (choice !== 'system') return choice
  return window.matchMedia(DARK).matches ? 'dark' : 'light'
}

function apply() {
  const root = document.documentElement
  root.dataset.theme = themeInUse()
  root.style.colorScheme = themeInUse()
  listeners.forEach((listener) => listener())
}

export function setTheme(next) {
  choice = next
  try {
    if (next === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, next)
  } catch {
    // Not kept for next time; it still works for this visit.
  }
  apply()
}

// Called once, before the app is drawn.
export function installTheme() {
  apply()
  window.matchMedia(DARK).addEventListener('change', apply)
  // Changed in another tab.
  window.addEventListener('storage', (event) => {
    if (event.key !== null && event.key !== KEY) return
    choice = load()
    apply()
  })
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useThemeChoice = () => useSyncExternalStore(subscribe, () => choice)
export const useIsDark = () => useSyncExternalStore(subscribe, themeInUse) === 'dark'
