import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../../lib/motion'
import './Glass.css'

// A row of options with one chosen. The chosen look is a second copy of the
// row, in the chosen colors, cut to the shape of the chosen option (clip-path).
// Picking another option slides that window over, so the pill and the color of
// the words change together, and nothing has to be laid out again. The window is
// measured from the buttons, so options can have any width and can wrap onto a
// second line. On phones the bar doesn't wrap: it scrolls sideways, fading at an
// edge with more to see, and the chosen option is kept in view. Separate chips
// ("is-loose", e.g. a hall's stations) always wrap, so all of them show.
//
// role: 'radio' (a choice, e.g. Daily / Weekly) or 'tab' (sections).
//
// The selection can also be dragged: press the chosen option and slide; the one
// under it is picked on release. (Not in a row that scrolls: there it scrolls.)

function GlassSegmented({ options, value, onChange, label, role = 'radio', className = '' }) {
  const container = useRef(null)
  const buttons = useRef(new Map())
  const [place, setPlace] = useState(null) // the chosen option's { left, top, width, height } in the row
  const press = useRef(null) // { x, center, row } while the chosen option is pressed
  const settled = useRef(false) // the row has been shown once
  const [drag, setDrag] = useState(null) // { left, top, width, height, target } while dragging

  useLayoutEffect(() => {
    const measure = () => {
      const button = buttons.current.get(value)
      if (!button) return
      setPlace({ left: button.offsetLeft, top: button.offsetTop, width: button.offsetWidth, height: button.offsetHeight })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(container.current)
    return () => observer.disconnect()
  }, [value])

  useEffect(() => {
    const row = container.current
    const button = buttons.current.get(value)
    if (button && row.scrollWidth > row.clientWidth) {
      const left = button.offsetLeft + button.offsetWidth / 2 - row.clientWidth / 2
      row.scrollTo({ left, behavior: settled.current && !prefersReducedMotion() ? 'smooth' : 'instant' })
    }
    settled.current = true
  }, [value])

  const pick = (next) => next !== value && onChange(next)

  // ---- dragging the selection ----

  function onPointerDown(event) {
    const chosen = buttons.current.get(value)
    const scrolls = container.current.scrollWidth > container.current.clientWidth
    if (event.button !== 0 || !chosen?.contains(event.target) || scrolls || prefersReducedMotion()) return
    press.current = {
      x: event.clientX,
      center: chosen.offsetLeft + chosen.offsetWidth / 2,
      // The options on the same line, with their centers.
      row: options
        .map(({ id }) => ({ id, element: buttons.current.get(id) }))
        .filter(({ element }) => element?.offsetTop === chosen.offsetTop)
        .map((entry) => ({ ...entry, center: entry.element.offsetLeft + entry.element.offsetWidth / 2 })),
    }
  }

  function onPointerMove(event) {
    const start = press.current
    if (!start) return
    const dx = event.clientX - start.x
    if (!drag && Math.abs(dx) < 5) return
    if (!drag) {
      try {
        container.current.setPointerCapture(event.pointerId)
      } catch {
        // No active pointer to capture (e.g. a synthetic event); dragging still works.
      }
    }
    const center = Math.min(start.row.at(-1).center, Math.max(start.row[0].center, start.center + dx))
    const nearest = start.row.reduce((best, entry) => (Math.abs(entry.center - center) < Math.abs(best.center - center) ? entry : best))
    const { offsetWidth: width, offsetHeight: height, offsetTop: top } = nearest.element
    setDrag({ left: center - width / 2, top, width, height, target: nearest.id })
  }

  function letGo() {
    press.current = null
    setDrag(null)
  }

  function onPointerUp() {
    const target = drag?.target
    letGo()
    if (target) pick(target)
  }

  // Arrow keys move between options, as in a native radio group / tab list.
  function onKeyDown(event) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const index = options.findIndex((option) => option.id === value)
    const next = options[(index + step + options.length) % options.length]
    pick(next.id)
    buttons.current.get(next.id)?.focus()
  }

  const at = drag ?? place
  return (
    <div
      className={`glass-segmented ${className}`.trim()}
      role={role === 'tab' ? 'tablist' : 'radiogroup'}
      aria-label={label}
      ref={container}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={letGo}
      data-scroll-edge={className.includes('is-loose') ? undefined : 'x'}
    >
      {options.map((option) => {
        const on = option.id === value
        return (
          <button
            key={option.id}
            ref={(element) => (element ? buttons.current.set(option.id, element) : buttons.current.delete(option.id))}
            type="button"
            role={role}
            aria-checked={role === 'radio' ? on : undefined}
            aria-selected={role === 'tab' ? on : undefined}
            tabIndex={on ? 0 : -1}
            className={`glass-segment${on ? ' is-on' : ''}`}
            onClick={() => pick(option.id)}
          >
            {option.label}
          </button>
        )
      })}
      {at && (
        <span
          className={`glass-chosen${drag ? ' is-dragging' : ''}`}
          style={{
            clipPath: `inset(${at.top}px calc(100% - ${at.left + at.width}px) calc(100% - ${at.top + at.height}px) ${at.left}px round var(--seg-inner-r))`,
          }}
          aria-hidden="true"
        >
          {options.map((option) => (
            <span key={option.id} className="glass-segment">
              {option.label}
            </span>
          ))}
        </span>
      )}
    </div>
  )
}

export default GlassSegmented
