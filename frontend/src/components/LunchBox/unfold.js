import { timing } from '../../lib/motion'

// The lunchbox opening back up from the narrow column to its full size, when
// the Add food panel closes, as fast as it folds when the panel opens
// (--motion-sheet).
// Every compartment travels from its row to its place: the box opens sideways, and
// the rows settle down into it a moment later, so compartments hardly pass
// over each other. The names and numbers move and grow along with them.
//
// It measures both layouts, then plays the way between them as keyframes. While
// it runs, the wrap has data-moving (compartments are placed freely, see
// LunchBox.css).

const CURVE = [0.2, 0.9, 0.25, 1] // --ease-out
const FRAMES = 36

const clamp = (x) => Math.max(0, Math.min(1, x))
const lerp = (a, b, t) => a + (b - a) * t
// The curve's height at a time, as in CSS.
function curve(time) {
  const x = clamp(time)
  const [x1, y1, x2, y2] = CURVE
  const at = (a, b, u) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3
  let low = 0
  let high = 1
  for (let i = 0; i < 20; i++) {
    const u = (low + high) / 2
    if (at(x1, x2, u) < x) low = u
    else high = u
  }
  return at(y1, y2, (low + high) / 2)
}
// How far along each thing is, from the share of the time that has passed.
const sideways = curve
const down = (t) => curve((t - 0.1) / 0.9)
const spread = (t) => curve((t - 0.1) / 0.9) // widths, and the text coming to the middle
const part = curve // lines of text parting up and down

const PARTS = [
  // [what, the corner of the compartment it keeps to]
  ['.compartment-name', 0.5, 0.5],
  ['.compartment-value', 0.5, 0.5],
  ['.compartment-goal', 0.5, 0.5],
  ['.lunchbox-sticker', 1, 0],
]

const middle = (r) => [r.left + r.width / 2, r.top + r.height / 2]

// Where everything is right now, in px: the box from the wrap's place on the
// page, compartments from the tray, parts from their compartment's corner.
function look(box, tray, cells, origin) {
  const at = box.getBoundingClientRect()
  const inside = tray.getBoundingClientRect()
  return {
    box: { x: at.left - origin.left, y: at.top - origin.top, w: at.width, h: at.height },
    cells: cells.map((cell) => {
      const r = cell.getBoundingClientRect()
      return {
        x: r.left - inside.left,
        y: r.top - inside.top,
        w: r.width,
        h: r.height,
        parts: PARTS.map(([name, ax, ay]) => {
          const part = cell.querySelector(name)
          if (!part) return null
          const [x, y] = middle(part.getBoundingClientRect())
          return {
            x: x - (r.left + r.width * ax),
            y: y - (r.top + r.height * ay),
            size: name === '.lunchbox-sticker' ? part.offsetWidth : parseFloat(getComputedStyle(part).fontSize),
          }
        }),
      }
    }),
  }
}

// wrap: at its full size, over `sizer` (the invisible copy that keeps its place).
// compact: the { top, width, height } it had as a column.
// glide: false when the text sits on labels of its own (high contrast): it fades.
export function unfold(wrap, sizer, compact, { glide = true } = {}) {
  const box = wrap.querySelector('.lunchbox')
  const tray = wrap.querySelector('.lunchbox-tray')
  const cells = [...tray.querySelectorAll('.compartment')]
  const origin = sizer.getBoundingClientRect()

  const to = look(box, tray, cells, origin)
  const styles = Object.entries(compact)
  const name = wrap.className
  wrap.className = name.replace('is-unfolding', 'is-compact')
  for (const [key, value] of styles) wrap.style[key] = `${value}px`
  const from = look(box, tray, cells, origin)
  wrap.className = name
  for (const [key] of styles) wrap.style[key] = ''

  const boxAt = (t) => ({
    x: lerp(from.box.x, to.box.x, sideways(t)),
    y: lerp(from.box.y, to.box.y, down(t)),
    w: lerp(from.box.w, to.box.w, sideways(t)),
    h: lerp(from.box.h, to.box.h, down(t)),
  })

  const { duration } = timing('sheet')
  const animations = []
  const film = (element, frame) => {
    const frames = Array.from({ length: FRAMES + 1 }, (_, i) => frame(i / FRAMES))
    animations.push(element.animate(frames, { duration, easing: 'linear', fill: 'both' }))
  }

  wrap.dataset.moving = ''
  film(box, (t) => {
    const { x, y, w, h } = boxAt(t)
    return { left: `${x - to.box.x}px`, top: `${y - to.box.y}px`, width: `${w}px`, height: `${h}px` }
  })
  cells.forEach((cell, i) => {
    const a = from.cells[i]
    const b = to.cells[i]
    // One that stays on the left widens only once the others are out of the way.
    const waits = Math.abs(a.x - b.x) < 8 && b.w > a.w
    const width = (t) => lerp(a.w, b.w, (waits ? spread : sideways)(t))
    film(cell, (t) => ({
      left: `${lerp(a.x, b.x, sideways(t))}px`,
      top: `${lerp(a.y, b.y, down(t))}px`,
      width: `${width(t)}px`,
      height: `${lerp(a.h, b.h, down(t))}px`,
    }))
    PARTS.forEach(([selector], k) => {
      const [p, q] = [a.parts[k], b.parts[k]]
      const text = selector !== '.lunchbox-sticker'
      if (!p || !q || (text && !glide)) return
      // Text keeps inside its compartment, which is narrower or lower on the way.
      // Its lines part up and down first, so they don't cross as they come
      // together in the middle.
      const place = (p, q, t) => {
        if (!text) return [lerp(p.x, q.x, spread(t)), lerp(p.y, q.y, down(t))]
        const size = lerp(p.size / q.size, 1, spread(t))
        return [lerp(p.x * Math.min(1, width(t) / a.w), q.x * size, spread(t)), lerp(p.y, q.y * size, part(t))]
      }
      film(cell.querySelector(selector), (t) => {
        const [x, y] = place(p, q, t)
        return { translate: `${x - q.x}px ${y - q.y}px`, scale: `${lerp(p.size / q.size, 1, spread(t))}` }
      })
    })
    if (!glide) film(cell.querySelector('.compartment-label'), (t) => ({ opacity: curve((t - 0.3) / 0.7) }))
  })

  let finished = false
  const end = () => {
    delete wrap.dataset.moving
    animations.forEach((animation) => animation.cancel())
  }
  return {
    done: Promise.all(animations.map((animation) => animation.finished)).then(() => {
      finished = true
    }),
    // Ends it. When it was still on its way: the wrap's { top, width, height }
    // at that moment, for folding again from there.
    stop() {
      const t = animations[0].effect.getComputedTiming().progress ?? 1
      const { y, w, h } = boxAt(t)
      end()
      return finished ? null : { top: y - to.box.y, width: w, height: h + to.box.y }
    },
  }
}
