import { useEffect, useRef } from 'react'
import { prefersReducedMotion } from '../../lib/motion'
import { DOT_FLIGHT_MS, DOT_ITEM_GAP_MS, DOT_KINDS, dotPending } from './dots'
import './DotFlights.css'

// When food is added, a little stream of dots flies from the meal's row in the
// planned list into each compartment of the lunchbox, in its colour. The more an
// item adds (compared to the goal), the more dots fly. When the last dot of a
// compartment lands, `onLand(flightId, kind)` is called; the page then lets the
// compartment rise. Nothing waits for it: the numbers start counting at once.
//
// `flights`: [{ id, index, mealId, from?, calories, cents, proteinG, carbsG, fatG, landed: { [kind]: bool } }]
//   from: { x, y } to start from instead of the meal's row (e.g. the "+ Add"
//   in the Add food panel).

const easeInOut = (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2)

// How many dots fly for a compartment: about one for every 10% of the goal,
// at least 1 and at most 8. `share` is how much of the goal the item adds.
const MAX_DOTS = 8
const DOT_GAP_MS = 50 // between one dot and the next, all the same
const dotCount = (share) => Math.min(MAX_DOTS, Math.max(1, Math.round(share * 10)))

// A random number between `low` and `high`, so the dots in a stream don't all
// follow the exact same path.
const between = (low, high) => low + Math.random() * (high - low)

// `spot`: from 0 to 1, where across the compartment this dot lands.
// `onLand` is only given to the last dot of a stream.
function Dot({ flightId, mealId, from: origin, kind, color, size, delay, spot, onLand }) {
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
      frame = requestAnimationFrame(() => land.current?.(flightId, kind))
      return () => cancelAnimationFrame(frame)
    }

    const sourceRect = source?.getBoundingClientRect()
    const start0 = origin ?? { x: sourceRect.left + 28, y: sourceRect.top + sourceRect.height / 2 }
    const from = { x: start0.x + between(-8, 8), y: start0.y + between(-8, 8) }
    const rise = between(70, 120) // how high its arc goes
    const start = performance.now() + delay

    const step = (now) => {
      const raw = Math.min(1, Math.max(0, (now - start) / DOT_FLIGHT_MS))
      const p = easeInOut(raw)
      // The compartment may be on the move (the lunchbox opening back up). Low
      // in it and to the side, so the dot doesn't cross its number.
      const box = target.getBoundingClientRect()
      const to = { x: box.left + box.width * (0.1 + 0.25 * spot), y: box.top + box.height * 0.78 }
      // An arc that rises above both ends.
      const control = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - rise }
      const x = (1 - p) ** 2 * from.x + 2 * (1 - p) * p * control.x + p ** 2 * to.x
      const y = (1 - p) ** 2 * from.y + 2 * (1 - p) * p * control.y + p ** 2 * to.y
      // Pops in at the start, shrinks a little as it lands.
      const scale = raw < 0.15 ? 0.4 + (raw / 0.15) * 0.6 : raw > 0.8 ? 1 - ((raw - 0.8) / 0.2) * 0.45 : 1
      const node = element.current
      if (node) {
        node.style.opacity = now < start ? '0' : '1'
        node.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px) scale(${scale})`
      }
      if (raw < 1) {
        frame = requestAnimationFrame(step)
      } else {
        if (node) node.style.opacity = '0'
        land.current?.(flightId, kind)
      }
    }

    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [flightId, mealId, origin, kind, size, delay, spot])

  return <span ref={element} className="flying-dot" style={{ width: size, height: size, background: color }} />
}

// All the dots of one item, mixed together (calories, budget, protein, ... then
// round again) so they leave as one even stream: [{ kind, i, count, n }].
// `n` is a dot's place in the stream. It's worked out before dropping the
// compartments that have landed, so the dots still flying keep their timing.
function streamOf(flight, goals) {
  const fresh = { ...flight, landed: {} }
  const streams = Object.keys(DOT_KINDS)
    .filter((kind) => dotPending(fresh, kind))
    .map((kind) => {
      const { amount, goal } = DOT_KINDS[kind]
      const share = goal(goals) > 0 ? Math.min(amount(flight) / goal(goals), 1) : 0
      return { kind, count: dotCount(share) }
    })
  const dots = []
  for (let i = 0; i < MAX_DOTS; i += 1) {
    streams.forEach(({ kind, count }) => {
      if (i < count) dots.push({ kind, i, count, n: dots.length })
    })
  }
  return dots.filter(({ kind }) => !flight.landed[kind])
}

function DotFlights({ flights, goals, onLand }) {
  return (
    <div className="dot-flights" aria-hidden="true">
      {flights.flatMap((flight) =>
        streamOf(flight, goals).map(({ kind, i, count, n }) => (
          <Dot
            key={`${flight.id}-${kind}-${i}`}
            flightId={flight.id}
            mealId={flight.mealId}
            from={flight.from}
            kind={kind}
            color={DOT_KINDS[kind].color}
            size={i === count - 1 ? 18 : 12}
            delay={flight.index * DOT_ITEM_GAP_MS + n * DOT_GAP_MS}
            spot={count === 1 ? 0.3 : i / (count - 1)}
            onLand={i === count - 1 ? onLand : null}
          />
        )),
      )}
    </div>
  )
}

export default DotFlights
