import './Glass.css'

// An on/off switch: a solid thumb that slides across its track. A native
// checkbox (role="switch") does the work, so keyboard and screen readers behave
// as usual.

function GlassSwitch({ checked, onChange, children, note, className = '' }) {
  return (
    <label className={`glass-switch-row ${className}`.trim()}>
      <span className="glass-switch">
        <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
        <span className="glass-switch-track" aria-hidden="true" />
        <span className="glass-switch-thumb" aria-hidden="true" />
      </span>
      <span className="glass-switch-text">
        {children}
        {note && <span className="glass-switch-note">{note}</span>}
      </span>
    </label>
  )
}

export default GlassSwitch
