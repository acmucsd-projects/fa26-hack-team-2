import './Stickers.css'

// SmileySticker: a yellow face with a mood (happy, worried with a sweat drop,
// sad when over), on the receipt and the log-in card.

const MOUTH = {
  happy: 'M -5.5 3 Q 0 8.5 5.5 3',
  worried: 'M -5 5 L 5 5',
  sad: 'M -5.5 7 Q 0 2 5.5 7',
}

export function SmileySticker({ mood = 'happy', label, className = '' }) {
  return (
    <span className={`sticker sticker-smiley ${className}`.trim()} role="img" aria-label={label}>
      <svg viewBox="-16 -16 32 32" aria-hidden="true">
        <circle r="14.5" fill="#f7c948" stroke="var(--sticker-ring)" strokeWidth="3" />
        <circle cx="-4.8" cy="-3" r="1.9" fill="var(--text-ink)" />
        <circle cx="4.8" cy="-3" r="1.9" fill="var(--text-ink)" />
        <path d={MOUTH[mood] ?? MOUTH.happy} fill="none" stroke="var(--text-ink)" strokeWidth="2" strokeLinecap="round" />
        {(mood === 'worried' || mood === 'sad') && <path d="M 9 -12 Q 12 -7 9 -5 Q 6 -7 9 -12 Z" fill="#8fc3f5" />}
      </svg>
    </span>
  )
}
