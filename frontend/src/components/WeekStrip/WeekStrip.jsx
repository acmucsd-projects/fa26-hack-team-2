import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import DayTile from '../DayTile/DayTile'
import { approximately, formatMoney } from '../../lib/plan'
import Icon from '../Icon/Icon'
import useSwipe from './useSwipe'
import './WeekStrip.css'

// the weekly budget bar (spent in the week vs the weekly budget). It opens the
// week's breakdown (components/WeekBreakdown).
//   spentCents: null when the week couldn't be loaded.
//   sure: how sure that is (see totals() in lib/plan.js). `atLeast`: some of the
//   week's food has no price, so more was spent.
function WeeklyBudget({ spentCents, sure = {}, budgetCents, inline, onOpen }) {
  if (!budgetCents) return null
  const { atLeast } = sure
  const known = spentCents !== null
  const gap = budgetCents - (spentCents ?? 0)
  const over = gap < 0
  const spent = `${known ? approximately(formatMoney(spentCents), sure) : '–'} of ${formatMoney(budgetCents)} ${inline}`
  const left = over ? `${approximately(formatMoney(-gap), sure)} over` : `${atLeast ? 'up to ' : ''}${approximately(formatMoney(gap), sure)} left`
  return (
    <button
      type="button"
      className={`week-budget${over ? ' is-over' : ''}${atLeast ? ' is-unknown' : ''}`}
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`${known ? `${spent}, ${left}` : `Spending ${inline} not loaded`}. Open the weekly breakdown`}
    >
      <span className="week-budget-text">
        {spent}
        <span className="week-budget-left">
          {known && left}
          <Icon name="chevron-down" size={14} />
        </span>
      </span>
      <span className="week-budget-bar">
        {/* Full width, slid left by what's not spent yet: moving it with a
            transform keeps the animation off the layout (smooth at 60fps+). */}
        <span className="week-budget-fill" style={{ transform: `translateX(${Math.min((spentCents ?? 0) / budgetCents, 1) * 100 - 100}%)` }} />
      </span>
    </button>
  )
}

// on phones the week floats at the bottom as a
// glass bar, like a tab bar, so another day is always one tap away. Scrolling
// down tucks it into just the day tiles; scrolling up brings the rest back
// (Apple: tab bars minimize on scroll).
function useMinimizeOnScroll() {
  const [minimized, setMinimized] = useState(false)
  useEffect(() => {
    const phone = window.matchMedia('(max-width: 600px)')
    let last = window.scrollY
    let travel = 0 // px moved in the current direction
    let state = false
    let quietUntil = 0
    const set = (next) => {
      state = next
      travel = 0
      // Tucking in or out changes the page's height, which can nudge the scroll
      // position; ignore that for a moment so it doesn't flip straight back.
      quietUntil = performance.now() + 300
      setMinimized(next)
    }
    const onScroll = () => {
      const y = window.scrollY
      const moved = y - last
      last = y
      if (!phone.matches) {
        if (state) set(false)
        return
      }
      if (performance.now() < quietUntil || moved === 0) return
      travel = Math.sign(moved) === Math.sign(travel) ? travel + moved : moved
      if (!state && travel > 24 && y > 80) set(true)
      else if (state && travel < -24) set(false)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  return minimized
}

// Changing week (the arrows, a swipe, the calendar): the tiles stay where they
// are and only what's on them changes, slipping in a few pixels from the side
// the new week is on. The dates in the title move the same way.
//
// today: where today is from the selected day, 'ahead' | 'behind' (null: it's the
// selected one). On another day "Jump to today" shows, its arrow pointing there.
function WeekStrip({ weekKey, name, rangeLabel, days, weekBudget, today, onPrevWeek, onNextWeek, onDayClick, onToday, onOpenCalendar, onOpenBudget }) {
  const minimized = useMinimizeOnScroll()
  // Tucked in, the top part is clipped away rather than removed, so the page's
  // height never changes (which would nudge the scroll position). --tuck is
  // how much to clip: the header and the gap below it.
  const header = useRef(null)
  const [tuck, setTuck] = useState(0)
  useLayoutEffect(() => {
    const element = header.current
    const measure = () => setTuck(element.offsetHeight + 10)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const pages = useRef(null)
  useSwipe(pages, { onPrev: onPrevWeek, onNext: onNextWeek })
  const [week, setWeek] = useState({ key: weekKey, way: '' })
  if (week.key !== weekKey) setWeek({ key: weekKey, way: weekKey > week.key ? 'is-forward' : 'is-back' })
  const { way } = week

  // The button goes away with the click, so focus moves on to today's tile.
  function jumpToToday() {
    onToday()
    requestAnimationFrame(() => pages.current?.querySelector('.day-tile-today')?.focus({ preventScroll: true }))
  }

  return (
    <div className={`week-strip${minimized ? ' is-minimized' : ''}`} style={{ '--tuck': `${tuck}px` }}>
      <div className="week-strip-header" ref={header} inert={minimized}>
        <div className="week-strip-nav">
          <button className="week-strip-arrow" onClick={onPrevWeek} aria-label="Previous week">
            <Icon name="arrow-left" />
          </button>
          {/* the title opens the calendar (components/Calendar). */}
          <button type="button" className="week-strip-open" onClick={onOpenCalendar} aria-haspopup="dialog" aria-label={`${name.title}, ${rangeLabel}. Open the calendar`}>
            <span className="week-strip-title">{name.title}</span>
            {/* "Week of Jan 3" already says the date. */}
            {name.near && <span key={weekKey} className={`week-strip-range ${way}`}>{rangeLabel}</span>}
            <Icon name="chevron-down" size={16} className="week-strip-open-icon" />
          </button>
          <button className="week-strip-arrow" onClick={onNextWeek} aria-label="Next week">
            <Icon name="arrow-right" />
          </button>
        </div>

        {today && (
          <button type="button" className="jump-today reveal" onClick={jumpToToday}>
            {today === 'behind' && <Icon name="arrow-left" size={14} />}
            Jump to today
            {today === 'ahead' && <Icon name="arrow-right" size={14} />}
          </button>
        )}

        {weekBudget && <WeeklyBudget {...weekBudget} inline={name.inline} onOpen={onOpenBudget} />}

        <div className="week-strip-legend">
          <span className="week-strip-legend-item">
            <span className="week-strip-swatch week-strip-swatch-calories" />
            Calories
          </span>
          <span className="week-strip-legend-item">
            <span className="week-strip-swatch week-strip-swatch-budget" />
            Budget
          </span>
          <span className="week-strip-legend-item">
            <span className="week-strip-swatch week-strip-swatch-over" />
            Over
          </span>
        </div>
      </div>

      <div className="week-strip-pages" ref={pages}>
        <div key={weekKey} className={`week-strip-days ${way}`}>
          {days.map((day) => (
            <DayTile
              key={day.key}
              dayName={day.dayName}
              date={day.date}
              state={day.state}
              label={day.label}
              bars={day.bars}
              selected={day.selected}
              onClick={() => onDayClick(day)}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

export default WeekStrip
