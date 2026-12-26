import { useRef } from 'react'
import Modal from '../Modal/Modal'
import Tip from '../Tip/Tip'
import { approximately, formatMoney, formatNumber } from '../../lib/plan'
import './Breakdown.css'

// How each planned food adds up to one figure (calories, budget, protein,
// carbs or fat). Opens from that figure in every design (it grows out of it,
// like the other popups).
//   - a bar the length of the goal (or of the total, when over it), split into
//     one piece per food, biggest first, in shades of the figure's colour;
//     a mark shows where the goal is when the total goes past it. Pointing at
//     a piece names it (Tip).
//   - the foods, biggest first: servings, amount, share of the total. Guessed
//     values show "~" and a "guess" tag, and so does any total they're in.
//   - foods with no value for this figure at the bottom, with "Add a guess".
//     They aren't counted, and the rest of the bar is hatched.
// Clicking a food opens its edit popup. onEditMeal(id, field): `field` opens it
// on the guess for that value.

// Grams to one decimal place (18.2 g), without trailing zeros (24 g).
const grams = (n) => `${(Math.round(n * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 })} g`

const KINDS = {
  calories: { label: 'Calories', field: 'calories', goal: (g) => g.calories, color: 'var(--cal)', format: (n) => `${formatNumber(Math.round(n))} cal`, missing: 'no calorie data' },
  budget: { label: 'Budget', field: 'priceCents', goal: (g) => g.budgetCents, color: 'var(--budget)', format: (n) => formatMoney(Math.round(n)), missing: 'price unknown' },
  protein: { label: 'Protein', field: 'proteinG', goal: (g) => g.proteinG, color: 'var(--protein)', format: grams, missing: 'no protein data', minimum: true },
  carbs: { label: 'Carbs', field: 'carbsG', goal: (g) => g.carbsG, color: 'var(--carbs)', format: grams, missing: 'no carbs data' },
  fat: { label: 'Fat', field: 'fatG', goal: (g) => g.fatG, color: 'var(--fat)', format: grams, missing: 'no fat data' },
}

// The figures name macros by their totals keys too ('proteinG', ...).
const ALIASES = { proteinG: 'protein', carbsG: 'carbs', fatG: 'fat' }

// Darker for bigger pieces, lighter for smaller ones, so neighbours stand apart.
// All have an edge in the full colour, so the lightest are still easy to see.
const shade = (color, index, count) =>
  `color-mix(in srgb, ${color} ${Math.round(100 - (count > 1 ? (index / (count - 1)) * 60 : 0))}%, var(--shade-toward))`

function Breakdown({ kind: requested, meals, goals, dayLabel, onEditMeal, onClose }) {
  const bar = useRef(null)
  const kind = KINDS[ALIASES[requested] ?? requested] ?? KINDS.calories
  const goal = kind.goal(goals)

  const known = meals
    .filter((meal) => meal[kind.field] != null)
    .map((meal) => ({ meal, amount: meal[kind.field] * meal.servings, guessed: Boolean(meal.guessed?.[kind.field]) }))
    .sort((a, b) => b.amount - a.amount)
  const unknown = meals.filter((meal) => meal[kind.field] == null)
  const total = known.reduce((sum, row) => sum + row.amount, 0)
  const scale = Math.max(goal, total) || 1
  const left = goal - total
  const anyGuess = known.some((row) => row.guessed)

  const over = goal > 0 && left < 0 && !kind.minimum // protein is a minimum to reach
  const atLeast = unknown.length > 0
  const sum = approximately(kind.format(total), { guess: anyGuess })
  const upTo = atLeast ? 'up to ' : ''
  const standing = kind.minimum
    ? left > 0 ? `${upTo}${kind.format(left)} to go` : 'goal met'
    : left >= 0 ? `${upTo}${kind.format(left)} left` : `${kind.format(-left)} over`
  const subtitle = goal > 0 ? `${dayLabel} · ${sum} of ${kind.format(goal)} · ${standing}` : `${dayLabel} · ${sum}`

  // Opened with a double-click (on the lunchbox): straight to the guess, if only
  // one food is missing its value. With more, they're listed here to pick from.
  const guessNow = () => unknown.length === 1 && onEditMeal(unknown[0].id, kind.field)

  return (
    <Modal title={kind.label} subtitle={subtitle} className="modal-breakdown modal-popover modal-sheet" onDoubleClick={guessNow} onClose={onClose}>
      <div className="breakdown" style={{ '--edge': kind.color }} data-scroll-edge>
        <div
          className={`breakdown-bar${over ? ' is-over' : ''}${atLeast ? ' is-unknown' : ''}`}
          ref={bar}
          role="img"
          aria-label={known.map((row) => `${row.meal.name} ${kind.format(row.amount)}`).join(', ') || 'Nothing counted yet'}
        >
          <span className="breakdown-pieces" style={{ width: `${(total / scale) * 100}%` }}>
            {known.map((row, index) => (
              <span
                key={row.meal.id}
                className={`breakdown-piece${row.guessed ? ' is-guess' : ''}`}
                style={{ width: `${total > 0 ? (row.amount / total) * 100 : 0}%`, '--shade': shade(kind.color, index, known.length), '--i': index }}
                data-tip={row.meal.name}
                data-tip-note={`${row.guessed ? '~' : ''}${kind.format(row.amount)} · ${Math.round((row.amount / (total || 1)) * 100)}% of the total`}
              />
            ))}
          </span>
          {total > goal && goal > 0 && <span className="breakdown-goal" style={{ left: `${(goal / scale) * 100}%` }} data-tip="Your goal" data-tip-note={kind.format(goal)} />}
        </div>
        <Tip area={bar} below />
        <p className="breakdown-scale">
          {total > goal && goal > 0 ? `The line is your goal (${kind.format(goal)})` : `The whole bar is your goal (${kind.format(goal)})`}
          {anyGuess && ' · includes your guesses'}
          {atLeast && ` · ${unknown.length} not counted`}
        </p>

        {meals.length === 0 && <p className="breakdown-empty">Nothing planned for this day yet.</p>}

        <ul className="breakdown-list">
          {known.map((row, index) => (
            <li key={row.meal.id}>
              <button type="button" className="breakdown-row" onClick={() => onEditMeal(row.meal.id)}>
                <span className="breakdown-dot" style={{ background: shade(kind.color, index, known.length) }} aria-hidden="true" />
                <span className="breakdown-name">
                  {row.meal.name}
                  {row.meal.servings > 1 && <span className="breakdown-servings"> × {row.meal.servings}</span>}
                  {row.guessed && <span className="breakdown-guess">guess</span>}
                </span>
                <span className="breakdown-amount">
                  {row.guessed ? '~' : ''}
                  {kind.format(row.amount)}
                </span>
                <span className="breakdown-share">{total > 0 ? `${Math.round((row.amount / total) * 100)}%` : '–'}</span>
              </button>
            </li>
          ))}
          {unknown.map((meal) => (
            <li key={meal.id}>
              <button type="button" className="breakdown-row is-unknown" onClick={() => onEditMeal(meal.id, kind.field)}>
                <span className="breakdown-dot is-unknown" aria-hidden="true" />
                <span className="breakdown-name">
                  {meal.name} <span className="breakdown-servings">· {kind.missing}</span>
                </span>
                <span className="breakdown-amount"><span className="breakdown-add">Add a guess</span></span>
                <span className="breakdown-share" />
              </button>
            </li>
          ))}
        </ul>

        {meals.length > 0 && <p className="breakdown-hint">Click a food to change its servings or your guess.</p>}
      </div>
    </Modal>
  )
}

export default Breakdown
