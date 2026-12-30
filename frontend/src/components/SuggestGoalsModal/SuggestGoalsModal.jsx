import Modal from '../Modal/Modal'
import SuggestGoalsForm from './SuggestGoalsForm'

// "Suggest goals for me", opened over Settings: SuggestGoalsForm in a popup.
// "Use this" puts the goals in the Settings form (onUse), where they still have
// to be saved.
function SuggestGoalsModal({ onUse, onClose }) {
  return (
    <Modal
      title="Suggest goals for me"
      subtitle="Based on your age, height, weight and activity"
      onClose={onClose}
    >
      <SuggestGoalsForm
        onUse={onUse}
        note="Not saved."
        actions={(suggestion) => (
          <div className="suggest-goals-actions">
            <button type="button" className="settings-link" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="settings-small-button" disabled={!suggestion}>
              Use this
            </button>
          </div>
        )}
      />
    </Modal>
  )
}

export default SuggestGoalsModal
