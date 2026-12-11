import './OverSticker.css'

// The red tilted sticker that shows up when you go over budget.
function OverSticker({ children, tilt = 0, className = '' }) {
  return (
    <span className={`over-sticker ${className}`} style={{ transform: `rotate(${tilt}deg)` }}>
      {children}
    </span>
  )
}

export default OverSticker
