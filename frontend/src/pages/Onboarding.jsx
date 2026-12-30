import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import * as accountApi from '../api/account'
import DiningPlanCard from '../components/DiningPlanCard/DiningPlanCard'
import SuggestGoalsForm from '../components/SuggestGoalsModal/SuggestGoalsForm'
import { formatMoney, goalsToProfile } from '../lib/plan'
import { DEFAULT_UNTIL, customDailyCents, planById, planDailyCents, saveDining, startingDining } from '../lib/dining'
import './Login.css'
import './Onboarding.css'

// Right after creating an account (route "/welcome"), one step at a time:
//   1. plan:  pick a dining plan, which sets the daily budget. Saved to the
//             account on Continue.
//   2. goals: "Suggest goals for me", the same form as in Settings. Saved to
//             the account on "Use these goals".
// Then the home screen. Neither step has a Skip.
//
// The step is in the page's history state, set by Login.jsx for new accounts
// only, so a reload stays on the step and anyone else who opens /welcome goes
// to the home screen. Someone who leaves halfway keeps the starting budget and
// goals, and can change them in Settings.

const STEPS = ['plan', 'goals']

function Onboarding() {
  const navigate = useNavigate()
  const step = useLocation().state?.step
  const onboarding = STEPS.includes(step)
  const [user, setUser] = useState(null)
  const [loadError, setLoadError] = useState('')

  const load = useCallback(
    () =>
      accountApi
        .getMe()
        .then((me) => {
          setUser(me)
          setLoadError('')
        })
        .catch((error) => {
          if (error.status === 401) navigate('/login', { replace: true })
          else setLoadError(error.message)
        }),
    [navigate],
  )
  useEffect(() => {
    if (onboarding) load()
  }, [onboarding, load])

  if (!onboarding) return <Navigate to="/" replace />

  const goTo = (next) => navigate('/welcome', { replace: true, state: { step: next } })

  return (
    <div className="login onboarding">
      <section className="login-card" aria-labelledby="onboarding-title" aria-busy={!user && !loadError}>
        {!user && loadError && (
          <>
            <h1 id="onboarding-title" className="login-card-title">
              Can’t load your account
            </h1>
            <p className="login-card-subtitle" role="alert">
              {loadError}
            </p>
            <button type="button" className="login-submit" onClick={load}>
              Retry
            </button>
          </>
        )}
        {!user && !loadError && (
          <h1 id="onboarding-title" className="login-card-subtitle">
            One moment…
          </h1>
        )}
        {user && step === 'plan' && (
          <PlanStep
            user={user}
            onSaved={(saved) => {
              setUser(saved)
              goTo('goals')
            }}
          />
        )}
        {user && step === 'goals' && <GoalsStep onBack={() => goTo('plan')} onDone={() => navigate('/', { replace: true })} />}
      </section>
    </div>
  )
}

// The heading gets the focus when its step appears, so a screen reader reads it.
function StepHead({ step, title, children }) {
  const heading = useRef(null)
  useEffect(() => heading.current.focus(), [])
  return (
    <header className="login-head">
      <p className="onboarding-count">
        Step {STEPS.indexOf(step) + 1} of {STEPS.length}
      </p>
      <h1 id="onboarding-title" className="login-card-title" tabIndex={-1} ref={heading}>
        {title}
      </h1>
      {children && <p className="login-card-subtitle">{children}</p>}
    </header>
  )
}

function PlanStep({ user, onSaved }) {
  const navigate = useNavigate()
  // A new account starts empty, whatever was last picked in this browser.
  const [dining, setDining] = useState(() =>
    user.diningPlan ? startingDining(user, user.budget.dailyCents) : { plan: null, moneyLeftCents: null, until: DEFAULT_UNTIL },
  )
  const [error, setError] = useState(null) // { field (its name, or null), text }
  const [busy, setBusy] = useState(false)

  const custom = dining.plan === 'custom'
  const plan = planById(dining.plan)
  let dailyCents = null
  if (plan) dailyCents = planDailyCents(plan)
  if (custom && dining.moneyLeftCents !== null) dailyCents = customDailyCents(dining.moneyLeftCents, dining.until)

  const invalid = (name) => ({
    name,
    'aria-invalid': error?.field === name || undefined,
    'aria-describedby': error?.field === name ? 'onboarding-error' : undefined,
  })

  async function submit(event) {
    event.preventDefault()
    const fail = (field, text) => {
      setError({ field, text })
      if (field) event.target.elements[field].focus()
    }
    if (!dining.plan) return fail(null, 'Pick your dining plan to continue')
    if (custom && dining.moneyLeftCents === null) return fail('moneyLeft', 'Enter the money you have left')
    if (dailyCents === null) return fail('until', 'Pick a "Lasts until" day after today')

    setBusy(true)
    setError(null)
    try {
      const saved = await accountApi.updateMe({
        budget: { dailyCents, weeklyCents: dailyCents * 7 },
        balanceCents: custom ? dining.moneyLeftCents : null,
        diningPlan: dining.plan,
      })
      saveDining(dining)
      onSaved(saved)
    } catch (failure) {
      if (failure.status === 401) return navigate('/login', { replace: true })
      setError({ field: null, text: failure.message })
      setBusy(false)
    }
  }

  return (
    <>
      <StepHead step="plan" title="Choose your dining plan">
        We’ll use it to set your daily budget. You can change it later in Settings.
      </StepHead>
      <form className="login-form" onSubmit={submit} noValidate>
        <DiningPlanCard
          dining={dining}
          invalid={invalid}
          onChange={(next) => {
            setDining(next)
            setError(null)
          }}
        />
        <p className="onboarding-budget" aria-live="polite">
          {dailyCents !== null && (
            <>
              Your budget: <strong>{formatMoney(dailyCents)} per day</strong>
            </>
          )}
        </p>
        {error && (
          <p className="login-error" id="onboarding-error" role="alert">
            {error.text}
          </p>
        )}
        <button type="submit" className="login-submit" disabled={busy}>
          {busy ? 'One moment…' : 'Continue'}
        </button>
      </form>
    </>
  )
}

function GoalsStep({ onBack, onDone }) {
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(goals) {
    setBusy(true)
    setError('')
    try {
      await accountApi.updateMe({ goals: goalsToProfile(goals).goals })
      onDone()
    } catch (failure) {
      if (failure.status === 401) return navigate('/login', { replace: true })
      setError(failure.message)
      setBusy(false)
    }
  }

  return (
    <>
      <StepHead step="goals" title="Suggest goals for me">
        We’ll use your answers to set your daily calories and macros. You can change them later in Settings.
      </StepHead>
      <SuggestGoalsForm
        onUse={save}
        note="Only these goals are saved, not your answers."
        actions={(suggestion) => (
          <div className="onboarding-actions">
            {error && (
              <p className="login-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="login-submit" disabled={busy || !suggestion}>
              {busy ? 'One moment…' : 'Use these goals'}
            </button>
            <button type="button" className="settings-link onboarding-back" onClick={onBack} disabled={busy}>
              Back
            </button>
          </div>
        )}
      />
    </>
  )
}

export default Onboarding
