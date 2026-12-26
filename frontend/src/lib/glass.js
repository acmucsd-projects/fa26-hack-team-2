// Page-wide helpers for the controls:
//   - lastTrigger(): the control that was just pressed (pointer or keyboard),
//     so a popup can grow out of it and shrink back into it.
//   - lastPress(): where the pointer last went down, { x, y }.
//   - the fade at the end of a list that goes on (watchScrollEdges).
//   - the soft press of every button (softPress).

import { prefersReducedMotion, timing } from './motion'

let trigger = null
let anchor = null // the pressed control's [data-morph-anchor] ancestor, e.g. its menu's button
let triggeredAt = 0
let press = null
let installed = false

export function installGlass() {
  if (installed || typeof document === 'undefined') return
  installed = true

  watchScrollEdges()
  softPress()

  const remember = (element) => {
    trigger = element
    anchor = element.closest('[data-morph-anchor]')
    triggeredAt = performance.now()
  }
  document.addEventListener(
    'pointerdown',
    (event) => {
      press = { x: event.clientX, y: event.clientY }
      const element = event.target instanceof Element ? event.target.closest('[data-morph-source], button, [role="button"], a') : null
      if (element) remember(element)
    },
    true,
  )
  document.addEventListener(
    'keydown',
    (event) => {
      if ((event.key === 'Enter' || event.key === ' ') && document.activeElement instanceof HTMLElement) remember(document.activeElement)
    },
    true,
  )
}

// The control pressed in the last second, if it's still on the page (or, if
// it was in a menu that has closed, the menu's button).
export function lastTrigger() {
  if (performance.now() - triggeredAt > 1000) return null
  if (trigger?.isConnected) return trigger
  return anchor?.isConnected ? anchor : null
}

export const lastPress = () => press

// ---- scroll edge effect (see [data-scroll-edge] in components/Glass/Glass.css) ----

const EDGE = 22 // px of fade at an edge with more to scroll

function updateEdge(element) {
  const set = (side, room) => element.style.setProperty(`--edge-${side}`, `${Math.min(EDGE, Math.max(0, room))}px`)
  if (element.dataset.scrollEdge === 'x') {
    set('left', element.scrollLeft)
    set('right', element.scrollWidth - element.clientWidth - element.scrollLeft)
    return
  }
  set('top', element.scrollTop)
  set('bottom', element.scrollHeight - element.clientHeight - element.scrollTop)
}

function watchScrollEdges() {
  const updateAll = () => document.querySelectorAll('[data-scroll-edge]').forEach(updateEdge)
  let frame = 0
  const soon = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(updateAll)
  }
  // Scrolling (scroll events don't bubble, so listen while capturing).
  document.addEventListener(
    'scroll',
    (event) => {
      if (event.target instanceof Element && event.target.matches('[data-scroll-edge]')) updateEdge(event.target)
    },
    { capture: true, passive: true },
  )
  // New areas, and content that grows or shrinks (search results arriving).
  new MutationObserver(soon).observe(document.body, { childList: true, subtree: true })
  window.addEventListener('resize', soon, { passive: true })
  soon()
}

// ---- soft press: every button gives a little under the finger ----
//
// Pressed: it shrinks a few pixels. Let go: it eases back to full size. The
// shrink is a fixed few pixels, so a wide row moves as little as a small button
// (at most 4%). It's a Web Animation on the `scale` property, so it sits on top
// of any transform or transition a component already has. Keyboard presses
// (Enter / Space) get the same. Reduce Motion turns it off.

const PRESSABLE = 'button:not(:disabled), [role="button"], a[href], .row'

function pressTarget(node) {
  const element = node instanceof Element ? node.closest(PRESSABLE) : null
  if (!element || element instanceof SVGElement || element.closest('svg')) return null
  if (prefersReducedMotion() || !element.animate) return null
  return element
}

const pressedScale = (element) => {
  const { width, height } = element.getBoundingClientRect()
  return 1 - Math.min(0.04, 8 / Math.max(width, height, 1))
}

function pressIn(element) {
  element.__press?.cancel()
  const to = pressedScale(element)
  element.__press = element.animate([{ scale: '1' }, { scale: `${to}` }], { ...timing('fast'), fill: 'forwards' })
  element.__pressedTo = to
}

function pressOut(element) {
  if (!element.__press) return
  const from = element.__pressedTo ?? 0.96
  element.__press.cancel()
  element.__press = null
  element.animate([{ scale: `${from}` }, { scale: '1' }], timing('base'))
}

function softPress() {
  let held = null
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0) return
      held = pressTarget(event.target)
      if (held) pressIn(held)
    },
    true,
  )
  const release = () => {
    if (held) pressOut(held)
    held = null
  }
  document.addEventListener('pointerup', release, true)
  document.addEventListener('pointercancel', release, true)
  document.addEventListener('dragstart', release, true)
  document.addEventListener(
    'keydown',
    (event) => {
      if ((event.key !== 'Enter' && event.key !== ' ') || event.repeat) return
      const element = pressTarget(document.activeElement)
      if (!element) return
      pressIn(element)
      setTimeout(() => pressOut(element), 90)
    },
    true,
  )
}
