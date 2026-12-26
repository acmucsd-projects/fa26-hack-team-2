import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './Tip.css'

// One label for a whole chart. It appears over the mark under the pointer and
// glides to the next one, instead of every mark having a label of its own.
//   <Tip area={ref} />, where ref is the chart. Its marks have data-tip (the
//   title) and data-tip-note (the line under it). `below` puts it under the
//   marks, for a chart right under a title; for a finger it's still above.
// Mouse: the closest mark to the side of the pointer, so thin ones are easy to
// hit. Keyboard: the focused mark. Touch: tap, or slide along; it goes a moment
// after letting go. Marks that are buttons act right away on touch instead.
// It only repeats what the page says elsewhere, so screen readers skip it.

const SHOW_AFTER_MS = 70 // not for a pointer just passing by
const HIDE_AFTER_MS = 90
const TOUCH_LINGER_MS = 1800
const REACH = 8 // px beside a mark that still count
const EDGE = 8 // px kept free at the window's edges
const GAP = 9 // px between the label and the mark

function closestMark(area, x) {
  let best = null
  for (const mark of area.querySelectorAll('[data-tip]')) {
    const { left, right, width } = mark.getBoundingClientRect()
    const slack = width < 8 ? 4 : 0
    const away = Math.max(left - slack - x, 0, x - right - slack)
    if (away <= REACH && (!best || away < best.away || (away === best.away && width < best.width))) best = { mark, away, width }
  }
  return best?.mark ?? null
}

function Tip({ area, below: preferBelow = false }) {
  const [mark, setMark] = useState(null) // { title, note, x, top, bottom }: x is its middle
  const box = useRef(null)
  const content = useRef(null)
  const wasShown = useRef(false)

  useEffect(() => {
    const element = area.current
    if (!element) return undefined
    let timer = 0
    let shown = null

    const show = (next, touch = false) => {
      shown = next
      if (!next) return setMark(null)
      const { left, width, top, bottom } = next.getBoundingClientRect()
      setMark({ title: next.dataset.tip, note: next.dataset.tipNote, x: left + width / 2, top, bottom, touch })
    }
    const later = (next, ms) => {
      clearTimeout(timer)
      timer = setTimeout(() => show(next), ms)
    }
    const point = (event) => {
      const touch = event.pointerType === 'touch'
      if (touch && event.target.closest?.('button')) return
      const next = closestMark(element, event.clientX)
      if (next && next === shown) return clearTimeout(timer)
      if (!next) return later(null, HIDE_AFTER_MS)
      if (shown || touch) {
        clearTimeout(timer)
        show(next, touch)
      } else later(next, SHOW_AFTER_MS)
    }
    const leave = (event) => later(null, event.pointerType === 'touch' ? TOUCH_LINGER_MS : HIDE_AFTER_MS)
    const focus = (event) => {
      if (!event.target.matches('[data-tip]:focus-visible')) return
      clearTimeout(timer)
      show(event.target)
    }
    const hide = () => later(null, 0)

    const events = { pointerdown: point, pointermove: point, pointerleave: leave, focusin: focus, focusout: hide }
    for (const [name, run] of Object.entries(events)) element.addEventListener(name, run)
    // It's placed on the window, so it can't follow a scroll.
    document.addEventListener('scroll', hide, { capture: true, passive: true })
    window.addEventListener('resize', hide)
    return () => {
      clearTimeout(timer)
      for (const [name, run] of Object.entries(events)) element.removeEventListener(name, run)
      document.removeEventListener('scroll', hide, { capture: true })
      window.removeEventListener('resize', hide)
    }
  }, [area])

  useLayoutEffect(() => {
    if (!mark) {
      wasShown.current = false
      return
    }
    const element = box.current
    const width = content.current.offsetWidth
    const height = content.current.offsetHeight
    const x = Math.max(EDGE, Math.min(window.innerWidth - width - EDGE, mark.x - width / 2))
    const below = (preferBelow && !mark.touch) || mark.top - height - GAP < EDGE
    const y = below ? mark.bottom + GAP : mark.top - height - GAP
    const place = () => {
      element.style.transform = `translate(${x}px, ${y}px)`
      element.style.setProperty('--point', `${Math.max(12, Math.min(width - 12, mark.x - x))}px`)
      element.classList.toggle('is-below', below)
    }
    if (wasShown.current) return place()
    // The first one appears in place; only the next ones glide.
    wasShown.current = true
    element.classList.add('is-placing')
    place()
    void element.offsetWidth
    element.classList.remove('is-placing')
  }, [mark, preferBelow])

  if (!mark) return null
  return createPortal(
    <div className="tip" ref={box} aria-hidden="true">
      <div className="tip-content" ref={content}>
        <span className="tip-title">{mark.title}</span>
        {mark.note && <span className="tip-note">{mark.note}</span>}
      </div>
    </div>,
    document.body,
  )
}

export default Tip
