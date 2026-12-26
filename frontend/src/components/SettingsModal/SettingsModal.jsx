import { useEffect, useRef, useState } from 'react'
import GlassSegmented from '../Glass/GlassSegmented'
import GlassSlider from '../Glass/GlassSlider'
import Icon from '../Icon/Icon'
import Modal from '../Modal/Modal'
import { ALLERGENS } from '../../lib/tags'
import { formatMoney, formatNumber, loadDietDefaults } from '../../lib/plan'
import {
  ACTIVITY,
  DINING_PLANS,
  YEAR_DAYS,
  customDailyCents,
  daysUntil,
  planById,
  planDailyCents,
  startingDining,
  suggestGoals,
} from '../../lib/dining'
import { changeGoal, macroCalories, macroLimit } from '../../lib/macros'
import { CONTRASTS, THEMES, setContrast, setTheme, useContrastChoice, useThemeChoice } from '../../lib/theme'
import '../AddFood/AddFoodModal.css'
import './SettingsModal.css'

// Settings, as in the Settings design: three cards.
//   Dining plan: pick a UCSD plan (its Dining Dollars over the year set the
//     daily budget), or "Custom" with the money left and the day it must last.
//   Budget: per day or per week (always 7 x the daily budget); "Change amount"
//     or a double-click on the amount sets your own instead of a plan's.
//   Daily goals: calories and macros with − / +, where the calories come from,
//     and "Suggest goals for me" (age, height, weight, activity).
// Display: light or dark, and how strong the contrast is; both apply as soon
// as they're picked (no Save needed).
// Two more tabs keep what the old Settings had: Account (name and phone, when
// signed in) and Search filters (Add food's starting diet and allergens).
// The plan, budget and goals are saved to the account when signed in, otherwise
// in this browser; filters are kept in this browser.

const GOALS = [
  { key: 'calories', label: 'Calories', unit: 'cal', step: 50, max: 10000, slider: [1000, 4000], color: 'var(--cal)' },
  { key: 'proteinG', label: 'Protein', unit: 'g', step: 5, max: 1000, slider: [0, 300], color: 'var(--protein)', calPerG: 4 },
  { key: 'carbsG', label: 'Carbs', unit: 'g', step: 5, max: 1000, slider: [0, 600], color: 'var(--carbs)', calPerG: 4 },
  { key: 'fatG', label: 'Fat', unit: 'g', step: 5, max: 1000, slider: [0, 200], color: 'var(--fat)', calPerG: 9 },
]

const PERIODS = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
]

// The budget slider's top end, per day ($60; typing or "Change amount" can go higher).
const BUDGET_MAX_DAILY = 60

const PHONE = /^\+[1-9]\d{0,2} \(\d{3}\) \d{3}-\d{4}$/

const TABS = [
  { id: 'plan', label: 'Plan and goals' },
  { id: 'account', label: 'Account' },
  { id: 'filters', label: 'Search filters' },
  { id: 'display', label: 'Display' },
]

// $20, or $20.50 when there are cents.
const dollars = (cents) => (cents % 100 === 0 ? `$${formatNumber(cents / 100)}` : formatMoney(cents))
const shortDate = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// ---- Dining plan ----

// invalid(name) marks the field an error is about (see SettingsModal).
function DiningPlanCard({ dining, onChange, invalid }) {
  const custom = dining.plan === 'custom'
  const days = daysUntil(dining.until)
  return (
    <section className="settings-card" aria-labelledby="settings-plan-title">
      <h3 className="settings-card-title" id="settings-plan-title">
        Dining plan
      </h3>
      <p className="settings-card-note">Pick the one on your account</p>
      <div className="settings-plans" role="radiogroup" aria-labelledby="settings-plan-title">
        {DINING_PLANS.map((plan) => {
          const on = dining.plan === plan.id
          return (
            <button
              key={plan.id}
              type="button"
              role="radio"
              aria-checked={on}
              className={`settings-plan${on ? ' is-on' : ''}`}
              onClick={() => onChange({ ...dining, plan: plan.id })}
            >
              <span>{plan.name}</span>
              {on && <Icon name="check" size={14} />}
            </button>
          )
        })}
        <button
          type="button"
          role="radio"
          aria-checked={custom}
          className={`settings-plan settings-plan-custom${custom ? ' is-on' : ''}`}
          onClick={() => onChange({ ...dining, plan: 'custom' })}
        >
          <span>Custom · enter money left</span>
          {custom && <Icon name="check" size={14} />}
        </button>
      </div>

      {custom && (
        <div className="settings-custom">
          <label className="settings-mini-field">
            Money left ($)
            <input
              {...invalid('moneyLeft')}
              type="number"
              min="0"
              step="1"
              inputMode="decimal"
              placeholder="1,250"
              value={dining.moneyLeftCents === null ? '' : dining.moneyLeftCents / 100}
              onChange={(event) =>
                onChange({
                  ...dining,
                  moneyLeftCents: event.target.value === '' ? null : Math.max(0, Math.round(Number(event.target.value) * 100)),
                })
              }
            />
          </label>
          <label className="settings-mini-field">
            Lasts until
            <input {...invalid('until')} type="date" value={dining.until} onChange={(event) => onChange({ ...dining, until: event.target.value })} />
          </label>
          <p className="settings-card-note">{days > 0 ? `${days} days from today` : 'Pick a day after today'}</p>
        </div>
      )}
    </section>
  )
}

// ---- Budget ----

function BudgetCard({ dining, dailyCents, ownCents, onOwn }) {
  const [period, setPeriod] = useState('daily')
  const [editing, setEditing] = useState(false)
  const plan = planById(dining.plan)

  // "Change amount", or a double-click on the amount: start from the amount
  // shown, as "your own amount".
  function startEditing() {
    onOwn(dailyCents ?? 0)
    setEditing(true)
  }
  const weekly = period === 'weekly'
  const shown = dailyCents === null ? null : weekly ? dailyCents * 7 : dailyCents

  let source = 'Your own amount'
  if (plan) source = `Set from your ${plan.name} plan`
  if (dining.plan === 'custom') source = 'Set from the money you have left'

  function edit(value) {
    const cents = value === '' ? 0 : Math.max(0, Math.round(Number(value) * 100))
    onOwn(weekly ? Math.round(cents / 7) : cents)
  }

  return (
    <section className="settings-card" aria-labelledby="settings-budget-title">
      <h3 className="settings-card-title" id="settings-budget-title">
        Budget
      </h3>
      <p className="settings-card-note">{source}</p>

      <GlassSegmented
        className="settings-toggle"
        label="Show the budget"
        options={PERIODS}
        value={period}
        onChange={setPeriod}
      />

      {editing ? (
        <label className="settings-amount settings-amount-edit">
          <span aria-hidden="true">$</span>
          <input
            type="number"
            min="0"
            step="0.5"
            inputMode="decimal"
            autoFocus
            onFocus={(event) => event.target.select()}
            aria-label={`Budget per ${weekly ? 'week' : 'day'} in dollars`}
            value={(weekly ? ownCents * 7 : ownCents) / 100}
            onChange={(event) => edit(event.target.value)}
            onBlur={() => setEditing(false)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              setEditing(false)
            }}
          />
          <span className="settings-amount-per">per {weekly ? 'week' : 'day'}</span>
        </label>
      ) : (
        <p className="settings-amount is-editable" title="Double-click to change" onDoubleClick={startEditing}>
          <span className="settings-amount-value">{shown === null ? '$–' : dollars(shown)}</span>
          <span className="settings-amount-per">per {weekly ? 'week' : 'day'}</span>
        </p>
      )}

      {dailyCents !== null && (
        <p className="settings-amount-other">= {weekly ? `${dollars(dailyCents)} per day` : `${dollars(dailyCents * 7)} per week`}</p>
      )}

      <div className="settings-budget-slider">
        <GlassSlider
          value={(shown ?? 0) / 100}
          min={0}
          max={weekly ? BUDGET_MAX_DAILY * 7 : BUDGET_MAX_DAILY}
          step={weekly ? 1 : 0.5}
          color="var(--budget)"
          label={`Budget per ${weekly ? 'week' : 'day'} in dollars`}
          valueText={`${dollars(shown ?? 0)} per ${weekly ? 'week' : 'day'}`}
          onChange={(dollarsValue) => {
            const cents = Math.round(dollarsValue * 100)
            onOwn(weekly ? Math.round(cents / 7) : cents)
          }}
        />
        <span className="settings-slider-ends" aria-hidden="true">
          <span>$0</span>
          <span>{dollars((weekly ? BUDGET_MAX_DAILY * 7 : BUDGET_MAX_DAILY) * 100)}</span>
        </span>
      </div>

      {plan && (
        <p className="settings-card-note settings-budget-math">
          {dollars(plan.diningCents)} Dining Dollars ÷ {YEAR_DAYS} days of the school year. Its {dollars(plan.tritonCashCents)} Triton
          Cash isn&apos;t counted.
        </p>
      )}
      {dining.plan === 'custom' && dailyCents !== null && (
        <p className="settings-card-note settings-budget-math">
          {dollars(dining.moneyLeftCents)} over {daysUntil(dining.until)} days, until {shortDate(dining.until)}.
        </p>
      )}
      {dining.plan === 'custom' && dailyCents === null && (
        <p className="settings-card-note settings-budget-math">Enter the money you have left.</p>
      )}

      {!editing && (
        <button
          type="button"
          className="settings-link settings-budget-change"
          onClick={startEditing}
        >
          Change amount
        </button>
      )}
    </section>
  )
}

// ---- Daily goals ----

// limit: the most this goal can be (a macro stops at the whole calorie goal).
function Stepper({ goal, value, limit = goal.max, onChange }) {
  const set = (next) => onChange(Math.min(goal.max, limit, Math.max(0, Math.round(next))))
  return (
    <div className="settings-goal">
      <span className="settings-goal-name">
        <span className="settings-dot" style={{ background: goal.color }} />
        {goal.label}
      </span>
      <span className="settings-stepper">
        <button type="button" className="step-btn" aria-label={`Less ${goal.label.toLowerCase()}`} disabled={value <= 0} onClick={() => set(value - goal.step)}>
          −
        </button>
        <input
          type="text"
          inputMode="numeric"
          aria-label={`${goal.label} per day (${goal.unit})`}
          value={formatNumber(value)}
          onChange={(event) => set(Number(event.target.value.replace(/[^\d]/g, '')) || 0)}
        />
        <span className="settings-unit">{goal.unit}</span>
        <button type="button" className="step-btn" aria-label={`More ${goal.label.toLowerCase()}`} disabled={value >= Math.min(goal.max, limit)} onClick={() => set(value + goal.step)}>
          +
        </button>
      </span>
      <div className="settings-goal-slider">
        <GlassSlider
          value={value}
          min={goal.slider[0]}
          max={goal.slider[1]}
          step={goal.step}
          color={goal.color}
          label={`${goal.label} per day`}
          valueText={`${formatNumber(value)} ${goal.unit === 'cal' ? 'calories' : `grams of ${goal.label.toLowerCase()}`}`}
          onChange={set}
        />
      </div>
    </div>
  )
}

const EMPTY_BODY = { age: '', sex: '', feet: '', inches: '', weightLb: '', activity: 'light' }

function SuggestPanel({ onUse, onCancel }) {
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

  return (
    <div className="settings-suggest-panel">
      <p className="settings-suggest-title">Suggest goals for me</p>
      <div className="settings-suggest-grid">
        <label className="settings-mini-field">
          Age
          <input type="number" min="15" max="100" inputMode="numeric" {...field('age')} />
        </label>
        <label className="settings-mini-field">
          Sex
          <select {...field('sex')}>
            <option value="">Prefer not to say</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>
        <label className="settings-mini-field">
          Height (ft)
          <input type="number" min="4" max="8" inputMode="numeric" {...field('feet')} />
        </label>
        <label className="settings-mini-field">
          (in)
          <input type="number" min="0" max="11" inputMode="numeric" {...field('inches')} />
        </label>
        <label className="settings-mini-field">
          Weight (lb)
          <input type="number" min="70" max="500" inputMode="numeric" {...field('weightLb')} />
        </label>
        <label className="settings-mini-field">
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
      <p className="settings-card-note" aria-live="polite">
        {suggestion
          ? `${formatNumber(suggestion.calories)} cal · ${suggestion.proteinG} g protein · ${suggestion.carbsG} g carbs · ${suggestion.fatG} g fat. An estimate, not medical advice. Not saved.`
          : 'Fill in your age, height and weight to see a suggestion. These aren’t saved.'}
      </p>
      <div className="settings-suggest-actions">
        <button type="button" className="settings-link" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="settings-small-button" disabled={!suggestion} onClick={() => onUse(suggestion)}>
          Use these
        </button>
      </div>
    </div>
  )
}

function GoalsCard({ form, onChange }) {
  const [suggesting, setSuggesting] = useState(false)
  const macroCal = GOALS.filter((g) => g.calPerG).map((g) => ({ ...g, cal: form[g.key] * g.calPerG }))
  const totalCal = macroCalories(form)
  const shares = macroCal.map((g) => ({ ...g, share: totalCal ? g.cal / totalCal : 0 }))
  // Whole percents that still add up to 100.
  const percents = shares.map((g) => Math.round(g.share * 100))
  if (totalCal) percents[1] += 100 - percents.reduce((a, b) => a + b, 0)

  // The macros always follow the calories (see lib/macros.js).
  const memory = useRef(null)
  function change(key, value) {
    if (value === form[key]) return
    const next = changeGoal(form, key, value, memory.current)
    memory.current = next.memory
    onChange(next.goals)
  }

  return (
    <section className="settings-card" aria-labelledby="settings-goals-title">
      <h3 className="settings-card-title" id="settings-goals-title">
        Daily goals
      </h3>
      <p className="settings-card-note">Calories and macros per day</p>

      <div className="settings-goals">
        {GOALS.map((goal) => (
          <Stepper
            key={goal.key}
            goal={goal}
            value={form[goal.key]}
            limit={goal.calPerG && macroLimit(goal.key, form.calories)}
            onChange={(value) => change(goal.key, value)}
          />
        ))}
      </div>

      <p className="settings-mix-title">Where your calories come from</p>
      <div className="settings-mix" role="img" aria-label={shares.map((g, i) => `${percents[i]}% ${g.label.toLowerCase()}`).join(', ')}>
        {shares.map((g) => (
          <span key={g.key} style={{ flexGrow: g.share, background: g.color }} />
        ))}
      </div>
      <p className="settings-card-note">
        {totalCal ? shares.map((g, i) => `${percents[i]}% ${g.label.toLowerCase()}`).join(' · ') : 'No macro goals set'}
      </p>
      <p className="settings-card-note">
        Change a macro and the others adjust to stay at {formatNumber(form.calories)} cal.
      </p>

      {suggesting ? (
        <SuggestPanel
          onCancel={() => setSuggesting(false)}
          onUse={(goals) => {
            memory.current = null
            onChange({ ...form, ...goals })
            setSuggesting(false)
          }}
        />
      ) : (
        <button type="button" className="settings-suggest" onClick={() => setSuggesting(true)}>
          <span className="settings-suggest-title">Suggest goals for me</span>
          <span className="settings-card-note">Based on your age, height, weight and activity</span>
        </button>
      )}
    </section>
  )
}

// ---- Display ----

// The page itself changes as soon as one is picked, so there's no picture.
function ContrastCard() {
  const choice = useContrastChoice()
  return (
    <section className="settings-card settings-wide" aria-labelledby="settings-contrast-title">
      <h3 className="settings-card-title" id="settings-contrast-title">
        Contrast
      </h3>
      <p className="settings-card-note">
        High makes text stronger, outlines every button and card, and makes everything solid. Works in light and dark.
      </p>
      <GlassSegmented className="settings-contrast" label="Contrast" options={CONTRASTS} value={choice} onChange={setContrast} />
    </section>
  )
}

// Each choice is a small picture of the page in that theme.
function ThemeCard() {
  const choice = useThemeChoice()
  return (
    <section className="settings-card settings-wide" aria-labelledby="settings-theme-title">
      <h3 className="settings-card-title" id="settings-theme-title">
        Appearance
      </h3>
      <p className="settings-card-note">Match device switches with your computer or phone.</p>
      <div className="settings-themes" role="radiogroup" aria-labelledby="settings-theme-title">
        {THEMES.map((theme) => {
          const on = choice === theme.id
          return (
            <button
              key={theme.id}
              type="button"
              role="radio"
              aria-checked={on}
              className={`settings-theme${on ? ' is-on' : ''}`}
              onClick={() => setTheme(theme.id)}
            >
              <span className={`settings-theme-art is-${theme.id}`} aria-hidden="true">
                {(theme.id === 'system' ? ['light', 'dark'] : [theme.id]).map((half) => (
                  <span key={half} className={`settings-theme-page is-${half}`}>
                    <span />
                    <span />
                    <span />
                  </span>
                ))}
              </span>
              <span className="settings-theme-name">
                {theme.label}
                {on && <Icon name="check" size={14} />}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

// ---- the popup ----

function SettingsModal({ user, goals, onSave, onSignIn, onClose }) {
  const [tab, setTab] = useState('plan')
  const [dining, setDining] = useState(() => startingDining(user, goals.budgetCents))
  const [planTouched, setPlanTouched] = useState(false) // only a choice made here replaces the account's
  const [ownCents, setOwnCents] = useState(goals.budgetCents)
  const [form, setForm] = useState(() => ({
    calories: goals.calories,
    proteinG: goals.proteinG,
    carbsG: goals.carbsG,
    fatG: goals.fatG,
  }))
  const [profile, setProfile] = useState({ name: user?.name ?? '', phone: user?.phone ?? '' })
  const [diet, setDiet] = useState(loadDietDefaults)
  const [error, setError] = useState(null) // { field (its name, or null), text }
  const [busy, setBusy] = useState(false)

  const plan = planById(dining.plan)
  let dailyCents = ownCents
  if (plan) dailyCents = planDailyCents(plan)
  if (dining.plan === 'custom') dailyCents = dining.moneyLeftCents === null ? null : customDailyCents(dining.moneyLeftCents, dining.until)

  // The field to fix gets the focus, once its tab is showing.
  const body = useRef(null)
  useEffect(() => {
    if (error?.field) body.current.elements[error.field]?.focus()
  }, [error])
  const invalid = (name) => ({
    name,
    'aria-invalid': error?.field === name || undefined,
    'aria-describedby': error?.field === name ? 'settings-error' : undefined,
  })

  function changeDining(next) {
    setDining(next)
    setPlanTouched(true)
    setError(null)
  }

  function toggleAllergen(key) {
    setDiet((current) => ({
      ...current,
      exclude: current.exclude.includes(key) ? current.exclude.filter((k) => k !== key) : [...current.exclude, key],
    }))
  }

  async function save(event) {
    event.preventDefault()
    const phone = profile.phone.trim()
    const fail = (where, field, text) => {
      setTab(where)
      setError({ field, text })
    }
    if (dining.plan === 'custom' && dining.moneyLeftCents === null) return fail('plan', 'moneyLeft', 'Enter the money you have left')
    if (dining.plan === 'custom' && dailyCents === null) return fail('plan', 'until', 'Pick a "Lasts until" day after today')
    if (user && !profile.name.trim()) return fail('account', 'name', 'Enter your name')
    if (user && phone && !PHONE.test(phone)) return fail('account', 'phone', 'Write the phone number like +1 (858) 555-0123, or leave it empty')

    setBusy(true)
    setError(null)
    try {
      await onSave({
        goals: { budgetCents: dailyCents, weeklyBudgetCents: dailyCents * 7, ...form },
        profile: user ? { name: profile.name.trim(), phone: phone || null } : {},
        diet,
        dining,
        // The money left only counts for a custom plan: picking another clears it.
        balanceCents: dining.plan === 'custom' ? dining.moneyLeftCents : planTouched ? null : undefined,
        diningPlan: planTouched ? dining.plan : undefined,
      })
    } catch (failure) {
      setError({ field: null, text: failure.message })
      setBusy(false)
    }
  }

  return (
    <Modal title="Settings" className="modal-settings" placement="top" onClose={onClose}>
      <form className="settings-v2" ref={body} onSubmit={save} noValidate>
        <GlassSegmented className="settings-tabs" role="tab" label="Settings sections" options={TABS} value={tab} onChange={setTab} />

        <div className="settings-scroll" role="tabpanel" data-scroll-edge>
          {tab === 'plan' && (
            <div className="settings-columns">
              <DiningPlanCard dining={dining} invalid={invalid} onChange={changeDining} />
              <BudgetCard
                dining={dining}
                dailyCents={dailyCents}
                ownCents={ownCents}
                onOwn={(cents) => {
                  setOwnCents(cents)
                  changeDining({ ...dining, plan: null })
                }}
              />
              <GoalsCard form={form} onChange={setForm} />
            </div>
          )}

          {tab === 'account' &&
            (user ? (
              <section className="settings-card settings-wide">
                <h3 className="settings-card-title">Account</h3>
                <p className="settings-card-note">{user.email}</p>
                <div className="goals-grid">
                  <label className="goals-field">
                    Name
                    <input
                      {...invalid('name')}
                      value={profile.name}
                      maxLength={80}
                      autoComplete="name"
                      onChange={(event) => setProfile({ ...profile, name: event.target.value })}
                    />
                  </label>
                  <label className="goals-field">
                    Phone (optional)
                    <input
                      {...invalid('phone')}
                      type="tel"
                      autoComplete="tel"
                      placeholder="+1 (858) 555-0123"
                      value={profile.phone}
                      onChange={(event) => setProfile({ ...profile, phone: event.target.value })}
                    />
                  </label>
                </div>
              </section>
            ) : (
              <div className="settings-guest">
                <span>Sign in to keep your goals and plan in an account.</span>
                <button type="button" className="add-food-link" onClick={onSignIn}>
                  Sign in or create account
                </button>
              </div>
            ))}

          {tab === 'filters' && (
            <section className="settings-card settings-wide">
              <h3 className="settings-card-title">Search filters to start with</h3>
              <p className="settings-card-note">Add food uses these until you change them there. Kept in this browser.</p>
              <label className="goals-field settings-diet">
                Diet
                <select value={diet.diet} onChange={(event) => setDiet({ ...diet, diet: event.target.value })}>
                  <option value="">Any</option>
                  <option value="vegetarian">Vegetarian</option>
                  <option value="vegan">Vegan</option>
                </select>
              </label>
              <p className="add-food-label">Leave out food with</p>
              <div className="add-food-chips">
                {ALLERGENS.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`add-food-chip${diet.exclude.includes(key) ? ' is-on' : ''}`}
                    aria-pressed={diet.exclude.includes(key)}
                    onClick={() => toggleAllergen(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {tab === 'display' && (
            <div className="settings-stack">
              <ThemeCard />
              <ContrastCard />
            </div>
          )}
        </div>

        <div className="settings-footer">
          {error ? (
            <p className="settings-error" id="settings-error" role="alert">
              {error.text}
            </p>
          ) : tab === 'display' ? (
            <p className="settings-card-note">These change right away and are kept in this browser.</p>
          ) : (
            <p className="settings-card-note">
              {user ? `Your plan and goals save to your account (${user.email}). Filters stay in this browser.` : 'Saved in this browser.'}
            </p>
          )}
          <button type="submit" className="goals-save settings-save" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default SettingsModal
