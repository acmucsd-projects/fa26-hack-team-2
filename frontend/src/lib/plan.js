// Signed out, the plan (what you intend to eat each day), goals and personal
// foods live in this browser. Signed in, they come from the account instead
// (see Dashboard.jsx and api/account.js); dietary filter defaults always stay here.

const PLAN_KEY = 'ht2-plan'
const GOALS_KEY = 'ht2-goals'
const MY_FOODS_KEY = 'ht2-my-foods'
const DIET_KEY = 'ht2-diet'

// From the low-fidelity designs.
export const DEFAULT_GOALS = {
  calories: 2200,
  budgetCents: 2000,
  weeklyBudgetCents: 14000,
  proteinG: 110,
  carbsG: 275,
  fatG: 70,
}

function read(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key))
    return value && typeof value === 'object' ? value : fallback
  } catch {
    return fallback
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private windows can refuse storage. The page still works for this visit.
  }
}

// Servings are whole numbers. Older saved plans could have halves; round them.
export function loadPlan() {
  const plan = read(PLAN_KEY, {})
  return Object.fromEntries(
    Object.entries(plan).map(([day, meals]) => [
      day,
      Array.isArray(meals) ? meals.map((meal) => ({ ...meal, servings: Math.max(1, Math.round(meal.servings ?? 1)) })) : [],
    ]),
  )
}
export const savePlan = (plan) => write(PLAN_KEY, plan)
export const loadGoals = () => ({ ...DEFAULT_GOALS, ...read(GOALS_KEY, {}) })
export const saveGoals = (goals) => write(GOALS_KEY, goals)

// Personal foods while signed out: [{ id, name, calories, proteinG, carbsG, fatG, beverage, lastPriceCents }]
export function loadMyFoods() {
  const foods = read(MY_FOODS_KEY, [])
  return Array.isArray(foods) ? foods : []
}
export const saveMyFoods = (foods) => write(MY_FOODS_KEY, foods)

// Search filters to start with: { diet: '' | 'vegetarian' | 'vegan', exclude: ['dairy', ...] }
export function loadDietDefaults() {
  const saved = read(DIET_KEY, {})
  return {
    diet: typeof saved.diet === 'string' ? saved.diet : '',
    exclude: Array.isArray(saved.exclude) ? saved.exclude.filter((a) => typeof a === 'string') : [],
  }
}
export const saveDietDefaults = (defaults) => write(DIET_KEY, defaults)

// ---- ids ----

// 24 hex characters: a valid MongoDB ObjectId. The backend accepts it as a
// meal id, so a meal keeps the same id here and in the account's food log.
export function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
}

// What the Add food popup matches planned meals by: the menu item, or the
// personal food.
export const planKey = (meal) => meal.menuItemId ?? (meal.foodId ? `food:${meal.foodId}` : meal.id)

// ---- changes ----

// One change to a day's meals:
//   { kind: 'add', meal, after? } | { kind: 'change', mealId, servings } |
//   { kind: 'remove', mealId }
// `after`: ids of the meals it goes below (an Undo's old place); else it's last.
// Making the same change twice does no harm, so the changes still on their way
// to the account can be put on top of whatever it answers (useWriteQueue.js).
export function changeMeals(list, change) {
  switch (change.kind) {
    case 'add':
      if (list.some((meal) => meal.id === change.meal.id)) return list
      return list.toSpliced(change.after ? list.findLastIndex((meal) => change.after.includes(meal.id)) + 1 : list.length, 0, change.meal)
    case 'change':
      return list.map((meal) => (meal.id === change.mealId ? { ...meal, servings: change.servings } : meal))
    case 'remove':
      return list.filter((meal) => meal.id !== change.mealId)
    default:
      return list
  }
}

// ---- dates ----

// Today in San Diego, where the dining halls are (the backend's day too),
// wherever the device is.
const PACIFIC = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' })
export function todayInSanDiego() {
  const part = Object.fromEntries(PACIFIC.formatToParts(new Date()).map(({ type, value }) => [type, value]))
  return `${part.year}-${part.month}-${part.day}`
}

// The dates below are calendar days, kept as local midnights.

export function toKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function fromKey(key) {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day)
}

export function addDays(date, days) {
  const copy = new Date(date)
  copy.setDate(copy.getDate() + days)
  return copy
}

// The seven days, Sunday first, of the week that contains `date`.
export function weekOf(date) {
  const sunday = addDays(date, -date.getDay())
  return Array.from({ length: 7 }, (_, i) => addDays(sunday, i))
}

// What to call the week that starts on `sundayKey`: `title` for headings,
// `inline` for the end of a sentence ("$20.00 of $140.00 last week").
// `near`: this week or one beside it; the others are named by their date.
export function weekName(sundayKey, todayKey) {
  const sunday = fromKey(sundayKey)
  const away = Math.round((sunday - weekOf(fromKey(todayKey))[0]) / (7 * 24 * 60 * 60 * 1000))
  const near = { '-1': 'Last week', 0: 'This week', 1: 'Next week' }[away]
  if (near) return { title: near, inline: near.toLowerCase(), near: true }
  return { title: `Week of ${formatDay(sunday, { month: 'short', day: 'numeric' })}`, inline: 'that week', near: false }
}

export const formatDay = (date, options) => date.toLocaleDateString('en-US', options)

// ---- numbers ----

export function formatMoney(cents) {
  return `$${(cents / 100).toFixed(2)}`
}

export const formatNumber = (value) => Math.round(value).toLocaleString('en-US')

// A menu item from the API becomes a planned meal.
export function toMeal(item) {
  return {
    id: newId(),
    menuItemId: item.id,
    foodId: null,
    custom: false,
    name: item.name,
    locationName: item.locationName,
    stationName: item.stationName,
    priceCents: item.priceCents,
    calories: item.nutrition.calories,
    proteinG: item.nutrition.proteinG,
    carbsG: item.nutrition.carbsG,
    fatG: item.nutrition.fatG,
    servings: 1,
  }
}

// A personal food (entered by the student) becomes a planned meal.
// `foodId` is null until the account has saved the food.
export function toCustomMeal(food, priceCents, foodId = null) {
  return {
    id: newId(),
    menuItemId: null,
    foodId,
    custom: true,
    name: food.name,
    locationName: null,
    stationName: null,
    priceCents,
    calories: food.calories,
    proteinG: food.proteinG,
    carbsG: food.carbsG,
    fatG: food.fatG,
    beverage: Boolean(food.beverage),
    servings: 1,
  }
}

// A meal from the account's food log (GET /api/me/log) becomes a planned meal.
// The log reports totals for all servings; the plan keeps one serving.
export function fromServerMeal(meal) {
  return {
    id: meal.id,
    menuItemId: meal.menuItemId,
    foodId: meal.custom ? meal.foodId : null,
    custom: meal.custom,
    name: meal.name,
    locationName: meal.locationName,
    stationName: meal.stationName,
    priceCents: meal.perServing.priceCents,
    calories: meal.perServing.calories,
    proteinG: meal.perServing.proteinG,
    carbsG: meal.perServing.carbsG,
    fatG: meal.perServing.fatG,
    servings: meal.servings,
  }
}

// The account's goals (GET /api/me) in the shape the bubbles use. Calories,
// carbs and fat are limits (max); protein is a target (min).
export function goalsFromUser(user) {
  const pick = (goal, first, fallback) => goal?.[first] ?? goal?.[first === 'max' ? 'min' : 'max'] ?? fallback
  const budgetCents = user.budget.dailyCents ?? DEFAULT_GOALS.budgetCents
  return {
    calories: pick(user.goals.calories, 'max', DEFAULT_GOALS.calories),
    proteinG: pick(user.goals.proteinG, 'min', DEFAULT_GOALS.proteinG),
    carbsG: pick(user.goals.carbsG, 'max', DEFAULT_GOALS.carbsG),
    fatG: pick(user.goals.fatG, 'max', DEFAULT_GOALS.fatG),
    budgetCents,
    weeklyBudgetCents: user.budget.weeklyCents ?? budgetCents * 7,
  }
}

// The other way: goals as a PATCH /api/me body.
export function goalsToProfile(goals) {
  return {
    goals: {
      calories: { max: goals.calories },
      proteinG: { min: goals.proteinG },
      carbsG: { max: goals.carbsG },
      fatG: { max: goals.fatG },
    },
    budget: { dailyCents: goals.budgetCents, weeklyCents: goals.weeklyBudgetCents },
  }
}

// Adds up one day's meals. Values the menu data doesn't have are counted in
// the `unknown` numbers instead of being treated as zero. Each macro counts on
// its own (a guess can fill one).
// `sure`: for each sum, { atLeast: some meals' amounts are unknown, guess: some
// are a student's guess (lib/guesses.js) }. What's left is "up to" that much when
// an amount is unknown; approximately() below marks a guess.
export function totals(meals) {
  const sum = { calories: 0, spentCents: 0, proteinG: 0, carbsG: 0, fatG: 0 }
  const unknown = { calories: 0, price: 0, macros: 0 }
  const sure = Object.fromEntries(Object.keys(sum).map((key) => [key, { atLeast: false, guess: false }]))
  for (const meal of meals) {
    if (meal.priceCents == null) unknown.price++
    if (meal.calories == null) unknown.calories++
    if (meal.proteinG == null || meal.carbsG == null || meal.fatG == null) unknown.macros++
    for (const key of Object.keys(sum)) {
      const field = key === 'spentCents' ? 'priceCents' : key
      if (meal[field] == null) sure[key].atLeast = true
      else sum[key] += meal[field] * meal.servings
      if (meal.guessed?.[field]) sure[key].guess = true
    }
  }
  return { ...sum, unknown, sure, count: meals.length }
}

// A total as text: "~1,500" with a student's guess in it.
export const approximately = (text, { guess } = {}) => (guess ? `~${text}` : text)

export const percent = (value, goal) => (goal > 0 ? (value / goal) * 100 : 0)
