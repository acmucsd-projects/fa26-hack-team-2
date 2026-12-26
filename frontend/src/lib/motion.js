import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// Small animation helpers shared by the tray designs and the stickers.
// With "reduce motion" turned on, values jump straight to their target.

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// The lengths and curves of styles/tokens.css, for animations made in code:
// { duration, easing } of --motion-<length> and --ease-<curve>. With "reduce
// motion" the lengths are 1ms there.
export function timing(length = 'base', curve = 'out') {
  const style = getComputedStyle(document.documentElement)
  const time = style.getPropertyValue(`--motion-${length}`).trim()
  return {
    duration: parseFloat(time) * (time.endsWith('ms') ? 1 : 1000),
    easing: style.getPropertyValue(`--ease-${curve}`).trim() || 'ease-out',
  }
}

// A damped spring toward `target`: overshoots a little, then settles.
// `from` is where it starts on mount (default: the target itself).
export function useSpring(target, { stiffness = 170, damping = 15, from } = {}) {
  const [value, setValue] = useState(from ?? target)
  const state = useRef({ x: from ?? target, v: 0 })

  useEffect(() => {
    let frame
    if (prefersReducedMotion()) {
      state.current = { x: target, v: 0 }
      frame = requestAnimationFrame(() => setValue(target))
      return () => cancelAnimationFrame(frame)
    }
    let last = performance.now()
    const step = (now) => {
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      const s = state.current
      const force = -stiffness * (s.x - target) - damping * s.v
      s.v += force * dt
      s.x += s.v * dt
      const settled = Math.abs(s.x - target) < 0.0005 * Math.max(1, Math.abs(target)) && Math.abs(s.v) < 0.01
      if (settled) {
        s.x = target
        s.v = 0
        setValue(target)
        return
      }
      setValue(s.x)
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [target, stiffness, damping])

  return value
}

// Counts from the number shown to `target` (--motion-count, no overshoot). The
// first number is there at once, and so is every one with "reduce motion".
export function useCount(target) {
  const [value, setValue] = useState(target)
  const shown = useRef(target)

  useEffect(() => {
    const start = shown.current
    const { duration } = timing('count')
    const began = performance.now()
    let frame
    const step = (now) => {
      const t = start === target || prefersReducedMotion() ? 1 : Math.min(1, Math.max(0, now - began) / duration)
      shown.current = start + (target - start) * (1 - (1 - t) ** 3)
      setValue(shown.current)
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [target])

  return value
}

// Plays a one-off Web Animation on an element (no-op with reduce motion).
export function play(element, keyframes, options) {
  if (!element || prefersReducedMotion() || !element.animate) return null
  return element.animate(keyframes, { ...timing(), ...options })
}

// Runs `effect(previous)` whenever `value` changes after the first render.
export function useOnChange(value, effect) {
  const previous = useRef(value)
  const run = useRef(effect)
  useEffect(() => {
    run.current = effect
  })
  useEffect(() => {
    if (previous.current === value) return
    const before = previous.current
    previous.current = value
    run.current(before)
  }, [value])
}

// A list whose items slide to their new places when it's put in another order,
// or close the gap when one goes. `list` is its (positioned) element; `selector`
// finds its items, told apart by data-meal-id. It notes where they are after
// every render, so nothing has to announce a change. Asked for another order
// while they're still moving, they carry on from where they are.
export function useReorder(list, selector) {
  const places = useRef(new Map()) // id -> { top, shift, animation }

  useLayoutEffect(() => {
    const before = places.current
    const after = new Map()
    for (const element of list.current?.querySelectorAll(selector) ?? []) {
      const id = element.dataset.mealId
      const top = element.offsetTop // its place, without any sliding
      const old = before.get(id)
      if (old && old.top === top && old.element === element) {
        after.set(id, old)
        continue
      }
      const progress = old?.animation?.effect?.getComputedTiming().progress ?? 1
      const shift = old ? old.top + old.shift * (1 - progress) - top : 0
      let animation = null
      if (Math.abs(shift) > 1) {
        old.animation?.cancel()
        // Lines going up pass over the ones going down.
        const layer = { zIndex: shift > 0 ? 1 : 0 }
        animation = play(element, [{ transform: `translateY(${shift}px)`, ...layer }, { transform: 'none', ...layer }])
      }
      after.set(id, { element, top, shift: animation ? shift : 0, animation })
    }
    places.current = after
  })
}

// The totals without food whose dot hasn't landed yet, for the levels the dots
// fly into: calories and macros wait for the calories dot, the budget for the
// budget dot. (The numbers don't wait: they start counting at once.)
// `macroDots`: protein, carbs and fat have dots of their own (the lunch tray
// designs), so each waits for its own; otherwise they come with calories.
export function shownTotals(totals, incoming, macroDots = false) {
  const pending = (kind, amount) =>
    incoming.reduce((sum, flight) => sum + (flight.landed[kind] ? 0 : (amount(flight) ?? 0)), 0)
  const macro = (kind) => (macroDots ? kind : 'calories')
  return {
    ...totals,
    calories: totals.calories - pending('calories', (f) => f.calories),
    proteinG: totals.proteinG - pending(macro('protein'), (f) => f.proteinG),
    carbsG: totals.carbsG - pending(macro('carbs'), (f) => f.carbsG),
    fatG: totals.fatG - pending(macro('fat'), (f) => f.fatG),
    spentCents: totals.spentCents - pending('budget', (f) => f.cents),
  }
}

// What each figure shows, shared by both v2 designs.
//   mood: 'happy' | 'worried' (90-100%, or a macro well past its goal) | 'sad' (over) | 'joy' (macro goal hit)
export function figureMood(kind, share) {
  if (kind === 'macro') {
    if (share >= 0.95 && share <= 1.15) return 'joy'
    if (share > 1.15) return 'worried'
    return 'happy'
  }
  if (share > 1) return 'sad'
  if (share >= 0.9) return 'worried'
  return 'happy'
}
