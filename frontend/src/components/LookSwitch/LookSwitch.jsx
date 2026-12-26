import { DEMO_ADD_ID, LOOKS } from '../../lib/look'
import GlassSegmented from '../Glass/GlassSegmented'
import './LookSwitch.css'

// Design tools (shown with ?dev): picks which design draws the day's figures, and plays the
// animations with sample numbers (nothing is saved).

function LookSwitch({ look, onLook, demo, onDemo }) {
  return (
    <div className="look-bar">
      <div className="look-switch">
        <span className="look-switch-label" aria-hidden="true">
          Design
        </span>
        <GlassSegmented className="look-switch-options" label="Design" options={LOOKS} value={look} onChange={onLook} />
      </div>

      <div className="look-demo" role="group" aria-label="Preview animations with sample numbers">
        <span className="look-switch-label">Preview</span>
        <button type="button" className="look-demo-button" onClick={() => onDemo('sample')}>
          Sample day
        </button>
        <button type="button" className="look-demo-button" data-meal-id={DEMO_ADD_ID} onClick={() => onDemo('add')}>
          + Add a meal
        </button>
        <button type="button" className="look-demo-button" onClick={() => onDemo('macros')}>
          Hit all macros
        </button>
        <button type="button" className="look-demo-button" onClick={() => onDemo('over')}>
          Go over budget
        </button>
        {demo && (
          <button type="button" className="look-demo-button is-back" onClick={() => onDemo(null)}>
            Back to my day
          </button>
        )}
      </div>

      {demo && (
        <p className="look-demo-note" role="status">
          Showing sample meals in the figures and the list. You can change them; nothing is saved.
        </p>
      )}
    </div>
  )
}

export default LookSwitch
