import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { approximately, formatMoney, formatNumber } from '../../lib/plan'
import { play, prefersReducedMotion, shownTotals, timing, useCount } from '../../lib/motion'
import { useIsHighContrast } from '../../lib/theme'
import smileSticker from '../../assets/stickers/smile.svg'
import starSticker from '../../assets/stickers/star.svg'
import OverSticker from '../OverSticker/OverSticker'
import { unfold } from './unfold'
import './LunchBox.css'

// The day as a lunch box: one compartment per goal, whose "food" rises like
// water as you get closer to it. Over the budget, its compartment gets a red
// outline and a sticker saying by how much.
//   - adding food: the numbers count up at once, and a dot (see DotFlights)
//     flies into each compartment (data-bubble), which then rises.
//   - pointed at or focused, a compartment says what's left in place of the
//     goal; a click opens its breakdown.
//   - a day that couldn't be loaded: empty compartments with a "–", never a 0.
//   - a total with a student's guess in it: "~1,500".
//   - preview (while Add food is open): pointing at a food shows where it would
//     take each compartment: a band up to a dashed line, and a label with what
//     it adds ("+540 cal"). Nothing changes until it's added.
//
// compact: { top, width, height } while the Add food panel is open, else null.
// The compartments stack into a narrow column in that box (px, from the top left
// of the lunch box's place on the page), each a row: the name on the left, the
// count over its goal on the right. An invisible copy of the full-size box keeps
// its place, so the page doesn't move. When the panel closes, the compartments
// travel back to their full places (unfold.js).

//   tone="ink"   -> navy numbers (for the lighter colors)
//   tone="light" -> white numbers (for the darker colors)
const TOP = [
  { key: 'calories', fill: 'var(--cal-fill)', pattern: 'stripes', size: 'lg', tone: 'ink' },
  { key: 'budget', fill: 'var(--budget-fill)', pattern: 'dots', size: 'md', tone: 'light' },
]
const BOTTOM = [
  { key: 'protein', fill: 'var(--protein-fill)', pattern: 'zigzag', size: 'sm', tone: 'light' },
  { key: 'carbs', fill: 'var(--carbs-fill)', pattern: 'sprinkles', size: 'sm', tone: 'ink' },
  { key: 'fat', fill: 'var(--fat-fill)', pattern: 'waves', size: 'sm', tone: 'ink' },
]

// From 0 (empty) to 1 (full).
const clamp = (share) => Math.min(Math.max(share, 0), 1)

// A quick "boing" when a compartment's amount changes: it grows a little,
// dips, and settles. (play() skips it when "reduce motion" is on.)
const POP = [
  { transform: 'scale(1)' },
  { transform: 'scale(1.045)', offset: 0.35 },
  { transform: 'scale(0.985)', offset: 0.7 },
  { transform: 'scale(1)' },
]

// `level`: how full it is. `share`: how much of the goal is used (can pass 1).
function Compartment({ box, level: target, over = false, value, spoken, goalText, status, preview, onOpen, children }) {
  // It fills up from empty when the page opens.
  const [level, setLevel] = useState(0)
  const boxRef = useRef(null)
  const lastTarget = useRef(null)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setLevel(target))
    // Pop when the amount changes, but not when the page first fills up.
    if (lastTarget.current !== null && lastTarget.current !== target) {
      play(boxRef.current, POP, { duration: 420, easing: 'ease-out', delay: 120 })
    }
    lastTarget.current = target
    return () => cancelAnimationFrame(frame)
  }, [target])

  return (
    <div
      className={`compartment compartment-${box.size}${preview?.over ? ' is-preview-over' : ''}`}
      style={{ '--fill': box.fill, '--level': level }}
      data-bubble={box.key}
      tabIndex={0}
      role={onOpen ? 'button' : 'img'}
      onClick={onOpen && (() => onOpen(box.key))}
      onKeyDown={(event) => {
        if (onOpen && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          onOpen(box.key)
        }
      }}
      aria-label={`${box.key}: ${spoken} ${goalText}, ${status}`}
    >
      <div ref={boxRef} className={`compartment-box compartment-pattern-${box.pattern}${over ? ' compartment-over' : ''}`}>
        {/* the preview goes first, so the real food covers its lower part */}
        {preview?.share != null && clamp(preview.share) > target && (
          <div className="compartment-ghost" key={preview.id} style={{ '--to': Math.max(level, clamp(preview.share)) }} />
        )}
        <div className="compartment-fill" />
        <div className={`compartment-label compartment-label-${box.tone}`} aria-hidden="true">
          <span className="compartment-name">{box.key}</span>
          <span className="compartment-value">{value}</span>
          <span className={`compartment-goal${preview ? ' is-preview' : ''}`}>
            {preview ? (
              preview.caption
            ) : (
              <>
                <span className="compartment-goal-text">{goalText}</span>
                <span className="compartment-left-text">{status}</span>
              </>
            )}
          </span>
        </div>
      </div>
      {children}
    </div>
  )
}

const cal = (n) => formatNumber(Math.round(n))
const grams = (n) => `${formatNumber(Math.round(n))}g`
const money = (n) => formatMoney(Math.round(n))

// The field of `totals` (lib/plan.js) and of `goals` behind each compartment.
// `minimum`: protein is a goal to reach, so it's never "over".
const FIGURES = {
  calories: { total: 'calories', goal: 'calories', format: cal, unit: ' cal' },
  budget: { total: 'spentCents', goal: 'budgetCents', added: 'priceCents', format: money },
  protein: { total: 'proteinG', goal: 'proteinG', format: grams, minimum: true },
  carbs: { total: 'carbsG', goal: 'carbsG', format: grams },
  fat: { total: 'fatG', goal: 'fatG', format: grams },
}

// Where a compartment stands: "20g left", "$4.00 over"; for a minimum "50g to
// go", then "goal met". With an unknown amount in it (`atLeast`), what was eaten
// is at least that, so what's left is at most that.
function standing(have, goal, { format, unit = '', minimum }, atLeast) {
  const gap = Math.round(goal) - Math.round(have)
  if (minimum && gap <= 0) return 'goal met'
  if (gap >= 0) return `${atLeast ? 'up to ' : ''}${format(gap)}${unit} ${minimum ? 'to go' : 'left'}`
  return `${format(-gap)}${unit} over`
}

// One serving of the food pointed at in Add food: { id, calories, priceCents,
// proteinG, carbsG, fatG } (null when unknown). An unknown amount gets no band
// and says so.
function previewOf(food, key, have, goal) {
  const { total, added = total, format, unit = '', minimum } = FIGURES[key]
  const amount = food[added]
  if (amount == null) return { id: food.id, share: null, caption: key === 'budget' ? 'price unknown' : 'amount unknown', over: false }
  const after = have + amount
  const past = goal > 0 && after > goal
  const over = past && !minimum
  const news = over ? ` · ${format(after - goal)} over` : past ? ' · goal met' : ''
  return { id: food.id, share: goal > 0 ? after / goal : 0, over, caption: `+${format(amount)}${unit}${news}` }
}

function LunchBox({ goals, totals, dayWord, incoming = [], preview = null, compact = null, loaded = true, onOpenBreakdown }) {
  const landed = shownTotals(totals, incoming) // what the compartments show so far
  const wrap = useRef(null)
  const sizer = useRef(null)

  // On load it slides up into place.
  useLayoutEffect(() => {
    const rise = play(wrap.current, [{ opacity: 0, transform: 'translateY(24px)' }, {}], timing('count'))
    return () => rise?.cancel()
  }, [])

  // Unfolding from the column (see unfold.js): the invisible copy stays until
  // it's done, so the page keeps still.
  const plates = useIsHighContrast()
  const isCompact = Boolean(compact)
  const [wasCompact, setWasCompact] = useState(isCompact)
  const [unfolding, setUnfolding] = useState(false)
  if (wasCompact !== isCompact) {
    setWasCompact(isCompact)
    setUnfolding(!isCompact && !prefersReducedMotion())
  }
  const column = useRef(compact) // its last box
  useLayoutEffect(() => {
    if (compact) column.current = compact
  }, [compact])
  const interrupted = useRef(null)
  useLayoutEffect(() => {
    if (!unfolding) return undefined
    const running = unfold(wrap.current, sizer.current, column.current, { glide: !plates })
    running.done.then(() => setUnfolding(false), () => {})
    return () => {
      interrupted.current = running.stop()
    }
  }, [unfolding, plates])

  // Folding into the column: the box narrows from its full size (or from where
  // it was, while unfolding) while the rows fade in.
  const folded = useRef(isCompact)
  useLayoutEffect(() => {
    if (folded.current === isCompact) return
    folded.current = isCompact
    if (!isCompact) return
    const full = sizer.current
    const { top, width, height } = interrupted.current ?? { top: full.offsetTop, width: full.offsetWidth, height: full.offsetHeight }
    play(wrap.current, [{ top: `${top}px`, width: `${width}px`, height: `${height}px` }, {}], timing('fold', 'in-out'))
    wrap.current.querySelectorAll('.compartment-label').forEach((label) => play(label, [{ opacity: 0 }, { opacity: 1 }], timing('fold')))
  }, [isCompact])

  const counts = {
    calories: useCount(totals.calories),
    spentCents: useCount(totals.spentCents),
    proteinG: useCount(totals.proteinG),
    carbsG: useCount(totals.carbsG),
    fatG: useCount(totals.fatG),
  }

  // `value` is the number on its way there; `spoken` the one a screen reader gets.
  const compartment = (box, sticker) => {
    const figure = FIGURES[box.key]
    const { total, format, unit = '', minimum } = figure
    const goal = goals[figure.goal]
    const goalText = goal > 0 ? `of ${format(goal)}${unit}` : 'no goal set'
    if (!loaded) return <Compartment key={box.key} box={box} level={0} value="–" spoken="–" goalText={goalText} status="not loaded" />
    const sure = totals.sure[total]
    return (
      <Compartment
        key={box.key}
        box={box}
        level={goal > 0 ? clamp(landed[total] / goal) : 0}
        over={box.key === 'budget' && goal > 0 && totals[total] > goal}
        value={approximately(format(counts[total]), sure)}
        spoken={approximately(format(totals[total]), sure)}
        goalText={goalText}
        status={goal > 0 ? standing(totals[total], goal, { format, unit, minimum }, sure.atLeast) : goalText}
        preview={preview && previewOf(preview, box.key, totals[total], goal)}
        onOpen={onOpenBreakdown}
      >
        {sticker}
      </Compartment>
    )
  }

  const overCents = loaded && goals.budgetCents > 0 ? totals.spentCents - goals.budgetCents : 0
  const stickers = {
    calories: <img className="lunchbox-sticker lunchbox-sticker-smile" src={smileSticker} alt="" />,
    budget: overCents > 0 && (
      <OverSticker className="lunchbox-sticker lunchbox-sticker-over" tilt={-8}>
        +{money(overCents)}
      </OverSticker>
    ),
    carbs: <img className="lunchbox-sticker lunchbox-sticker-star" src={starSticker} alt="" />,
  }

  return (
    <>
      {/* First, so the page measures this one while the real box isn't at its full size. */}
      {(compact || unfolding) && (
        <div className="lunchbox-wrap is-sizer" ref={sizer} aria-hidden="true">
          <div className="lunchbox">
            <div className="lunchbox-frame" />
          </div>
        </div>
      )}
      <div className={`lunchbox-wrap${compact ? ' is-compact' : unfolding ? ' is-unfolding' : ''}`} ref={wrap} style={compact ?? undefined}>
        <div className="lunchbox" role="group" aria-label={`Your day ${dayWord}`}>
          <svg className="lunchbox-handle" viewBox="0 0 220 44" fill="none" aria-hidden="true">
            <path
              d="M14 44V22C14 17.7565 15.6857 13.6869 18.6863 10.6863C21.6869 7.68571 25.7565 6 30 6H190C194.243 6 198.313 7.68571 201.314 10.6863C204.314 13.6869 206 17.7565 206 22V44"
              strokeWidth="11"
              strokeLinecap="round"
            />
          </svg>
          <span className="lunchbox-latch lunchbox-latch-left" />
          <span className="lunchbox-latch lunchbox-latch-right" />

          <div className="lunchbox-frame">
            <div className="lunchbox-tray">
              <div className="lunchbox-row lunchbox-row-top">{TOP.map((box) => compartment(box, stickers[box.key]))}</div>
              <div className="lunchbox-row lunchbox-row-bottom">{BOTTOM.map((box) => compartment(box, stickers[box.key]))}</div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

export default LunchBox
