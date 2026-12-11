import OverSticker from '../OverSticker/OverSticker'
import smileSticker from '../../assets/stickers/smile-small.svg'
import './Receipt.css'

function formatCents(cents) {
  return cents == null ? '?' : (cents / 100).toFixed(2)
}

function formatCalories(calories) {
  return calories == null ? '? cal' : `${Math.round(calories).toLocaleString()} cal`
}

// A paper receipt listing the day's meals and how much money is left.
function Receipt({ dateLabel, isToday, meals, totalCalories, spentCents, budgetCents }) {
  const leftCents = (budgetCents ?? 0) - (spentCents ?? 0)
  const isOver = budgetCents != null && leftCents < 0
  // oldest first, like a real receipt
  const inOrder = [...meals].sort((a, b) => a.loggedAt.localeCompare(b.loggedAt))

  return (
    <div className="receipt">
      <div className="receipt-row receipt-header">
        <span className="receipt-title">{isToday ? "TODAY'S RECEIPT" : 'RECEIPT'}</span>
        <span className="receipt-date">{dateLabel}</span>
      </div>

      <div className="receipt-dashes" />

      {meals.length === 0 && <p className="receipt-empty">NO MEALS LOGGED YET</p>}
      {inOrder.map((meal) => (
        <div key={meal.id} className="receipt-row receipt-meal">
          <div className="receipt-meal-left">
            <span className="receipt-meal-name">{meal.name.toUpperCase()}</span>
            <span className="receipt-meal-detail">
              {meal.locationName ? `${meal.locationName} · ` : ''}
              {formatCalories(meal.calories)}
            </span>
          </div>
          <span className="receipt-meal-price">{formatCents(meal.priceCents)}</span>
        </div>
      ))}

      <div className="receipt-dashes" />

      <div className="receipt-row receipt-total">
        <span>TOTAL · {formatCalories(totalCalories).toUpperCase()}</span>
        <span>${formatCents(spentCents ?? 0)}</span>
      </div>
      <div className="receipt-row receipt-budget">
        <span>DAILY BUDGET</span>
        <span>{budgetCents == null ? 'NOT SET' : `$${formatCents(budgetCents)}`}</span>
      </div>
      {budgetCents != null && (
        <div className={`receipt-row receipt-left${isOver ? ' receipt-left-over' : ''}`}>
          <span>{isOver ? 'OVER' : isToday ? 'LEFT TODAY' : 'LEFT'}</span>
          <span>${formatCents(Math.abs(leftCents))}</span>
        </div>
      )}

      <div className="receipt-zigzag" />

      {isOver ? (
        <OverSticker className="receipt-sticker receipt-sticker-over" tilt={-12}>OVER</OverSticker>
      ) : (
        <img className="receipt-sticker receipt-sticker-smile" src={smileSticker} alt="" />
      )}
    </div>
  )
}

export default Receipt
