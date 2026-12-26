import './DayTile.css'

// One day in the week strip.
//   label: what the tile says, for a screen reader: the date, calories,
//     spending and whether either is over.
//   bars: { calories, budget }, each { percent, unknown }: how much of the goal
//     is used, and whether some amounts aren't known (the rest of the bar is
//     hatched then). null: the day couldn't be loaded, so it shows a dash.
//   selected: the day being planned.
function DayTile({ dayName, date, state, label, bars, onClick, selected = false }) {
  return (
    <button
      type="button"
      className={`day-tile day-tile-${state}${selected ? ' day-tile-selected' : ''}`}
      onClick={onClick}
      aria-label={label}
      aria-pressed={selected}
    >
      <span className="day-tile-name">{dayName}</span>
      <span className="day-tile-date">{date}</span>
      <span className="day-tile-bars">
        {bars ? (
          ['calories', 'budget'].map((kind) => {
            const { percent, unknown } = bars[kind]
            return (
              <span key={kind} className={`day-tile-bar is-${kind}${percent > 100 ? ' is-over' : ''}${unknown ? ' is-unknown' : ''}`}>
                <span className="day-tile-fill" style={{ width: `${Math.min(percent, 100)}%` }} />
              </span>
            )
          })
        ) : (
          <span className="day-tile-missing">–</span>
        )}
      </span>
    </button>
  )
}

export default DayTile
