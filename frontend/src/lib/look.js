// Design tools (shown with ?dev): which design draws the day's figures (see components/LookSwitch).

export const LOOKS = [
  { id: 'current', label: 'Current' },
  { id: 'tray', label: 'Lunch tray' },
  { id: 'lunchbox', label: 'Lunchbox' }, // v3C
  { id: 'receipt', label: 'Receipt' }, // v3E: v3 tray, receipt in place of the meal list
  { id: 'lunchbox-receipt', label: 'Lunchbox + receipt' }, // v3C's lunchbox with v3E's receipt
]

const KEY = 'ht2-look'

export function loadLook() {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('look')
    if (LOOKS.some((look) => look.id === fromUrl)) return fromUrl
    const saved = localStorage.getItem(KEY)
    if (LOOKS.some((look) => look.id === saved)) return saved
  } catch {
    // Storage can be blocked; fall back to the current design.
  }
  return 'current'
}

export function saveLook(look) {
  try {
    localStorage.setItem(KEY, look)
  } catch {
    // Not saved for next time; the switch still works for this visit.
  }
  const url = new URL(window.location.href)
  if (look === 'current') url.searchParams.delete('look')
  else url.searchParams.set('look', look)
  window.history.replaceState(null, '', url)
}

export const DEMO_ADD_ID = 'demo-add' // the "+ Add a meal" button is where its dots fly from
