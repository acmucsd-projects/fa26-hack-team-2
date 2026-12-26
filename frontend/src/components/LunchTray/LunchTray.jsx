import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { approximately, formatMoney, formatNumber } from '../../lib/plan'
import { figureMood, play, prefersReducedMotion, shownTotals, timing, useCount, useOnChange, useSpring } from '../../lib/motion'
import { useIsDark, useIsHighContrast } from '../../lib/theme'
import { SmileySticker, StarSticker } from '../Stickers/Stickers'
import { unfold } from './unfold'
import { Water } from './water'
import './LunchTray.css'

// v2 design "Lunch tray" (low fidelity 2). Each goal is a section of a tray
// that fills from the bottom with clear water (see water.js); the empty part
// above is a lighter tint. High contrast has flat fills instead.
//   - adding food: the numbers count up at once; a dot (see Bubbles/DotFlights)
//     lands in each section (data-bubble), beside its text, and the water
//     splashes, rises and sloshes.
//   - at the goal: the water stands a little above the rim, with a glassy
//     highlight.
//   - over the goal: the water wells over the rim and down both sides, further
//     the more it's over, and a red "$4 over" tag fades in beside the name.
//   - close to the goal (CLOSE): a dark tag beside the name says what's left.
//     Text never changes size; the tag, its words and the outline carry it.
//   - protein is a minimum to reach, so it's never "over": it says "Goal met".
//   - another day: the sections drain and refill to that day, one after another.
//   - on load: the tray slides up and the sections fill in turn.
//   - a day that couldn't be loaded: empty sections with a "–", never a 0.
//   - unknown amounts: "up to 700 left", and a note under the tray; a total with
//     a student's guess in it: "~1,500".
//   - preview (while Add food is open): pointing at a food shows where it
//     would take each section: a band rises off the water to a dashed line, and
//     a label under the count says how much it adds ("+540 cal"). Past the goal
//     the label is red and says how far over, and the section gets a dashed
//     red outline. Nothing changes until it's added.
//
// variant:
//   'v2'       the low fidelity 2 tray.
//   'v3'       v3E: the same tray with a pattern in each section (stripes, dots,
//              zigzags, sprinkles, waves) and a coral fat section.
//   'lunchbox' v3C: the v3 tray as a lunchbox, with a handle, two latches and
//              stickers: a smiley on calories (its mood follows calories) and
//              a star (it shines when all three macros are hit).
//
// compact: { top, width, height } while the Add food panel is open, else null.
// The sections stack into a narrow column in that box (px, from the top left
// of the figure's place on the page), each a row: the name (and its tag) on
// the left, the count over its goal on the right. Everything else works the same. An invisible copy
// of the full-size tray keeps the figure's place, so the page doesn't move. When
// the panel closes, the sections travel back to their full places (unfold.js).

// pattern: a repeating tile, [width, height, path, line width].
const CELLS_V3 = [
  { key: 'calories', label: 'Calories', fill: 'var(--cal-fill)', big: true, pattern: [22, 22, 'M-4 4L4-4M-4 26L26-4M18 26L26 18', 7] },
  { key: 'budget', label: 'Budget', fill: 'var(--budget-fill)', big: true, pattern: [22, 40, 'M12 10h.01M0 30h.01M22 30h.01', 7] },
  { key: 'protein', label: 'Protein', fill: 'var(--protein-fill)', pattern: [12, 20, 'M-4 14L2 8L8 14L14 8L20 14', 3] },
  { key: 'carbs', label: 'Carbs', fill: 'var(--carbs-fill)', pattern: [36, 36, 'M6 9L12 5M24 6L28 12M15 20L21 22M5 27L8 33M27 30L33 26', 3] },
  { key: 'fat', label: 'Fat', fill: 'var(--fat-fill)', pattern: [16, 18, 'M-8 12C-5.3 8.7-2.7 8.7 0 12S5.3 15.3 8 12S13.3 8.7 16 12S21.3 15.3 24 12', 3] },
]

const CELLS = [
  { key: 'calories', label: 'Calories', fill: 'var(--cal-fill)', big: true },
  { key: 'budget', label: 'Budget', fill: 'var(--budget-fill)', big: true },
  { key: 'protein', label: 'Protein', fill: 'var(--protein-fill)' },
  { key: 'carbs', label: 'Carbs', fill: 'var(--carbs-fill)' },
  { key: 'fat', label: 'Fat', fill: 'var(--fat-fill)' },
]

// From this share of the goal on, a section says how much is left.
const CLOSE = 0.85

// The level a section heads for. On load and on another day it waits its
// turn (draining to empty first when the day changes); otherwise it goes
// straight there.
function useStagedLevel(level, dayKey, index) {
  const [target, setTarget] = useState(0)
  const day = useRef(null)

  useEffect(() => {
    const first = day.current === null
    const changed = day.current !== dayKey
    day.current = dayKey
    const timers = []
    const later = (value, ms) => timers.push(setTimeout(() => setTarget(value), ms))
    if (!changed || prefersReducedMotion()) later(level, 0)
    else {
      if (!first) later(0, 0)
      later(level, (first ? 260 : 360) + index * 90)
    }
    return () => timers.forEach(clearTimeout)
  }, [level, dayKey, index])

  return target
}

// The water in a section, on a canvas behind its text.
function WaterFill({ pattern, fill, level, excess, impact, preview }) {
  const canvas = useRef(null)
  const landing = useRef(null)
  const water = useRef(null)
  const dark = useIsDark()

  useEffect(() => {
    const made = new Water(canvas.current, landing.current, pattern)
    water.current = made
    return () => made.destroy()
  }, [pattern])

  // (pattern: new water has to be told its level too.)
  useEffect(() => water.current.recolor(), [dark, fill, pattern])
  useEffect(() => water.current.setLevel(level, excess), [level, excess, pattern])
  useEffect(() => water.current.setPreview(preview?.share ?? null, Boolean(preview?.over)), [preview?.share, preview?.over, pattern])
  useOnChange(impact?.n, () => water.current.land(impact.x))

  return (
    <>
      <canvas className="tray-water" ref={canvas} aria-hidden="true" />
      <span className="tray-landing" ref={landing} data-landing aria-hidden="true" />
    </>
  )
}

// High contrast: one flat color, and drops for a splash.
function FlatFill({ level: target, impact }) {
  const level = Math.max(0, Math.min(1, useSpring(target, { stiffness: 110, damping: 10, from: 0 })))
  return (
    <div className="tray-liquid" style={{ height: `${level * 100}%` }}>
      {impact?.n && level > 0.005 && (
        <span className="tray-splash" key={impact.n} aria-hidden="true">
          {[-1, -0.4, 0.4, 1].map((dx) => (
            <span key={dx} style={{ '--dx': dx }} />
          ))}
        </span>
      )}
    </div>
  )
}

function Cell({ cell, index, share, filled, dayKey, minimum, value, spoken, caption, status, impact, preview, onOpen, children }) {
  const flat = useIsHighContrast()
  const over = share > 1 && !minimum
  const tag = over || share >= CLOSE ? status : null
  const level = useStagedLevel(Math.min(Math.max(filled, 0), 1), dayKey, index)

  const tagElement = tag && (
    <span className={`tray-tag${over ? ' is-over' : ''}`} key={over ? 'over' : 'close'} aria-hidden="true">
      {tag}
    </span>
  )

  return (
    <div
      className={`tray-cell tray-${cell.key}${cell.big ? ' is-big' : ''}${over ? ' is-over' : ''}${preview ? ' is-previewing' : ''}${preview?.over ? ' is-preview-over' : ''}`}
      style={{ '--fill': cell.fill }}
      data-bubble={cell.key}
      tabIndex={0}
      role={onOpen ? 'button' : 'img'}
      onClick={onOpen && (() => onOpen(cell.key))}
      onKeyDown={(event) => {
        if (onOpen && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          onOpen(cell.key)
        }
      }}
      aria-label={`${cell.label}: ${spoken} ${caption}${tag ? `, ${tag}` : ''}`}
    >
      {!flat && <WaterFill pattern={cell.pattern} fill={cell.fill} level={level} excess={over ? Math.max(0, filled - 1) : 0} impact={impact} preview={preview} />}
      <div className="tray-cell-inner">
        {flat && <FlatFill level={level} impact={impact} />}
        {flat && preview?.share != null && (
          <div
            className={`tray-ghost${preview.over ? ' is-over' : ''}`}
            key={preview.id}
            style={{ bottom: `${level * 100}%`, height: `${Math.max(0, Math.min(preview.share, 1) - level) * 100}%` }}
            aria-hidden="true"
          />
        )}
        <div className="tray-text" aria-hidden="true">
          <span className="tray-head">
            <span className="tray-label">{cell.label}</span>
            {tagElement}
          </span>
          <span className={`tray-value${spoken.length > 6 ? ' is-long' : ''}`}>{value}</span>
          {/* Pointed at or focused, a section says what's left (unless its tag does). */}
          <span className="tray-caption">
            {preview ? (
              preview.caption
            ) : tag ? (
              caption
            ) : (
              <>
                <span className="tray-goal">{caption}</span>
                <span className="tray-left">{status}</span>
              </>
            )}
          </span>
        </div>
      </div>

      {children}
    </div>
  )
}

function LunchTray({ goals, totals, dayWord, dayKey, incoming = [], impacts = {}, preview = null, variant = 'v2', compact = null, loaded = true, onOpenBreakdown }) {
  const landed = shownTotals(totals, incoming, true) // what the water shows so far
  const tray = useRef(null)
  const wrap = useRef(null)
  const sizer = useRef(null)
  const v3 = variant !== 'v2'
  const cells = v3 ? CELLS_V3 : CELLS

  // On load it slides up into place.
  useLayoutEffect(() => {
    const rise = play(wrap.current, [{ opacity: 0, transform: 'translateY(24px)' }, {}], timing('count'))
    return () => rise?.cancel()
  }, [])

  // Unfolding from the column (see unfold.js): the invisible copy stays until
  // it's done, so the page keeps still.
  const flat = useIsHighContrast()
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
    const running = unfold(wrap.current, sizer.current, column.current, { glide: !flat })
    running.done.then(() => setUnfolding(false), () => {})
    return () => {
      interrupted.current = running.stop()
    }
  }, [unfolding, flat])

  // Folding into the column: the box narrows from its full size (or from where
  // it was, while unfolding) while the rows fade in.
  const folded = useRef(isCompact)
  useLayoutEffect(() => {
    if (folded.current === isCompact) return
    folded.current = isCompact
    if (!isCompact) return
    const full = sizer.current
    const { top, width, height } = interrupted.current ?? { top: full.offsetTop, width: full.offsetWidth, height: full.offsetHeight }
    play(wrap.current, [{ top: `${top}px`, width: `${width}px`, height: `${height}px` }, {}], timing('sheet'))
    tray.current.querySelectorAll('.tray-text').forEach((text) => play(text, [{ opacity: 0 }, { opacity: 1 }], timing('sheet')))
  }, [isCompact])

  const share = (value, goal) => (goal > 0 ? value / goal : 0)
  const grams = (n) => `${formatNumber(Math.round(n))}g`
  const cal = (n) => formatNumber(Math.round(n))
  // $24, or $24.35 when there are cents. `to`: the amount it's counting to
  // decides, so a count on its way to $24 doesn't flicker through cents.
  const money = (n, to = n) => (Math.round(to) % 100 === 0 ? `$${formatNumber(Math.round(n / 100))}` : formatMoney(Math.round(n)))

  // Where a section stands: "20g left", "$4 over"; for a minimum (protein),
  // "50g to go", then "Goal met". With an unknown amount in it (`atLeast`), what
  // was eaten is at least that, so what's left is at most that.
  const standing = (have, goal, format, minimum, atLeast) => {
    if (!(goal > 0)) return null
    const gap = Math.round(goal) - Math.round(have)
    if (minimum && gap <= 0) return 'Goal met'
    if (gap > 0) return `${atLeast ? 'up to ' : ''}${format(gap)} ${minimum ? 'to go' : 'left'}`
    if (gap === 0) return atLeast ? 'At your goal or over' : 'At your goal'
    return `${format(-gap)} over`
  }
  const counts = {
    calories: useCount(totals.calories),
    spentCents: useCount(totals.spentCents),
    proteinG: useCount(totals.proteinG),
    carbsG: useCount(totals.carbsG),
    fatG: useCount(totals.fatG),
  }
  // key: the field of `totals` (lib/plan.js) a section shows. `value` is the
  // number on its way there; `spoken` the one a screen reader gets.
  const section = (key, goal, format, minimum = false) => {
    if (!loaded) return { minimum, share: 0, filled: 0, value: '–', spoken: '–', caption: `of ${format(goal)}`, status: 'not loaded' }
    const sure = totals.sure[key]
    return {
      minimum,
      share: share(totals[key], goal),
      filled: share(landed[key], goal),
      value: approximately(format(counts[key], totals[key]), sure),
      spoken: approximately(format(totals[key]), sure),
      caption: `of ${format(goal)}`,
      status: standing(totals[key], goal, format, minimum, sure.atLeast) ?? `of ${format(goal)}`,
    }
  }
  const content = {
    calories: section('calories', goals.calories, cal),
    budget: section('spentCents', goals.budgetCents, money),
    protein: section('proteinG', goals.proteinG, grams, true),
    carbs: section('carbsG', goals.carbsG, grams),
    fat: section('fatG', goals.fatG, grams),
  }

  // preview: one serving of a food in the Add food popup,
  // { id, calories, priceCents, proteinG, carbsG, fatG } (null when unknown).
  // Each section gets { share it would reach, caption, over }; an unknown
  // amount gets no band and says so.
  const previews = {}
  if (preview && loaded) {
    const add = { calories: preview.calories, budget: preview.priceCents, protein: preview.proteinG, carbs: preview.carbsG, fat: preview.fatG }
    const have = { calories: totals.calories, budget: totals.spentCents, protein: totals.proteinG, carbs: totals.carbsG, fat: totals.fatG }
    const goal = { calories: goals.calories, budget: goals.budgetCents, protein: goals.proteinG, carbs: goals.carbsG, fat: goals.fatG }
    const format = { calories: (n) => `${cal(n)} cal`, budget: (n) => money(n), protein: grams, carbs: grams, fat: grams }
    for (const key of Object.keys(add)) {
      const amount = add[key]
      if (amount == null) {
        previews[key] = { id: preview.id, share: null, caption: key === 'budget' ? 'price unknown' : 'amount unknown', over: false }
        continue
      }
      const after = have[key] + amount
      const past = goal[key] > 0 && after > goal[key]
      const over = past && !content[key].minimum
      previews[key] = {
        id: preview.id,
        share: share(after, goal[key]),
        over,
        caption: `+${format[key](amount)}${over ? ` · ${format[key](after - goal[key])} over` : past ? ' · goal met' : ''}`,
      }
    }
  }

  const lunchbox = variant === 'lunchbox'
  const macroMoods = ['protein', 'carbs', 'fat'].map((key) => figureMood('macro', content[key].minimum ? Math.min(content[key].share, 1) : content[key].share))
  const caloriesMood = figureMood('main', content.calories.share)
  // Stickers on the lunchbox: a smiley on calories, a star between budget and fat.
  const stickers = {
    calories: lunchbox && (
      <SmileySticker
        className="tray-sticker-smiley"
        mood={caloriesMood}
        label={`Calories: ${{ happy: 'on track', worried: 'close to the goal', sad: 'over the goal' }[caloriesMood]}`}
      />
    ),
    budget: lunchbox && (
      <StarSticker className="tray-sticker-star" shining={macroMoods.every((mood) => mood === 'joy')} />
    ),
  }

  const trayElement = (
    <div className={`tray${v3 ? ' is-v3' : ''}`} ref={tray} role="group" aria-label={`Your day ${dayWord}`}>
      {cells.map((cell, index) => (
        <Cell
          key={cell.key}
          cell={cell}
          index={index}
          dayKey={dayKey}
          impact={impacts[cell.key]}
          preview={previews[cell.key]}
          onOpen={loaded ? onOpenBreakdown : undefined}
          {...content[cell.key]}
        >
          {stickers[cell.key]}
        </Cell>
      ))}
    </div>
  )

  const missing = Math.max(totals.unknown.calories, totals.unknown.macros)
  const note = missing > 0 && (
    <p className="tray-note">
      Nutrition isn&apos;t fully known for {missing} of {totals.count} {totals.count === 1 ? 'item' : 'items'}, so what&apos;s missing isn&apos;t
      counted.
    </p>
  )
  const wrapClass = `tray-wrap${lunchbox ? ' is-lunchbox' : ''}`

  return (
    <>
      {/* First, so the page measures this one while the real tray isn't at its full size. */}
      {(compact || unfolding) && (
        <div className={`${wrapClass} is-sizer`} ref={sizer} aria-hidden="true">
          <div className={lunchbox ? 'lunchbox' : undefined}>
            <div className="tray" />
          </div>
          {note}
        </div>
      )}
      <div className={`${wrapClass}${compact ? ' is-compact' : unfolding ? ' is-unfolding' : ''}`} ref={wrap} style={compact ?? undefined}>
        {lunchbox ? (
          <div className="lunchbox">
            <span className="lunchbox-handle" aria-hidden="true" />
            <span className="lunchbox-latch is-left" aria-hidden="true" />
            <span className="lunchbox-latch is-right" aria-hidden="true" />
            {trayElement}
          </div>
        ) : (
          trayElement
        )}
        {note}
      </div>
    </>
  )
}

export default LunchTray
