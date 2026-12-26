import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import GlassSegmented from '../Glass/GlassSegmented'
import GlassSlider from '../Glass/GlassSlider'
import Modal from '../Modal/Modal'
import Row from '../Row/Row'
import QuantityControls from '../QuantityControls/QuantityControls'
import { approximately, formatMoney, formatNumber, totals as sumOf } from '../../lib/plan'
import { searchMenus } from '../../api/menus'
import { play, timing, useCount, useReorder } from '../../lib/motion'
import { SmileySticker } from '../Stickers/Stickers'
import './MealList.css'
import './Receipt.css'

// The meals planned for the selected day (the "recent meals" spot in the
// designs). Hovering a meal (or tabbing to it) shows − / + / remove right on
// the row; clicking it opens the full edit popup. On touch screens, which
// have no hover, the controls sit under each row instead.

// Hover intent, so the controls follow what the user means:
//   - brushing past (under SHOW_AFTER_MS): nothing appears
//   - passing through (under ENGAGED_AFTER_MS): they appear, then go as soon
//     as the pointer leaves
//   - resting on the row, or using a control: they stay LINGER_MS after the
//     pointer leaves, so a small slip off the row doesn't hide them
const SHOW_AFTER_MS = 150
const ENGAGED_AFTER_MS = 700
const LINGER_MS = 1000

function MealRow({ meal, highlighted, unsaved, receipt, onOpen, onIncrease, onDecrease, onRemove }) {
  const [showing, setShowing] = useState(false)
  const timer = useRef(null)
  const enteredAt = useRef(0)
  const engaged = useRef(false)
  const hovered = useRef(false)

  const later = (callback, ms) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(callback, ms)
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  function enter() {
    hovered.current = true
    enteredAt.current = performance.now()
    engaged.current = false
    later(() => setShowing(true), SHOW_AFTER_MS)
  }

  function leave() {
    hovered.current = false
    const stayed = engaged.current || performance.now() - enteredAt.current >= ENGAGED_AFTER_MS
    later(() => setShowing(false), stayed ? LINGER_MS : 0)
  }

  // Keyboard: tabbing into the row shows the controls (a mouse click doesn't
  // count, since it doesn't set :focus-visible); tabbing out hides them.
  function focus(event) {
    if (!event.target.matches(':focus-visible')) return
    engaged.current = true
    clearTimeout(timer.current)
    setShowing(true)
  }

  function blur(event) {
    if (event.currentTarget.contains(event.relatedTarget) || hovered.current) return
    later(() => setShowing(false), LINGER_MS)
  }

  return (
    <div
      data-meal-id={meal.id}
      className={`meal-row${receipt ? ' receipt-row' : ''}${showing ? ' is-showing' : ''}${highlighted ? ' meal-new' : ''}`}
      onMouseEnter={enter}
      onMouseLeave={leave}
      onFocus={focus}
      onBlur={blur}
    >
      {receipt ? (
        <ReceiptLine meal={meal} unsaved={unsaved} onClick={onOpen} />
      ) : (
        <Row
          label={
            <>
              {meal.servings === 1 ? meal.name : `${meal.name} × ${meal.servings}`}
              {meal.custom && <span className="meal-custom">custom</span>}
              {unsaved && <span className="meal-unsaved">Not saved</span>}
            </>
          }
          detail={detail(meal)}
          onClick={onOpen}
        />
      )}
      {/* Using a control counts as intent, so they linger after the pointer leaves. */}
      <div className="meal-row-controls" onPointerDown={() => (engaged.current = true)}>
        <QuantityControls
          name={meal.name}
          servings={meal.servings}
          canDecrease={meal.servings > 1}
          onDecrease={() => onDecrease(meal.id)}
          onIncrease={() => onIncrease(meal.id)}
          onRemove={() => onRemove(meal.id)}
        />
      </div>
    </div>
  )
}


// A guessed value (lib/guesses.js) shows with "~" and a "guess" tag.
const GuessTag = () => <span className="meal-guess">guess</span>

function caloriesText(meal, unknownText = 'cal unknown') {
  if (meal.calories == null) return unknownText
  const text = `${formatNumber(meal.calories * meal.servings)} cal`
  return meal.guessed?.calories ? `~${text}` : text
}

// ---- the receipt (design v3E: the receipt replaces the meal list) ----

// Lines a long receipt shows on the page (the latest ones, where new food
// appears); the rest are in the focused view.
const RECEIPT_LINES = 3

// 15.00, like a till receipt (no $ on the item lines).
const till = (cents) => (cents / 100).toFixed(2)

function ReceiptLine({ meal, unsaved, onClick }) {
  const price = meal.priceCents == null ? '--.--' : approximately(till(meal.priceCents * meal.servings), { guess: meal.guessed?.priceCents })
  const where = meal.custom ? 'Your food' : meal.locationName
  const calories = caloriesText(meal)
  return (
    <button type="button" className="receipt-line" onClick={onClick}>
      <span className="receipt-line-top">
        <span className="receipt-name">
          {meal.servings > 1 && <span className="receipt-qty">{meal.servings} × </span>}
          {meal.name}
        </span>
        <span className="receipt-price">{price}</span>
      </span>
      <span className="receipt-sub">
        {where ? `${where} · ` : ''}
        {calories}
        {meal.guessed?.calories && ' (guess)'}
        {unsaved && <span className="receipt-unsaved"> · NOT SAVED</span>}
      </span>
    </button>
  )
}

// `known`: false when the day couldn't be loaded, so there are no totals to give.
// `planned`: a day still to come. With an unknown price what's left is "UP TO",
// and the last line says how many. The numbers count to their new value.
function ReceiptTotals({ totals, known, planned, budgetCents, dayWord }) {
  const { calories, spentCents, unknown, sure } = totals
  const left = budgetCents - spentCents
  const over = left < 0
  const { atLeast } = sure.spentCents
  const [caloriesNow, spentNow, leftNow] = [useCount(calories), useCount(spentCents), useCount(left)]
  const missing = [unknown.price > 0 && `${unknown.price} WITHOUT A PRICE`, unknown.calories > 0 && `${unknown.calories} WITHOUT CALORIES`].filter(Boolean)
  return (
    <div className="receipt-totals">
      <p className="receipt-total">
        <span>
          {planned ? 'PLANNED' : 'TOTAL'} · {known ? approximately(formatNumber(caloriesNow), sure.calories) : '–'} CAL
        </span>
        <span>{known ? approximately(formatMoney(Math.round(spentNow)), sure.spentCents) : '–'}</span>
      </p>
      <p className="receipt-budget">
        <span>DAILY BUDGET</span>
        <span>{formatMoney(budgetCents)}</span>
      </p>
      <p className={`receipt-left${over && known ? ' is-over' : ''}`}>
        <span>
          {over && known ? 'OVER' : 'LEFT'} {dayWord.toUpperCase()}
        </span>
        <span>{known ? `${!over && atLeast ? 'UP TO ' : ''}${approximately(formatMoney(Math.abs(Math.round(leftNow))), sure.spentCents)}` : '–'}</span>
      </p>
      {missing.length > 0 && <p className="receipt-unknown">{missing.join(' · ')}</p>}
    </div>
  )
}

// "$4.50", or "~$4.50" when it's a guess.
function priceText(meal, unknownText = 'price unknown') {
  if (meal.priceCents == null) return unknownText
  return approximately(formatMoney(meal.priceCents * meal.servings), { guess: meal.guessed?.priceCents })
}

function detail(meal) {
  return (
    <>
      {priceText(meal)} · {caloriesText(meal)}
      {(meal.guessed?.priceCents || meal.guessed?.calories) && <GuessTag />}
    </>
  )
}

// ---- the full receipt, in a focused view ----
//
// Opens from a long receipt ("View full receipt", or a click on the paper). It
// lifts out of its spot like the other popups and shows every item, still
// editable, in order, grouped by dining hall (with subtotals), or priciest
// first. The lines slide to their places in the new order. The header and
// totals stay put while the lines scroll.

const RECEIPT_SORTS = [
  { id: 'order', label: 'In order' },
  { id: 'hall', label: 'By hall' },
  { id: 'price', label: 'Priciest' },
]

const lineCost = (meal) => (meal.priceCents == null ? -1 : meal.priceCents * meal.servings)

function ReceiptView({ receipt, meals, renderRow, onClose }) {
  const [sort, setSort] = useState('order')
  const lines = useRef(null)
  useReorder(lines, '.receipt-row')
  let body
  if (sort === 'hall') {
    const subtotal = (list) => {
      const { spentCents, sure } = sumOf(list)
      return approximately(till(spentCents), sure.spentCents)
    }
    const groups = new Map()
    for (const meal of meals) {
      const hall = meal.custom ? 'Your foods' : meal.locationName || 'Other'
      if (!groups.has(hall)) groups.set(hall, [])
      groups.get(hall).push(meal)
    }
    body = [...groups].map(([hall, list]) => (
      <div key={hall} className="receipt-group">
        <p className="receipt-group-head">
          <span>{hall.toUpperCase()}</span>
          <span className="receipt-leader" aria-hidden="true" />
          <span>{subtotal(list)}</span>
        </p>
        {list.map(renderRow)}
      </div>
    ))
  } else {
    const list = sort === 'price' ? [...meals].sort((a, b) => lineCost(b) - lineCost(a)) : meals
    body = list.map(renderRow)
  }
  return (
    <Modal
      title={receipt.title}
      subtitle={`${receipt.date} · ${meals.length} ${meals.length === 1 ? 'ITEM' : 'ITEMS'}`}
      className="modal-receipt modal-sheet"
      onClose={onClose}
    >
      <GlassSegmented className="receipt-sort" label="Order the receipt" options={RECEIPT_SORTS} value={sort} onChange={setSort} />
      <div className="receipt-view-lines" ref={lines} data-scroll-edge>
        {body}
      </div>
      <ReceiptTotals {...receipt} />
    </Modal>
  )
}

// ---- guesses for unknown prices, calories and macros ----
//
// Styled like Daily goals in Settings: one row per value with its colour dot
// and − / + (or type a number), a slider for calories, and one-tap values from
// similar menu items. All for one serving; whole numbers (it's a guess).

const GUESSES = [
  { key: 'priceCents', label: 'Price', unit: '', step: 25, max: 100000, color: 'var(--budget)', money: true },
  { key: 'calories', label: 'Calories', unit: 'cal', step: 10, max: 5000, slider: 1500, color: 'var(--cal)' },
  { key: 'proteinG', label: 'Protein', unit: 'g', step: 1, max: 500, color: 'var(--protein)' },
  { key: 'carbsG', label: 'Carbs', unit: 'g', step: 1, max: 800, color: 'var(--carbs)' },
  { key: 'fatG', label: 'Fat', unit: 'g', step: 1, max: 500, color: 'var(--fat)' },
]

// The values this meal can take a guess for: unknown ones, and ones already guessed.
const guessable = (meal) => GUESSES.filter((field) => meal[field.key] == null || meal.guessed?.[field.key])

// What a menu item says for one of those values.
const menuValue = (item, key) => (key === 'priceCents' ? item.priceCents : item.nutrition?.[key]) ?? null

const nameWords = (text) => new Set(String(text ?? '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2))

// Up to 3 menu items like this meal that do know the missing values: from its
// station (or, for your own food, matching its longest word), most words in
// common with its name first.
function useSimilarItems(meal, fields) {
  const [items, setItems] = useState([])
  const keys = fields.map((f) => f.key).join()
  useEffect(() => {
    const longest = [...nameWords(meal.name)].sort((a, b) => b.length - a.length)[0]
    const q = meal.stationName || longest
    if (!q) return undefined
    const wanted = keys.split(',')
    const controller = new AbortController()
    searchMenus({ q, limit: 40 }, controller.signal)
      .then((data) => {
        const mine = nameWords(meal.name)
        const shared = (item) => [...nameWords(item.name)].filter((w) => mine.has(w)).length
        // Drinks for a drink, food for food: the meal's own menu entry says which.
        const self = data.items.find((item) => item.name === meal.name)
        const kind = (item) => (self ? Number(item.beverage === self.beverage) : 0)
        const seen = new Set()
        const ranked = data.items
          .filter((item) => item.name !== meal.name && wanted.some((k) => menuValue(item, k) != null))
          .filter((item) => !seen.has(item.name) && seen.add(item.name))
          .sort(
            (a, b) =>
              kind(b) - kind(a) ||
              shared(b) - shared(a) ||
              (b.stationName === meal.stationName) - (a.stationName === meal.stationName) ||
              a.name.localeCompare(b.name),
          )
        setItems(ranked.slice(0, 3))
      })
      .catch(() => {})
    return () => controller.abort()
  }, [meal.name, meal.stationName, keys])
  return items
}

function GuessRow({ field, value, invalid, onChange }) {
  const set = (next) => onChange(next == null || Number.isNaN(next) ? null : Math.min(field.max, Math.max(0, Math.round(next))))
  const name = field.label.toLowerCase()
  // A price is typed in dollars; its text stays as typed ("4.") until the field is left.
  const [typed, setTyped] = useState(null)
  const text = value == null ? '' : field.money ? formatMoney(value) : formatNumber(value)
  function type(input) {
    if (field.money) {
      const [dollars] = input.replace(/[^\d.]/g, '').match(/^\d*\.?\d{0,2}/)
      setTyped(dollars && `$${dollars}`)
      set(/\d/.test(dollars) ? Number(dollars) * 100 : null)
    } else {
      const digits = input.replace(/[^\d]/g, '')
      set(digits === '' ? null : Number(digits))
    }
  }
  return (
    <div className="guess-row" data-field={field.key}>
      <span className="guess-name">
        <span className="guess-dot" style={{ background: field.color }} aria-hidden="true" />
        {field.label}
      </span>
      <span className="guess-stepper">
        <button type="button" className="step-btn" aria-label={`Less ${name}`} disabled={value == null || value <= 0} onClick={() => set((value ?? 0) - field.step)}>
          −
        </button>
        <input
          type="text"
          className={field.money ? 'is-money' : undefined}
          inputMode={field.money ? 'decimal' : 'numeric'}
          placeholder="?"
          aria-label={`Your guess: ${name} per serving (${field.money ? 'dollars' : field.unit})`}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? 'guess-error' : undefined}
          value={typed ?? text}
          onChange={(event) => type(event.target.value)}
          onBlur={() => setTyped(null)}
        />
        <span className="guess-unit">{field.unit}</span>
        <button type="button" className="step-btn" aria-label={`More ${name}`} disabled={value != null && value >= field.max} onClick={() => set((value ?? 0) + field.step)}>
          +
        </button>
      </span>
      {field.slider && (
        <div className="guess-slider">
          <GlassSlider
            value={value ?? 0}
            min={0}
            max={field.slider}
            step={field.step}
            color={field.color}
            label={`Your guess: ${name} per serving`}
            valueText={value == null ? 'Not set' : `${formatNumber(value)} ${field.unit}`}
            onChange={set}
          />
        </div>
      )}
    </div>
  )
}

// `from`: where the "+ Add guess" pill or the double-clicked box is (relative to
// the popup), so the panel grows out of it.
// `focus`: { field } to type in right away (null: none).
function GuessPanel({ meal, fields, onSave, onCancel, from, focus }) {
  const panel = useRef(null)
  const [values, setValues] = useState(() =>
    Object.fromEntries(fields.map((field) => [field.key, meal.guessed?.[field.key] ? meal[field.key] : null])),
  )
  const [error, setError] = useState('')
  const similar = useSimilarItems(meal, fields)
  const priceOnly = fields.every((field) => field.key === 'priceCents')
  const hasGuess = fields.some((field) => meal.guessed?.[field.key])

  useLayoutEffect(() => {
    const element = panel.current
    const card = element?.closest('.modal')
    if (!element || !card) return
    if (!from) {
      play(element, [{ opacity: 0 }, { opacity: 1 }])
      return
    }
    const c = card.getBoundingClientRect()
    const p = element.getBoundingClientRect()
    const dx = from.left - (p.left - c.left)
    const dy = from.top - (p.top - c.top)
    const start = `translate(${dx}px, ${dy}px) scale(${from.width / p.width}, ${from.height / p.height})`
    play(element, [{ transformOrigin: '0 0', transform: start, opacity: 0.6 }, { transformOrigin: '0 0', transform: 'none', opacity: 1 }], timing('sheet'))
    for (const child of element.children) play(child, [{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], timing('sheet'))
  }, [from])

  useEffect(() => {
    const input = focus.field && panel.current.querySelector(`[data-field="${focus.field}"] input`)
    input?.focus()
    input?.select()
  }, [focus])

  function apply(item) {
    setValues((current) => ({
      ...current,
      ...Object.fromEntries(fields.filter((f) => menuValue(item, f.key) != null).map((f) => [f.key, Math.round(menuValue(item, f.key))])),
    }))
    setError('')
  }

  function save(event) {
    event.preventDefault()
    if (!hasGuess && Object.values(values).every((v) => v == null)) {
      setError('Enter at least one value, or Cancel')
      return
    }
    onSave(meal.id, values)
  }

  return (
    <form className="guess" ref={panel} onSubmit={save} noValidate aria-label="Your guess" aria-describedby={error ? 'guess-error' : undefined}>
      <div className="guess-head">
        <span className="guess-title">
          Your guess <span>· one serving</span>
        </span>
        <span className="guess-tag">≈ estimate</span>
      </div>
      <p className="guess-note">Counts in your totals, shown with ~, and stays in this browser.</p>
      <div className="guess-rows">
        {fields.map((field) => (
          <GuessRow
            key={field.key}
            field={field}
            value={values[field.key]}
            invalid={Boolean(error)}
            onChange={(value) => {
              setValues((current) => ({ ...current, [field.key]: value }))
              setError('')
            }}
          />
        ))}
      </div>
      {similar.length > 0 && (
        <div className="guess-similar">
          <span>{meal.stationName ? `Similar at ${meal.stationName}:` : 'Similar items:'}</span>
          {similar.map((item) => (
            <button key={item.id} type="button" className="guess-chip" onClick={() => apply(item)} title="Use its values">
              {item.name}
              {priceOnly ? (
                <span> {formatMoney(item.priceCents)}</span>
              ) : (
                item.nutrition?.calories != null && <span> {formatNumber(item.nutrition.calories)} cal</span>
              )}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className="guess-error" id="guess-error" role="alert">
          {error}
        </p>
      )}
      <div className="guess-actions">
        <button type="button" className="guess-cancel" onClick={onCancel}>
          Cancel
        </button>
        {hasGuess && (
          <button type="button" className="guess-remove" onClick={() => onSave(meal.id, Object.fromEntries(fields.map((f) => [f.key, null])))}>
            Remove guess
          </button>
        )}
        <button type="submit" className="goals-save guess-save">
          Save guess
        </button>
      </div>
    </form>
  )
}

// The price or the calories in the edit popup. `onGuess(element)`: given when the
// value isn't known (or is a guess), for a double-click or a double tap, which
// phones may count as two clicks.
function ValueBox({ label, guessed, onGuess, children }) {
  const lastClick = useRef(-Infinity)
  function click(event) {
    if (event.target.closest('button')) return
    const twice = event.detail === 2 || event.timeStamp - lastClick.current < 400
    lastClick.current = twice ? -Infinity : event.timeStamp
    if (twice) onGuess(event.currentTarget)
  }
  return (
    <div
      className={`edit-meal-field${onGuess ? ' is-editable' : ''}`}
      title={onGuess && `Double-click to ${guessed ? 'change your' : 'add a'} guess`}
      onClick={onGuess && click}
    >
      <span className="edit-meal-label">{label}</span>
      {children}
    </div>
  )
}

// The guess box stays folded away until "Add guess" (or "Edit guess") is pressed,
// or a price or calories box that isn't known is double-clicked (ready to type
// that value). So does double-clicking the food itself, when it's missing any.
// `openGuess`: the field to open it on straight away, e.g. 'calories'.
function EditMealModal({ meal, dayLabel, onIncrease, onDecrease, onRemove, onSaveGuess, openGuess = null, onClose }) {
  const guessFields = onSaveGuess ? guessable(meal) : []
  const [guessing, setGuessingState] = useState(openGuess && { field: openGuess }) // null: folded away; field: the one to type in
  // The popup stays centered. When the guess box opens or closes, the card
  // re-centers by gliding to its new place rather than jumping (FLIP: note
  // where it was, let it move, then animate from there).
  const anchor = useRef(null)
  const lastTop = useRef(null)
  const [guessFrom, setGuessFrom] = useState(null) // the pill or box it was opened from, for the panel to grow out of
  const setGuessing = (next) => {
    lastTop.current = anchor.current?.closest('.modal')?.getBoundingClientRect().top ?? null
    setGuessingState(next)
  }
  useLayoutEffect(() => {
    const card = anchor.current?.closest('.modal')
    const before = lastTop.current
    lastTop.current = null
    if (!card || before == null) return
    const shift = before - card.getBoundingClientRect().top
    if (Math.abs(shift) >= 1) play(card, [{ transform: `translateY(${shift}px)` }, { transform: 'none' }], timing('sheet'))
  }, [guessing])
  const hasGuess = guessFields.some((field) => meal.guessed?.[field.key])
  const canGuess = (key) => guessFields.some((field) => field.key === key)
  const guessLabel = hasGuess
    ? 'Edit guess'
    : guessFields.every((field) => field.key === 'priceCents')
      ? 'Guess price'
      : canGuess('priceCents') || canGuess('calories')
        ? 'Add guess'
        : 'Guess macros'

  function openGuessFrom(element, field) {
    if (!guessing) {
      const card = element.closest('.modal').getBoundingClientRect()
      const box = element.getBoundingClientRect()
      setGuessFrom({ left: box.left - card.left, top: box.top - card.top, width: box.width, height: box.height })
    }
    setGuessing({ field })
  }

  // Opened by double-clicking the food: on to its first missing value.
  function guessNow() {
    const missing = guessFields.find((field) => meal[field.key] == null)
    if (missing) setGuessingState((current) => current ?? { field: missing.key })
  }

  const pill = guessFields.length > 0 && !guessing && (
    <button type="button" className="edit-meal-guess-open" aria-expanded="false" onClick={(event) => openGuessFrom(event.currentTarget, null)}>
      + {guessLabel}
    </button>
  )
  const pillByPrice = canGuess('priceCents') && !canGuess('calories')
  return (
    <Modal
      title="Edit meal"
      subtitle={meal.locationName ? `${dayLabel} · ${meal.locationName}` : dayLabel}
      className="modal-popover"
      onDoubleClick={guessNow}
      onClose={onClose}
    >
      <div className="edit-meal-field" ref={anchor}>
        <span className="edit-meal-label">Meal</span>
        <span className="edit-meal-value">{meal.name}</span>
        {meal.stationName && <span className="edit-meal-sub">{meal.stationName}</span>}
        {meal.custom && <span className="edit-meal-sub">Your food (not from a dining hall menu)</span>}
      </div>

      <div className="edit-meal-grid">
        <div className="edit-meal-field">
          <span className="edit-meal-label" id="edit-meal-servings">
            Servings
          </span>
          <div className="edit-meal-stepper" role="group" aria-labelledby="edit-meal-servings">
            <button type="button" className="step-btn" onClick={onDecrease} disabled={meal.servings <= 1} aria-label="Fewer servings">
              −
            </button>
            <span aria-live="polite">{meal.servings}</span>
            <button type="button" className="step-btn" onClick={onIncrease} aria-label="More servings">
              +
            </button>
          </div>
        </div>
        <ValueBox label="Price" guessed={meal.guessed?.priceCents} onGuess={canGuess('priceCents') ? (element) => openGuessFrom(element, 'priceCents') : undefined}>
          <span className="edit-meal-value">
            {priceText(meal, 'Unknown')}
            {meal.guessed?.priceCents && <GuessTag />}
          </span>
          {pillByPrice && pill}
        </ValueBox>
        <ValueBox label="Calories" guessed={meal.guessed?.calories} onGuess={canGuess('calories') ? (element) => openGuessFrom(element, 'calories') : undefined}>
          <span className="edit-meal-value">
            {caloriesText(meal, 'Unknown').replace(' cal', '')}
            {meal.guessed?.calories && <GuessTag />}
          </span>
          {!pillByPrice && pill}
        </ValueBox>
      </div>

      {guessFields.length > 0 && guessing && (
        <GuessPanel
          key={`${meal.id}-${guessFields.map((f) => f.key).join()}`}
          meal={meal}
          fields={guessFields}
          from={guessFrom}
          focus={guessing}
          onCancel={() => {
            setGuessFrom(null)
            setGuessing(null)
          }}
          onSave={(id, values) => {
            onSaveGuess(id, values)
            setGuessFrom(null)
            setGuessing(null)
          }}
        />
      )}

      <div className="edit-meal-actions">
        <button type="button" className="edit-meal-remove" onClick={onRemove}>
          Remove
        </button>
        <button type="button" className="edit-meal-done" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  )
}

// `highlighted`: ids of meals just added; their rows fade in.
// `onIncrease` / `onDecrease`: the row's + / − (one serving; + sends dots into
// the bubbles right away). `onEditIncrease` / `onEditDecrease`: the same in
// the edit popup, whose dots wait until `onEditClose` (the popup covers the bubbles).
// `storage`: where the plan is kept, shown next to the heading:
// 'browser' | 'account' | 'saving' (signed in, changes still being saved) |
// 'unsaved' (they couldn't be; `onRetry` sends them again, and the meals in
// `unsaved` say so too) | 'preview' (sample meals from the Preview buttons) | null
// `failed`: the day couldn't be loaded; `onReload` tries again.
const STORAGE = {
  browser: { text: 'In this browser', className: '' },
  account: { text: 'Saved to account', className: ' is-saved' },
  saving: { text: 'Saving…', className: ' is-saving' },
  unsaved: { text: 'Not saved', className: ' is-unsaved' },
  preview: { text: 'Preview · not saved', className: ' is-preview' },
}

function Storage({ storage, className, onRetry }) {
  if (!STORAGE[storage]) return null
  return (
    <span className="storage">
      <span className={`${className}${STORAGE[storage].className}`} role="status">
        {STORAGE[storage].text}
      </span>
      {storage === 'unsaved' && (
        <button type="button" className="retry" onClick={onRetry}>
          Retry
        </button>
      )}
    </span>
  )
}

// In place of the meals when there are none to show.
function NoMeals({ className, loading, failed, onReload, children }) {
  if (loading) return <LoadingLines className={className} />
  if (!failed) return children
  return (
    <p className="load-failed" role="alert">
      Couldn’t load this day.
      <button type="button" className="retry" onClick={onReload}>
        Retry
      </button>
    </p>
  )
}

// Two placeholder lines (a name and a price) while the day's meals load.
function LoadingLines({ className }) {
  return (
    <div className={className} role="status" aria-label="Loading this day's meals">
      {[0, 1].map((i) => (
        <span className="loading-line" key={i}>
          <span className="skeleton loading-line-name" style={{ '--i': i * 2 }} />
          <span className="skeleton loading-line-price" style={{ '--i': i * 2 + 1 }} />
        </span>
      ))}
    </div>
  )
}

// `receipt` (design v3E): show the day as a till receipt instead of rows:
// { title, date, totals, known, planned, budgetCents, dayWord, mood, fit }.
// Rows keep the same hover − / + / remove and click-to-edit.
function MealList({
  receipt,
  heading,
  dayLabel,
  meals,
  storage,
  onRetry,
  loading = false, // the day's meals are still on their way: placeholder lines
  failed = false,
  onReload,
  onIncrease,
  onDecrease,
  onEditIncrease,
  onEditDecrease,
  onEditClose,
  onRemove,
  onSaveGuess,
  // Which meal's edit popup is open; given by the page (so the breakdown can
  // open it), otherwise kept here.
  editingId: editingIdProp,
  onEditingIdChange,
  openGuess = null, // open the edit popup with its guess box unfolded, on this field
  highlighted = new Set(),
  unsaved = new Set(),
}) {
  const [ownEditingId, setOwnEditingId] = useState(null)
  // A long receipt shows its latest lines on the page; the whole receipt is
  // in the focused view, which a click on the paper or its title opens.
  const [receiptOpen, setReceiptOpen] = useState(false)
  const editingId = onEditingIdChange ? editingIdProp : ownEditingId
  const setEditingId = onEditingIdChange ?? setOwnEditingId
  const editing = meals.find((meal) => meal.id === editingId)

  const renderRow = (meal) => (
    <MealRow
      key={meal.id}
      meal={meal}
      receipt={Boolean(receipt)}
      highlighted={highlighted.has(meal.id)}
      unsaved={unsaved.has(meal.id)}
      onOpen={() => setEditingId(meal.id)}
      onIncrease={onIncrease}
      onDecrease={onDecrease}
      onRemove={onRemove}
    />
  )
  const rows = meals.map(renderRow)

  const editPopup = editing && (
    <EditMealModal
      key={editing.id}
      meal={editing}
      openGuess={openGuess}
      dayLabel={dayLabel}
      onIncrease={() => onEditIncrease(editing.id)}
      onDecrease={() => onEditDecrease(editing.id)}
      onSaveGuess={onSaveGuess}
      onRemove={() => {
        // Removing drops this meal's waiting dots, so there's nothing to fly.
        onRemove(editing.id)
        setEditingId(null)
      }}
      onClose={() => {
        setEditingId(null)
        onEditClose()
      }}
    />
  )

  if (receipt) {
    // How many lines fold away: only when that hides at least two.
    // Lines left off the page. The page says how many fit beside the tray
    // (receipt.fit); without that, up to 4 show, or 3 and "more".
    const fitAll = receipt.fit?.fitAll ?? RECEIPT_LINES + 1
    const fitMore = Math.min(fitAll, receipt.fit?.fitMore ?? RECEIPT_LINES)
    const hidden = meals.length > fitAll ? meals.length - fitMore : 0
    // The popup stays outside .receipt: its drop-shadow filter would otherwise
    // become the popup's frame (fixed positioning is relative to a filter).
    return (
      <>
      <div className="receipt">
        <SmileySticker
          className="receipt-sticker"
          mood={receipt.mood}
          label={`Budget: ${{ happy: 'on track', worried: 'close to the limit', sad: 'over the limit' }[receipt.mood]}`}
        />
        <div
          className={`receipt-paper${meals.length > 0 ? ' is-expandable' : ''}`}
          data-morph-source
          onClick={(event) => {
            // A click on the paper itself (not a line or a button) opens the full receipt.
            if (meals.length > 0 && !event.target.closest('.receipt-row, button, a')) setReceiptOpen(true)
          }}
        >
          <p className="receipt-head">
            <span>
              {meals.length > 0 ? (
                <button type="button" className="receipt-open" aria-haspopup="dialog" aria-label={`${receipt.title}. Open the full receipt`} onClick={() => setReceiptOpen(true)}>
                  {receipt.title} <span className="receipt-more-arrow" aria-hidden="true">↗</span>
                </button>
              ) : (
                receipt.title
              )}
              {!failed && <Storage storage={storage} className="receipt-storage" onRetry={onRetry} />}
            </span>
            <span>{receipt.date}</span>
          </p>
          <div className="receipt-lines">
            {(meals.length === 0 || failed) && (
              <NoMeals className="receipt-skeleton" loading={loading} failed={failed} onReload={onReload}>
                <p className="receipt-empty">NO ITEMS YET. ADD FOOD TO START THIS RECEIPT.</p>
              </NoMeals>
            )}
            {hidden > 0 && (
              <button type="button" className="receipt-more" onClick={() => setReceiptOpen(true)}>
                ··· {hidden} MORE · VIEW FULL RECEIPT <span className="receipt-more-arrow" aria-hidden="true">↗</span>
              </button>
            )}
            {rows.slice(hidden)}
          </div>
          <ReceiptTotals {...receipt} />
        </div>
      </div>
      {receiptOpen && (
        <ReceiptView receipt={receipt} meals={meals} renderRow={renderRow} onClose={() => setReceiptOpen(false)} />
      )}
      {editPopup}
      </>
    )
  }

  return (
    <div className="meal-list">
      <div className="meal-list-top">
        <p className="meal-list-heading">{heading}</p>
        {!failed && <Storage storage={storage} className="meal-list-storage" onRetry={onRetry} />}
      </div>
      {(meals.length === 0 || failed) && (
        <NoMeals className="meal-list-skeleton" loading={loading} failed={failed} onReload={onReload}>
          <p className="meal-list-empty">Nothing planned yet. Add food to get started.</p>
        </NoMeals>
      )}
      {rows}
      {editPopup}
    </div>
  )
}

export default MealList
