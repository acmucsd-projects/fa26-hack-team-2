import Icon from '../Icon/Icon'
import { DINING_PLANS, daysUntil } from '../../lib/dining'
import '../SettingsModal/SettingsModal.css'

// Pick a UCSD dining plan, or "Custom" with the money left and the day it must
// last. Used by Settings and by the first step after signing up (pages/Onboarding).
// dining: { plan, moneyLeftCents, until } (see lib/dining.js).
// invalid(name): the props that mark the field an error is about.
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

export default DiningPlanCard
