import { useSyncExternalStore } from 'react'

// How the app looks: light or dark, and how strong the contrast is. Settings >
// Display has both. Each can be set, or follow the computer ('system', the
// default); the choices are kept in this browser.
//
// The look in use is written on <html data-theme="light|dark"
// data-contrast="standard|high">, which is what the styles look at
// (styles/tokens.css, styles/contrast.css). index.html sets it before the first
// paint, with the same keys, so a page never flashes the wrong colors.

const DARK = '(prefers-color-scheme: dark)'
const MORE_CONTRAST = '(prefers-contrast: more)' // "Increase contrast" on a Mac or iPhone
const FORCED_COLORS = '(forced-colors: active)' // a Windows contrast theme

export const THEMES = [
  { id: 'system', label: 'Match device' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
]

export const CONTRASTS = [
  { id: 'system', label: 'Match device' },
  { id: 'standard', label: 'Standard' },
  { id: 'high', label: 'High' },
]

const KEYS = { theme: 'ht2-theme', contrast: 'ht2-contrast' }
const OPTIONS = { theme: THEMES, contrast: CONTRASTS }

function load(setting) {
  try {
    const saved = localStorage.getItem(KEYS[setting])
    if (OPTIONS[setting].some((option) => option.id === saved)) return saved
  } catch {
    // Storage can be blocked; follow the computer.
  }
  return 'system'
}

const choices = { theme: load('theme'), contrast: load('contrast') }
const listeners = new Set()

const matches = (query) => window.matchMedia(query).matches

function themeInUse() {
  if (choices.theme !== 'system') return choices.theme
  return matches(DARK) ? 'dark' : 'light'
}

// A Windows contrast theme replaces every color with a few of its own, whatever
// is chosen here, so the borders and patterns of high contrast always go with it.
function contrastInUse() {
  if (matches(FORCED_COLORS)) return 'high'
  if (choices.contrast !== 'system') return choices.contrast
  return matches(MORE_CONTRAST) ? 'high' : 'standard'
}

function apply() {
  const root = document.documentElement
  root.dataset.theme = themeInUse()
  root.style.colorScheme = themeInUse()
  root.dataset.contrast = contrastInUse()
  listeners.forEach((listener) => listener())
}

function choose(setting, next) {
  choices[setting] = next
  try {
    if (next === 'system') localStorage.removeItem(KEYS[setting])
    else localStorage.setItem(KEYS[setting], next)
  } catch {
    // Not kept for next time; it still works for this visit.
  }
  apply()
}

export const setTheme = (next) => choose('theme', next)
export const setContrast = (next) => choose('contrast', next)

// Called once, before the app is drawn.
export function installTheme() {
  apply()
  for (const query of [DARK, MORE_CONTRAST, FORCED_COLORS]) window.matchMedia(query).addEventListener('change', apply)
  // Changed in another tab.
  window.addEventListener('storage', (event) => {
    if (event.key !== null && !Object.values(KEYS).includes(event.key)) return
    choices.theme = load('theme')
    choices.contrast = load('contrast')
    apply()
  })
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useThemeChoice = () => useSyncExternalStore(subscribe, () => choices.theme)
export const useContrastChoice = () => useSyncExternalStore(subscribe, () => choices.contrast)
export const useIsDark = () => useSyncExternalStore(subscribe, themeInUse) === 'dark'
export const useIsHighContrast = () => useSyncExternalStore(subscribe, contrastInUse) === 'high'
