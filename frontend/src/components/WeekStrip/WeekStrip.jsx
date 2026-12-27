import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import DayTile from '../DayTile/DayTile'
import Icon from '../Icon/Icon'
import './WeekStrip.css'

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

// Changing week (the arrows): the tiles stay where they
// are and only what's on them changes, slipping in a few pixels from the side
// the new week is on. The dates in the title move the same way.
function WeekStrip({ weekKey, name, rangeLabel, days, onPrevWeek, onNextWeek, onDayClick }) {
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

  const [week, setWeek] = useState({ key: weekKey, way: '' })
  if (week.key !== weekKey) setWeek({ key: weekKey, way: weekKey > week.key ? 'is-forward' : 'is-back' })
  const { way } = week

  return (
    <div className={`week-strip${minimized ? ' is-minimized' : ''}`} style={{ '--tuck': `${tuck}px` }}>
      <div className="week-strip-header" ref={header} inert={minimized}>
        <div className="week-strip-nav">
          <button className="week-strip-arrow" onClick={onPrevWeek} aria-label="Previous week">
            <Icon name="arrow-left" />
          </button>
          <span className="week-strip-when">
            <span className="week-strip-title">{name.title}</span>
            {/* "Week of Jan 3" already says the date. */}
            {name.near && <span key={weekKey} className={`week-strip-range ${way}`}>{rangeLabel}</span>}
          </span>
          <button className="week-strip-arrow" onClick={onNextWeek} aria-label="Next week">
            <Icon name="arrow-right" />
          </button>
        </div>

        <div className="week-strip-legend">
          <span className="week-strip-legend-item">
            <span className="week-strip-swatch week-strip-swatch-calories" />
            Calories
          </span>
          <span className="week-strip-legend-item">
            <span className="week-strip-swatch week-strip-swatch-budget" />
            Budget
          </span>
        </div>
      </div>

      <div className="week-strip-pages">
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
