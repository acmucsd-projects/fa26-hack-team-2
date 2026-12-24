import OverSticker from '../OverSticker/OverSticker'
import smileSticker from '../../assets/stickers/smile.svg'
import starSticker from '../../assets/stickers/star.svg'
import './LunchBox.css'

// How full a compartment is, from 0 (empty) to 1 (full).
function levelOf(value, goal) {
  if (!goal) return 0
  return Math.min(Math.max((value ?? 0) / goal, 0), 1)
}

function formatDollars(cents) {
  return `$${((cents ?? 0) / 100).toFixed(2)}`
}

function formatNumber(value) {
  return Math.round(value ?? 0).toLocaleString()
}

// One section of the lunch box. The colored "food" rises like water
// as you get closer to the goal.
//   tone="ink"   -> navy numbers (for the lighter colors)
//   tone="light" -> white numbers (for the darker colors)
function Compartment({ name, value, goalText, level, color, pattern, size, tone, isOver = false, children }) {
  return (
    <div className={`compartment compartment-${size}`} style={{ '--compartment-color': color }}>
      <div className={`compartment-box compartment-pattern-${pattern}${isOver ? ' compartment-over' : ''}`}>
        {level > 0 && <div className="compartment-fill" style={{ '--level': level }} />}
        <div className={`compartment-label compartment-label-${tone}`}>
          <span className="compartment-name">{name}</span>
          <span className="compartment-value">{value}</span>
          <span className="compartment-goal">{goalText}</span>
        </div>
      </div>
      {children}
    </div>
  )
}

function LunchBox({ stats, goals }) {
  const spentCents = stats.spentCents ?? 0
  const overCents = goals.budgetCents ? spentCents - goals.budgetCents : 0
  const isOverBudget = overCents > 0

  return (
    <div className="lunchbox">
      <svg className="lunchbox-handle" width="220" height="44" viewBox="0 0 220 44" fill="none" aria-hidden="true">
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
          <div className="lunchbox-row lunchbox-row-top">
            <Compartment
              name="calories"
              value={formatNumber(stats.calories)}
              goalText={goals.calories ? `of ${formatNumber(goals.calories)} cal` : 'no goal set'}
              level={levelOf(stats.calories, goals.calories)}
              color="var(--bubble-teal)"
              pattern="stripes"
              size="lg"
              tone="ink"
            >
              <img className="lunchbox-sticker lunchbox-sticker-smile" src={smileSticker} alt="" />
            </Compartment>

            <Compartment
              name="budget"
              value={formatDollars(spentCents)}
              goalText={goals.budgetCents ? `of ${formatDollars(goals.budgetCents)}` : 'no budget set'}
              level={levelOf(spentCents, goals.budgetCents)}
              color="var(--bubble-blue)"
              pattern="dots"
              size="md"
              tone="light"
              isOver={isOverBudget}
            >
              {isOverBudget && (
                <OverSticker className="lunchbox-sticker lunchbox-sticker-over" tilt={-8}>
                  +{formatDollars(overCents)}
                </OverSticker>
              )}
            </Compartment>
          </div>

          <div className="lunchbox-row lunchbox-row-bottom">
            <Compartment
              name="protein"
              value={`${formatNumber(stats.proteinG)}g`}
              goalText={goals.proteinG ? `of ${formatNumber(goals.proteinG)}g` : 'no goal set'}
              level={levelOf(stats.proteinG, goals.proteinG)}
              color="var(--bubble-pink)"
              pattern="zigzag"
              size="sm"
              tone="light"
            />
            <Compartment
              name="carbs"
              value={`${formatNumber(stats.carbsG)}g`}
              goalText={goals.carbsG ? `of ${formatNumber(goals.carbsG)}g` : 'no goal set'}
              level={levelOf(stats.carbsG, goals.carbsG)}
              color="var(--bubble-yellow)"
              pattern="sprinkles"
              size="sm"
              tone="ink"
            >
              <img className="lunchbox-sticker lunchbox-sticker-star" src={starSticker} alt="" />
            </Compartment>
            <Compartment
              name="fat"
              value={`${formatNumber(stats.fatG)}g`}
              goalText={goals.fatG ? `of ${formatNumber(goals.fatG)}g` : 'no goal set'}
              level={levelOf(stats.fatG, goals.fatG)}
              color="var(--bubble-coral)"
              pattern="waves"
              size="sm"
              tone="ink"
            />
          </div>
        </div>
      </div>
    </div>
  )
}

export default LunchBox
