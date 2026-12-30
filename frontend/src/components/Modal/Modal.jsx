import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from '../Icon/Icon'
import { lastPress, lastTrigger } from '../../lib/glass'
import { prefersReducedMotion, timing } from '../../lib/motion'
import './Modal.css'

// A popup card over a dimmed page, as in the designs. Closes with Escape, the
// close button, or a click on the dimmed area. It sits beside the page, not in
// it, and the page behind (and any popup underneath) is inert while it's open,
// so Tab and screen readers stay inside.
// placement="top": the card's top stays put when its height changes (tabs,
// search results), so the tabs don't move away from the pointer.
// placement="side": on wide screens the card is a panel down the right side
// over a lighter dim, so the page on the left (the lunchbox) stays in view;
// on narrow screens it's like "top".
// frame (with "side"): a function giving the panel's place on the page,
// { left, top, width, height } in window pixels, or null for the default.
// It's asked again when the window resizes or the page scrolls.
//
// onClosing: called when it starts to go (onClose: when it's gone), for a page
// that moves along with it.
//
// onDoubleClick: called when a double-click opened it, for a page where that
// means more than a click. Its second click never reaches the popup: it would
// land on whatever the popup has just put there, or close it again.
//
// The card grows out of the control that opened it (the "+ Add food" button, a
// meal's row, the profile menu) and shrinks back into it when closed with
// Escape, × or a click outside. Its content fades in once the card has mostly
// taken shape. Closing is quicker: whoever closes it wants the page.

// A second tap this soon (ms) and this near (px) makes a double tap. Phones don't
// always count taps the way a mouse counts clicks (event.detail).
const DOUBLE_TAP = { ms: 400, px: 24 }

// Popups open on top of each other (a meal's edit popup over the full
// receipt); only the top one can be used, and Escape closes only that one.
const openStack = [] // their overlays

function holdBack() {
  const page = document.getElementById('root')
  if (page) page.inert = openStack.length > 0
  openStack.forEach((overlay, i) => {
    overlay.inert = i < openStack.length - 1
  })
}

// From `card`'s place to `source`'s, as a transform on the card.
function toward(card, source) {
  const to = card.getBoundingClientRect()
  const from = source.getBoundingClientRect()
  const dx = from.left + from.width / 2 - (to.left + to.width / 2)
  const dy = from.top + from.height / 2 - (to.top + to.height / 2)
  return `translate(${dx}px, ${dy}px) scale(${Math.max(0.05, from.width / to.width)}, ${Math.max(0.05, from.height / to.height)})`
}

function Modal({ title, subtitle, className = '', placement = 'center', frame, onClosing, onDoubleClick, onClose, children }) {
  const titleId = useId()
  const [place, setPlace] = useState(() => frame?.() ?? null)
  const frameRef = useRef(frame)
  useEffect(() => {
    frameRef.current = frame
  })
  useEffect(() => {
    if (!frameRef.current) return undefined
    // Measured again after the page behind the panel settles: a resize can
    // start transitions there (e.g. the receipt sliding to its new place), so
    // also on transitionend. Unchanged places don't re-render.
    const same = (a, b) => a === b || (a && b && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height)
    const update = () => {
      const next = frameRef.current?.() ?? null
      setPlace((current) => (same(current, next) ? current : next))
    }
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, { passive: true })
    document.addEventListener('transitionend', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update)
      document.removeEventListener('transitionend', update)
    }
  }, [])
  const card = useRef(null)
  const overlay = useRef(null)
  const close = useRef(onClose)
  const source = useRef(null)
  const closing = useRef(false)

  useEffect(() => {
    close.current = onClose
  })

  // Grow out of the control that opened it.
  useLayoutEffect(() => {
    source.current = lastTrigger()
    const element = card.current
    if (!element?.animate) return undefined
    // Undone if this runs again (React's dev mode does), so it always measures
    // the card at rest. Only these: the content's own animations keep going.
    const opening = []
    const undo = () => opening.forEach((animation) => animation.cancel())
    if (prefersReducedMotion() || !source.current) {
      opening.push(element.animate([{ opacity: 0, transform: 'scale(0.97)' }, { opacity: 1, transform: 'none' }], timing('base')))
      return undo
    }
    // The Add food side panel takes its time, in step with the lunchbox folding.
    const open = timing(frameRef.current ? 'fold' : 'sheet', frameRef.current ? 'in-out' : 'out')
    const from = toward(element, source.current)
    opening.push(
      overlay.current.animate([{ opacity: 0 }, { opacity: 1 }], open),
      element.animate([{ transform: from, opacity: 0.35 }, { opacity: 1, offset: 0.4 }, { transform: 'none', opacity: 1 }], open),
      ...[...element.children].map((child) => child.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], open)),
    )
    return undo
  }, [])

  // Shrink back into it, then close. (A popup closed by its own content, e.g.
  // after Save, just goes.)
  function requestClose() {
    if (closing.current) return
    const element = card.current
    const from = source.current?.isConnected ? source.current : null
    if (!element?.animate) {
      close.current()
      return
    }
    closing.current = true
    onClosing?.()
    const leave = { ...timing('sheet-out', 'exit'), fill: 'forwards' }
    overlay.current.animate([{ opacity: 1 }, { opacity: 0 }], leave)
    const done = element.animate([{ transform: 'none', opacity: 1 }, { transform: from ? toward(element, from) : 'scale(0.96)', opacity: 0 }], leave)
    done.finished.then(() => close.current(), () => {})
  }

  const requestCloseRef = useRef(requestClose)
  useEffect(() => {
    requestCloseRef.current = requestClose
  })

  const doubleClick = useRef(onDoubleClick)
  useEffect(() => {
    doubleClick.current = onDoubleClick
  })

  // Holds back the second click of a double-click that opened the popup.
  useEffect(() => {
    const openedAt = performance.now()
    const from = lastPress()
    const held = ['mousedown', 'mouseup', 'click']
    const isSecond = (event) =>
      event.detail === 2 ||
      (from && performance.now() - openedAt < DOUBLE_TAP.ms && Math.hypot(event.clientX - from.x, event.clientY - from.y) < DOUBLE_TAP.px)
    const stop = () => held.forEach((type) => window.removeEventListener(type, hold, true))
    function hold(event) {
      if (event.detail === 0) return // from the keyboard
      if (event.type === 'mousedown' && !isSecond(event)) return stop()
      // (The first click's own events are over: this starts after them.)
      event.preventDefault()
      event.stopPropagation()
      if (event.type !== 'click') return
      stop()
      doubleClick.current?.()
    }
    held.forEach((type) => window.addEventListener(type, hold, true))
    return stop
  }, [])

  // Runs once when the popup opens, and cleans up when it closes.
  useEffect(() => {
    // Where focus goes back to: the control that opened it, or its menu's button.
    const me = overlay.current
    const previous = me.contains(document.activeElement) || document.activeElement === document.body ? source.current : document.activeElement
    openStack.push(me)
    holdBack()
    // Move keyboard focus into the popup unless a field inside already took it.
    if (!card.current.contains(document.activeElement)) card.current.focus()

    const onKey = (event) => {
      if (event.key !== 'Escape' || openStack[openStack.length - 1] !== me) return
      // Handled here: the popup underneath must not also close.
      event.stopImmediatePropagation()
      event.preventDefault() // or a search box is emptied as well
      requestCloseRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      openStack.splice(openStack.indexOf(me), 1)
      holdBack()
      const back = previous?.matches?.('[data-morph-anchor]') ? previous.querySelector('button') : previous
      if (back?.isConnected) back.focus()
    }
  }, [])

  return createPortal(
    <div
      ref={overlay}
      className={`modal-overlay${placement === 'top' || placement === 'side' ? ' is-top' : ''}${placement === 'side' ? ' is-side' : ''}`}
      onMouseDown={(event) => event.target === event.currentTarget && requestClose()}
    >
      <div
        className={`modal ${className}${place ? ' is-framed' : ''}`.trim()}
        style={place ?? undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={card}
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title" id={titleId}>
              {title}
            </h2>
            {subtitle && <p className="modal-subtitle">{subtitle}</p>}
          </div>
          <button type="button" className="modal-close" onClick={requestClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export default Modal
