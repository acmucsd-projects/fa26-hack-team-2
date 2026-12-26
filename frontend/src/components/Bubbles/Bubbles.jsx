import { useEffect, useId, useRef, useState } from 'react'
import { formatMoney, formatNumber } from '../../lib/plan'
import MorphBubble from './MorphBubble'
import { MacroLegend, MacroRingsFigure } from './MacroRings'
import { macroSize, morphSize } from './geometry'
import './Bubbles.css'

// Today at a glance:
//   - calories and budget are bubbles that turn into rings while hovered or
//     focused (see MorphBubble). Clicking one keeps it as a ring and opens a
//     card with the meal-by-meal breakdown; Escape or a click elsewhere closes it.
//   - macros are always three nested rings with a legend (see MacroRings).
//   - over 100%, a bubble looks strained and shows a red "+ amount" badge
//     (see MorphBubble).
//   - `incoming` is food whose dot is still flying in (see DotFlights); it is
//     left out until it lands.
//
// Telling them apart without color: calories are striped, budget is dotted,
// each bubble has its name curved along its edge, and each macro ring has
// its letter on it and a matching row in the legend.

const CALORIES_RADIUS = 100
const BUDGET_RADIUS = 88
const BASE = morphSize(CALORIES_RADIUS) // the calories bubble fills its column
const widthOf = (size) => (size / BASE) * 100

// Where each breakdown card sits, as a share of the bubbles area.
const CARD_SPOTS = {
  calories: { left: '44%', top: '0%' },
  budget: { left: '0%', top: '0%' },
}

// The two textures. "light" sits on strong colors, "dark" on pale tracks.
function Textures({ id }) {
  return (
    <svg className="bubbles-defs" aria-hidden="true" focusable="false">
      <defs>
        <pattern id={`${id}-stripes-light`} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="14" fill="rgba(255, 255, 255, 0.34)" />
        </pattern>
        <pattern id={`${id}-stripes-dark`} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="5" height="14" fill="rgba(36, 59, 107, 0.12)" />
        </pattern>
        <pattern id={`${id}-dots-light`} width="17" height="17" patternUnits="userSpaceOnUse">
          <circle cx="8.5" cy="8.5" r="3.4" fill="rgba(255, 255, 255, 0.46)" />
        </pattern>
        <pattern id={`${id}-dots-dark`} width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="6" cy="6" r="2.2" fill="rgba(36, 59, 107, 0.16)" />
        </pattern>
        {/* Soft blur for the red glow behind a bubble that's over 100%. */}
        <filter id={`${id}-glow`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>
    </svg>
  )
}

function CardRow({ label, value, strong = false }) {
  return (
    <div className={`bubble-popup-row${strong ? ' bubble-popup-row-strong' : ''}`}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  )
}

function mealRows(meals, valueOf) {
  const shown = meals.slice(0, 3)
  return (
    <>
      {shown.map((meal) => (
        <CardRow key={meal.id} label={`${meal.name} · ${meal.locationName}`} value={valueOf(meal)} />
      ))}
      {meals.length > shown.length && <CardRow label={`+ ${meals.length - shown.length} more`} value="" />}
      {meals.length === 0 && <p className="bubble-popup-note">Nothing planned yet.</p>}
    </>
  )
}

// Food whose dot hasn't landed yet isn't counted, so each bubble grows when
// its dot arrives rather than when the food is added.
function withoutIncoming(totals, incoming) {
  const pending = (kind, amount) =>
    incoming.reduce((sum, flight) => sum + (flight.landed[kind] ? 0 : (amount(flight) ?? 0)), 0)
  return {
    ...totals,
    calories: totals.calories - pending('calories', (f) => f.calories),
    spentCents: totals.spentCents - pending('budget', (f) => f.cents),
  }
}

function Bubbles({ goals, totals: allTotals, meals, weekSpentCents, weekTitle, dayWord, incoming = [], onOpenBreakdown }) {
  const totals = withoutIncoming(allTotals, incoming)
  const id = useId().replace(/:/g, '')
  const container = useRef(null)
  const [hovered, setHovered] = useState(null)
  const [pinned, setPinned] = useState(null)
  const [macro, setMacro] = useState(null)

  // Close a pinned card with Escape or a click anywhere else.
  useEffect(() => {
    if (!pinned) return undefined
    const onKey = (event) => event.key === 'Escape' && setPinned(null)
    const onPointer = (event) => !container.current?.contains(event.target) && setPinned(null)
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [pinned])

  const caloriesShare = goals.calories > 0 ? totals.calories / goals.calories : 0
  const budgetShare = goals.budgetCents > 0 ? totals.spentCents / goals.budgetCents : 0
  const caloriesLeft = goals.calories - totals.calories
  const moneyLeft = goals.budgetCents - totals.spentCents
  const macrosKnown = totals.count === 0 || totals.unknown.macros < totals.count

  const cards = {
    calories: (
      <>
        <p className="bubble-popup-big">
          {formatNumber(totals.calories)} <span>of {formatNumber(goals.calories)} cal</span>
        </p>
        {mealRows(meals, (meal) => (meal.calories === null ? 'unknown' : `${formatNumber(meal.calories * meal.servings)} cal`))}
        <hr />
        <CardRow strong label={caloriesLeft >= 0 ? `Left ${dayWord}` : `Over ${dayWord}`} value={`${formatNumber(Math.abs(caloriesLeft))} cal`} />
        {totals.unknown.calories > 0 && (
          <p className="bubble-popup-note">
            {totals.unknown.calories} planned {totals.unknown.calories === 1 ? 'item has' : 'items have'} no calorie data, so the real total is higher.
          </p>
        )}
      </>
    ),
    budget: (
      <>
        <p className="bubble-popup-big">
          {formatMoney(totals.spentCents)} <span>of {formatMoney(goals.budgetCents)}</span>
        </p>
        {mealRows(meals, (meal) => (meal.priceCents === null ? 'unknown' : formatMoney(meal.priceCents * meal.servings)))}
        <hr />
        <CardRow strong label={moneyLeft >= 0 ? `Left ${dayWord}` : `Over ${dayWord}`} value={formatMoney(Math.abs(moneyLeft))} />
        <CardRow label={weekTitle} value={`${formatMoney(weekSpentCents)} / ${formatMoney(goals.budgetCents * 7)}`} />
      </>
    ),
  }

  const shared = (key) => ({
    active: hovered === key || pinned === key,
    pinned: pinned === key,
    dimmed: Boolean(pinned) && pinned !== key,
    onEnter: () => setHovered(key),
    onLeave: () => setHovered((current) => (current === key ? null : current)),
    // With a breakdown to open (the page gives one), a click opens it;
    // otherwise it pins the ring and its card, as before.
    onToggle: () => (onOpenBreakdown ? onOpenBreakdown(key) : setPinned((current) => (current === key ? null : key))),
  })

  return (
    <div className={`bubbles${pinned ? ' has-pinned' : ''}`} ref={container}>
      <Textures id={id} />
      <div className="bubbles-stage">
        <div className="bubbles-grid">
          <MorphBubble
            id={`${id}-calories`}
            name="Calories"
            radius={CALORIES_RADIUS}
            widthPercent={widthOf(morphSize(CALORIES_RADIUS))}
            bubbleColor="color-mix(in oklab, var(--cal) 40%, var(--bg-card))"
            fillColor="var(--cal)"
            trackColor="color-mix(in oklab, var(--cal) 25%, transparent)"
            texture={`${id}-stripes`}
            share={caloriesShare}
            innerDirection={[0.62, -0.4]}
            ringValue={formatNumber(totals.calories)}
            ringCaption={`of ${formatNumber(goals.calories)} cal`}
            over={caloriesLeft < 0}
            overLabel={caloriesLeft < 0 ? `+${formatNumber(-caloriesLeft)} cal` : null}
            glow={`${id}-glow`}
            ariaLabel={`Calories: ${formatNumber(totals.calories)} of ${formatNumber(goals.calories)}. Striped bubble. Press to see the breakdown.`}
            {...shared('calories')}
          />
          <MorphBubble
            id={`${id}-budget`}
            name="Budget"
            radius={BUDGET_RADIUS}
            widthPercent={widthOf(morphSize(BUDGET_RADIUS))}
            bubbleColor="color-mix(in oklab, var(--budget) 40%, var(--bg-card))"
            fillColor="var(--budget)"
            trackColor="color-mix(in oklab, var(--budget) 25%, transparent)"
            texture={`${id}-dots`}
            share={budgetShare}
            innerDirection={[0.2, 0.5]}
            ringValue={formatMoney(totals.spentCents)}
            ringCaption={`of ${formatMoney(goals.budgetCents)}`}
            over={moneyLeft < 0}
            overLabel={moneyLeft < 0 ? `+${formatMoney(-moneyLeft)}` : null}
            glow={`${id}-glow`}
            ariaLabel={`Budget: ${formatMoney(totals.spentCents)} of ${formatMoney(goals.budgetCents)}. Dotted bubble. Press to see the breakdown.`}
            {...shared('budget')}
          />
          <div className={`macro-figure${pinned ? ' is-dimmed' : ''}`}>
            <MacroRingsFigure
              goals={goals}
              totals={totals}
              known={macrosKnown}
              highlighted={macro}
              onHighlight={setMacro}
              onOpen={onOpenBreakdown}
              widthPercent={widthOf(macroSize())}
            />
          </div>
          <MacroLegend
            goals={goals}
            totals={totals}
            known={macrosKnown}
            unknownCount={totals.unknown.macros}
            highlighted={macro}
            onHighlight={setMacro}
            onOpen={onOpenBreakdown}
          />
        </div>

        {pinned && (
          <div className="bubble-popup" style={CARD_SPOTS[pinned]} aria-live="polite">
            <span className="bubble-popup-tag">{pinned === 'calories' ? 'Calories' : 'Budget'}</span>
            {cards[pinned]}
          </div>
        )}
      </div>
    </div>
  )
}

export default Bubbles
