import { useEffect, useRef } from 'react'
import { prefersReducedMotion } from '../../lib/motion'

// Swiping sideways over `area`: a finger, a two-finger trackpad swipe, or
// dragging with the mouse. Left goes on (onNext), right goes back (onPrev),
// one step per swipe.
//
// While it's held, the content follows a little (--drag, px, on the area).
// Let go past THRESHOLD and it steps; either way the content eases back. A swipe never also counts as
// a click on what's under it. Up and down still scrolls the page.

const THRESHOLD = 48 // px
const FOLLOW = 0.2 // how much of the movement the content follows
const MAX_FOLLOW = 16 // px
const WHEEL_QUIET = 140 // ms without wheel events before the next swipe counts

export default function useSwipe(area, { onPrev, onNext }) {
  const handlers = useRef({ onPrev, onNext })
  useEffect(() => {
    handlers.current = { onPrev, onNext }
  })

  useEffect(() => {
    const element = area.current
    let start = null // { x, y, id } while pressed
    let dragging = false
    let swiped = false // the click that follows a drag is ignored

    const follow = (distance) => {
      const offset = prefersReducedMotion() ? 0 : Math.max(-MAX_FOLLOW, Math.min(MAX_FOLLOW, distance * FOLLOW))
      element.style.setProperty('--drag', `${offset}px`)
    }
    const step = (distance) => {
      follow(0)
      if (distance < 0) handlers.current.onNext()
      else handlers.current.onPrev()
    }

    const onDown = (event) => {
      swiped = false
      if (event.button !== 0 || !event.isPrimary) return
      start = { x: event.clientX, y: event.clientY, id: event.pointerId }
    }
    const onMove = (event) => {
      if (!start || event.pointerId !== start.id) return
      const dx = event.clientX - start.x
      if (!dragging) {
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(event.clientY - start.y)) return
        dragging = true
        swiped = true
        element.classList.add('is-dragging')
        try {
          element.setPointerCapture(event.pointerId)
        } catch {
          // No active pointer to capture (a synthetic event); swiping still works.
        }
      }
      follow(dx)
    }
    const finish = (event, cancelled) => {
      if (!start || event.pointerId !== start.id) return
      const dx = event.clientX - start.x
      const was = dragging
      start = null
      dragging = false
      element.classList.remove('is-dragging')
      if (!was) return
      if (!cancelled && Math.abs(dx) >= THRESHOLD) step(dx)
      else follow(0)
    }
    const onUp = (event) => finish(event, false)
    const onCancel = (event) => finish(event, true)
    const onClick = (event) => {
      if (!swiped) return
      swiped = false
      event.preventDefault()
      event.stopPropagation()
    }

    // Trackpad: sideways wheel events. One swipe keeps sending them as it
    // slows down, so after a step the rest are ignored until they stop.
    let travel = 0
    let done = false
    let quiet = 0
    const onWheel = (event) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return
      event.preventDefault() // not the browser's back / forward swipe
      clearTimeout(quiet)
      quiet = setTimeout(() => {
        travel = 0
        done = false
        element.classList.remove('is-dragging')
        follow(0)
      }, WHEEL_QUIET)
      if (done) return
      travel -= event.deltaX
      element.classList.add('is-dragging')
      follow(travel)
      if (Math.abs(travel) < THRESHOLD) return
      done = true
      element.classList.remove('is-dragging')
      step(travel)
    }

    element.addEventListener('pointerdown', onDown)
    element.addEventListener('pointermove', onMove)
    element.addEventListener('pointerup', onUp)
    element.addEventListener('pointercancel', onCancel)
    element.addEventListener('click', onClick, true)
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      clearTimeout(quiet)
      element.removeEventListener('pointerdown', onDown)
      element.removeEventListener('pointermove', onMove)
      element.removeEventListener('pointerup', onUp)
      element.removeEventListener('pointercancel', onCancel)
      element.removeEventListener('click', onClick, true)
      element.removeEventListener('wheel', onWheel)
    }
  }, [area])
}
