import { useEffect, useRef, useState } from 'react'
import { timing } from '../../lib/motion'
import Icon from '../Icon/Icon'
import './ProfileMenu.css'

// signed out, the menu offers "Sign in or create account";
// signed in, "Sign out". It also closes on Escape or a click elsewhere.
// It opens from the button (ProfileMenu.css) and goes back to it.

function ProfileMenu({ name, initials, signedIn, onSignIn, onSettings, onSignOut }) {
  const [isOpen, setIsOpen] = useState(false)
  const menu = useRef(null)
  const trigger = useRef(null)
  const panel = useRef(null)
  const closing = useRef(null)

  // Back toward the button, then gone.
  function close() {
    if (closing.current) return
    closing.current = panel.current.animate([{}, { opacity: 0, transform: 'scale(0.96)' }], { ...timing('sheet-out', 'exit'), fill: 'forwards' })
    closing.current.finished.then(
      () => {
        closing.current = null
        setIsOpen(false)
      },
      () => {}, // cancelled: an item was picked, which closes it at once
    )
  }

  const closeRef = useRef(close)
  useEffect(() => {
    closeRef.current = close
  })

  useEffect(() => {
    if (!isOpen) return undefined
    const onPointer = (event) => !menu.current?.contains(event.target) && closeRef.current()
    const onKey = (event) => event.key === 'Escape' && closeRef.current()
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [isOpen])

  // Picking an item closes the menu at once (the popup it opens grows out of
  // the profile button instead).
  function choose(action) {
    closing.current?.cancel()
    closing.current = null
    setIsOpen(false)
    action()
  }

  return (
    <div className="profile-menu" ref={menu} data-morph-anchor>
      <button
        ref={trigger}
        className="profile-menu-trigger"
        onClick={() => (isOpen ? close() : setIsOpen(true))}
        aria-expanded={isOpen}
      >
        <span className={`profile-menu-avatar${signedIn ? '' : ' profile-menu-avatar-guest'}`}>{initials}</span>
        <span className="profile-menu-name">{name}</span>
        <Icon
          name="chevron-down"
          className={isOpen ? 'profile-menu-chevron profile-menu-chevron-open' : 'profile-menu-chevron'}
        />
      </button>

      {isOpen && (
        <div className="profile-menu-dropdown" ref={panel}>
          {!signedIn && (
            <>
              <button className="profile-menu-item" onClick={() => choose(onSignIn)}>
                <Icon name="sign-out" className="profile-menu-icon-in" />
                Sign in or create account
              </button>
              <div className="profile-menu-divider" />
            </>
          )}
          <button className="profile-menu-item" onClick={() => choose(onSettings)}>
            <Icon name="gear" />
            Settings
          </button>
          {signedIn && (
            <>
              <div className="profile-menu-divider" />
              <button className="profile-menu-item" onClick={() => choose(onSignOut)}>
                <Icon name="sign-out" />
                Sign out
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default ProfileMenu
