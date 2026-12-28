// UCSD dining plans, for the daily budget in Settings.
//
// Amounts: HDH Dining's "2026-27 Continuing Student Dining Plan Options"
// (hdhdining.ucsd.edu/dining-plans/continuing.html, read Nov 2026). Only the
// Dining Dollars count toward the food budget; Triton Cash is listed for
// reference. HDH's budgeting page splits a plan over a 236-day academic year
// (Fall 82, Winter 77, Spring 77), so a plan's daily budget is its Dining
// Dollars / 236, rounded down to whole dollars (Triton: $4,850 -> $20 a day).
// Signed in, the choice is saved to the account by its id (diningPlan in
// PATCH /api/me). A guest's, and a custom plan's end date, stay in this browser.

export const YEAR_DAYS = 236

export const DINING_PLANS = [
  { id: 'triton-gold', name: 'Triton Gold', diningCents: 670000, tritonCashCents: 150000 },
  { id: 'triton-blue', name: 'Triton Blue', diningCents: 560000, tritonCashCents: 100000 },
  { id: 'triton', name: 'Triton', diningCents: 485000, tritonCashCents: 50000 },
  { id: 'sun-god-gold', name: 'Sun God Gold', diningCents: 340000, tritonCashCents: 100000 },
  { id: 'sun-god-blue', name: 'Sun God Blue', diningCents: 245000, tritonCashCents: 50000 },
  { id: 'triton-community', name: 'Triton Community', diningCents: 50000, tritonCashCents: 100000 },
]

export const planById = (id) => DINING_PLANS.find((plan) => plan.id === id) ?? null

export const planDailyCents = (plan) => Math.floor(plan.diningCents / YEAR_DAYS / 100) * 100

// "Custom": what's left, spread over the days until it has to last. Rounded
// down to 50 cents. Days are counted from today, both ends included.
export function daysUntil(dateKey, today = new Date()) {
  const [y, m, d] = dateKey.split('-').map(Number)
  const end = new Date(y, m - 1, d)
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.round((end - start) / 86400000) + 1
}

export function customDailyCents(moneyLeftCents, untilKey) {
  const days = daysUntil(untilKey)
  if (!(days > 0) || !(moneyLeftCents >= 0)) return null
  return Math.floor(moneyLeftCents / days / 50) * 50
}

// Spring quarter's last day isn't on HDH's dining pages; this is a guess the
// student can change.
export const DEFAULT_UNTIL = '2027-06-11'

const KEY = 'ht2-dining'

// { plan: an id | 'custom' | null (own amount), moneyLeftCents, until }
export function loadDining() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY))
    if (saved && typeof saved === 'object') return { plan: null, moneyLeftCents: null, until: DEFAULT_UNTIL, ...saved }
  } catch {
    // Unreadable or blocked: start with no plan picked.
  }
  return { plan: null, moneyLeftCents: null, until: DEFAULT_UNTIL }
}

export function saveDining(dining) {
  try {
    localStorage.setItem(KEY, JSON.stringify(dining))
  } catch {
    // Not kept for next time; the budget itself is still saved with the goals.
  }
}

// What Settings starts from. Signed in, the account says which plan it is.
// It's "your own amount" (plan: null) when what we have doesn't lead to the
// saved budget, so opening Settings never changes it by itself:
//   - the budget was changed since, or
//   - a custom plan was set in another browser, which has its end date.
export function startingDining(user, budgetCents) {
  const saved = loadDining()
  const picked = user ? user.diningPlan : saved.plan
  const plan = planById(picked)
  let fits = plan && planDailyCents(plan) === budgetCents
  if (picked === 'custom') fits = saved.plan === 'custom' && (!user || saved.moneyLeftCents === user.balanceCents)
  return { ...saved, plan: fits ? picked : null }
}

// Suggested daily calories and macros (Mifflin-St Jeor, times an activity
// factor), split 20% protein / 50% carbs / 30% fat like the default goals.
// An estimate, not advice.
export const ACTIVITY = [
  { id: 'sitting', label: 'Mostly sitting', factor: 1.2 },
  { id: 'light', label: 'Light (walk to class)', factor: 1.375 },
  { id: 'moderate', label: 'Exercise 3-5 days a week', factor: 1.55 },
  { id: 'very', label: 'Hard exercise most days', factor: 1.725 },
]

export function suggestGoals({ age, sex, heightIn, weightLb, activity }) {
  const kg = weightLb * 0.4536
  const cm = heightIn * 2.54
  const offset = sex === 'male' ? 5 : sex === 'female' ? -161 : -78
  const factor = ACTIVITY.find((a) => a.id === activity)?.factor ?? 1.375
  const calories = Math.round(((10 * kg + 6.25 * cm - 5 * age + offset) * factor) / 50) * 50
  const to5 = (n) => Math.round(n / 5) * 5
  const proteinG = to5((calories * 0.2) / 4)
  const fatG = to5((calories * 0.3) / 9)
  // About half from carbs: whatever is left, so the three add up to the calories.
  return { calories, proteinG, carbsG: Math.round((calories - proteinG * 4 - fatG * 9) / 4), fatG }
}
