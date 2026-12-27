import { useState } from 'react'
import { AddOrQuantity } from '../QuantityControls/QuantityControls'
import { formatMoney, formatNumber } from '../../lib/plan'
import { previewHandlers } from './preview'

// "My foods": custom items entered before, most recently used first (from
// GET /api/me/foods when signed in). Each adds again with one click, using the
// price it had last time.

function macroLine(food) {
  const parts = [
    food.proteinG !== null && `${formatNumber(food.proteinG)} g protein`,
    food.carbsG !== null && `${formatNumber(food.carbsG)} g carbs`,
    food.fatG !== null && `${formatNumber(food.fatG)} g fat`,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'Macros unknown'
}

// The order is kept while the list is open: the account re-sorts My foods
// after each add (most recently logged first), and rows shouldn't jump under
// the pointer. Foods new since the list opened go on top.
function useStableOrder(foods) {
  const [order] = useState(() => foods.map((food) => food.id))
  const position = new Map(order.map((id, index) => [id, index]))
  return [...foods].sort((a, b) => (position.get(a.id) ?? -1) - (position.get(b.id) ?? -1))
}

// A food whose price isn't known has a box for it: what's typed is used for
// this meal, and next time.
function MyFood({ food, signedIn, planned, onAdd, onDecrease, onRemove, onPreview, onForget }) {
  const [price, setPrice] = useState('')
  const typed = price.trim() === '' ? NaN : Number(price)
  const priceCents = food.lastPriceCents ?? (typed >= 0 && typed <= 1000 ? Math.round(typed * 100) : null)
  return (
    <li
      className="food-row"
      {...previewHandlers(onPreview, {
        id: `food:${food.id}`,
        calories: food.calories,
        priceCents,
        proteinG: food.proteinG,
        carbsG: food.carbsG,
        fatG: food.fatG,
      })}
    >
      <div className="food-main">
        <span className="food-name">{food.name}</span>
        <span className="food-where">{macroLine(food)}</span>
        <span className="food-tags">
          <span className="food-tag food-tag-custom">Your food</span>
          {food.beverage && <span className="food-tag">Drink</span>}
          {signedIn && food.timesLogged > 0 && (
            <span>
              Logged {food.timesLogged} {food.timesLogged === 1 ? 'time' : 'times'}
            </span>
          )}
          <button type="button" className="food-forget" onClick={() => onForget(food)} aria-label={`Remove ${food.name} from My foods`}>
            Remove from My foods
          </button>
        </span>
      </div>
      <div className="food-side">
        {food.lastPriceCents === null && !planned ? (
          <label className="food-price-field">
            $
            <input
              type="number"
              min="0"
              max="1000"
              step="0.25"
              inputMode="decimal"
              placeholder="Price?"
              aria-label={`Price of ${food.name} in dollars, if you know it`}
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
          </label>
        ) : (
          <span className="food-price">{priceCents === null ? 'price unknown' : formatMoney(priceCents)}</span>
        )}
        <span className="food-cal">{food.calories === null ? 'cal unknown' : `${formatNumber(food.calories)} cal`}</span>
      </div>
      <AddOrQuantity
        name={food.name}
        planned={planned}
        onAdd={() => onAdd({ ...food, lastPriceCents: priceCents })}
        onDecrease={() => onDecrease(`food:${food.id}`)}
        onRemove={() => onRemove(`food:${food.id}`)}
        increaseLabel={`Add another ${food.name}`}
        addLabel={`Add ${food.name}`}
      />
    </li>
  )
}

function MyFoodsList({ foods: latest, signedIn, plannedServings, onNew, ...handlers }) {
  const foods = useStableOrder(latest)
  const [text, setText] = useState('')
  if (!foods.length) {
    return (
      <div className="add-food-body">
        <p className="add-food-empty">
          Foods you add with Custom item show up here, ready to add again.{' '}
          <button type="button" className="add-food-link" onClick={onNew}>
            Add a custom item
          </button>
        </p>
      </div>
    )
  }

  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  const found = foods.filter((food) => words.every((word) => food.name.toLowerCase().includes(word)))
  return (
    <>
      <div className="add-food-search">
        <input
          type="search"
          autoComplete="off"
          placeholder="Search My foods"
          aria-label="Search My foods"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <div className="add-food-body" data-scroll-edge>
        <p className="add-food-status" role="status">
          {words.length > 0 && `${found.length} of `}
          {foods.length} {foods.length === 1 ? 'food' : 'foods'} {signedIn ? 'in your account' : 'in this browser'}
        </p>
        <ul className="add-food-list">
          {found.map((food) => (
            <MyFood key={food.id} food={food} signedIn={signedIn} planned={plannedServings.get(`food:${food.id}`)} {...handlers} />
          ))}
        </ul>
        {found.length === 0 && (
          <p className="add-food-empty">
            None of your foods match “{text.trim()}”.{' '}
            <button type="button" className="add-food-link" onClick={onNew}>
              Add a custom item
            </button>
          </p>
        )}
      </div>
    </>
  )
}

export default MyFoodsList
