import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import GlassSegmented from '../Glass/GlassSegmented'
import Icon from '../Icon/Icon'
import Modal from '../Modal/Modal'
import { addDays, approximately, formatDay, formatMoney, formatNumber, fromKey, percent, toKey } from '../../lib/plan'
import './Calendar.css'

// the calendar behind "This week". It opens out of the week
// strip's title and shows the food log across the year.
//   Month: a grid of the month's weeks (Sunday first). Each day with food
//     shows two small bars (calories and budget, as on the day tiles; red
//     stripes when over). Click a day to open it; click the handle at the start
//     of a row to open that week. ‹ › change month, "Today" opens today, and the
//     month's name opens the year. Arrow keys move between days, and left from
//     a Sunday to that week's handle.
//   Year: twelve small months, each day shaded by how much of the calorie goal
//     was eaten (red stripes when over the day's budget). Click a month to open it.
//   A key under either says what the colors mean.
//   Under that, one line sums up what the pointer is on (a day, a week),
//   or else the month or year.
//
// Signed in, days outside the weeks already loaded are fetched from the
// account's food log (`loadRange`, which says whether it worked); signed out,
// everything is in the browser. Food on a day still to come is "planned".
// getDay(key): the day's totals, null with nothing logged, undefined when it
// hasn't been loaded (which is never shown as "nothing logged").

const VIEWS = [
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
]

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

const monthName = (year, month, options = { month: 'long', year: 'numeric' }) => formatDay(new Date(year, month, 1), options)

// The weeks (Sunday first) that show the month: 4 to 6 rows of 7 dates.
function monthWeeks(year, month) {
  const first = new Date(year, month, 1)
  const start = addDays(first, -first.getDay())
  const days = new Date(year, month + 1, 0).getDate()
  const rows = Math.ceil((first.getDay() + days) / 7)
  return Array.from({ length: rows }, (_, row) => Array.from({ length: 7 }, (_, col) => addDays(start, row * 7 + col)))
}

// Adds up the days that have food. `logged`: up to today, `planned`: after it.
// Average calories count only the days whose calories are all known.
function sumDays(keys, getDay, todayKey) {
  const sum = { logged: 0, planned: 0, missing: 0, calories: 0, caloriesDays: 0, spentCents: 0, sure: { atLeast: false, guess: false } }
  for (const key of keys) {
    const day = getDay(key)
    if (day === undefined) sum.missing++
    if (!day) continue
    if (key > todayKey) sum.planned++
    else sum.logged++
    sum.spentCents += day.spentCents
    if (day.sure.spentCents.atLeast) sum.sure.atLeast = true
    if (day.sure.spentCents.guess) sum.sure.guess = true
    if (!day.sure.calories.atLeast) {
      sum.calories += day.calories
      sum.caloriesDays++
    }
  }
  return sum
}

const daysOf = (count) => `${count} ${count === 1 ? 'day' : 'days'}`

function describeSum(sum, { budgetCents } = {}) {
  if (!sum.logged && !sum.planned) return sum.missing ? 'Not loaded' : 'Nothing logged'
  const parts = [[sum.logged > 0 && `${daysOf(sum.logged)} logged`, sum.planned > 0 && `${daysOf(sum.planned)} planned`].filter(Boolean).join(', ')]
  const money = approximately(formatMoney(sum.spentCents), sum.sure)
  parts.push(budgetCents ? `${money} of ${formatMoney(budgetCents)}` : `${money} ${!sum.planned ? 'spent' : sum.logged ? 'spent or planned' : 'planned'}`)
  if (sum.caloriesDays) parts.push(`${formatNumber(sum.calories / sum.caloriesDays)} cal a day`)
  if (sum.sure.atLeast) parts.push('some prices not known')
  if (sum.missing) parts.push(`${daysOf(sum.missing)} not loaded`)
  return parts.join(' · ')
}

function describeDay(key, day, goals, todayKey) {
  const name = formatDay(fromKey(key), { weekday: 'short', month: 'short', day: 'numeric' })
  const ahead = key > todayKey
  if (day === undefined) return `${name} · not loaded`
  if (!day) return `${name} · nothing ${ahead ? 'planned' : 'logged'}`
  const over = (value, goal) => (goal > 0 && value > goal ? ' (over)' : '')
  return [
    name,
    `${day.count} ${day.count === 1 ? 'item' : 'items'}${ahead ? ' planned' : ''}`,
    `${approximately(formatNumber(day.calories), day.sure.calories)} cal${over(day.calories, goals.calories)}`,
    `${approximately(formatMoney(day.spentCents), day.sure.spentCents)}${over(day.spentCents, goals.budgetCents)}`,
    (day.sure.calories.atLeast || day.sure.spentCents.atLeast) && 'some not known',
  ]
    .filter(Boolean)
    .join(' · ')
}

function Calendar({ selectedKey, todayKey, goals, getDay, loadRange, onPickDay, onPickWeek, onClose }) {
  const selected = fromKey(selectedKey)
  const [view, setView] = useState('month')
  const [shown, setShown] = useState({ year: selected.getFullYear(), month: selected.getMonth() })
  const [direction, setDirection] = useState(0) // -1 | 0 | 1: which way the month moved, for its slide
  const [hover, setHover] = useState(null) // { kind: 'day' | 'week', key }
  const [loaded, setLoaded] = useState({ range: null, ok: true }) // the range last fetched ("from|to")
  const [attempt, setAttempt] = useState(0) // counts Retry presses
  const focusKey = useRef(null) // a day (or a week's handle) to focus after the next render (arrow keys)
  const grid = useRef(null)

  const weeks = useMemo(() => monthWeeks(shown.year, shown.month), [shown.year, shown.month])

  // Signed in: fetch the days on screen (the month's grid, or the whole year).
  const from = view === 'year' ? `${shown.year}-01-01` : toKey(weeks[0][0])
  const to = view === 'year' ? `${shown.year}-12-31` : toKey(weeks.at(-1)[6])
  const range = `${from}|${to}`
  const loading = Boolean(loadRange) && loaded.range !== range
  const failed = Boolean(loadRange) && !loading && !loaded.ok
  useEffect(() => {
    if (!loadRange) return undefined
    let current = true
    loadRange(from, to).then((ok) => current && setLoaded({ range, ok }))
    return () => {
      current = false
    }
  }, [loadRange, from, to, range, attempt])

  function retry() {
    setLoaded({ range: null, ok: true })
    setAttempt(attempt + 1)
  }

  useLayoutEffect(() => {
    if (!focusKey.current) return
    grid.current?.querySelector(`[data-key="${focusKey.current}"]`)?.focus()
    focusKey.current = null
  })

  const go = (months) => {
    setDirection(Math.sign(months))
    setHover(null)
    setShown(({ year, month }) => {
      const date = new Date(year, month + months, 1)
      return { year: date.getFullYear(), month: date.getMonth() }
    })
  }
  const goYear = (years) => {
    setDirection(Math.sign(years))
    setShown(({ year, month }) => ({ year: year + years, month }))
  }
  const openMonth = (year, month) => {
    setDirection(0)
    setShown({ year, month })
    setView('month')
  }
  const today = fromKey(todayKey)
  // Today opens today, like clicking its day. When today is already open, it
  // brings the calendar back to this month.
  const onToday = selectedKey === todayKey
  const showingToday = view === 'month' && shown.year === today.getFullYear() && shown.month === today.getMonth()
  const goToday = () => (onToday ? openMonth(today.getFullYear(), today.getMonth()) : onPickDay(todayKey))

  // Arrow keys move a day (left / right) or a week (up / down); Home and End
  // go to the start and end of the week. Moving past the month turns the page.
  // The handle at the start of a row is left of its Sunday.
  function onGridKey(event) {
    const focus = (selector) => {
      event.preventDefault()
      grid.current.querySelector(selector)?.focus()
    }
    const handle = event.target.dataset?.week
    if (handle) {
      const rows = { ArrowUp: -7, ArrowDown: 7 }[event.key]
      if (event.key === 'ArrowRight') focus(`[data-key="${handle}"]`)
      else if (rows) focus(`[data-week="${toKey(addDays(fromKey(handle), rows))}"]`)
      return
    }
    const key = event.target.dataset?.key
    if (key && event.key === 'ArrowLeft' && fromKey(key).getDay() === 0) return focus(`[data-week="${key}"]`)
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key]
    if (!key || (step == null && event.key !== 'Home' && event.key !== 'End')) return
    event.preventDefault()
    const date = fromKey(key)
    const next = step != null ? addDays(date, step) : addDays(date, event.key === 'Home' ? -date.getDay() : 6 - date.getDay())
    if (next.getMonth() !== shown.month || next.getFullYear() !== shown.year) {
      setDirection(next < date ? -1 : 1)
      setShown({ year: next.getFullYear(), month: next.getMonth() })
    }
    focusKey.current = toKey(next)
    if (next.getMonth() === shown.month) grid.current?.querySelector(`[data-key="${focusKey.current}"]`)?.focus()
  }

  // The one day reachable with Tab: the selected day if it's this month, else today, else the 1st.
  const inMonth = (date) => date.getMonth() === shown.month
  const tabKey = [selected, today].find((date) => inMonth(date) && date.getFullYear() === shown.year)
  const tabStop = tabKey ? toKey(tabKey) : toKey(new Date(shown.year, shown.month, 1))

  // ---- the line under the grid ----
  let readout
  if (view === 'year') {
    const keys = []
    for (let date = new Date(shown.year, 0, 1); date.getFullYear() === shown.year; date = addDays(date, 1)) keys.push(toKey(date))
    readout = `${shown.year}: ${describeSum(sumDays(keys, getDay, todayKey))}`
  } else if (hover?.kind === 'day') {
    readout = describeDay(hover.key, getDay(hover.key), goals, todayKey)
  } else if (hover?.kind === 'week') {
    const sunday = fromKey(hover.key)
    const keys = Array.from({ length: 7 }, (_, i) => toKey(addDays(sunday, i)))
    readout = `Week of ${formatDay(sunday, { month: 'short', day: 'numeric' })} · ${describeSum(sumDays(keys, getDay, todayKey), { budgetCents: goals.weeklyBudgetCents })}`
  } else {
    const keys = weeks.flat().filter(inMonth).map(toKey)
    readout = `${monthName(shown.year, shown.month, { month: 'long' })}: ${describeSum(sumDays(keys, getDay, todayKey))}`
  }

  const title = view === 'year' ? String(shown.year) : monthName(shown.year, shown.month)

  return (
    <Modal title="Calendar" subtitle="Your food log, day by day" className="modal-calendar modal-sheet" onClose={onClose}>
      <div className="calendar">
        <div className="calendar-top">
          <GlassSegmented className="calendar-views" label="Show" options={VIEWS} value={view} onChange={(next) => { setDirection(0); setHover(null); setView(next) }} />
          <button type="button" className="calendar-today" onClick={goToday} disabled={onToday && showingToday}>
            Today
          </button>
        </div>

        <div className="calendar-nav">
          <button type="button" className="calendar-arrow" onClick={() => (view === 'year' ? goYear(-1) : go(-1))} aria-label={view === 'year' ? 'Previous year' : 'Previous month'}>
            <Icon name="arrow-left" />
          </button>
          {view === 'month' ? (
            <button type="button" className="calendar-title" onClick={() => setView('year')} aria-label={`${title}, show the year`}>
              {title}
            </button>
          ) : (
            <span className="calendar-title is-static" aria-live="polite">{title}</span>
          )}
          <button type="button" className="calendar-arrow" onClick={() => (view === 'year' ? goYear(1) : go(1))} aria-label={view === 'year' ? 'Next year' : 'Next month'}>
            <Icon name="arrow-right" />
          </button>
        </div>

        {view === 'month' ? (
          <div
            key={`${shown.year}-${shown.month}`}
            className={`calendar-month${direction < 0 ? ' from-left' : direction > 0 ? ' from-right' : ''}`}
            ref={grid}
            role="grid"
            aria-label={title}
            onKeyDown={onGridKey}
            onPointerLeave={() => setHover(null)}
          >
            <div className="calendar-row calendar-weekdays" role="row">
              <span role="columnheader" aria-label="Week" />
              {WEEKDAYS.map((name, i) => (
                <span key={i} role="columnheader" aria-label={formatDay(addDays(weeks[0][0], i), { weekday: 'long' })}>
                  {name}
                </span>
              ))}
            </div>
            {weeks.map((week) => {
              const sundayKey = toKey(week[0])
              const isSelectedWeek = week.some((date) => toKey(date) === selectedKey)
              const isTabWeek = week.some((date) => toKey(date) === tabStop) // reached with Tab, like its day
              return (
                <div key={sundayKey} className={`calendar-row${isSelectedWeek ? ' is-selected-week' : ''}`} role="row">
                  <button
                    type="button"
                    className="calendar-week"
                    data-week={sundayKey}
                    tabIndex={isTabWeek ? 0 : -1}
                    aria-label={`Open the week of ${formatDay(week[0], { month: 'long', day: 'numeric' })}`}
                    onClick={() => onPickWeek(sundayKey)}
                    onPointerEnter={() => setHover({ kind: 'week', key: sundayKey })}
                    onFocus={() => setHover({ kind: 'week', key: sundayKey })}
                  >
                    <Icon name="arrow-right" size={14} />
                  </button>
                  {week.map((date) => {
                    const key = toKey(date)
                    const day = getDay(key)
                    const bars = day
                      ? [
                          { kind: 'calories', share: percent(day.calories, goals.calories), unknown: day.sure.calories.atLeast },
                          { kind: 'budget', share: percent(day.spentCents, goals.budgetCents), unknown: day.sure.spentCents.atLeast },
                        ]
                      : []
                    const classes = [
                      'calendar-day',
                      inMonth(date) ? '' : 'is-outside',
                      key === todayKey ? 'is-today' : '',
                      key === selectedKey ? 'is-selected' : '',
                      key > todayKey ? 'is-future' : '',
                    ].filter(Boolean).join(' ')
                    return (
                      <button
                        key={key}
                        type="button"
                        role="gridcell"
                        className={classes}
                        data-key={key}
                        tabIndex={key === tabStop ? 0 : -1}
                        aria-current={key === todayKey ? 'date' : undefined}
                        aria-selected={key === selectedKey}
                        aria-label={describeDay(key, day, goals, todayKey)}
                        onClick={() => onPickDay(key)}
                        onPointerEnter={() => setHover({ kind: 'day', key })}
                        onFocus={() => setHover({ kind: 'day', key })}
                      >
                        <span className="calendar-date">{date.getDate()}</span>
                        <span className="calendar-bars" aria-hidden="true">
                          {bars.map(({ kind, share, unknown }) => (
                            <span key={kind} className={`calendar-bar is-${kind}${share > 100 ? ' is-over' : ''}${unknown ? ' is-unknown' : ''}`}>
                              <span style={{ width: `${Math.min(share, 100)}%` }} />
                            </span>
                          ))}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )
            })}
          </div>
        ) : (
          <div key={shown.year} className={`calendar-year${direction < 0 ? ' from-left' : direction > 0 ? ' from-right' : ''}`}>
            {Array.from({ length: 12 }, (_, month) => (
              <MiniMonth
                key={month}
                year={shown.year}
                month={month}
                getDay={getDay}
                goals={goals}
                selectedKey={selectedKey}
                todayKey={todayKey}
                onOpen={() => openMonth(shown.year, month)}
              />
            ))}
          </div>
        )}

        <CalendarKey view={view} />

        <p className="calendar-readout" aria-live="polite">
          {loading ? (
            <span className="shimmer-text">Loading your log…</span>
          ) : failed && !hover ? (
            <span className="load-failed">
              Couldn’t load these days.
              <button type="button" className="retry" onClick={retry}>
                Retry
              </button>
            </span>
          ) : (
            readout
          )}
        </p>
        <p className="calendar-hint">
          {view === 'month' ? 'Click a day to open it, or the arrow at the start of a row for that week.' : 'Click a month to see its days.'}
        </p>
      </div>
    </Modal>
  )
}

// What the colors mean, in each view.
function CalendarKey({ view }) {
  return (
    <ul className="calendar-key" aria-label="What the colors mean">
      {view === 'month' ? (
        <>
          <li>
            <span className="calendar-key-bar is-calories" aria-hidden="true" />
            Calories
          </li>
          <li>
            <span className="calendar-key-bar is-budget" aria-hidden="true" />
            Money
          </li>
          <li>
            <span className="calendar-key-bar is-over" aria-hidden="true" />
            Over your goal
          </li>
          <li>
            <span className="calendar-key-bar is-unknown" aria-hidden="true" />
            Some not known
          </li>
          <li className="calendar-key-note">A full bar is your whole daily goal</li>
        </>
      ) : (
        <>
          <li>
            Fewer calories
            <span className="calendar-key-scale" aria-hidden="true">
              {[25, 50, 75, 100].map((share) => (
                <span key={share} style={{ '--share': `${share}%` }} />
              ))}
            </span>
            Full goal
          </li>
          <li>
            <span className="calendar-key-day is-over" aria-hidden="true" />
            Over that day’s budget
          </li>
          <li>
            <span className="calendar-key-day" aria-hidden="true" />
            Nothing logged
          </li>
        </>
      )}
    </ul>
  )
}

// One month in the year view: its name, how much was logged, and a dot per day.
function MiniMonth({ year, month, getDay, goals, selectedKey, todayKey, onOpen }) {
  const first = new Date(year, month, 1)
  const days = new Date(year, month + 1, 0).getDate()
  const keys = Array.from({ length: days }, (_, i) => toKey(new Date(year, month, i + 1)))
  const sum = sumDays(keys, getDay, todayKey)
  return (
    <button type="button" className="calendar-mini" onClick={onOpen} aria-label={`${monthName(year, month)}: ${describeSum(sum)}`}>
      <span className="calendar-mini-head">
        <span className="calendar-mini-name">{monthName(year, month, { month: 'short' })}</span>
        <span className="calendar-mini-sum">{sum.logged || sum.planned ? approximately(formatMoney(sum.spentCents), sum.sure) : ''}</span>
      </span>
      <span className="calendar-mini-grid" aria-hidden="true">
        {Array.from({ length: first.getDay() }, (_, i) => (
          <span key={`blank${i}`} />
        ))}
        {keys.map((key) => {
          const day = getDay(key)
          const share = day ? Math.min(percent(day.calories, goals.calories), 100) : 0
          const over = day && day.spentCents > goals.budgetCents
          return (
            <span
              key={key}
              className={`calendar-mini-day${day ? ' is-logged' : ''}${over ? ' is-over' : ''}${key === todayKey ? ' is-today' : ''}${key === selectedKey ? ' is-selected' : ''}`}
              style={day && !over ? { '--share': `${Math.max(25, share)}%` } : undefined}
            />
          )
        })}
      </span>
    </button>
  )
}

export default Calendar
