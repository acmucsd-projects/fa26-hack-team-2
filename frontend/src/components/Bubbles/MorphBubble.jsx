import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../../lib/motion'
import { BUBBLE_TO_RING_MS, CROSSFADE_MS, FILL_MS, MORPH_PAD, RING_TO_BUBBLE_MS, morphSize } from './geometry'

// A bubble that turns into a progress ring while it's hovered, focused or
// pinned, and back into a bubble afterwards.
//
//   bubble: a disc in `bubbleColor` (the goal) with a smaller disc in
//           `fillColor` (how much is used; its area is the share).
//   ring:   a pale track with an arc in `fillColor` from 12 o'clock, and the
//           number in the middle.
//
// The "steps" animation uses one progress value t from 0 (bubble) to 1 (ring):
//   0.0–0.3  the "used" disc grows and centers until it fills the bubble
//   0.3–0.6  the filled disc hollows out into a full ring
//   0.6–1.0  the ring's arc unwinds to the share, uncovering the track
// Going back plays the same steps in reverse: the arc completes the circle,
// the ring fills up into a disc, and the disc settles into the bubble.
//
// Going to the ring from a resting bubble is a quick cross-fade instead (the
// bubble fades and shrinks, the ring fades in and grows: fade f from 0 to 1).
// The steps forward are used only when the pointer comes back while the
// bubble is still on its way back. hoverStyle="steps" uses the steps always.
//
// Over 100% the resting bubble looks strained: it stretches toward the side
// the "used" disc presses on and gets a red wash, a red outline, a soft red
// glow and a red "+ amount" badge. The further over, the stronger.
//
// When the value changes (food added or removed) the used disc grows or
// shrinks to its new size.

const ease = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)
const easeOut = (x) => 1 - (1 - x) ** 3
const clamp = (x, low, high) => Math.min(Math.max(x, low), high)
const clamp01 = (x) => clamp(x, 0, 1)
const phase = (t, start, end) => ease(clamp01((t - start) / (end - start)))
const lerp = (a, b, x) => a + (b - a) * x
const approach = (value, target, delta) => (target > value ? Math.min(target, value + delta) : Math.max(target, value - delta))

// Moves { t, f } toward the bubble (target 0) or the ring (target 1), one
// frame at a time. Jumps straight there when the system asks for reduced motion.
function useMorph(target, hoverStyle) {
  const [state, setState] = useState({ t: target, f: 0 })
  const current = useRef(state)

  useEffect(() => {
    const reduce = prefersReducedMotion()
    let last = performance.now()
    let frame

    const step = (now) => {
      const elapsed = reduce ? Infinity : now - last
      last = now
      let { t, f } = current.current

      if (target === 1) {
        if (hoverStyle === 'crossfade' && t === 0) {
          // Fade from the resting bubble straight to the finished ring.
          f = approach(f, 1, elapsed / CROSSFADE_MS)
          if (f === 1) {
            t = 1
            f = 0
          }
        } else {
          // Steps toward the ring (also used when hovered again mid-way back).
          f = 0
          t = approach(t, 1, elapsed / BUBBLE_TO_RING_MS)
        }
      } else if (f > 0) {
        // Left before the fade finished: fade back to the bubble.
        f = approach(f, 0, elapsed / CROSSFADE_MS)
      } else {
        t = approach(t, 0, elapsed / RING_TO_BUBBLE_MS)
      }

      current.current = { t, f }
      setState(current.current)
      if (t !== target || f !== 0) frame = requestAnimationFrame(step)
    }

    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [target, hoverStyle])

  return state
}

// Follows `value` in a short tween.
function useSmoothValue(value) {
  const [shown, setShown] = useState(value)
  const current = useRef(value)

  useEffect(() => {
    const reduce = prefersReducedMotion()
    const from = current.current
    const start = performance.now()
    let frame

    const step = (now) => {
      const progress = reduce ? 1 : Math.min(1, (now - start) / FILL_MS)
      current.current = lerp(from, value, easeOut(progress))
      setShown(current.current)
      if (progress < 1) frame = requestAnimationFrame(step)
    }

    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value])

  return shown
}

function pointOn(c, radius, degrees) {
  const radians = (degrees * Math.PI) / 180
  return `${c + radius * Math.cos(radians)} ${c + radius * Math.sin(radians)}`
}

// The red "+ amount" badge on the bubble's lower-right edge.
function OverBadge({ c, R, text }) {
  const width = text.length * 7.4 + 18
  const x = c + (R + 2) * Math.cos(Math.PI / 4.5)
  const y = c + (R + 2) * Math.sin(Math.PI / 4.5)
  return (
    <g className="morph-badge">
      <rect x={x - width / 2} y={y - 11} width={width} height={22} rx={11} />
      <text x={x} y={y}>
        {text}
      </text>
    </g>
  )
}

// The used disc when the share is 100% or less: it hugs one side and its
// area is the share.
function normalDisc(c, R, share, [dx, dy]) {
  const r = Math.max(17, R * 0.9 * Math.sqrt(clamp01(share)))
  const reach = Math.max(0, R - r - 9)
  return { r, x: c + dx * reach, y: c + dy * reach }
}

function PercentText({ t, disc, share }) {
  return (
    <text
      x={disc.x}
      y={disc.y}
      className="morph-percent"
      style={{ fontSize: Math.max(11, Math.min(26, disc.r * 0.55)) }}
      opacity={1 - phase(t, 0, 0.12)}
    >
      {Math.round(share * 100)}%
    </text>
  )
}

// Over 100% ("strained"): the bubble stretches toward the side the
// used disc presses on and gets a red wash, a red outline and a soft red glow.
function StrainedBubble({ t, c, R, share, strain, direction, bubbleColor, fillColor, texture, glow }) {
  const grow = phase(t, 0, 0.3)
  const relax = 1 - grow
  const [dx, dy] = direction
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI

  const bulge = (0.04 + 0.05 * strain) * relax
  const shift = R * bulge * 0.5
  const stretch =
    `translate(${dx * shift} ${dy * shift}) rotate(${angle} ${c} ${c}) ` +
    `translate(${c} ${c}) scale(${1 + bulge} ${1 - 0.3 * bulge}) translate(${-c} ${-c}) rotate(${-angle} ${c} ${c})`

  // The used disc fills almost all of the bubble and presses on the stretched side.
  const r = R * 0.93
  const reach = R * (1 + 1.5 * bulge) - r - 3
  const disc = { r, x: c + dx * reach, y: c + dy * reach }

  return (
    <g>
      <g transform={stretch}>
        <circle className="morph-over-glow" cx={c} cy={c} r={R + 6} filter={`url(#${glow})`} opacity={0.45 * relax} />
        <circle cx={c} cy={c} r={R} fill={bubbleColor} />
        <circle cx={c} cy={c} r={R} fill={`url(#${texture}-light)`} />
        {/* A red wash that deepens the further over it is. */}
        <circle cx={c} cy={c} r={R} fill="var(--over)" opacity={(0.12 + 0.16 * strain) * relax} />
        <circle className="morph-over-outline" cx={c} cy={c} r={R} vectorEffect="non-scaling-stroke" opacity={relax} />
      </g>
      <circle
        cx={lerp(disc.x, c, grow)}
        cy={lerp(disc.y, c, grow)}
        r={lerp(disc.r, R, grow)}
        fill={fillColor}
        stroke="#fff"
        strokeWidth={3 * relax}
      />
      <PercentText t={t} disc={disc} share={share} />
    </g>
  )
}

// The resting bubble (t from 0 to 0.3), including the strained look over 100%.
function BubbleDrawing({ t, c, R, share, direction, bubbleColor, fillColor, texture, glow, overLabel }) {
  const grow = phase(t, 0, 0.3)
  const over = share > 1
  const look = { t, c, R, share, direction, bubbleColor, fillColor, texture }

  if (!over) {
    const disc = normalDisc(c, R, share, direction)
    return (
      <>
        <circle cx={c} cy={c} r={R} fill={bubbleColor} />
        <circle cx={c} cy={c} r={R} fill={`url(#${texture}-light)`} />
        <circle
          cx={lerp(disc.x, c, grow)}
          cy={lerp(disc.y, c, grow)}
          r={lerp(disc.r, R, grow)}
          fill={fillColor}
          stroke="#fff"
          strokeWidth={3 * (1 - grow)}
        />
        <PercentText t={t} disc={disc} share={share} />
      </>
    )
  }

  // 0.2 just over, up to 1 at 150% or more.
  const strain = clamp((share - 1) / 0.5, 0.2, 1)
  return (
    <g>
      <StrainedBubble {...look} strain={strain} glow={glow} />
      {overLabel && (
        <g opacity={1 - grow}>
          <OverBadge c={c} R={R} text={overLabel} />
        </g>
      )}
    </g>
  )
}

// Everything inside the circle, at step progress t.
function Drawing({ t, c, R, share, trackColor, fillColor, texture, ringValue, ringCaption, over, ...bubble }) {
  if (t <= 0.3) {
    return <BubbleDrawing t={t} c={c} R={R} share={share} fillColor={fillColor} texture={texture} {...bubble} />
  }

  // The hole grows from nothing to the ring's inner edge, then the arc unwinds.
  const ringWidth = R * 0.2
  const hole = lerp(0, R - ringWidth, phase(t, 0.3, 0.6))
  const arcPercent = lerp(100, clamp01(share) * 100, phase(t, 0.6, 1))
  return (
    <>
      <circle cx={c} cy={c} r={R - ringWidth / 2} fill="none" stroke={trackColor} strokeWidth={ringWidth} />
      <circle cx={c} cy={c} r={R - ringWidth / 2} fill="none" stroke={`url(#${texture}-dark)`} strokeWidth={ringWidth} />
      {arcPercent > 0.5 && (
        <circle
          cx={c}
          cy={c}
          r={(R + hole) / 2}
          fill="none"
          stroke={fillColor}
          strokeWidth={R - hole}
          pathLength="100"
          strokeDasharray={`${arcPercent} 100`}
          strokeLinecap={arcPercent < 99.5 ? 'round' : 'butt'}
          transform={`rotate(-90 ${c} ${c})`}
        />
      )}
      <g opacity={phase(t, 0.7, 1)}>
        <text x={c} y={c - R * 0.06} className={`morph-value${over ? ' is-over' : ''}`} style={{ fontSize: R * 0.3 }}>
          {ringValue}
        </text>
        <text x={c} y={c + R * 0.24} className="morph-caption" style={{ fontSize: R * 0.12 }}>
          {ringCaption}
        </text>
      </g>
    </>
  )
}

// Scales a drawing about the circle's center.
const scaleAbout = (c, s) => `translate(${c} ${c}) scale(${s}) translate(${-c} ${-c})`

function MorphBubble({
  id,
  name,
  radius: R,
  hoverStyle = 'crossfade',
  share,
  innerDirection,
  active,
  pinned,
  dimmed,
  widthPercent,
  ariaLabel,
  onEnter,
  onLeave,
  onToggle,
  ...look
}) {
  const { t, f } = useMorph(active ? 1 : 0, hoverStyle)
  const shownShare = Math.max(0, useSmoothValue(share))
  const c = R + MORPH_PAD
  const size = morphSize(R)

  const length = Math.hypot(innerDirection[0], innerDirection[1])
  const direction = [innerDirection[0] / length, innerDirection[1] / length]
  const drawing = { c, R, share: shownShare, direction, ...look }

  const fade = easeOut(f)
  const label = `M ${pointOn(c, R + 14, 215)} A ${R + 14} ${R + 14} 0 0 1 ${pointOn(c, R + 14, 325)}`
  const labelOpacity = f > 0 ? 1 - fade : 1 - phase(t, 0.15, 0.45)

  const classes = ['morph']
  if (active) classes.push('is-active')
  if (pinned) classes.push('is-pinned')
  if (dimmed) classes.push('is-dimmed')

  return (
    <svg
      className="morph-svg"
      viewBox={`0 0 ${size} ${size}`}
      style={{ width: `${widthPercent}%` }}
      data-bubble={name.toLowerCase()}
    >
      <defs>
        <path id={`${id}-label`} d={label} />
      </defs>
      <g
        className={classes.join(' ')}
        role="button"
        tabIndex={0}
        aria-pressed={pinned}
        aria-label={ariaLabel}
        onMouseEnter={onEnter}
        onMouseLeave={onLeave}
        onFocus={onEnter}
        onBlur={onLeave}
        onClick={onToggle}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            onToggle()
          }
        }}
      >
        <g>
          {/* Catches the pointer over the whole circle, including the ring's hole. */}
          <circle cx={c} cy={c} r={R + 6} fill="transparent" pointerEvents="all" />
          <circle className="morph-halo" cx={c} cy={c} r={R + 6} />

          {f > 0 ? (
            <>
              <g opacity={1 - fade} transform={scaleAbout(c, 1 - 0.08 * fade)}>
                <Drawing t={0} {...drawing} />
              </g>
              <g opacity={fade} transform={scaleAbout(c, 0.88 + 0.12 * fade)}>
                <Drawing t={1} {...drawing} />
              </g>
            </>
          ) : (
            <Drawing t={t} {...drawing} />
          )}

          <circle className="morph-focus" cx={c} cy={c} r={R + 6} />
          <text className="morph-label" aria-hidden="true" opacity={labelOpacity}>
            <textPath href={`#${id}-label`} startOffset="50%" textAnchor="middle">
              {name.toLowerCase()}
            </textPath>
          </text>
        </g>
      </g>
    </svg>
  )
}

export default MorphBubble
