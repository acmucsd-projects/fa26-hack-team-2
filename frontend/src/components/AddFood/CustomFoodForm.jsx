import { useState } from 'react'
import GlassSwitch from '../Glass/GlassSwitch'
import '../SettingsModal/SettingsModal.css'

// "Custom item": a food that isn't on any dining hall menu (a protein bar, a
// coffee from off campus). Only the name is required; anything left empty is
// "unknown", like missing menu data, and isn't counted as zero.
// Signed in, it's saved to the account as a personal food (Foods with
// personal: true); otherwise in this browser. Either way it's in My foods.

const EMPTY_FORM = { name: '', price: '', calories: '', proteinG: '', carbsG: '', fatG: '', beverage: false }

const NUMBERS = [
  { key: 'price', label: 'Price ($)', max: 1000, step: '0.25' },
  { key: 'calories', label: 'Calories', max: 10000, step: '10' },
  { key: 'proteinG', label: 'Protein (g)', max: 1000, step: '1' },
  { key: 'carbsG', label: 'Carbs (g)', max: 1000, step: '1' },
  { key: 'fatG', label: 'Fat (g)', max: 1000, step: '1' },
]

function CustomFoodForm({ dayLabel, signedIn, onAdd, onShowMine }) {
  const [form, setForm] = useState(EMPTY_FORM)
  const [error, setError] = useState(null) // { key: the field, text }
  const [added, setAdded] = useState('')

  const set = (key) => (event) => {
    setForm({ ...form, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value })
    setError(null)
    setAdded('')
  }

  function submit(event) {
    event.preventDefault()
    const fail = (key, text) => {
      setError({ key, text })
      event.target.elements[key].focus()
    }
    const name = form.name.trim()
    if (!name) return fail('name', 'Give the food a name')

    const values = {}
    for (const { key, label, max } of NUMBERS) {
      const text = String(form[key]).trim()
      if (text === '') {
        values[key] = null
        continue
      }
      const value = Number(text)
      if (!Number.isFinite(value) || value < 0 || value > max) {
        return fail(key, `${label.split(' (')[0]} must be a number from 0 to ${max}`)
      }
      values[key] = value
    }

    onAdd(
      {
        name,
        calories: values.calories,
        proteinG: values.proteinG,
        carbsG: values.carbsG,
        fatG: values.fatG,
        beverage: form.beverage,
      },
      values.price === null ? null : Math.round(values.price * 100),
    )
    setForm(EMPTY_FORM)
    setAdded(name)
  }

  const field = (key) => ({
    name: key,
    value: form[key],
    onChange: set(key),
    'aria-invalid': error?.key === key || undefined,
    'aria-describedby': error?.key === key ? 'custom-food-error' : undefined,
  })

  return (
    <form className="goals-form custom-food" onSubmit={submit} noValidate data-scroll-edge>
      <label className="goals-field">
        Name
        <input {...field('name')} placeholder="Protein bar" maxLength={80} autoFocus />
      </label>
      <div className="custom-food-grid">
        {NUMBERS.map(({ key, label, step }) => (
          <label key={key} className="goals-field">
            {label}
            <input
              type="number"
              min="0"
              step={step}
              inputMode="decimal"
              placeholder="Unknown"
              {...field(key)}
            />
          </label>
        ))}
        <GlassSwitch
          className="custom-food-drink"
          checked={form.beverage}
          onChange={(beverage) => set('beverage')({ target: { type: 'checkbox', checked: beverage } })}
        >
          It&apos;s a drink
        </GlassSwitch>
      </div>
      <p className="settings-note custom-food-note">
        Leave a number empty if you don&apos;t know it. It&apos;s saved to My foods {signedIn ? 'in your account' : 'in this browser'}.
      </p>

      {error && (
        <p className="settings-error" id="custom-food-error" role="alert">
          {error.text}
        </p>
      )}
      {added && (
        <p className="custom-food-added" role="status">
          Added {added} to {dayLabel}.{' '}
          <button type="button" className="add-food-link" onClick={onShowMine}>
            See My foods
          </button>
        </p>
      )}

      <button type="submit" className="goals-save custom-food-submit">
        + Add to {dayLabel}
      </button>
    </form>
  )
}

export default CustomFoodForm
