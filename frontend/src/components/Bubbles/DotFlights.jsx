import { useEffect, useRef } from 'react'
import { prefersReducedMotion } from '../../lib/motion'
import { DOT_FLIGHT_MS, DOT_ITEM_GAP_MS } from './geometry'
import { BUBBLE_DOTS, DOT_KINDS, dotPending } from './dots'
import './DotFlights.css'

// When food is added, a dot flies from the meal's row in the planned list into
// each figure (`kinds`, see dots.js): teal into calories, blue into budget,
// and on the lunch tray designs pink, yellow and coral into protein, carbs
// and fat. A dot's size shows how much that item adds. When a dot lands,
// `onLand(flightId, kind, x)` is called (x: where on the screen it hit);
// the page then lets the figure grow and splash. Nothing waits for it: the
// numbers start counting at once.
//
// `flights`: [{ id, index, mealId, from?, calories, cents, proteinG, carbsG, fatG, landed: { [kind]: bool } }]
//   from: { x, y } to start from instead of the meal's row (e.g. the "+ Add"
//   in the Add food panel).

const easeInOut = (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2)

function center(rect) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

function Dot({ flightId, mealId, from: origin, kind, color, size, delay, onLand }) {
  const element = useRef(null)
  const land = useRef(onLand)

  useEffect(() => {
    land.current = onLand
  })

  useEffect(() => {
    const source = origin ? null : document.querySelector(`[data-meal-id="${mealId}"]`)
    const target = document.querySelector(`[data-bubble="${kind}"]`)
    let frame

    // Nothing to fly between (or no motion wanted): land right away.
    if ((!source && !origin) || !target || prefersReducedMotion()) {
      frame = requestAnimationFrame(() => land.current(flightId, kind))
      return () => cancelAnimationFrame(frame)
    }

    const sourceRect = source?.getBoundingClientRect()
    const from = origin ?? { x: sourceRect.left + 28, y: sourceRect.top + sourceRect.height / 2 }
    // A tray section's own colour, if it has one.
    const fill = getComputedStyle(target).getPropertyValue('--fill').trim()
    if (fill && element.current) element.current.style.background = fill
    // A lunch box section says where it wants its food: in the water, beside the text.
    const spot = center((target.querySelector('[data-landing]') ?? target).getBoundingClientRect())
    // As a share of the section, which may be on the move (the lunchbox opening
    // back up): the dot follows it.
    const box = target.getBoundingClientRect()
    const share = { x: (spot.x - box.left) / box.width, y: (spot.y - box.top) / box.height }
    const start = performance.now() + delay

    const step = (now) => {
      const raw = Math.min(1, Math.max(0, (now - start) / DOT_FLIGHT_MS))
      const p = easeInOut(raw)
      const box = target.getBoundingClientRect()
      const to = { x: box.left + share.x * box.width, y: box.top + share.y * box.height }
      // An arc that rises above both ends.
      const control = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 90 }
      const x = (1 - p) ** 2 * from.x + 2 * (1 - p) * p * control.x + p ** 2 * to.x
      const y = (1 - p) ** 2 * from.y + 2 * (1 - p) * p * control.y + p ** 2 * to.y
      // Pops in at the start, shrinks a little as it enters the bubble.
      const scale = raw < 0.15 ? 0.4 + (raw / 0.15) * 0.6 : raw > 0.8 ? 1 - ((raw - 0.8) / 0.2) * 0.45 : 1
      const node = element.current
      if (node) {
        node.style.opacity = now < start ? '0' : '1'
        node.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px) scale(${scale})`
      }
      if (raw < 1) {
        frame = requestAnimationFrame(step)
      } else {
        land.current(flightId, kind, to.x)
      }
    }

    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [flightId, mealId, origin, kind, size, delay])

  return <span ref={element} className="flying-dot" style={{ width: size, height: size, background: color }} />
}

function DotFlights({ flights, goals, kinds = BUBBLE_DOTS, onLand }) {
  return (
    <div className="dot-flights" aria-hidden="true">
      {flights.flatMap((flight) =>
        kinds.filter((kind) => dotPending(flight, kind)).map((kind) => {
          const { color, amount, goal, delay } = DOT_KINDS[kind]
          const share = goal(goals) > 0 ? Math.min(amount(flight) / goal(goals), 1) : 0
          return (
            <Dot
              key={`${flight.id}-${kind}`}
              flightId={flight.id}
              mealId={flight.mealId}
              from={flight.from}
              kind={kind}
              color={color}
              size={Math.round(12 + 28 * Math.sqrt(share))}
              delay={flight.index * DOT_ITEM_GAP_MS + delay}
              onLand={onLand}
            />
          )
        }),
      )}
    </div>
  )
}

export default DotFlights
