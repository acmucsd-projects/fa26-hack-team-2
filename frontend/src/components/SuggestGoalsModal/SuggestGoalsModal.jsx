import { useState } from 'react'
import Modal from '../Modal/Modal'
import { ACTIVITY, suggestGoals } from '../../lib/dining'
import { formatNumber } from '../../lib/plan'
import '../SettingsModal/SettingsModal.css'
import './SuggestGoalsModal.css'

// "Suggest goals for me", opened over Settings: daily calories and macros from
// age, sex, height, weight and activity. "Use these" puts them in the Settings
// form (onUse), where they still have to be saved. What's typed here isn't kept.

const EMPTY_BODY = { age: '', sex: '', feet: '', inches: '', weightLb: '', activity: 'light' }

function SuggestGoalsModal({ onUse, onClose }) {
  const [body, setBody] = useState(EMPTY_BODY)
  const number = (key) => Number(body[key])
  const heightIn = number('feet') * 12 + (number('inches') || 0)
  const problems = []
  if (!(number('age') >= 15 && number('age') <= 100)) problems.push('age')
  if (!(heightIn >= 48 && heightIn <= 96)) problems.push('height')
  if (!(number('weightLb') >= 70 && number('weightLb') <= 500)) problems.push('weight')
  const ready = problems.length === 0
  const suggestion = ready
    ? suggestGoals({ age: number('age'), sex: body.sex, heightIn, weightLb: number('weightLb'), activity: body.activity })
    : null
  const field = (key) => ({ value: body[key], onChange: (event) => setBody({ ...body, [key]: event.target.value }) })

  // It opens over the Settings form, and React passes events up to it even
  // though this form isn't inside it on the page: without stopPropagation,
  // "Use these" would also save Settings.
  function submit(event) {
    event.preventDefault()
    event.stopPropagation()
    if (suggestion) onUse(suggestion)
  }

  return (
    <Modal
      title="Suggest goals for me"
      subtitle="Based on your age, height, weight and activity"
      onClose={onClose}
    >
      <form className="suggest-goals" onSubmit={submit} noValidate>
        <div className="suggest-goals-grid">
          <label className="goals-field">
            Age
            <input type="number" min="15" max="100" inputMode="numeric" {...field('age')} />
          </label>
          <label className="goals-field">
            Sex
            <select {...field('sex')}>
              <option value="">Prefer not to say</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
            </select>
          </label>
          <label className="goals-field">
            Height (ft)
            <input type="number" min="4" max="8" inputMode="numeric" {...field('feet')} />
          </label>
          <label className="goals-field">
            (in)
            <input type="number" min="0" max="11" inputMode="numeric" {...field('inches')} />
          </label>
          <label className="goals-field">
            Weight (lb)
            <input type="number" min="70" max="500" inputMode="numeric" {...field('weightLb')} />
          </label>
          <label className="goals-field">
            Activity
            <select {...field('activity')}>
              {ACTIVITY.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="suggest-goals-result" aria-live="polite">
          {suggestion
            ? `${formatNumber(suggestion.calories)} cal · ${suggestion.proteinG} g protein · ${suggestion.carbsG} g carbs · ${suggestion.fatG} g fat. An estimate, not medical advice. Not saved.`
            : 'Fill in your age, height and weight to see a suggestion. These aren’t saved.'}
        </p>
        <div className="suggest-goals-actions">
          <button type="button" className="settings-link" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="settings-small-button" disabled={!suggestion}>
            Use these
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default SuggestGoalsModal
