import Icon from '../Icon/Icon'
import './ProfileBar.css'

// Top-right of the Dashboard: who's signed in, plus Settings and Sign out buttons.
function ProfileBar({ name, initials, onSettings, onSignOut }) {
  return (
    <div className="profile-bar">
      <div className="profile-bar-profile">
        <span className="profile-bar-avatar">{initials}</span>
        <span className="profile-bar-name">{name}</span>
      </div>
      <button type="button" className="profile-bar-button" onClick={onSettings} aria-label="Settings">
        <Icon name="gear" />
      </button>
      <button type="button" className="profile-bar-button" onClick={onSignOut} aria-label="Sign out">
        <Icon name="sign-out" />
      </button>
    </div>
  )
}

export default ProfileBar
