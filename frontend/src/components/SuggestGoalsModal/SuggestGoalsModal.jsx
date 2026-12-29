import { useState } from 'react'
import Icon from '../Icon/Icon'
import Modal from '../Modal/Modal'
import { ACTIVITY, lowestHealthyLb, minCalories, suggestGoals, weightPlans } from '../../lib/dining'
import { addDays, formatDay, formatNumber, fromKey, todayInSanDiego } from '../../lib/plan'
import '../SettingsModal/SettingsModal.css'
import './SuggestGoalsModal.css'

// "Suggest goals for me", opened over Settings: daily calories and macros from
// age, sex, height, weight and activity. With "Maintain my weight" unchecked it
// asks for a target weight and offers three paces to get there, each with its
// own calories and the day it would be reached. "Use this" puts them in the Settings
// form (onUse), where they still have to be saved. What's typed here isn't kept.

const EMPTY_BODY = { age: '', sex: '', feet: '', inches: '', weightLb: '', activity: 'light', targetLb: '' }

function SuggestGoalsModal({ onUse, onClose }) {
  const [body, setBody] = useState(EMPTY_BODY)
  const [maintaining, setMaintaining] = useState(true)
  const [pace, setPace] = useState(null) // lb a week, one of PACES
  const today = fromKey(todayInSanDiego())
  const number = (key) => Number(body[key])
  const heightIn = number('feet') * 12 + (number('inches') || 0)
  const problems = []
  if (!(number('age') >= 15 && number('age') <= 100)) problems.push('age')
  if (!(heightIn >= 48 && heightIn <= 96)) problems.push('height')
  if (!(number('weightLb') >= 70 && number('weightLb') <= 500)) problems.push('weight')
  const ready = problems.length === 0
  const maintain = ready
    ? suggestGoals({ age: number('age'), sex: body.sex, heightIn, weightLb: number('weightLb'), activity: body.activity })
    : null
  const targetLb = number('targetLb')
  const targetReady = targetLb >= 70 && targetLb <= 500 && targetLb !== number('weightLb')
  const plans =
    !maintaining && ready && targetReady ? weightPlans({ maintain, sex: body.sex, weightLb: number('weightLb'), targetLb }) : []
  // Only a note: the target can still be used.
  const lowTarget = plans.length > 0 && targetLb < lowestHealthyLb(heightIn)
  const picked = plans.find((plan) => plan.pace === pace && !plan.tooLow)
  const suggestion = maintaining ? maintain : (picked?.goals ?? null)

  let hint = 'Fill in your age, height and weight to see a suggestion. These aren’t saved.'
  if (!maintaining) {
    if (plans.length > 0) hint = plans.every((plan) => plan.tooLow) ? 'Each of these is too few calories a day for you.' : 'Pick how fast you want to get there.'
    else if (ready && targetLb === number('weightLb')) hint = 'That’s your weight now. Enter a different target, or check "Maintain my weight".'
    else hint = 'Fill in your age, height, weight and target weight to see your options. These aren’t saved.'
  }
  const field = (key) => ({ value: body[key], onChange: (event) => setBody({ ...body, [key]: event.target.value }) })

  // It opens over the Settings form, and React passes events up to it even
  // though this form isn't inside it on the page: without stopPropagation,
  // "Use this" would also save Settings.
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
        <div className="suggest-goals-weight">
          <label className="suggest-goals-check">
            <input type="checkbox" checked={maintaining} onChange={(event) => setMaintaining(event.target.checked)} />
            Maintain my weight
          </label>
          {!maintaining && (
            <label className="goals-field">
              Target weight (lb)
              <input type="number" min="70" max="500" inputMode="numeric" {...field('targetLb')} />
            </label>
          )}
        </div>
        <div role="status">
          {lowTarget && (
            <p className="suggest-goals-note">
              {targetLb} lb is considered underweight for your height (a BMI under 18.5). The healthy range starts
              around {lowestHealthyLb(heightIn)} lb. Consider talking to a doctor first.
            </p>
          )}
        </div>
        {plans.length > 0 && (
          <div className="settings-plans" role="radiogroup" aria-label="How fast to reach your target weight">
            {plans.map((plan) => {
              const on = plan === picked
              return (
                <button
                  key={plan.pace}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={`settings-plan suggest-goals-pace${on ? ' is-on' : ''}`}
                  disabled={plan.tooLow}
                  onClick={() => setPace(plan.pace)}
                >
                  <span>
                    <span className="suggest-goals-pace-name">
                      {targetLb < number('weightLb') ? 'Lose' : 'Gain'} {plan.pace} lb a week
                    </span>
                    <span className="suggest-goals-pace-date">
                      {plan.tooLow
                        ? `Under ${formatNumber(minCalories(body.sex))} cal a day: talk to a doctor first`
                        : `Reach ${targetLb} lb around ${formatDay(addDays(today, plan.days), { month: 'short', day: 'numeric', year: 'numeric' })}`}
                    </span>
                  </span>
                  <span className="suggest-goals-pace-calories">
                    {formatNumber(plan.goals.calories)} cal
                    {on && <Icon name="check" size={14} />}
                  </span>
                </button>
              )
            })}
          </div>
        )}
        <p className="suggest-goals-result" aria-live="polite">
          {suggestion
            ? `${formatNumber(suggestion.calories)} cal · ${suggestion.proteinG} g protein · ${suggestion.carbsG} g carbs · ${suggestion.fatG} g fat. An estimate, not medical advice. Not saved.`
            : hint}
        </p>
        <div className="suggest-goals-actions">
          <button type="button" className="settings-link" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="settings-small-button" disabled={!suggestion}>
            Use this
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default SuggestGoalsModal
