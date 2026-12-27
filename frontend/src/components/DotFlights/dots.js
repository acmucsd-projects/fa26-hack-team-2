// The dots that fly in when food is added (see DotFlights): one per compartment
// of the lunchbox.
//   amount: how much of it the flight adds (null: unknown, so no dot).
//   goal:   the day's goal, for the dot's size.
//   delay:  ms after the calories dot, just enough to see them apart. The last
//           one lands about when the numbers finish counting (--motion-count).
//   color:  the compartment's.
export const DOT_KINDS = {
  calories: { color: 'var(--cal-fill)', amount: (f) => f.calories, goal: (g) => g.calories, delay: 0 },
  budget: { color: 'var(--budget-fill)', amount: (f) => f.cents, goal: (g) => g.budgetCents, delay: 45 },
  protein: { color: 'var(--protein-fill)', amount: (f) => f.proteinG, goal: (g) => g.proteinG, delay: 90 },
  carbs: { color: 'var(--carbs-fill)', amount: (f) => f.carbsG, goal: (g) => g.carbsG, delay: 135 },
  fat: { color: 'var(--fat-fill)', amount: (f) => f.fatG, goal: (g) => g.fatG, delay: 180 },
}

// How long a dot takes to fly in, and the gap between one item's dots and the
// next item's.
export const DOT_FLIGHT_MS = 460
export const DOT_ITEM_GAP_MS = 140

const MACROS = new Set(['protein', 'carbs', 'fat'])

// Whether a flight still has a `kind` dot to land. Unknown amounts never fly,
// nor do macros of 0 g (there's nothing to add).
export function dotPending(flight, kind) {
  if (flight.landed[kind]) return false
  const amount = DOT_KINDS[kind].amount(flight)
  return amount != null && !(MACROS.has(kind) && amount === 0)
}

export const flightPending = (flight) => Object.keys(DOT_KINDS).some((kind) => dotPending(flight, kind))
