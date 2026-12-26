// The dots that fly in when food is added (see DotFlights): one per figure
// the current design shows. The bubbles take calories and budget; the
// lunch tray designs also take protein, carbs and fat, each its own section.
//   amount: how much of it the flight adds (null: unknown, so no dot).
//   goal:   the day's goal, for the dot's size.
//   delay:  ms after the calories dot, just enough to see them apart. The last
//           one lands about when the numbers finish counting (--motion-count).
//   color:  the bubble's colour (a tray section's own --fill wins).
export const DOT_KINDS = {
  calories: { color: 'var(--cal)', amount: (f) => f.calories, goal: (g) => g.calories, delay: 0 },
  budget: { color: 'var(--budget)', amount: (f) => f.cents, goal: (g) => g.budgetCents, delay: 45 },
  protein: { color: 'var(--protein)', amount: (f) => f.proteinG, goal: (g) => g.proteinG, delay: 90 },
  carbs: { color: 'var(--carbs)', amount: (f) => f.carbsG, goal: (g) => g.carbsG, delay: 135 },
  fat: { color: 'var(--fat)', amount: (f) => f.fatG, goal: (g) => g.fatG, delay: 180 },
}

export const BUBBLE_DOTS = ['calories', 'budget']
export const TRAY_DOTS = ['calories', 'budget', 'protein', 'carbs', 'fat']
const MACROS = new Set(['protein', 'carbs', 'fat'])

// Whether a flight still has a `kind` dot to land. Unknown amounts never fly,
// nor do macros of 0 g (there's nothing to add).
export function dotPending(flight, kind) {
  if (flight.landed[kind]) return false
  const amount = DOT_KINDS[kind].amount(flight)
  return amount != null && !(MACROS.has(kind) && amount === 0)
}
