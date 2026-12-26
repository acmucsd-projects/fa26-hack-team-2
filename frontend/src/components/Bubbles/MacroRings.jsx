import { formatNumber } from '../../lib/plan'
import { MACRO_PAD, MACRO_RADIUS, macroSize } from './geometry'

// Protein, carbs and fat as three nested rings (outer to inner), with a
// legend beside them. Each arc starts at 12 o'clock and fills clockwise.
// A letter on each ring's starting point (P, C, F) tells them apart without
// relying on color. Hovering a ring or its legend row highlights both.

const WIDTH = 18
const GAP = 5

const RINGS = [
  { key: 'proteinG', goal: 'proteinG', letter: 'P', name: 'Protein', color: 'var(--protein)' },
  { key: 'carbsG', goal: 'carbsG', letter: 'C', name: 'Carbs', color: 'var(--carbs)', darkText: true },
  { key: 'fatG', goal: 'fatG', letter: 'F', name: 'Fat', color: 'var(--fat)' },
]

export function MacroRingsFigure({ goals, totals, known, highlighted, onHighlight, onOpen, widthPercent }) {
  const center = MACRO_RADIUS + MACRO_PAD
  const summary = RINGS.map((ring) =>
    known ? `${ring.name} ${formatNumber(totals[ring.key])} of ${goals[ring.goal]} grams` : `${ring.name} unknown, goal ${goals[ring.goal]} grams`,
  ).join(', ')

  return (
    <svg
      className="macro-svg"
      viewBox={`0 0 ${macroSize()} ${macroSize()}`}
      style={{ width: `${widthPercent}%` }}
      role="img"
      aria-label={`Macros: ${summary}`}
    >
      {RINGS.map((ring, index) => {
        const r = MACRO_RADIUS - WIDTH / 2 - index * (WIDTH + GAP)
        const goal = goals[ring.goal]
        const share = known && goal > 0 ? Math.min(totals[ring.key] / goal, 1) : 0
        const state = highlighted ? (highlighted === ring.key ? ' is-active' : ' is-dimmed') : ''
        return (
          <g
            key={ring.key}
            className={`macro-ring${state}${onOpen ? ' is-clickable' : ''}`}
            onMouseEnter={() => onHighlight(ring.key)}
            onMouseLeave={() => onHighlight(null)}
            onClick={onOpen && (() => onOpen(ring.key))}
          >
            <circle cx={center} cy={center} r={r} fill="none" stroke={`color-mix(in oklab, ${ring.color} 25%, transparent)`} strokeWidth={WIDTH} />
            {share > 0 && (
              <circle
                className="macro-arc"
                cx={center}
                cy={center}
                r={r}
                fill="none"
                stroke={ring.color}
                strokeWidth={WIDTH}
                strokeLinecap="round"
                pathLength="100"
                strokeDasharray={`${share * 100} 100`}
                transform={`rotate(-90 ${center} ${center})`}
              />
            )}
            <text
              x={center}
              y={center - r}
              className={`macro-letter${share > 0 && !ring.darkText ? '' : ' macro-letter-dark'}`}
            >
              {ring.letter}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

// A legend row: a button that opens the macro's breakdown (when there is one).
function LegendRow({ ring, known, totals, goals, onOpen }) {
  const content = (
    <>
      <span className="macro-dot" style={{ background: ring.color }} aria-hidden="true">
        {ring.letter}
      </span>
      <span>
        <span className="macro-name">{ring.name}</span>
        <span className="macro-value">
          {known ? formatNumber(totals[ring.key]) : '?'} / {goals[ring.goal]} g
        </span>
      </span>
    </>
  )
  if (!onOpen) return content
  return (
    <button type="button" className="macro-legend-button" onClick={() => onOpen(ring.key)} aria-label={`${ring.name}: see what it's made of`}>
      {content}
    </button>
  )
}

export function MacroLegend({ goals, totals, known, unknownCount, highlighted, onHighlight, onOpen }) {
  return (
    <div className="macro-legend">
      <ul>
        {RINGS.map((ring) => (
          <li
            key={ring.key}
            className={highlighted === ring.key ? 'is-active' : ''}
            onMouseEnter={() => onHighlight(ring.key)}
            onMouseLeave={() => onHighlight(null)}
          >
            <LegendRow ring={ring} known={known} totals={totals} goals={goals} onOpen={onOpen} />
          </li>
        ))}
      </ul>
      {!known && <p className="macro-note">The menu data has calories but no protein, carbs or fat yet.</p>}
      {known && unknownCount > 0 && (
        <p className="macro-note">
          {unknownCount} planned {unknownCount === 1 ? 'item has' : 'items have'} no macro data.
        </p>
      )}
    </div>
  )
}
