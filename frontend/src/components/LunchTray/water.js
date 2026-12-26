import { prefersReducedMotion } from '../../lib/motion'

// The clear water in a lunch tray section, drawn on a canvas behind the text.
//
//   - The surface is a row of points that pull on their neighbors, so waves
//     spread, bounce off the walls and die down by themselves.
//   - Food landing pushes the surface down there: a crown of drops, a drop that
//     jumps back up, some bubbles.
//   - The section's pattern shows through the water, and sways with it. The
//     water has no texture of its own, only a soft glow under the surface.
//   - Full: the surface bulges a little above the rim, with a glassy highlight.
//   - Over the goal: it wells over the rim, and a thin sheet of it runs down both
//     sides, further the more it's over, and stays there.
//   - Preview: where a food would take the level. A band rises off the surface to
//     a dashed line; over the goal, it's hatched and the section gets a dashed
//     red outline.
//
// Behind the text the pattern and shine fade away gradually (the `mask`), so it
// always sits on calm color. Nothing is drawn once the water is still, which
// takes a few seconds. With "reduce motion" it's only ever drawn still.

const TOP = 14 // room above the section for the bulge and drops
const SIDE = 10 // room beside it for the overflow
const STEP = 1 / 120 // seconds per step of the simulation
const POINT_GAP = 5 // px between points on the surface
const TEXT_PAD = [6, 2] // calm water around the text, before it starts to fade
const ALONE = 0.6 // of the section's height: the calm water around a name that stands alone
const SPRING = [80, 11] // how the level moves: pull, damping
const DOME = 6 // px above the rim when full
// How the pattern fades around the text: [how wide, how strong]. White
// text needs calmer color behind it than navy does.
const FADE = { light: [[1.5, 0.62], [0.7, 0.72]], dark: [[1.5, 0.62], [0.8, 0.8], [0.35, 0.85]] }
const SHEET = [3.6, 5.4] // px, how thick the overflow is at the rim: in a small tray, in a large one
const PREVIEW_MIN = 6 // px between the surface and the preview's line, so a snack shows too
const WHITE = [255, 255, 255]
const BLACK = [4, 10, 24]

const rand = (a, b) => a + Math.random() * (b - a)
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
const css = (color, alpha = 1) => `rgba(${color.map(Math.round)},${alpha})`

function sheet(width, height, scale) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  const g = canvas.getContext('2d')
  g.scale(scale, scale)
  return [canvas, g]
}

// Any CSS color, as [r, g, b].
function parseColor(color) {
  const [, g] = sheet(1, 1, 1)
  g.fillStyle = color
  g.fillRect(0, 0, 1, 1)
  return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)]
}

// One step of the surface: heights `h`, speeds `v`. Short waves die first.
function ripple(h, v, dx, speed, dt) {
  const n = h.length
  const c = (speed / dx) ** 2
  const at = (i) => h[i < 0 ? -i : i >= n ? 2 * n - 2 - i : i] // the walls reflect
  for (let i = 0; i < n; i++) {
    const near = at(i - 1) + at(i + 1)
    const bend = near - 2 * h[i]
    const kink = at(i - 2) + at(i + 2) - 4 * near + 6 * h[i]
    const drag = (v[i - 1] ?? v[i]) + (v[i + 1] ?? v[i]) - 2 * v[i]
    v[i] += (c * bend - c * 0.1 * kink - 2.1 * v[i] - 3 * h[i] + 3 * drag) * dt
  }
  // Water doesn't appear or vanish: the average height stays 0.
  let mean = 0
  for (let i = 0; i < n; i++) mean += (h[i] += v[i] * dt) / n
  for (let i = 0; i < n; i++) h[i] -= mean
}

// All moving sections share one animation loop, which stops when all are still.
const moving = new Set()
let frame = 0
let last = 0

function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  for (const water of moving) {
    water.advance(dt)
    if (!water.busy()) moving.delete(water)
  }
  frame = moving.size ? requestAnimationFrame(tick) : 0
}

export class Water {
  // canvas: inside the section, before its text.
  // landing: an empty element kept where the next food should land.
  // pattern: [width, height, path, line width] of a repeating tile, or null.
  constructor(canvas, landing, pattern) {
    this.canvas = canvas
    this.g = canvas.getContext('2d')
    this.landing = landing
    this.tile = pattern
    this.cell = canvas.parentElement
    this.text = ['.tray-label', '.tray-value', '.tray-caption'].map((name) => this.cell.querySelector(name))

    this.width = 0
    this.height = 0
    this.points = 0
    this.zones = [] // where the pattern makes room for the text
    this.aim = [] // where the text is; `zones` follows it
    this.words = [] // the lines of text by themselves
    this.settling = false
    this.preview = null // { share, over } of the food being looked at
    this.ghost = { level: 0, over: 0, alpha: 0 } // how it's drawn right now
    this.level = 0 // 0 empty, 1 full
    this.goal = 0 // where the level is heading
    this.excess = 0 // how far over the goal: 0.1 is 10%
    this.sheet = 0 // how far down the sides the overflow is: 1 is the bottom
    this.surge = 0 // thicker for a moment, when more spills
    this.speed = 0
    this.full = 0
    this.wasFull = false
    this.dome = 0
    this.domeSpeed = 0
    this.spare = 0
    this.drops = []
    this.bubbles = []
    this.jet = null // the drop that jumps back up after a splash
    this.quietUntil = 0

    this.recolor()
    this.resize = new ResizeObserver(() => this.fit())
    ;[this.cell, this.cell.querySelector('.tray-head'), ...this.text].forEach((element) => this.resize.observe(element))
    this.onPointer = (event) => this.stroke(event)
    this.cell.addEventListener('pointermove', this.onPointer)
  }

  destroy() {
    moving.delete(this)
    this.resize.disconnect()
    this.cell.removeEventListener('pointermove', this.onPointer)
  }

  // ---- what the section tells it ----

  recolor() {
    const style = getComputedStyle(this.cell)
    const read = (name) => style.getPropertyValue(name).trim()
    const empty = read('--empty')
    this.dark = document.documentElement.dataset.theme === 'dark'
    this.fill = parseColor(read('--fill'))
    this.ink = parseColor(getComputedStyle(this.cell.querySelector('.tray-text')).color)
    this.red = parseColor(read('--over'))
    this.empty = empty ? css(parseColor(empty)) : css(this.fill, parseFloat(read('--compartment-tint')) / 100)
    if (this.zones.length) this.shade()
    this.show()
  }

  setLevel(level, excess) {
    const change = level - this.goal
    this.goal = level
    this.excess = excess
    this.place()
    // Filling or draining by itself (another day, food removed): it sloshes.
    if (Math.abs(change) > 0.01 && performance.now() > this.quietUntil && this.points) {
      this.tilt(rand(18, 34) * (Math.random() < 0.5 ? -1 : 1))
    }
    this.wake()
  }

  // share: how full a food would make it (null: no preview).
  setPreview(share, over) {
    if (share == null) {
      if (!this.preview) return
      this.preview = null
    } else {
      this.preview = { share: Math.min(share, 1), over }
      if (this.ghost.alpha < 0.05) Object.assign(this.ghost, { level: this.level, over: over ? 1 : 0 })
    }
    this.wake()
  }

  // Food hit the water at `clientX` (default: where it was told to land).
  land(clientX) {
    this.quietUntil = performance.now() + 200
    if (!this.points || prefersReducedMotion()) return this.wake()
    const box = this.cell.getBoundingClientRect()
    const x = clientX == null ? this.spot : clamp(clientX - box.left, 9, this.width - 9)
    this.kick(x, 400, 12)
    this.tilt(rand(18, 34) * (Math.random() < 0.5 ? -1 : 1))
    for (let i = 0; i < 6; i++) {
      this.drops.push({ x, y: this.at(x) - 3, vx: rand(25, 105) * (i % 2 ? 1 : -1), vy: -rand(0.6, 1) * 250, r: rand(1.5, 3) })
    }
    for (let i = 0; i < 9; i++) {
      this.bubbles.push({ x: clamp(x + rand(-12, 12), 4, this.width - 4), y: this.at(x) + rand(6, 34), r: rand(0.8, 2.2), vy: 0, wobble: rand(9, 15), phase: rand(0, 6) })
    }
    this.jet = { x, wait: 0.16 }
    if (this.excess) this.surge = 1
    this.place(true)
    this.wake()
  }

  // The pointer ripples the surface as it crosses it.
  stroke(event) {
    if (event.pointerType === 'touch' || !this.points || this.level < 0.02 || prefersReducedMotion()) return
    const box = this.cell.getBoundingClientRect()
    const x = event.clientX - box.left
    const power = Math.min(70, Math.hypot(event.movementX, event.movementY) * 7)
    if (power < 6 || Math.abs(event.clientY - box.top - this.at(x)) > 16) return
    this.kick(x, power, 11)
    this.wake()
  }

  // ---- size and layout ----

  fit() {
    const width = this.cell.clientWidth
    const height = this.cell.clientHeight
    const scale = Math.min(2, window.devicePixelRatio || 1)
    if (!width || !height) return
    const sized = width !== this.width || height !== this.height || scale !== this.scale
    if (sized) {
      Object.assign(this, { width, height, scale })
      this.radius = parseFloat(getComputedStyle(this.cell).borderTopLeftRadius) || 0
      this.canvas.width = Math.ceil((width + 2 * SIDE) * scale)
      this.canvas.height = Math.ceil((height + TOP) * scale)
      this.canvas.style.width = `${this.canvas.width / scale}px`
      this.canvas.style.height = `${this.canvas.height / scale}px`
      ;[this.scratch, this.s] = sheet(width, height + TOP, scale)
      this.spread(Math.max(12, Math.round(width / POINT_GAP)))
      this.weave()
    }
    const moved = this.measure(sized)
    if (sized) {
      this.zones = this.aim
      this.shade()
    }
    else if (moved) this.settle(0)
    if (moved || sized) this.place(true)
    // Now, not on the next frame: the text already has its new size.
    if (this.zones.length) this.draw()
    if (moved || sized) this.wake()
  }

  // The surface keeps its shape when the section changes size.
  spread(points) {
    const stretch = (from) =>
      Float32Array.from({ length: points }, (_, i) => {
        if (!this.points) return 0
        const at = (i / (points - 1)) * (this.points - 1)
        const a = Math.floor(at)
        return from[a] + ((from[a + 1] ?? from[a]) - from[a]) * (at - a)
      })
    this.h = stretch(this.h)
    this.v = stretch(this.v)
    this.y = new Float32Array(points)
    this.points = points
    this.dx = this.width / (points - 1)
  }

  // The pattern, 40px larger on every side so it can bend. Kept while it's big enough.
  weave() {
    if (!this.tile) return
    const room = (size) => Math.ceil((size + 80) / 160) * 160 // so a section that's growing seldom needs a new one
    const wide = room(this.width)
    const high = room(this.height)
    if (this.pattern?.scale === this.scale && this.pattern.wide >= wide && this.pattern.high >= high) return
    const [canvas, g] = sheet(wide, high, this.scale)
    const [tileWidth, tileHeight, line, stroke] = this.tile
    const path = new Path2D(line)
    g.strokeStyle = '#fff'
    g.lineWidth = stroke
    g.lineCap = g.lineJoin = 'round'
    for (let y = 0; y < high; y += tileHeight) {
      for (let x = 0; x < wide; x += tileWidth) {
        g.save()
        g.translate(x, y)
        g.stroke(path)
        g.restore()
      }
    }
    this.pattern = { canvas, scale: this.scale, wide, high }
  }

  // Finds the calm boxes around the text: the name, the count, the goal. Where
  // they're seen, so also on their way to another place (unfold.js). True when
  // they really changed; a count on its way up changes size all the time.
  measure(exact) {
    const [px, py] = TEXT_PAD
    const cell = this.cell.getBoundingClientRect()
    const boxes = this.text.map((element) => {
      const r = element.getBoundingClientRect()
      return [r.left - cell.left - px, r.top - cell.top - py, r.right - cell.left + px, r.bottom - cell.top + py]
    })
    // In the column the name stands alone, beside the numbers. One line makes
    // little room by itself, so it gets as much as the lines together would.
    const words = [...boxes]
    const [name, count, goal] = boxes
    const alone = smooth(0, 40, Math.min(count[0], goal[0]) - name[2])
    const taller = (alone * Math.max(0, this.height * ALONE - (name[3] - name[1]))) / 2
    boxes[0] = [name[0] - 6 * alone, name[1] - taller, name[2] + 6 * alone, name[3] + taller]
    const fits = (now, box) =>
      box.every((edge, i) => {
        const room = i < 2 ? edge - now[i] : now[i] - edge
        return room > -3 && room < 14
      })
    if (!exact && this.aim.length && boxes.every((box, i) => fits(this.aim[i], box))) return false
    this.settling = !exact
    this.aim = boxes
    this.words = words
    return true
  }

  // The zones follow the text: at once where it grew, gently where it shrank, so
  // the pattern comes back without a jump.
  settle(dt) {
    let most = 0
    this.zones = this.aim.map((box, z) =>
      box.map((edge, i) => {
        const gap = edge - this.zones[z][i]
        const grew = gap < 0 === i < 2
        const next = grew || Math.abs(gap) < 0.4 ? edge : edge - gap * Math.exp(-dt * 7)
        most = Math.max(most, Math.abs(edge - next))
        return next
      }),
    )
    this.settling = most > 0
    this.shade()
  }

  // The mask: solid, thinning out toward the text. A wide, faint fade and a
  // closer one add up to a slope with no edge to see.
  shade() {
    const { width, height, scale } = this
    if (this.mask?.width !== this.canvas.width || this.mask.height !== this.canvas.height) [this.mask, this.m] = sheet(width + 2 * SIDE, height + TOP, scale)
    const g = this.m
    const far = 3000 // the shapes are drawn off the sheet; only their blurred shadows land on it
    g.globalCompositeOperation = 'source-over'
    g.shadowColor = 'transparent'
    g.fillStyle = '#000'
    g.fillRect(0, 0, width + 2 * SIDE, height + TOP)
    g.globalCompositeOperation = 'destination-out'
    g.shadowOffsetX = far * scale
    const lines = new Path2D()
    for (const [l, t, r, b] of this.zones) lines.roundRect(l - far, t + TOP, r - l, b - t, Math.min(16, (b - t) / 2))
    const reach = clamp(Math.min(width, height) * 0.3, 38, 52)
    for (const [blur, strength] of FADE[this.dark ? 'dark' : 'light']) {
      g.shadowBlur = blur * reach * scale
      g.shadowColor = `rgba(0,0,0,${strength})`
      g.fill(lines)
    }
  }

  // Keeps the landing spot beside the text, on the surface.
  place(move = false) {
    if (!this.points) return
    if (move || this.spot === undefined) {
      const gaps = []
      let from = 9
      for (const [l, , r] of [...[...this.aim].sort((a, b) => a[0] - b[0]), [this.width - 9, 0, this.width]]) {
        if (l - from > 14) gaps.push([from, l])
        from = Math.max(from, r)
      }
      const [a, b] = gaps[Math.floor(Math.random() * gaps.length)] ?? [this.width - 16, this.width - 9]
      this.spot = a + (b - a) * rand(0.35, 0.65)
    }
    this.landing.style.left = `${this.spot}px`
    this.landing.style.top = `${this.height * (1 - this.goal)}px`
  }

  // How close a point is to the text: 1 on it, 0 from this far away (px).
  near(x, y, boxes = this.zones, away = 40) {
    let most = 0
    for (const [l, t, r, b] of boxes) most = Math.max(most, 1 - clamp(Math.hypot(Math.max(l - x, 0, x - r), Math.max(t - y, 0, y - b)) / away))
    return smooth(0, 1, most)
  }

  // ---- movement ----

  at(x) {
    return this.y[clamp(Math.round(x / this.dx), 0, this.points - 1)]
  }

  // Pushes the surface down at x, and up around it.
  kick(x, power, width) {
    for (let i = 0; i < this.points; i++) {
      const u = (i * this.dx - x) / width
      this.v[i] -= power * (1 - u * u) * Math.exp((-u * u) / 2)
    }
  }

  tilt(power) {
    for (let i = 0; i < this.points; i++) this.v[i] += power * ((i / (this.points - 1)) * 2 - 1)
  }

  // Where the overflow is heading: even a little over is easy to see.
  reach() {
    return this.excess && this.goal >= 1 ? Math.min(0.94, 0.32 + 1.6 * this.excess) : 0
  }

  step(dt) {
    ripple(this.h, this.v, this.dx, 170 + 90 * Math.min(1, this.level), dt)

    this.speed += ((this.goal - this.level) * SPRING[0] - this.speed * SPRING[1]) * dt
    this.level = Math.max(0, this.level + this.speed * dt)
    this.full = smooth(0.96, 0.998, this.level)
    const bulge = this.full * DOME + Math.max(0, this.level - 1) * this.height * 0.5
    this.domeSpeed += ((bulge - this.dome) * 190 - this.domeSpeed * 5.5) * dt
    this.dome += this.domeSpeed * dt
    if (this.full > 0.5 && !this.wasFull) {
      this.wasFull = true
      this.domeSpeed += 60
      if (this.excess) this.surge = 1
    }
    if (this.full < 0.2) this.wasFull = false

    if (this.jet && (this.jet.wait -= dt) < 0) {
      this.drops.push({ x: this.jet.x, y: this.at(this.jet.x) - 4, vx: rand(-14, 14), vy: -240, r: 3.4 })
      this.jet = null
    }
    this.drops = this.drops.filter((drop) => {
      drop.vy += 1000 * dt
      drop.x += drop.vx * dt
      drop.y += drop.vy * dt
      if (drop.x < 2 || drop.x > this.width - 2) drop.vx *= -0.4
      if (drop.vy < 0 || drop.y < this.at(drop.x)) return true
      this.kick(drop.x, drop.r * 20, 7)
      return false
    })
    this.bubbles = this.bubbles.filter((bubble) => {
      bubble.vy += (54 + 27 * bubble.r - bubble.vy) * Math.min(1, 9 * dt)
      bubble.y -= bubble.vy * dt
      bubble.phase += bubble.wobble * dt
      bubble.x += Math.sin(bubble.phase) * bubble.r * 9 * dt
      bubble.r += 0.35 * dt
      return bubble.y - bubble.r > this.at(bubble.x)
    })

    // It runs down once the section brims over, slowing as it thins; it goes
    // quickly when the section drains.
    const target = this.full > 0.7 ? this.reach() : 0
    this.sheet += (target - this.sheet) * Math.min(1, (target > this.sheet ? 2.6 : 9) * dt)
    this.surge *= Math.exp(-dt / 0.5)

    const { ghost, preview } = this
    ghost.alpha += ((preview ? 1 : 0) - ghost.alpha) * Math.min(1, 15 * dt)
    if (preview) {
      ghost.level += (preview.share - ghost.level) * Math.min(1, 15 * dt)
      ghost.over += ((preview.over ? 1 : 0) - ghost.over) * Math.min(1, 15 * dt)
    }
  }

  ghostBusy() {
    const { ghost, preview } = this
    if (!preview) return ghost.alpha > 0.004
    return 1 - ghost.alpha > 0.004 || Math.abs(preview.share - ghost.level) > 0.001 || Math.abs((preview.over ? 1 : 0) - ghost.over) > 0.004
  }

  busy() {
    let most = 0
    for (let i = 0; i < this.points; i++) most = Math.max(most, Math.abs(this.v[i]) * 0.12, Math.abs(this.h[i]))
    return (
      most > 0.3 ||
      Math.abs(this.goal - this.level) > 0.0006 ||
      Math.abs(this.speed) > 0.002 ||
      Math.abs(this.domeSpeed) > 0.5 ||
      Math.abs(this.reach() - this.sheet) > 0.003 ||
      this.surge > 0.03 ||
      this.settling ||
      this.ghostBusy() ||
      this.drops.length > 0 ||
      this.bubbles.length > 0 ||
      Boolean(this.jet)
    )
  }

  advance(dt) {
    if (prefersReducedMotion()) return this.rest()
    this.spare += dt
    while (this.spare >= STEP) {
      this.spare -= STEP
      this.step(STEP)
    }
    if (this.settling) this.settle(dt)
    this.draw()
  }

  // Straight to how it ends up.
  rest() {
    this.level = this.goal
    this.full = smooth(0.96, 0.998, this.level)
    this.wasFull = this.full > 0.5
    this.dome = this.full * DOME
    this.sheet = this.reach()
    this.speed = this.domeSpeed = this.surge = 0
    this.drops = []
    this.bubbles = []
    this.jet = null
    this.h.fill(0)
    this.v.fill(0)
    this.ghost = this.preview ? { level: this.preview.share, over: this.preview.over ? 1 : 0, alpha: 1 } : { ...this.ghost, alpha: 0 }
    if (this.settling) {
      this.zones = this.aim
      this.settling = false
      this.shade()
    }
    this.draw()
  }

  wake() {
    if (!this.points) return
    if (prefersReducedMotion()) return this.rest()
    moving.add(this)
    if (!frame) {
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }
  }

  // Draws now, unless the loop is about to.
  show() {
    if (this.points && !moving.has(this)) this.draw()
  }

  // ---- drawing ----

  surface() {
    const { width, height, points, dx, h, y, full, dome, radius } = this
    const level = Math.min(1, this.level)
    const top = height * (1 - level)
    const size = Math.min(1, (level * height) / 26) * (1 - 0.75 * full) // shallow or brimful water waves less
    const climb = 3 * (1 - full) * Math.min(1, level * 20) // it clings to the walls
    for (let i = 0; i < points; i++) {
      const x = i * dx
      const u = Math.abs((x - width / 2) / (width / 2 - radius * 0.75))
      y[i] = Math.min(height, top - h[i] * size - climb * Math.exp(-Math.min(x, width - x) / 6) - (u < 1 ? dome * Math.sqrt(1 - u ** 4) : 0))
    }
  }

  // Along a surface; `shut`: and around the water below it.
  trace(g, y, shut = true) {
    const { points, dx, width, height } = this
    g.beginPath()
    g.moveTo(0, y[0])
    for (let i = 1; i < points - 1; i++) g.quadraticCurveTo(i * dx, y[i], (i + 0.5) * dx, (y[i] + y[i + 1]) / 2)
    g.lineTo(width, y[points - 1])
    if (!shut) return
    g.lineTo(width, height)
    g.lineTo(0, height)
    g.closePath()
  }

  // Draws something through the mask, so it fades out behind the text.
  veil(paint, alpha = 1) {
    const { s, width, height, scale, g } = this
    s.setTransform(scale, 0, 0, scale, 0, TOP * scale)
    s.globalCompositeOperation = 'source-over'
    s.clearRect(0, -TOP, width, height + TOP)
    s.save()
    paint(s)
    s.restore()
    s.globalCompositeOperation = 'destination-in'
    s.drawImage(this.mask, 0, -TOP, width + 2 * SIDE, height + TOP)
    g.globalAlpha = alpha
    g.drawImage(this.scratch, 0, -TOP, width, height + TOP)
    g.globalAlpha = 1
  }

  // A bright line along a surface: stronger where it slopes toward the light.
  shine(g, y, strength, thickness, lift = 0) {
    const { width, points, dx } = this
    const stroke = g.createLinearGradient(0, 0, width, 0)
    for (let k = 0; k <= 24; k++) {
      const i = Math.round((k / 24) * (points - 1))
      const slope = (y[Math.min(points - 1, i + 1)] - y[Math.max(0, i - 1)]) / (2 * dx)
      const calm = 1 - (this.dark ? 1 : 0.88) * this.near(i * dx, y[i])
      stroke.addColorStop(k / 24, css(WHITE, clamp((0.62 - slope * 1.5) * strength * calm)))
    }
    g.save()
    g.translate(0, lift)
    this.trace(g, y, false)
    g.strokeStyle = stroke
    g.lineWidth = thickness
    g.lineCap = 'round'
    g.stroke()
    g.restore()
  }

  draw() {
    const { g, scale, width, height, radius } = this
    if (Math.min(2, window.devicePixelRatio || 1) !== scale) return this.fit() // moved to another screen
    this.surface()
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.clearRect(0, 0, width + 2 * SIDE + 1, height + TOP + 1)
    g.translate(SIDE, TOP)

    g.save()
    g.beginPath()
    g.roundRect(0, 0, width, height, radius)
    g.clip()
    g.fillStyle = this.empty
    g.fillRect(0, 0, width, height)
    if (this.pattern) this.veil((s) => s.drawImage(this.pattern.canvas, -40, -40, this.pattern.wide, this.pattern.high), this.dark ? 0.3 : 0.55)
    g.restore()

    if (this.sheet > 0.005) this.drawSheet(g)
    if (this.level > 0.004) {
      g.save()
      g.beginPath()
      g.roundRect(0, 0, width, height, radius)
      if (this.dome > 0.4) g.rect(radius * 0.75, -TOP, width - radius * 1.5, TOP + 1)
      g.clip()
      this.drawWater(g)
      g.restore()
    }
    if (this.ghost.alpha > 0.004) this.drawPreview(g)

    for (const drop of this.drops) {
      g.globalAlpha = 1 - this.near(drop.x, drop.y)
      this.drawDrop(g, drop.x, drop.y, drop.r)
    }
    g.globalAlpha = 1
  }

  drawPreview(g) {
    const { width, height, radius, y, points, dx, dark, fill, ink, red, ghost } = this
    const line = Math.max(2, Math.min(height * (1 - ghost.level), height * (1 - Math.min(1, this.level)) - PREVIEW_MIN))
    const above = () => {
      g.beginPath()
      g.moveTo(0, line)
      g.lineTo(width, line)
      for (let i = points - 1; i >= 0; i--) g.lineTo(i * dx, Math.max(line, y[i]))
      g.closePath()
    }
    g.save()
    g.globalAlpha = ghost.alpha
    g.beginPath()
    g.roundRect(0, 0, width, height, radius)
    g.clip()

    above()
    g.fillStyle = css(dark ? mix(fill, WHITE, 0.04) : fill, dark ? 0.72 : 0.68)
    g.fill()
    if (ghost.over > 0.01) {
      g.save()
      g.clip()
      this.veil((s) => {
        s.strokeStyle = css(red, 0.75)
        s.lineWidth = 4
        s.beginPath()
        for (let x = -height; x < width; x += 13) {
          s.moveTo(x, height)
          s.lineTo(x + height, 0)
        }
        s.stroke()
      }, ghost.over * ghost.alpha)
      g.globalAlpha = ghost.alpha
      g.restore()
    }

    // The new level. It lets go of the words it would cross, and only those.
    g.setLineDash([8, 5])
    if (ghost.over < 0.99) {
      const stroke = g.createLinearGradient(0, 0, width, 0)
      for (let k = 0; k <= 32; k++) stroke.addColorStop(k / 32, css(ink, (1 - ghost.over) * (1 - this.near((k / 32) * width, line, this.words, 24))))
      g.strokeStyle = stroke
      g.lineWidth = 2.5
      g.beginPath()
      g.moveTo(4, line)
      g.lineTo(width, line)
      g.stroke()
    }
    if (ghost.over > 0.01 && !this.excess) {
      g.strokeStyle = css(red, ghost.over)
      g.lineWidth = 3
      g.beginPath()
      g.roundRect(1.5, 1.5, width - 3, height - 3, radius - 1.5)
      g.stroke()
    }
    g.restore()
  }

  drawWater(g) {
    const { width, height, y, points, fill, dark, full } = this
    const soft = dark ? 0.5 : 1
    const top = Math.min(...y)

    // The far edge of the surface, just above the near one.
    const deep = (1 - full) * (2 + 6 * (1 - this.level))
    if (deep > 0.3) {
      const back = y.map((v, i) => v - deep * (1 - Math.abs((i / (points - 1)) * 2 - 1) ** 8) - 0.4 * (y[Math.max(0, i - 3)] - v))
      this.veil((s) => {
        this.trace(s, back)
        s.fillStyle = css(mix(fill, WHITE, dark ? 0.22 : 0.55), 0.85)
        s.fill()
        this.shine(s, back, 0.5 * soft, 1)
      })
    }

    const body = g.createLinearGradient(0, top, 0, height)
    body.addColorStop(0, css(dark ? mix(fill, BLACK, 0.14) : mix(fill, WHITE, 0.3)))
    if (!dark) body.addColorStop(0.75, css(fill))
    body.addColorStop(1, css(dark ? mix(fill, BLACK, 0.36) : fill))
    this.trace(g, y)
    g.fillStyle = body
    g.fill()

    if (this.pattern) this.veil((s) => this.drawBent(s), dark ? 0.16 : 0.34)

    // Light from above, fading into the depth.
    this.veil((s) => {
      this.trace(s, y)
      const glow = s.createLinearGradient(0, top, 0, top + Math.min(70, height * 0.45))
      glow.addColorStop(0, css(WHITE, dark ? 0.1 : 0.3))
      glow.addColorStop(0.45, css(WHITE, dark ? 0.035 : 0.1))
      glow.addColorStop(1, css(WHITE, 0))
      s.fillStyle = glow
      s.fill()
    })

    if (this.bubbles.length) this.veil((s) => this.bubbles.forEach((bubble) => this.drawBubble(s, bubble, soft + 0.2)))

    // A little darker along the walls, so the section looks round.
    this.veil((s) => {
      this.trace(s, y)
      s.clip()
      for (const [from, to] of [[0, 16], [width, width - 16]]) {
        const wall = s.createLinearGradient(from, 0, to, 0)
        wall.addColorStop(0, css(BLACK, dark ? 0.28 : 0.1))
        wall.addColorStop(1, css(BLACK, 0))
        s.fillStyle = wall
        s.fillRect(Math.min(from, to), -TOP, 16, height + TOP)
      }
    })

    this.shine(g, y, 0.34 * soft, 5, 3)
    this.shine(g, y, dark ? 0.75 : 1.15, 1.8, 0.8)

    // The glassy highlight on a full section.
    if (full > 0.05) {
      this.veil((s) => {
        s.strokeStyle = css(WHITE, dark ? 0.55 : 0.9)
        s.lineWidth = 2.4
        s.lineCap = 'round'
        for (const [a, b] of [[0.05, 0.42], [0.455, 0.49]]) {
          s.beginPath()
          for (let x = a; x <= b; x += 0.01) s.lineTo(width * x, this.at(width * x) + 4.2)
          s.stroke()
        }
      }, full)
    }
  }

  // The pattern seen through the water: in line with the pattern above it, in
  // narrow strips that each shift with the slope of the surface over them.
  drawBent(s) {
    const { width, height, points, dx, h, scale, pattern } = this
    this.trace(s, this.y)
    s.clip()
    const slope = (i) => (h[Math.max(0, i - 3)] - h[Math.min(points - 1, i + 3)]) / (6 * dx)
    const bend = (x) => {
      const at = clamp(x / dx, 1, points - 3)
      const a = Math.floor(at)
      return x + 40 + 13 * (1 - this.full) * (slope(a) + (slope(a + 1) - slope(a)) * (at - a))
    }
    for (let x = 0; x < width; x += 2) {
      const from = bend(x)
      const wide = Math.max(0.4, bend(x + 2) - from) * 1.2 // a little over the next strip, so no seams show
      const top = this.at(x) - 3
      if (top < height) s.drawImage(pattern.canvas, from * scale, (top + 40) * scale, wide * scale, (height - top) * scale, x, top, 2.4, height - top)
    }
  }

  drawBubble(s, { x, y, r }, strength) {
    s.fillStyle = css(WHITE, 0.13 * strength)
    s.strokeStyle = css(WHITE, 0.62 * strength)
    s.lineWidth = Math.min(1.1, 0.5 + r * 0.2)
    s.beginPath()
    s.arc(x, y, r, 0, 7)
    s.fill()
    s.stroke()
  }

  drawDrop(g, x, y, r, tall = 1) {
    g.fillStyle = css(this.dark ? mix(this.fill, WHITE, 0.12) : this.fill)
    g.beginPath()
    g.ellipse(x, y, r, r * tall, 0, 0, 7)
    g.fill()
    g.fillStyle = css(WHITE, this.dark ? 0.55 : 0.8)
    g.beginPath()
    g.arc(x - r * 0.32, y - r * 0.36 * tall, r * 0.28, 0, 7)
    g.fill()
  }

  // The overflow: a skin of water around the top corners and down both sides,
  // thinning to nothing. No drip at its end. Only outside the section: when it
  // drains, the pattern inside shows at once.
  drawSheet(g) {
    const { width, height, radius, fill, dark, sheet } = this
    const end = radius + (height - 2 * radius) * sheet
    const most = (radius > 12 ? SHEET[1] : SHEET[0]) * Math.min(1, sheet * 6) * (1 + 0.3 * this.surge)
    const outline = []
    for (let k = 0; k <= 8; k++) {
      const turn = (k / 8) * (Math.PI / 2) // around the corner, from the top to the side
      const r = radius + most
      outline.push([radius - r * Math.sin(turn), radius - r * Math.cos(turn)])
    }
    for (let k = 1; k <= 16; k++) {
      const t = k / 16
      outline.push([-most * (1 - t * t) ** 1.5, radius + (end - radius) * t])
    }
    const paint = g.createLinearGradient(0, -most, 0, end)
    const color = dark ? mix(fill, WHITE, 0.08) : mix(fill, BLACK, 0.04)
    paint.addColorStop(0, css(color))
    paint.addColorStop(0.7, css(color, 0.92))
    paint.addColorStop(1, css(color, 0.45))
    const light = g.createLinearGradient(0, -most, 0, end)
    light.addColorStop(0, css(WHITE, 0))
    light.addColorStop(0.15, css(WHITE, dark ? 0.45 : 0.75))
    light.addColorStop(0.5, css(WHITE, dark ? 0.2 : 0.4))
    light.addColorStop(1, css(WHITE, 0))
    g.save()
    g.beginPath()
    g.rect(-SIDE, -TOP, width + 2 * SIDE, height + TOP)
    const lap = 0.75 * this.full // under the water's edge, so no seam shows
    g.roundRect(lap, lap, width - 2 * lap, height - 2 * lap, radius - lap)
    g.clip('evenodd')
    for (const flip of [false, true]) {
      g.save()
      if (flip) {
        g.translate(width, 0)
        g.scale(-1, 1)
      }
      g.beginPath()
      g.moveTo(width / 2, -most)
      outline.forEach(([x, y]) => g.lineTo(x, y))
      g.lineTo(radius, end)
      g.lineTo(width / 2, radius)
      g.closePath()
      g.fillStyle = paint
      g.fill()
      // The light catches its outer edge.
      g.beginPath()
      outline.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x + 1.5, y + 1.2))
      g.strokeStyle = light
      g.lineWidth = 0.9
      g.lineCap = g.lineJoin = 'round'
      g.stroke()
      g.restore()
    }
    g.restore()
  }
}
