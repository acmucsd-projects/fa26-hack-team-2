import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { timing } from '../../lib/motion'
import './Toast.css'

// The messages at the bottom of the screen after an action ("Added Poke Bowl",
// "Removed Poke Bowl · Undo", "Couldn't save…").
//   - kind: 'success' (a check), 'info' or 'error'. Each has its own icon, so
//     the kind never depends on colour alone.
//   - It stays 5s, or 8s with Undo or for an error, so there's time to read
//     it, and the countdown pauses while the pointer is on it or it has focus.
//   - One with an Undo stays when another arrives, so every removal keeps its
//     own. With more than MOST at once the oldest go early.
// notices: [{ id, text, kind?, undo? }], oldest first
// onDone(notice, undone): it's gone; `undone` says whether by its Undo.

const DURATION = { success: 5000, info: 5000, error: 8000 }
const WITH_UNDO = 8000
const MOST = 3

// `crowded`: there are too many, so this one goes early.
function Toast({ notice, crowded, onDone }) {
  const [closed, setClosed] = useState(false)
  const leaving = closed || crowded
  const remaining = useRef(notice.undo ? WITH_UNDO : (DURATION[notice.kind] ?? DURATION.success))
  const startedAt = useRef(0)
  const timer = useRef(null)
  const undone = useRef(false)
  const done = useRef(onDone)

  useEffect(() => {
    done.current = onDone
  })

  function start() {
    clearTimeout(timer.current)
    startedAt.current = Date.now()
    timer.current = setTimeout(() => setClosed(true), remaining.current)
  }

  function pause() {
    clearTimeout(timer.current)
    remaining.current = Math.max(1500, remaining.current - (Date.now() - startedAt.current))
  }

  useEffect(() => {
    start()
    return () => clearTimeout(timer.current)
  }, [])

  useEffect(() => {
    if (!leaving) return undefined
    const gone = setTimeout(() => done.current(undone.current), timing('sheet-out').duration)
    return () => clearTimeout(gone)
  }, [leaving])

  const kind = notice.kind ?? 'success'
  return (
    <span
      className={`app-toast is-${kind}${leaving ? ' is-leaving' : ''}`}
      onMouseEnter={pause}
      onMouseLeave={start}
      onFocus={pause}
      onBlur={start}
    >
      <ToastIcon kind={kind} />
      <span className="app-toast-text">{notice.text}</span>
      {notice.undo && (
        <button
          type="button"
          className="app-toast-undo"
          onClick={() => {
            undone.current = true
            setClosed(true)
            notice.undo()
          }}
        >
          Undo
        </button>
      )}
    </span>
  )
}

// Also on the log-in page's "Signed out" note.
export function ToastIcon({ kind }) {
  return (
    <svg className="app-toast-icon" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
      <circle className="app-toast-icon-disc" cx="10" cy="10" r="10" />
      {kind === 'success' && <path className="app-toast-check" d="M5.8 10.4l2.8 2.8 5.6-6" pathLength="1" />}
      {kind === 'error' && (
        <>
          <path d="M10 5.2v5.6" />
          <circle cx="10" cy="14.4" r="1.25" className="app-toast-icon-dot" />
        </>
      )}
      {kind === 'info' && (
        <>
          <circle cx="10" cy="5.8" r="1.25" className="app-toast-icon-dot" />
          <path d="M10 9.2v5.6" />
        </>
      )}
    </svg>
  )
}

// Beside the page rather than in it: a popup makes the page behind it inert
// (Modal), and an Undo has to keep working then.
function Toasts({ notices, onDone }) {
  return createPortal(
    <div className="app-toast-area" role="status" aria-live="polite">
      {notices.map((notice, index) => (
        <Toast key={notice.id} notice={notice} crowded={index < notices.length - MOST} onDone={(undone) => onDone(notice, undone)} />
      ))}
    </div>,
    document.body,
  )
}

export default Toasts
