import { useState } from 'react'
import Icon from '../Icon/Icon'
import './QuantityControls.css'

// − / count / + / remove, for a planned meal. Used on the day's meal list
// (shown on hover) and in the Add food popup (shown once an item is added).
// "−" never removes; the trash button does, so a meal can't disappear by
// pressing "−" one time too many.

// The count rolls up when it goes up and down when it goes down, so a press
// visibly lands on the number.
function useCountDirection(servings) {
  const [shown, setShown] = useState({ value: servings, dir: 0 })
  if (servings !== shown.value) {
    // Adjusting state while rendering (React's pattern for "previous value").
    setShown({ value: servings, dir: servings > shown.value ? 1 : -1 })
  }
  return shown.dir
}

function QuantityControls({ name, servings, canDecrease, onDecrease, onIncrease, onRemove, increaseLabel }) {
  const dir = useCountDirection(servings)
  return (
    <div className="qty" role="group" aria-label={`${name}: ${servings} ${servings === 1 ? 'serving' : 'servings'}`}>
      <button type="button" className="step-btn" onClick={onDecrease} disabled={!canDecrease} aria-label={`Fewer servings of ${name}`}>
        −
      </button>
      <span className="qty-count" aria-hidden="true">
        <span key={servings} className={dir > 0 ? 'qty-roll-up' : dir < 0 ? 'qty-roll-down' : undefined}>
          {servings}
        </span>
      </span>
      <button type="button" className="step-btn" onClick={onIncrease} aria-label={increaseLabel ?? `More servings of ${name}`}>
        +
      </button>
      <button type="button" className="step-btn qty-remove" onClick={onRemove} aria-label={`Remove ${name}`} title="Remove">
        <Icon name="trash" />
      </button>
    </div>
  )
}

// "+ Add" until the food is planned, then − / count / + / remove (they swap
// straight away). After a remove made here, "+ Add" comes back with a quick fade.
export function AddOrQuantity({ name, planned, onAdd, onDecrease, onRemove, increaseLabel, addLabel }) {
  const [touched, setTouched] = useState(false)
  if (planned) {
    return (
      <QuantityControls
        name={name}
        servings={planned}
        canDecrease={planned > 1}
        onDecrease={onDecrease}
        onIncrease={onAdd}
        onRemove={onRemove}
        increaseLabel={increaseLabel}
      />
    )
  }
  return (
    <button
      type="button"
      className={`food-add${touched ? ' is-back' : ''}`}
      onClick={() => {
        setTouched(true)
        onAdd()
      }}
      aria-label={addLabel}
    >
      + Add
    </button>
  )
}

export default QuantityControls
