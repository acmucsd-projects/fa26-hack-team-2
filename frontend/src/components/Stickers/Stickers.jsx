import './Stickers.css'

// Stickers from the "lunchbox" and "receipt" designs (v3C, v3E). They hold
// still; what they show follows the numbers.
//   SmileySticker: a yellow face with a mood (happy, worried with a sweat drop,
//     sad when over).
//   StarSticker: turns and lights up when `shining` (all macros hit).

const MOUTH = {
  happy: 'M -5.5 3 Q 0 8.5 5.5 3',
  joy: 'M -6 2.5 Q 0 10 6 2.5 Z',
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
        <path d={MOUTH[mood] ?? MOUTH.happy} fill={mood === 'joy' ? 'var(--text-ink)' : 'none'} stroke="var(--text-ink)" strokeWidth="2" strokeLinecap="round" />
        {(mood === 'worried' || mood === 'sad') && <path d="M 9 -12 Q 12 -7 9 -5 Q 6 -7 9 -12 Z" fill="#8fc3f5" />}
      </svg>
    </span>
  )
}

export function StarSticker({ shining, className = '' }) {
  return (
    <span className={`sticker sticker-star${shining ? ' is-shining' : ''} ${className}`.trim()} aria-hidden="true">
      <svg viewBox="-16 -16 32 32">
        <path
          d="M0 -13 L3.8 -4.6 L12.8 -4 L5.9 1.9 L8 10.8 L0 6 L-8 10.8 L-5.9 1.9 L-12.8 -4 L-3.8 -4.6 Z"
          fill={shining ? '#ffc21a' : '#f5a524'}
          stroke="var(--sticker-ring)"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}
