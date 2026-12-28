import './Glass.css'

// A slider: a thin track, filled up to a solid thumb. The thumb follows the
// value exactly, so nothing about it is animated. A native range input
// (invisible, on top) does the work, so mouse, touch, keyboard and screen
// readers all behave as usual.

function GlassSlider({ value, min, max, step, onChange, label, valueText, color = 'var(--action-primary)' }) {
  const clamped = Math.min(max, Math.max(min, value))
  const share = max > min ? (clamped - min) / (max - min) : 0

  return (
    <div className="glass-slider" style={{ '--share': share, '--tint': color }}>
      <span className="glass-track" />
      <span className="glass-fill" />
      <span className="glass-thumb" aria-hidden="true" />
      <input
        type="range"
        className="glass-input"
        min={min}
        max={max}
        step={step}
        value={clamped}
        aria-label={label}
        aria-valuetext={valueText}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  )
}

export default GlassSlider
