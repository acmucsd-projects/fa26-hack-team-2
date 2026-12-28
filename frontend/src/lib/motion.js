import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// Small animation helpers.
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
// fly into. (The numbers don't wait: they start counting at once.)
export function shownTotals(totals, incoming) {
  const pending = (kind, amount) => incoming.reduce((sum, flight) => sum + (flight.landed[kind] ? 0 : (amount(flight) ?? 0)), 0)
  return {
    calories: totals.calories - pending('calories', (f) => f.calories),
    spentCents: totals.spentCents - pending('budget', (f) => f.cents),
    proteinG: totals.proteinG - pending('protein', (f) => f.proteinG),
    carbsG: totals.carbsG - pending('carbs', (f) => f.carbsG),
    fatG: totals.fatG - pending('fat', (f) => f.fatG),
  }
}

// The receipt sticker's mood, from the share of the budget spent.
export function budgetMood(share) {
  if (share > 1) return 'sad'
  if (share >= 0.9) return 'worried'
  return 'happy'
}
