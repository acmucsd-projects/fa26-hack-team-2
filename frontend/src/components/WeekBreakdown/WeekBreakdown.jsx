import { useRef, useState } from 'react'
import GlassSegmented from '../Glass/GlassSegmented'
import Modal from '../Modal/Modal'
import Tip from '../Tip/Tip'
import { approximately, formatDay, formatMoney, percent } from '../../lib/plan'
import './WeekBreakdown.css'

// The week's spending, behind the weekly budget bar in the week strip.
//   - three facts: what's left (and what that is per day for the days still to
//     come), the average day, and how many days went over the daily budget.
//   - a bar per day against the daily budget (the dashed line). The part over
//     the budget is red stripes, as in the calendar, and a hatched cap means
//     some of the day's food has no price. Pointing at a day says how it went
//     (Tip); a click opens it.
//   - where the money went: by dining hall or by food, most first.
// Food planned for later days counts too, as in the weekly bar.
//
// days: [{ key, date (Date), meals }], Sunday first. `failed`: they couldn't be
// loaded; `onReload` tries again.

const VIEWS = [
  { id: 'hall', label: 'Dining halls' },
  { id: 'food', label: 'Foods' },
]
const SHOWN = 5 // rows before "Show all"

const cost = (meals) => meals.reduce((sum, meal) => sum + (meal.priceCents ?? 0) * meal.servings, 0)
const guessed = (meals) => meals.some((meal) => meal.guessed?.priceCents)
const short = (date) => formatDay(date, { weekday: 'short' })

// Adds up what was spent under each name: [{ name, cents, count, guess }], most first.
function groupSpending(meals, nameOf) {
  const groups = new Map()
  for (const meal of meals) {
    if (!meal.priceCents) continue
    const name = nameOf(meal)
    const group = groups.get(name) ?? { name, cents: 0, count: 0, guess: false }
    group.cents += meal.priceCents * meal.servings
    group.count += meal.servings
    if (meal.guessed?.priceCents) group.guess = true
    groups.set(name, group)
  }
  return [...groups.values()].sort((a, b) => b.cents - a.cents)
}

function WeekBreakdown({ days, name, todayKey, rangeLabel, dailyCents, weeklyCents, loading, failed, onReload, onPickDay, onClose }) {
  const chart = useRef(null)
  const [view, setView] = useState('hall')
  const [showAll, setShowAll] = useState(false)

  const list = days.map((day) => ({ ...day, cents: cost(day.meals), unpriced: day.meals.filter((meal) => meal.priceCents == null).length }))
  const meals = list.flatMap((day) => day.meals)
  const spent = list.reduce((sum, day) => sum + day.cents, 0)
  const left = weeklyCents - spent
  const unpriced = list.reduce((sum, day) => sum + day.unpriced, 0)
  const atLeast = unpriced > 0 // so more was spent than every sum here
  const upTo = atLeast ? 'up to ' : ''
  // Sums of the week's prices, some of which may be the student's guesses (~).
  const about = (cents) => approximately(formatMoney(cents), { guess: guessed(meals) })

  const ahead = list.filter((day) => day.key > todayKey)
  const logged = list.filter((day) => day.meals.length > 0)
  const average = logged.length ? spent / logged.length : 0
  const overDays = list.filter((day) => dailyCents > 0 && day.cents > dailyCents)

  // ---- the three facts ----
  let leftNote = 'for the week'
  if (left > 0 && ahead.length > 0) {
    const span = ahead.length === 1 ? short(ahead[0].date) : `${short(ahead[0].date)} – ${short(ahead.at(-1).date)}`
    leftNote = `${upTo}${about(left / ahead.length)} a day, ${span}`
  }
  const gap = dailyCents - average
  const averageNote = !logged.length
    ? 'nothing logged yet'
    : Math.round(gap) === 0
      ? 'right on your daily budget'
      : `${gap > 0 ? upTo : ''}${about(Math.abs(gap))} ${gap > 0 ? 'under' : 'over'} your daily budget`
  const facts = [
    { label: left < 0 ? 'Over budget' : 'Left', value: about(Math.abs(left)), note: left > 0 && atLeast && !ahead.length ? 'at most, for the week' : leftNote, over: left < 0 },
    { label: 'Average day', value: logged.length ? about(average) : '–', note: averageNote },
    {
      label: 'Days over budget',
      value: String(overDays.length),
      note: overDays.length ? overDays.map((day) => short(day.date)).join(', ') : `of ${logged.length} logged`,
    },
  ]

  // ---- the chart ----
  const top = Math.max(dailyCents, ...list.map((day) => day.cents)) || 1
  const height = (cents) => `calc(var(--plot) * ${cents / top})` // bars and budget line share one scale

  // ---- where it went ----
  const groups = groupSpending(meals, view === 'hall' ? (meal) => (meal.custom ? 'Your own foods' : meal.locationName || 'Other') : (meal) => meal.name)
  const rows = showAll ? groups : groups.slice(0, SHOWN)

  return (
    <Modal
      title={name.near ? `${name.title}’s budget` : `${name.title}: budget`}
      subtitle={loading || failed ? rangeLabel : `${rangeLabel} · ${about(spent)} of ${formatMoney(weeklyCents)}`}
      className="modal-week modal-sheet"
      onClose={onClose}
    >
      <div className="week-breakdown" data-scroll-edge>
        {loading ? (
          <p className="week-note">
            <span className="shimmer-text">Loading the week…</span>
          </p>
        ) : failed ? (
          <p className="load-failed" role="alert">
            Couldn’t load this week.
            <button type="button" className="retry" onClick={onReload}>
              Retry
            </button>
          </p>
        ) : (
          <>
            <dl className="week-facts">
              {facts.map((fact) => (
                <div key={fact.label} className={`week-fact${fact.over ? ' is-over' : ''}`}>
                  <dt>{fact.label}</dt>
                  <dd className="week-fact-value">{fact.value}</dd>
                  <dd className="week-fact-note">{fact.note}</dd>
                </div>
              ))}
            </dl>

            <section aria-labelledby="week-days-title">
              <div className="week-section-head">
                <h3 id="week-days-title">Day by day</h3>
                <span className="week-key">
                  <span className="week-key-item">
                    <span className="week-key-swatch is-spent" /> Spent
                  </span>
                  <span className="week-key-item">
                    <span className="week-key-swatch is-over" /> Over budget
                  </span>
                  {atLeast && (
                    <span className="week-key-item">
                      <span className="week-key-swatch is-unknown" /> Some prices unknown
                    </span>
                  )}
                  {dailyCents > 0 && (
                    <span className="week-key-item">
                      <span className="week-key-line" /> {formatMoney(dailyCents)} a day
                    </span>
                  )}
                </span>
              </div>
              <div className="week-chart" ref={chart}>
                {dailyCents > 0 && (
                  <span className="week-chart-plot" aria-hidden="true">
                    <span className="week-chart-budget" style={{ bottom: height(dailyCents) }} />
                  </span>
                )}
                {list.map((day, index) => {
                  const over = dailyCents > 0 ? Math.max(0, day.cents - dailyCents) : 0
                  const name = formatDay(day.date, { weekday: 'long', month: 'long', day: 'numeric' })
                  const nothing = day.key > todayKey ? 'nothing planned' : 'nothing logged'
                  const amount = approximately(formatMoney(day.cents), { guess: guessed(day.meals) })
                  return (
                    <button
                      key={day.key}
                      type="button"
                      className={`week-day${day.key === todayKey ? ' is-today' : ''}${day.key > todayKey ? ' is-future' : ''}`}
                      onClick={() => onPickDay(day.key)}
                      data-tip={formatDay(day.date, { weekday: 'long', month: 'short', day: 'numeric' })}
                      data-tip-note={
                        day.meals.length
                          ? [
                              dailyCents > 0 && (over ? `${formatMoney(over)} over` : day.cents === dailyCents ? 'on budget' : `${formatMoney(dailyCents - day.cents)} under`),
                              `${day.meals.length} ${day.meals.length === 1 ? 'item' : 'items'}`,
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          : nothing
                      }
                      aria-label={`${name}: ${day.meals.length ? amount : nothing}${over ? `, ${formatMoney(over)} over` : ''}. Open this day`}
                    >
                      <span className="week-day-plot">
                        <span className="week-day-value">{day.meals.length ? amount : ''}</span>
                        {day.unpriced > 0 && <span className="week-day-unpriced" />}
                        <span className="week-day-bar" style={{ height: height(day.cents), '--i': index }}>
                          {over > 0 && <span className="week-day-over" style={{ height: `${percent(over, day.cents)}%` }} />}
                          {day.cents > 0 && <span className="week-day-spent" />}
                        </span>
                      </span>
                      <span className="week-day-name">{day.key === todayKey ? 'Today' : short(day.date)}</span>
                    </button>
                  )
                })}
              </div>
              <Tip area={chart} />
            </section>

            <section aria-labelledby="week-where-title">
              <div className="week-section-head">
                <h3 id="week-where-title">Where it went</h3>
                <GlassSegmented
                  className="week-views"
                  label="Group spending by"
                  options={VIEWS}
                  value={view}
                  onChange={(next) => {
                    setView(next)
                    setShowAll(false)
                  }}
                />
              </div>
              {groups.length === 0 ? (
                <p className="week-note">{name.inline === 'this week' ? 'Nothing spent this week yet.' : 'Nothing logged for these days.'}</p>
              ) : (
                <ul className="week-groups">
                  {rows.map((group) => (
                    <li key={group.name} className="week-group">
                      <span className="week-group-name">
                        {group.name}
                        <span className="week-group-count">
                          {group.count} {group.count === 1 ? 'item' : 'items'}
                        </span>
                      </span>
                      <span className="week-group-amount">{approximately(formatMoney(group.cents), group)}</span>
                      <span className="week-group-share">{Math.round(percent(group.cents, spent))}%</span>
                      <span className="week-group-track" aria-hidden="true">
                        <span style={{ width: `${percent(group.cents, groups[0].cents)}%` }} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {groups.length > SHOWN && (
                <button type="button" className="week-more" onClick={() => setShowAll(!showAll)}>
                  {showAll ? 'Show fewer' : `Show all ${groups.length}`}
                </button>
              )}
            </section>

            <p className="week-note">
              {unpriced > 0 && `${unpriced} ${unpriced === 1 ? 'item has' : 'items have'} no price, so ${unpriced === 1 ? 'it isn’t' : 'they aren’t'} counted. `}
              {ahead.some((day) => day.cents > 0) && 'Food planned for later days is included. '}
              Click a day to open it.
            </p>
          </>
        )}
      </div>
    </Modal>
  )
}

export default WeekBreakdown
