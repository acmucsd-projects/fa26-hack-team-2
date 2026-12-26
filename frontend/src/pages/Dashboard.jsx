import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import AddFoodModal from '../components/AddFood/AddFoodModal'
import Breakdown from '../components/Breakdown/Breakdown'
import DotFlights from '../components/Bubbles/DotFlights'
import { BUBBLE_DOTS, TRAY_DOTS, dotPending } from '../components/Bubbles/dots'
import Button from '../components/Button/Button'
import Calendar from '../components/Calendar/Calendar'
import LunchTray from '../components/LunchTray/LunchTray'
import MealList from '../components/MealList/MealList'
import ProfileMenu from '../components/ProfileMenu/ProfileMenu'
import SettingsModal from '../components/SettingsModal/SettingsModal'
import Toasts from '../components/Toast/Toast'
import WeekBreakdown from '../components/WeekBreakdown/WeekBreakdown'
import WeekStrip from '../components/WeekStrip/WeekStrip'
import * as accountApi from '../api/account'
import { saveDining } from '../lib/dining'
import { loadGuesses, saveGuesses, withGuesses } from '../lib/guesses'
import { DEMO_ADD_ID, loadLook, saveLook } from '../lib/look'
import { figureMood, play, timing } from '../lib/motion'
import { useToday } from '../lib/useToday'
import { useWriteQueue } from '../lib/useWriteQueue'
import {
  addDays,
  approximately,
  changeMeals,
  formatDay,
  formatMoney,
  formatNumber,
  fromKey,
  fromServerMeal,
  goalsFromUser,
  goalsToProfile,
  loadDietDefaults,
  loadGoals,
  loadMyFoods,
  loadPlan,
  newId,
  percent,
  planKey,
  saveDietDefaults,
  saveGoals,
  saveMyFoods,
  savePlan,
  toCustomMeal,
  toKey,
  toMeal,
  totals,
  weekName,
  weekOf,
} from '../lib/plan'
import './Login.css'
import './Dashboard.css'

// The home screen (route "/"): the day's lunchbox and receipt, the week strip,
// Add food, Settings, the calendar and each figure's breakdown, wired to the
// backend. It needs a signed-in account (food log, profile and personal foods
// in MongoDB, every change saved in the background, see lib/useWriteQueue.js);
// without one it sends you to /login. What couldn't be loaded shows as a dash
// with a Retry, never as 0 or "nothing logged".
//
// Design tools: add ?dev to the address to show the design switch (bubbles,
// lunch tray, lunchbox, receipt) and the preview buttons with sample numbers.

const Bubbles = lazy(() => import('../components/Bubbles/Bubbles'))
const LookSwitch = lazy(() => import('../components/LookSwitch/LookSwitch'))

const EMPTY = []
const MAX_SERVINGS = 20 // the backend's limit for one logged meal

// While the sign-in check runs: the home screen's shape (title, lunchbox,
// + Add food, receipt, week strip) as soft placeholders. It appears only if
// the check takes over 300ms, so a fast load never flashes it.
function DashboardSkeleton() {
  return (
    <div className="app app-skeleton skeleton-delayed" aria-busy="true" aria-label="Loading your plan">
      <header className="app-header">
        <div>
          <span className="skeleton app-skeleton-title" />
          <span className="skeleton app-skeleton-subtitle" style={{ '--i': 1 }} />
        </div>
        <span className="skeleton app-skeleton-profile" style={{ '--i': 2 }} />
      </header>
      <main className="app-main is-lunchbox-receipt">
        <span className="skeleton app-skeleton-figure" style={{ '--i': 3 }} />
        <div className="app-side">
          <span className="skeleton app-skeleton-button" style={{ '--i': 4 }} />
          <span className="skeleton app-skeleton-receipt" style={{ '--i': 5 }} />
        </div>
      </main>
      <span className="skeleton app-skeleton-week" style={{ '--i': 6 }} />
    </div>
  )
}

// The account couldn't be reached, which isn't the same as being signed out.
function Unreachable({ message, onRetry }) {
  const [busy, setBusy] = useState(false)
  const retry = useCallback(() => {
    setBusy(true)
    onRetry().finally(() => setBusy(false))
  }, [onRetry])
  useEffect(() => {
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [retry])
  return (
    <div className="login login-404">
      <section className="login-card">
        <h1 className="login-card-title">Can’t open your plan</h1>
        <p className="login-card-subtitle" role="alert">
          {message}
        </p>
        <button type="button" className="goals-save login-submit" onClick={retry} disabled={busy}>
          {busy ? 'Trying…' : 'Retry'}
        </button>
      </section>
    </div>
  )
}

// "700 cal and $11.50 left today", "up to 700 cal and $11.50 left today" when
// some amounts aren't known, "300 cal over, $4.00 left today".
function leftPhrase(goals, day, when) {
  const standing = (gap, format, { atLeast, guess }) => ({
    side: gap < 0 ? 'over' : 'left',
    text: gap < 0 ? approximately(format(-gap), { guess }) : `${atLeast ? 'up to ' : ''}${approximately(format(gap), { guess })}`,
  })
  const calories = standing(goals.calories - day.calories, (n) => `${formatNumber(n)} cal`, day.sure.calories)
  const money = standing(goals.budgetCents - day.spentCents, formatMoney, day.sure.spentCents)
  if (calories.side !== money.side) return `${calories.text} ${calories.side}, ${money.text} ${money.side} ${when}`
  const both = calories.text.startsWith('up to ') ? money.text.replace('up to ', '') : money.text
  return `${calories.text} and ${both} ${calories.side} ${when}`
}

// What a day tile says to a screen reader.
function describeTile(date, state, day, goals) {
  const name = `${formatDay(date, { weekday: 'long', month: 'long', day: 'numeric' })}${state === 'today' ? ', today' : ''}`
  if (!day) return `${name}. Not loaded`
  if (!day.count) return `${name}. Nothing ${state === 'future' ? 'planned' : 'logged'}`
  const over = (value, goal) => (goal > 0 && value > goal ? ', over' : '')
  return [
    name,
    `${approximately(formatNumber(day.calories), day.sure.calories)} of ${formatNumber(goals.calories)} calories${over(day.calories, goals.calories)}`,
    `${approximately(formatMoney(day.spentCents), day.sure.spentCents)} of ${formatMoney(goals.budgetCents)} ${state === 'future' ? 'planned' : 'spent'}${over(day.spentCents, goals.budgetCents)}`,
    (day.sure.calories.atLeast || day.sure.spentCents.atLeast) && 'Some amounts not known',
  ]
    .filter(Boolean)
    .join('. ')
}

// The days' meals with the changes that aren't in the account yet on top.
function withUnsent(days, entries) {
  const next = { ...days }
  for (const entry of entries) if (next[entry.day]) next[entry.day] = changeMeals(next[entry.day], entry)
  return next
}

// Already gone is as good as removed.
const unlessGone = (error) => {
  if (error.status !== 404) throw error
}

const initialsOf = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('') || '?'

// A personal food's fields, as the backend takes them.
const foodFields = (food) => ({
  name: food.name,
  calories: food.calories,
  proteinG: food.proteinG,
  carbsG: food.carbsG,
  fatG: food.fatG,
  beverage: Boolean(food.beverage),
})

// One serving's macros, for the v2 figures' macros to wait for the calories
// dot. A meal with any macro unknown isn't counted in the macro totals.
const macrosOf = (meal) =>
  meal.proteinG === null || meal.carbsG === null || meal.fatG === null
    ? { proteinG: 0, carbsG: 0, fatG: 0 }
    : { proteinG: meal.proteinG, carbsG: meal.carbsG, fatG: meal.fatG }

// the "Preview" buttons' numbers. The sample day adds up its
// two meals; "+ Add a meal" adds DEMO_MEAL on top of what's shown.
const SAMPLE_MEALS = [
  { id: 'sample-1', name: 'Breakfast burrito', locationName: 'Sample', servings: 1, calories: 540, priceCents: 820, proteinG: 24, carbsG: 52, fatG: 22 },
  { id: 'sample-2', name: 'Poke bowl', locationName: 'Sample', servings: 1, calories: 820, priceCents: 1000, proteinG: 44, carbsG: 108, fatG: 20 },
]
const DEMO_MEAL = { id: 'sample-add', name: 'Pad Thai bowl', locationName: 'Sample', servings: 1, calories: 540, priceCents: 820, proteinG: 22, carbsG: 48, fatG: 18 }

// The width from which Add food is a side panel (Modal.css, placement="side").
const SIDE_PANEL = '(min-width: 901px)'

// Where the Add food panel goes on wide screens. While it is open the lunchbox
// folds into a column a third of the page wide at its left edge, as tall as the
// panel (LunchTray's `compact`), so the live preview stays in view; the panel
// takes the room it frees, from ADD_GAP px past the column to the page's
// right edge. (The older bubbles design shrinks to ADD_SCALE instead.) It runs
// from just below the Guest/profile button (covering the Preview controls)
// down to the bottom of the lunchbox's row (clear of the week strip). On a
// short window it keeps at least MIN_PANEL px of height, growing down. Null
// (the usual popup) on narrow screens.
const compactWidth = (main) => Math.max(280, Math.round(main.offsetWidth / 3))
const ADD_SCALE = 0.6
const ADD_GAP = 32
const MIN_PANEL = 400
function addFoodFrame() {
  const main = document.querySelector('.app-main')
  const figure = main?.firstElementChild
  if (!figure || !window.matchMedia(SIDE_PANEL).matches) return null
  const row = main.getBoundingClientRect()
  // offsetWidth is the figure's unscaled width; its left edge doesn't move.
  const figureWidth = main.classList.contains('is-current') ? figure.offsetWidth * ADD_SCALE : compactWidth(main)
  const left = figure.getBoundingClientRect().left + figureWidth + ADD_GAP
  const profile = document.querySelector('.profile-menu-trigger')?.getBoundingClientRect()
  const top = Math.max(16, profile ? profile.bottom + ADD_GAP / 2 : row.top)
  // Stop above the week strip (the row can run a little past its top on
  // narrower windows), unless that would leave less than MIN_PANEL.
  const week = document.querySelector('.week-strip')?.getBoundingClientRect()
  const end = week ? Math.min(row.bottom, week.top - ADD_GAP / 2) : row.bottom
  const bottom = Math.min(window.innerHeight - 16, Math.max(end, top + MIN_PANEL))
  return { left, top, width: row.right - left, height: bottom - top }
}

function Dashboard() {
  const navigate = useNavigate()
  // ?dev shows the design switch and the preview (see the note above).
  const [devTools] = useState(() => new URLSearchParams(window.location.search).has('dev'))
  const todayKey = useToday()
  const [selectedKey, setSelectedKey] = useState(todayKey)
  // At midnight, someone looking at today moves on with it.
  const [lastToday, setLastToday] = useState(todayKey)
  if (lastToday !== todayKey) {
    setLastToday(todayKey)
    if (selectedKey === lastToday) setSelectedKey(todayKey)
  }

  // checking (asking the backend) | signed-out (sent to /login) | signed-in |
  // unreachable (no answer, or the server is having trouble: `message`)
  const [session, setSession] = useState({ status: 'checking', user: null })
  const signedIn = session.status === 'signed-in'

  const [guestPlan, setGuestPlan] = useState(loadPlan)
  const [guestGoals, setGuestGoals] = useState(loadGoals)
  const [guestFoods, setGuestFoods] = useState(loadMyFoods)
  // What the account has: { 'YYYY-MM-DD': meals }, for the days loaded so far.
  const [accountPlan, setAccountPlan] = useState({})
  const [accountFoods, setAccountFoods] = useState([])
  const [failedWeeks, setFailedWeeks] = useState({}) // the weeks that couldn't be loaded: { [Sunday]: true }

  // Changes on their way to the account (lib/useWriteQueue.js). They're shown
  // right away, on top of what the account has.
  const { queue, entries: unsent, stuck } = useWriteQueue(session.user?.id, {
    send: sendChange,
    sent: changeSaved,
    refused(entry, error) {
      warn(`Couldn’t save that change (${error.message.replace(/\.$/, '')}). Showing what’s saved.`)
      loadWeek()
    },
    stuck: () => warn('Can’t connect. Your changes aren’t saved yet. They’ll be sent when you’re back online.'),
    signedOut: () => navigate('/login', { replace: true }),
    idle: () => (weekLoaded ? refreshFoods() : loadWeek()),
  })
  const accountDays = useMemo(() => withUnsent(accountPlan, unsent), [accountPlan, unsent])
  const plan = signedIn ? accountDays : guestPlan
  const goals = useMemo(() => (signedIn ? goalsFromUser(session.user) : guestGoals), [signedIn, session.user, guestGoals])
  const myFoods = signedIn ? accountFoods.filter((food) => !unsent.some((entry) => entry.foodId === food.id)) : guestFoods

  const [modal, setModal] = useState(null) // null | 'add' | 'settings' | 'calendar' | 'week'
  // The messages at the bottom (components/Toast).
  const [notices, setNotices] = useState([])
  const [lastSearch, setLastSearch] = useState(null) // where Add food was left
  // Food added while a popup is open. Its dots fly into the bubbles once the
  // popup closes (the bubbles are hidden behind it until then).
  const [queued, setQueued] = useState([])
  const [flights, setFlights] = useState([])
  const [impacts, setImpacts] = useState({})
  // Which design draws the figures (lunchbox + receipt unless ?dev picks
  // another), and the preview's sample meals (null: the selected day's real meals).
  const [look, setLook] = useState(() => (devTools ? loadLook() : 'lunchbox-receipt'))
  // The figures a dot flies into: the bubbles show two, the trays five.
  const dotKinds = look === 'current' ? BUBBLE_DOTS : TRAY_DOTS
  const [guesses, setGuesses] = useState(loadGuesses)
  const [breakdown, setBreakdown] = useState(null) // 'calories' | 'budget' | 'protein' | 'carbs' | 'fat'
  const [editingId, setEditingId] = useState(null) // the meal in the edit popup
  const [editGuess, setEditGuess] = useState(null) // ...with its guess box open, on this field (from the breakdown's "Add a guess")
  const [demo, setDemo] = useState(null) // { key: the day it was started on, meals }

  useEffect(() => savePlan(guestPlan), [guestPlan])
  useEffect(() => saveGoals(guestGoals), [guestGoals])
  useEffect(() => saveMyFoods(guestFoods), [guestFoods])
  useEffect(() => saveGuesses(guesses), [guesses])

  // Signed in already? The cookie is httpOnly, so ask the backend.
  const checkSession = useCallback(
    () =>
      accountApi
        .getMe()
        .then((user) => setSession({ status: 'signed-in', user }))
        .catch((error) => setSession({ status: error.status === 401 ? 'signed-out' : 'unreachable', message: error.message, user: null })),
    [],
  )
  useEffect(() => {
    checkSession()
  }, [checkSession])

  // A new message replaces the ones before it, except those with an Undo: every
  // removal keeps its own.
  const noticeId = useRef(0)
  const notify = (text, { kind = 'success', ...more } = {}) => {
    const notice = { id: ++noticeId.current, text, kind, ...more }
    setNotices((current) => [...current.filter((other) => other.undo), notice])
  }
  const warn = (text) => notify(text, { kind: 'error' })

  const selectedDate = fromKey(selectedKey)
  const isToday = selectedKey === todayKey
  // `meals` is the plan as stored (used for every change); what's shown also
  // has the student's guesses for unknown values (lib/guesses.js), so a guess
  // is never saved as if it were the menu's value.
  // A day that isn't loaded has only what was added to it since.
  const dayKnown = !signedIn || selectedKey in plan
  const added = useMemo(() => withUnsent({ [selectedKey]: EMPTY }, unsent)[selectedKey], [selectedKey, unsent])
  const meals = plan[selectedKey] ?? added
  const shown = useCallback((list) => list.map((meal) => withGuesses(meal, guesses)), [guesses])
  const shownMeals = useMemo(() => shown(meals), [shown, meals])
  const dayTotals = totals(shownMeals)
  const week = weekOf(selectedDate)
  const weekStart = toKey(week[0])
  const weekEnd = toKey(week[6])
  const weekTotals = totals(shown(week.flatMap((date) => plan[toKey(date)] ?? EMPTY)))
  const weekLoaded = !signedIn || week.every((date) => toKey(date) in accountPlan)
  const weekFailed = !weekLoaded && Boolean(failedWeeks[weekStart])

  // ---- the account: loading and saving ----

  // Personal foods the account created for meals added from "Custom item"
  // (meal id -> food id), for Undo after a remove.
  const savedFoodIds = useRef(new Map())
  const mealOrder = useRef({}) // a day -> its meal ids in order, removed ones included (mealsAbove)

  // Loads the week and My foods. If a change is saved meanwhile the answer may
  // be older than it, so it asks again.
  const loadWeek = useCallback(async () => {
    if (!queue) return
    setFailedWeeks((current) => ({ ...current, [weekStart]: false }))
    try {
      let days, foods, finished
      do {
        finished = queue.finished
        ;[days, foods] = await Promise.all([accountApi.getLog(weekStart, weekEnd), accountApi.getMyFoods()])
      } while (finished !== queue.finished)
      setAccountPlan((current) => ({ ...current, ...Object.fromEntries(days.map((day) => [day.date, day.meals.map(fromServerMeal)])) }))
      setAccountFoods(foods)
    } catch (error) {
      if (error.status === 401) navigate('/login', { replace: true })
      else setFailedWeeks((current) => ({ ...current, [weekStart]: true }))
    }
  }, [queue, weekStart, weekEnd, navigate])

  useEffect(() => {
    loadWeek()
  }, [loadWeek])

  // After saves: My foods' prices and counts come from the log.
  function refreshFoods() {
    accountApi.getMyFoods().then(setAccountFoods, () => {}) // the next save tries again
  }

  // ---- changing the plan ----

  // One change to a day's meals (lib/plan.js changeMeals), shown at once and,
  // signed in, saved in the background.
  function change(entry) {
    const { day } = entry
    if (signedIn) queue.add({ id: newId(), ...entry })
    else setGuestPlan((current) => ({ ...current, [day]: changeMeals(current[day] ?? EMPTY, entry) }))
  }

  function sendChange(entry) {
    switch (entry.kind) {
      case 'add': {
        const foodId = savedFoodIds.current.get(entry.meal.id)
        const { custom, ...body } = entry.body
        return accountApi.addLogMeal(entry.day, { ...body, ...(foodId ? { foodId } : { custom }), mealId: entry.meal.id })
      }
      case 'change':
        return accountApi.changeLogMeal(entry.day, entry.mealId, entry.servings)
      case 'remove':
        return accountApi.removeLogMeal(entry.day, entry.mealId).catch(unlessGone)
      default: // 'forget'
        return accountApi.deleteMyFood(entry.foodId).catch(unlessGone)
    }
  }

  // The account has it now.
  function changeSaved(entry, result) {
    let saved = entry
    if (entry.kind === 'forget') setAccountFoods((current) => current.filter((food) => food.id !== entry.foodId))
    if (entry.kind === 'add' && entry.meal.custom) {
      const { id } = entry.meal
      if (result.foodId) savedFoodIds.current.set(id, result.foodId)
      saved = { ...entry, meal: { ...entry.meal, foodId: savedFoodIds.current.get(id) ?? entry.meal.foodId } }
    }
    setAccountPlan((current) => withUnsent(current, [saved]))
  }

  const setServings = (id, servings) => change({ kind: 'change', day: selectedKey, mealId: id, servings })

  // False (with a message) when a meal is at the most servings allowed.
  function roomForMore(meal) {
    if (meal.servings < MAX_SERVINGS) return true
    notify(`${MAX_SERVINGS} servings is the most for one meal`, { kind: 'info' })
    return false
  }

  // Adds a new meal to the selected day. `body`: its source, as the backend
  // takes it (menuItemId, foodId or custom).
  const addMeal = (meal, body) => change({ kind: 'add', day: selectedKey, meal, body })

  // Food added in a popup. On wide screens Add food is a panel beside the
  // lunchbox, so its dots fly at once, from the "+ Add" that was pressed into
  // each section (the preview band fills as they land). Otherwise the popup
  // covers the figures, so its dots wait and fly in when it closes.
  const lastPress = useRef(null)
  useEffect(() => {
    const remember = (event) => {
      lastPress.current = { x: event.clientX, y: event.clientY, at: performance.now() }
    }
    window.addEventListener('pointerdown', remember, true)
    return () => window.removeEventListener('pointerdown', remember, true)
  }, [])
  // Where the dots start: where the pointer just pressed, else the focused
  // control (a key press), else the panel's left edge.
  function addedFrom() {
    const press = lastPress.current
    if (press && performance.now() - press.at < 1500) return { x: press.x, y: press.y }
    const panel = document.querySelector('.modal-add-food')?.getBoundingClientRect()
    const focused = document.activeElement?.closest('.modal-add-food') ? document.activeElement.getBoundingClientRect() : null
    if (focused) return { x: focused.left + focused.width / 2, y: focused.top + focused.height / 2 }
    return panel ? { x: panel.left + 40, y: panel.top + panel.height / 2 } : null
  }
  const queueDots = (meal) => {
    const dot = { mealId: meal.id, calories: meal.calories, cents: meal.priceCents, ...macrosOf(meal) }
    if (modal === 'add' && window.matchMedia(SIDE_PANEL).matches) {
      const flight = { ...dot, id: crypto.randomUUID(), index: 0, from: addedFrom() ?? undefined, landed: {} }
      if (dotKinds.some((kind) => dotPending(flight, kind))) setFlights((current) => [...current, flight])
      return
    }
    setQueued((current) => [...current, dot])
  }

  // Add food's preview: one serving of the food under the pointer, shown on
  // the lunchbox (see LunchTray). Clearing waits a moment, so moving from one
  // row to the next doesn't flash the band off and on.
  const [addPreview, setAddPreview] = useState(null)
  const previewTimer = useRef(null)
  function previewFood(amounts) {
    clearTimeout(previewTimer.current)
    if (amounts) setAddPreview(amounts)
    else previewTimer.current = setTimeout(() => setAddPreview(null), 120)
  }

  // "+ Add" on a menu item in the Add food popup.
  function addFood(item) {
    const existing = meals.find((meal) => meal.menuItemId === item.id)
    if (existing) {
      if (!roomForMore(existing)) return
      setServings(existing.id, existing.servings + 1)
      queueDots(existing)
    } else {
      const meal = toMeal(item)
      addMeal(meal, { menuItemId: item.id })
      queueDots(meal)
    }
    notify(`Added ${item.name}`)
  }

  // "Custom item" in the Add food popup: a new personal food, added once.
  function addCustomFood(food, priceCents) {
    const meal = toCustomMeal(food, priceCents)
    if (!signedIn) {
      meal.foodId = newId()
      setGuestFoods((current) => [{ id: meal.foodId, ...foodFields(food), lastPriceCents: priceCents }, ...current])
    }
    addMeal(meal, { custom: foodFields(food), priceCents })
    queueDots(meal)
    notify(`Added ${food.name}. It's in My foods for next time.`)
  }

  // "+ Add" on one of My foods.
  function addSavedFood(food) {
    const existing = meals.find((meal) => meal.foodId === food.id)
    if (existing) {
      if (!roomForMore(existing)) return
      setServings(existing.id, existing.servings + 1)
      queueDots(existing)
    } else {
      const meal = toCustomMeal(food, food.lastPriceCents, food.id)
      addMeal(meal, { foodId: food.id, priceCents: food.lastPriceCents })
      queueDots(meal)
    }
    notify(`Added ${food.name}`)
  }

  // Removes one of My foods. Meals already planned keep it. The account hears of
  // it once the message with its Undo is gone.
  function forgetFood(food) {
    const text = `Removed ${food.name} from My foods`
    if (signedIn) {
      const id = newId()
      queue.add({ id, kind: 'forget', foodId: food.id, held: true })
      notify(text, { undo: () => queue.cancel(id), onExpire: () => queue.release(id) })
    } else {
      const index = guestFoods.indexOf(food)
      setGuestFoods((current) => current.filter((other) => other !== food))
      notify(text, { undo: () => setGuestFoods((current) => current.toSpliced(index, 0, food)) })
    }
  }

  // From the Add food popup (by planKey): one serving less, never below 1.
  // If that serving was added in this visit to the popup, its dot is dropped too.
  function decreaseFood(key) {
    const meal = meals.find((m) => planKey(m) === key)
    if (meal) unqueueServing(meal.id)
  }

  function removeFood(key) {
    const meal = meals.find((m) => planKey(m) === key)
    if (meal) removeMeal(meal.id)
  }

  // + in the edit popup: one more serving. The popup covers the bubbles, so
  // its dots wait and fly when the popup closes (like the Add food popup).
  function queueServing(id) {
    const meal = meals.find((m) => m.id === id)
    if (!meal || !roomForMore(meal)) return
    setServings(id, meal.servings + 1)
    queueDots(meal)
  }

  // − in a popup: one serving less (never below 1). If that serving was added
  // in this visit to the popup, its waiting dots are dropped too.
  function unqueueServing(id) {
    const meal = meals.find((m) => m.id === id)
    if (!meal || meal.servings <= 1) return
    setServings(id, meal.servings - 1)
    setQueued((current) => {
      const last = current.findLastIndex((entry) => entry.mealId === id)
      return last === -1 ? current : current.filter((_, index) => index !== last)
    })
  }

  // + on a row in the day's list: one more serving, and its dots fly from
  // that row into the bubbles straight away (no popup is in the way).
  function increaseMeal(id) {
    const meal = meals.find((m) => m.id === id)
    if (!meal || !roomForMore(meal)) return
    setServings(id, meal.servings + 1)
    setFlights((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        index: 0,
        mealId: id,
        calories: meal.calories,
        cents: meal.priceCents,
        ...macrosOf(meal),
        // Unknown calories or price: no dot for that bubble.
        landed: { calories: meal.calories === null, budget: meal.priceCents === null },
      },
    ])
  }

  // − on a row: one serving less (never below 1). If a dot for this meal is
  // still flying, it's cancelled, so the bubbles don't count that serving.
  function decreaseMeal(id) {
    const meal = meals.find((m) => m.id === id)
    if (!meal || meal.servings <= 1) return
    setServings(id, meal.servings - 1)
    setFlights((current) => {
      const last = current.findLastIndex((flight) => flight.mealId === id)
      return last === -1 ? current : current.filter((_, index) => index !== last)
    })
  }

  function closeAddFood() {
    setModal(null)
    clearTimeout(previewTimer.current)
    setAddPreview(null)
    flyQueued()
  }

  // Sends the dots that waited behind a popup into the bubbles.
  function flyQueued() {
    const batch = queued
    setQueued([])
    if (!batch.length) return
    setFlights((current) => [
      ...current,
      // Unknown calories or price: no dot for that bubble.
      ...batch.map((item, index) => ({ ...item, id: crypto.randomUUID(), index, landed: { calories: item.calories === null, budget: item.cents === null } })),
    ])
  }

  function landDot(flightId, kind, x) {
    setFlights((current) =>
      current
        .map((flight) => (flight.id === flightId ? { ...flight, landed: { ...flight.landed, [kind]: true } } : flight))
        .filter((flight) => dotKinds.some((kind) => dotPending(flight, kind))),
    )
    setImpacts((current) => ({ ...current, [kind]: { n: (current[kind]?.n ?? 0) + 1, x } }))
  }

  // A flight's row glows while its dots fly. (A preview meal's dots fly from the
  // Preview button, so its row is named separately, as `highlightId`.)
  const newMealIds = useMemo(() => new Set(flights.map((flight) => flight.highlightId ?? flight.mealId)), [flights])
  // Everything not yet shown in the bubbles: food still queued behind the
  // popup, and food whose dots are still flying.
  const incoming = useMemo(
    () => [...queued.map((item) => ({ ...item, landed: { calories: false, budget: false } })), ...flights],
    [queued, flights],
  )
  const plannedServings = useMemo(() => new Map(meals.map((meal) => [planKey(meal), meal.servings])), [meals])

  // What brings a removed meal back: the same source and id.
  function restoreBody(meal) {
    const base = { servings: meal.servings }
    if (!meal.custom) return { ...base, menuItemId: meal.menuItemId }
    const foodId = meal.foodId ?? savedFoodIds.current.get(meal.id)
    return foodId
      ? { ...base, foodId, priceCents: meal.priceCents }
      : { ...base, custom: foodFields(meal), priceCents: meal.priceCents }
  }

  // The ids of the meals above this one, removed ones included, so several Undos
  // in any order put every meal back where it was.
  function mealsAbove(day, list, id) {
    const seen = mealOrder.current[day] ?? []
    const order = [...seen, ...list.map((meal) => meal.id).filter((other) => !seen.includes(other))]
    mealOrder.current[day] = order
    return order.slice(0, order.indexOf(id))
  }

  // Removes a meal from the selected day, with an Undo that puts it back in
  // the same place (even if another day is selected by then).
  function removeMeal(id) {
    const meal = meals.find((other) => other.id === id)
    if (!meal) return
    const dayKey = selectedKey
    const after = mealsAbove(dayKey, meals, id)
    change({ kind: 'remove', day: dayKey, mealId: id })
    // Its dots shouldn't fly any more.
    setQueued((current) => current.filter((entry) => entry.mealId !== id))
    setFlights((current) => current.filter((flight) => flight.mealId !== id))
    notify(`Removed ${meal.name}`, { undo: () => change({ kind: 'add', day: dayKey, meal, after, body: restoreBody(meal) }) })
  }

  // ---- signing in and out ----

  // What isn't saved yet stays in this browser, for the next sign-in.
  async function signOut() {
    await accountApi.logout().catch(() => {})
    navigate('/login', { replace: true, state: { signedOut: true } })
  }

  // From Settings. Errors are shown in the popup.
  async function saveSettings({ goals: nextGoals, profile, diet, dining, balanceCents, diningPlan }) {
    if (JSON.stringify(diet) !== JSON.stringify(loadDietDefaults())) setLastSearch(null) // Add food starts from the new ones
    saveDietDefaults(diet)
    if (signedIn) {
      // Undefined ones aren't sent, so the account keeps what it has.
      const user = await accountApi.updateMe({ ...goalsToProfile(nextGoals), ...profile, balanceCents, diningPlan })
      setSession({ status: 'signed-in', user })
    } else {
      setGuestGoals(nextGoals)
    }
    saveDining(dining)
    setModal(null)
    notify('Settings saved')
  }

  // ---- the week strip ----

  // Tiles, the weekly bar and the lunchbox all add up the same meals, guesses
  // and unknown amounts included, so they always agree.
  const days = week.map((date) => {
    const key = toKey(date)
    const day = !signedIn || key in plan ? totals(shown(plan[key] ?? EMPTY)) : null
    const state = key === todayKey ? 'today' : key < todayKey ? 'past' : 'future'
    return {
      key,
      date: date.getDate(),
      dayName: key === todayKey ? 'TODAY' : formatDay(date, { weekday: 'short' }).toUpperCase(),
      state,
      label: describeTile(date, state, day, goals),
      bars: day && {
        calories: { percent: percent(day.calories, goals.calories), unknown: day.sure.calories.atLeast },
        budget: { percent: percent(day.spentCents, goals.budgetCents), unknown: day.sure.spentCents.atLeast },
      },
      selected: key === selectedKey,
    }
  })

  const weekBudget = {
    spentCents: weekLoaded ? weekTotals.spentCents : null,
    sure: weekLoaded ? weekTotals.sure.spentCents : undefined,
    budgetCents: goals.weeklyBudgetCents,
  }

  const dayLabel = formatDay(selectedDate, { weekday: 'short', month: 'short', day: 'numeric' })
  const dayWord = isToday ? 'today' : `on ${formatDay(selectedDate, { weekday: 'long' })}`
  const shownWeek = weekName(weekStart, todayKey) // "This week", "Last week", "Week of Jan 3"
  const rangeLabel = `${formatDay(week[0], { month: 'short', day: 'numeric' })} – ${
    week[0].getMonth() === week[6].getMonth() ? week[6].getDate() : formatDay(week[6], { month: 'short', day: 'numeric' })
  }`

  const shiftWeek = (weeks) => setSelectedKey(toKey(addDays(selectedDate, weeks * 7)))

  // ---- the calendar behind "This week" ----

  // Signed in, days outside the weeks already loaded come from the account's
  // food log, fetched as the calendar shows them (at most 62 days a request).
  // It answers whether that worked. { 'YYYY-MM-DD': meals }.
  const [logCache, setLogCache] = useState({})
  const loadLogRange = useCallback(
    async (from, to) => {
      const chunks = []
      for (let start = fromKey(from); toKey(start) <= to; start = addDays(start, 60)) {
        const end = toKey(addDays(start, 59))
        chunks.push([toKey(start), end < to ? end : to])
      }
      try {
        const results = await Promise.all(chunks.map(([a, b]) => accountApi.getLog(a, b)))
        setLogCache((current) => ({ ...current, ...Object.fromEntries(results.flat().map((day) => [day.date, day.meals.map(fromServerMeal)])) }))
        return true
      } catch {
        return false
      }
    },
    [],
  )
  const cachedDays = useMemo(() => withUnsent(logCache, unsent), [logCache, unsent])
  // A day's totals for the calendar (with guesses): null with nothing logged,
  // undefined when it isn't loaded.
  const calendarDay = (key) => {
    const list = plan[key] ?? cachedDays[key] ?? (signedIn ? undefined : EMPTY)
    if (!list) return undefined
    return list.length ? totals(shown(list)) : null
  }
  // A week from the calendar opens on today if it's in it, else on the same weekday as now.
  function pickWeek(sundayKey) {
    const sunday = fromKey(sundayKey)
    const keys = weekOf(sunday).map(toKey)
    setSelectedKey(keys.includes(todayKey) ? todayKey : toKey(addDays(sunday, selectedDate.getDay())))
    setModal(null)
  }

  // Where the plan is kept (see MealList): in the account once nothing is waiting.
  const waiting = unsent.filter((entry) => !entry.held)
  const storage = !signedIn ? 'browser' : !waiting.length ? 'account' : stuck ? 'unsaved' : 'saving'
  const unsavedMeals = new Set(storage === 'unsaved' ? waiting.map((entry) => entry.meal?.id ?? entry.mealId) : [])

  // ---- design tools (?dev): the design switch and the preview ----

  function chooseLook(next) {
    setLook(next)
    saveLook(next)
  }

  // The preview ends by itself when another day is picked.
  const demoMeals = demo?.key === selectedKey ? demo.meals : null
  // The selected day's meals haven't arrived from the account yet (first load,
  // or a week not loaded before): show placeholders, not "nothing planned".
  const known = dayKnown || Boolean(demoMeals)
  const dayLoading = !known && !weekFailed
  const figureMeals = demoMeals ? shown(demoMeals) : shownMeals
  const figureTotals = demoMeals ? totals(figureMeals) : dayTotals

  // ---- guesses, and the breakdown behind each figure ----

  // A guess for one serving of a meal's unknown price, calories or macros. Empty
  // values remove that guess.
  function saveGuess(mealId, values) {
    setGuesses((current) => {
      const next = { ...current }
      const kept = Object.fromEntries(Object.entries(values).filter(([, v]) => v != null))
      if (Object.keys(kept).length) next[mealId] = kept
      else delete next[mealId]
      return next
    })
    notify(Object.values(values).some((v) => v != null) ? 'Guess saved (in this browser)' : 'Guess removed')
  }

  // From the breakdown: a food's row opens its edit popup (`guess`: a field to
  // guess there, e.g. 'calories').
  function editFromBreakdown(mealId, guess = null) {
    setBreakdown(null)
    setEditGuess(guess)
    setEditingId(mealId)
  }

  function runDemo(action) {
    if (!action) {
      setDemo(null)
      return
    }
    const start = (list) => setDemo({ key: selectedKey, meals: list })
    const base = demoMeals ?? SAMPLE_MEALS
    if (action === 'sample') start(SAMPLE_MEALS)
    if (action === 'add') {
      // Adds on top of what's shown (your own day, if no preview yet), with dots.
      const meal = { ...DEMO_MEAL, id: `sample-add-${crypto.randomUUID()}` }
      start([...(demoMeals ?? meals), meal])
      setFlights((current) => [
        ...current,
        { id: crypto.randomUUID(), index: 0, mealId: DEMO_ADD_ID, highlightId: meal.id, calories: meal.calories, cents: meal.priceCents, ...macrosOf(meal), landed: { calories: false, budget: false } },
      ])
    }
    if (action === 'macros') {
      const rest = base.filter((meal) => meal.id !== 'sample-macros')
      const now = totals(rest)
      const topUp = (goal, have) => Math.max(0, goal - have)
      start([
        ...rest,
        {
          id: 'sample-macros',
          name: 'Macro top-up',
          locationName: 'Sample',
          servings: 1,
          calories: 0,
          priceCents: 0,
          proteinG: topUp(goals.proteinG, now.proteinG),
          carbsG: topUp(goals.carbsG, now.carbsG),
          fatG: topUp(goals.fatG, now.fatG),
        },
      ])
    }
    if (action === 'over') {
      const rest = base.filter((meal) => meal.id !== 'sample-over')
      const extra = goals.budgetCents + 350 - totals(rest).spentCents
      start([
        ...rest,
        { id: 'sample-over', name: 'Snack run', locationName: 'Sample', servings: 1, calories: 0, priceCents: Math.max(extra, 350), proteinG: 0, carbsG: 0, fatG: 0 },
      ])
    }
  }

  // While a preview runs, the list (or receipt) shows its sample meals too, and
  // − / + / remove / edit change the sample meals instead of the real plan.
  // Nothing is saved; "Back to my day" or another day ends it.
  const updateDemo = (change) => setDemo((current) => (current ? { ...current, meals: change(current.meals) } : current))
  const setDemoServings = (id, servings) =>
    updateDemo((list) => list.map((m) => (m.id === id ? { ...m, servings: Math.min(MAX_SERVINGS, Math.max(1, servings)) } : m)))
  const demoDot = (meal) => ({ mealId: meal.id, calories: meal.calories, cents: meal.priceCents, ...macrosOf(meal) })
  const demoList = demoMeals && {
    onIncrease(id) {
      const meal = demoMeals.find((m) => m.id === id)
      if (!meal || !roomForMore(meal)) return
      setDemoServings(id, meal.servings + 1)
      setFlights((current) => [...current, { ...demoDot(meal), id: crypto.randomUUID(), index: 0, landed: { calories: false, budget: false } }])
    },
    onDecrease(id) {
      const meal = demoMeals.find((m) => m.id === id)
      if (meal) setDemoServings(id, meal.servings - 1)
    },
    onEditIncrease(id) {
      const meal = demoMeals.find((m) => m.id === id)
      if (!meal || !roomForMore(meal)) return
      setDemoServings(id, meal.servings + 1)
      setQueued((current) => [...current, demoDot(meal)])
    },
    onEditDecrease(id) {
      const meal = demoMeals.find((m) => m.id === id)
      if (!meal || meal.servings <= 1) return
      setDemoServings(id, meal.servings - 1)
      setQueued((current) => {
        const last = current.findLastIndex((entry) => entry.mealId === id)
        return last === -1 ? current : current.filter((_, index) => index !== last)
      })
    },
    onRemove(id) {
      const meal = demoMeals.find((m) => m.id === id)
      if (!meal) return
      const after = mealsAbove('preview', demoMeals, id)
      updateDemo((list) => list.filter((m) => m.id !== id))
      setQueued((current) => current.filter((entry) => entry.mealId !== id))
      setFlights((current) => current.filter((flight) => flight.mealId !== id))
      notify(`Removed ${meal.name} from the preview`, { undo: () => updateDemo((list) => changeMeals(list, { kind: 'add', meal, after })) })
    },
  }

  // The Receipt design's receipt: the selected day's meals and totals (or the
  // preview's, while one runs).
  const receipt = {
    title: isToday ? "TODAY'S RECEIPT" : `${formatDay(selectedDate, { weekday: 'long' }).toUpperCase()}'S RECEIPT`,
    date: formatDay(selectedDate, { weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '').toUpperCase(),
    totals: figureTotals,
    known,
    planned: selectedKey > todayKey,
    budgetCents: goals.budgetCents,
    dayWord,
    mood: figureMood('main', goals.budgetCents > 0 ? figureTotals.spentCents / goals.budgetCents : 0),
  }

  // With a receipt, beside the tray (the lunchbox's box):
  //   - "+ Add food" starts centred: the button and an empty receipt, centred
  //     on the tray.
  //   - as lines are added it rises a little (at most about 10% of the tray's
  //     height, 48px) to keep the stack centred, then stops; the receipt grows
  //     downward until it reaches the tray's bottom edge.
  //   - the button and receipt never get taller than the tray: the page shows
  //     as many of the latest lines as fit, and the rest are behind "View full
  //     receipt".
  // `receiptFit` = { top: the side column's top margin, fitAll: lines that fit
  // with no "more" line, fitMore: lines that fit beside it }. null on narrow
  // screens (one column), where the receipt keeps its default 3 lines.
  const receiptLook = look === 'receipt' || look === 'lunchbox-receipt'
  const stageRef = useRef(null)
  const sideRef = useRef(null)
  const [receiptFit, setReceiptFit] = useState(null)
  // Each line's height, kept once it has been seen (a long name wraps onto two
  // lines). Counting with the heights of whichever lines show right now would
  // change the count, which changes the lines, and so on without end.
  const lineHeights = useRef({ width: 0, byMeal: new Map() })
  useLayoutEffect(() => {
    const stage = stageRef.current
    const side = sideRef.current
    // Not drawn yet while the session is being checked.
    if (!receiptLook || !stage || !side) return undefined
    const wide = window.matchMedia('(min-width: 901px)')
    const measure = () => {
      const tray = stage.querySelector('.tray')
      if (!wide.matches || !tray) {
        setReceiptFit(null)
        return
      }
      const H = tray.offsetHeight
      // Layout positions (offsetTop), not getBoundingClientRect: the design's
      // entrance animation moves the tray with a transform, which would be
      // measured once and never corrected (the stage doesn't resize).
      const layoutTop = (el) => { let y = 0; for (let n = el; n; n = n.offsetParent) y += n.offsetTop; return y }
      const trayTop = layoutTop(tray) - layoutTop(stage)
      const linesHeight = side.querySelector('.receipt-lines')?.offsetHeight ?? 0
      const base = side.offsetHeight - linesHeight // button, gap and the receipt without its lines
      if (lineHeights.current.width !== side.offsetWidth) lineHeights.current = { width: side.offsetWidth, byMeal: new Map() }
      const { byMeal } = lineHeights.current
      for (const row of side.querySelectorAll('.receipt-paper .receipt-row')) byMeal.set(row.dataset.mealId, row.offsetHeight)
      // How many of the latest lines fit in `space` px (at least one).
      const linesIn = (space) => {
        let count = 0
        for (let i = figureMeals.length - 1; i >= 0; i--) {
          space -= byMeal.get(figureMeals[i].id) ?? 56
          if (space < 0) break
          count++
        }
        return Math.max(1, count)
      }
      const moreHeight = (side.querySelector('.receipt-more')?.offsetHeight || 30) + 6
      const EMPTY = 40 // the "no items yet" line
      const start = Math.max(0, (H - (base + EMPTY)) / 2)
      const lowest = Math.max(0, start - Math.min(48, H * 0.1))
      const room = H - lowest - base // px the lines may take
      const offset = Math.max(lowest, Math.min(start, (H - side.offsetHeight) / 2))
      const next = {
        top: Math.round(trayTop + offset),
        fitAll: linesIn(room),
        fitMore: linesIn(room - moreHeight),
      }
      setReceiptFit((current) =>
        current && current.top === next.top && current.fitAll === next.fitAll && current.fitMore === next.fitMore ? current : next,
      )
    }
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    observer.observe(side)
    return () => observer.disconnect()
  }, [receiptLook, look, signedIn, figureMeals])

  // The side column slides to its new place.
  const sideTop = useRef(null)
  const nextTop = receiptFit?.top ?? null
  useLayoutEffect(() => {
    const before = sideTop.current
    sideTop.current = nextTop
    if (before === null || nextTop === null || before === nextTop) return
    const moving = new DOMMatrix(getComputedStyle(sideRef.current).transform).m42 // still on its way
    play(sideRef.current, [{ transform: `translateY(${before - nextTop + moving}px)` }, { transform: 'none' }], timing('sheet'))
  }, [nextTop])

  // The compact lunchbox's box beside the Add food panel: the panel's top and
  // height, measured from the stage. null on narrow screens (a popup covers it).
  const [compactBox, setCompactBox] = useState(null)
  const adding = modal === 'add'
  // The lunchbox starts opening up again as soon as the panel starts to go.
  const [addLeaving, setAddLeaving] = useState(false)
  const folded = adding && !addLeaving
  useLayoutEffect(() => {
    if (!adding) return undefined
    const measure = () => {
      const frame = addFoodFrame()
      const stage = stageRef.current
      const next = frame && stage ? { top: frame.top - stage.getBoundingClientRect().top, width: compactWidth(stage.parentElement), height: frame.height } : null
      setCompactBox((current) => (current && next && current.top === next.top && current.width === next.width && current.height === next.height ? current : next))
    }
    measure()
    // The same moments Modal measures the panel again, so the two stay level.
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, { passive: true })
    document.addEventListener('transitionend', measure)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure)
      document.removeEventListener('transitionend', measure)
    }
  }, [adding, look])
  const compact = folded ? compactBox : null

  const figureProps = {
    goals,
    totals: figureTotals,
    meals: figureMeals,
    weekSpentCents: weekTotals.spentCents,
    weekTitle: shownWeek.title,
    dayWord,
    incoming,
    impacts,
    loaded: known,
    preview: folded ? addPreview : null,
    onOpenBreakdown: setBreakdown,
  }

  if (session.status === 'signed-out') return <Navigate to="/login" replace />
  if (session.status === 'checking') return <DashboardSkeleton />
  if (session.status === 'unreachable') return <Unreachable message={session.message} onRetry={checkSession} />

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <h1 className="app-title">
            <span className="app-title-long">{formatDay(selectedDate, { weekday: 'long', month: 'short', day: 'numeric' })}</span>
            <span className="app-title-short">{dayLabel}</span>
          </h1>
          <p className="app-subtitle" aria-live="polite">
            {dayLoading ? (
              <span className="shimmer-text">Loading your plan…</span>
            ) : (
              <span className="reveal" key={selectedKey}>
                {known ? leftPhrase(goals, figureTotals, dayWord) : 'This day isn’t loaded, so what’s left isn’t known.'}
              </span>
            )}
          </p>
        </div>
        <ProfileMenu
          name={signedIn ? session.user.name : 'Guest'}
          initials={signedIn ? initialsOf(session.user.name) : 'G'}
          signedIn={signedIn}
          onSignIn={() => navigate('/login')}
          onSettings={() => setModal('settings')}
          onSignOut={signOut}
        />
      </header>

      {devTools && (
        <Suspense>
          <LookSwitch look={look} onLook={chooseLook} demo={Boolean(demoMeals)} onDemo={runDemo} />
        </Suspense>
      )}

      <main className={`app-main is-${look}${folded ? ' is-adding' : ''}`} style={{ '--add-scale': ADD_SCALE }}>
        <div className="look-stage" key={look} ref={stageRef}>
          {look === 'current' && (
            <Suspense>
              <Bubbles {...figureProps} />
            </Suspense>
          )}
          {look === 'tray' && <LunchTray {...figureProps} compact={compact} dayKey={selectedKey} />}
          {(look === 'lunchbox' || look === 'lunchbox-receipt') && <LunchTray {...figureProps} compact={compact} dayKey={selectedKey} variant="lunchbox" />}
          {look === 'receipt' && <LunchTray {...figureProps} compact={compact} dayKey={selectedKey} variant="v3" />}
        </div>

        <section className="app-side" aria-label="Meals" ref={sideRef} style={receiptLook && receiptFit ? { marginTop: receiptFit.top } : undefined}>
          <Button
            onClick={() => {
              setAddLeaving(false)
              setModal('add')
            }}
          >
            + Add food
          </Button>
          <MealList
            receipt={receiptLook ? { ...receipt, fit: receiptFit } : null}
            heading={isToday ? 'Planned for today' : `Planned for ${dayLabel}`}
            dayLabel={dayLabel}
            meals={figureMeals}
            editingId={editingId}
            onEditingIdChange={(id) => {
              setEditGuess(null)
              setEditingId(id)
            }}
            openGuess={editGuess}
            onSaveGuess={saveGuess}
            storage={demoMeals ? 'preview' : storage}
            onRetry={() => queue.retry()}
            unsaved={unsavedMeals}
            loading={dayLoading}
            failed={!known && weekFailed}
            onReload={loadWeek}
            onIncrease={demoList?.onIncrease ?? increaseMeal}
            onDecrease={demoList?.onDecrease ?? decreaseMeal}
            onEditIncrease={demoList?.onEditIncrease ?? queueServing}
            onEditDecrease={demoList?.onEditDecrease ?? unqueueServing}
            onEditClose={flyQueued}
            onRemove={demoList?.onRemove ?? removeMeal}
            highlighted={newMealIds}
          />
        </section>
      </main>

      <WeekStrip
        weekKey={weekStart}
        name={shownWeek}
        rangeLabel={rangeLabel}
        days={days}
        weekBudget={weekBudget}
        onPrevWeek={() => shiftWeek(-1)}
        onNextWeek={() => shiftWeek(1)}
        onDayClick={(day) => setSelectedKey(day.key)}
        today={isToday ? null : selectedKey < todayKey ? 'ahead' : 'behind'}
        onToday={() => setSelectedKey(todayKey)}
        onOpenCalendar={() => setModal('calendar')}
        onOpenBudget={() => setModal('week')}
      />

      <DotFlights flights={flights} goals={goals} kinds={dotKinds} onLand={landDot} />

      {modal === 'add' && (
        <AddFoodModal
          saved={lastSearch}
          onLeave={setLastSearch}
          dayLabel={dayLabel}
          isToday={isToday}
          signedIn={signedIn}
          plannedServings={plannedServings}
          myFoods={myFoods}
          onAdd={addFood}
          onAddCustom={addCustomFood}
          onAddSaved={addSavedFood}
          onForgetFood={forgetFood}
          onDecrease={decreaseFood}
          onRemove={removeFood}
          onPreview={previewFood}
          frame={addFoodFrame}
          onClosing={() => setAddLeaving(true)}
          onClose={closeAddFood}
        />
      )}

      {breakdown && (
        <Breakdown
          kind={breakdown}
          meals={figureMeals}
          goals={goals}
          dayLabel={isToday ? 'Today' : dayLabel}
          onEditMeal={editFromBreakdown}
          onClose={() => setBreakdown(null)}
        />
      )}

      {modal === 'calendar' && (
        <Calendar
          selectedKey={selectedKey}
          todayKey={todayKey}
          goals={goals}
          getDay={calendarDay}
          loadRange={signedIn ? loadLogRange : null}
          onPickDay={(key) => {
            setSelectedKey(key)
            setModal(null)
          }}
          onPickWeek={pickWeek}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'week' && (
        <WeekBreakdown
          name={shownWeek}
          days={week.map((date) => ({ key: toKey(date), date, meals: shown(plan[toKey(date)] ?? EMPTY) }))}
          todayKey={todayKey}
          rangeLabel={rangeLabel}
          dailyCents={goals.budgetCents}
          weeklyCents={weekBudget.budgetCents}
          loading={!weekLoaded && !weekFailed}
          failed={weekFailed}
          onReload={loadWeek}
          onPickDay={(key) => {
            setSelectedKey(key)
            setModal(null)
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'settings' && (
        <SettingsModal
          user={signedIn ? session.user : null}
          goals={goals}
          onSave={saveSettings}
          onSignIn={() => navigate('/login')}
          onClose={() => setModal(null)}
        />
      )}

      <Toasts
        notices={notices}
        onDone={(notice, undone) => {
          setNotices((current) => current.filter((other) => other !== notice))
          if (!undone) notice.onExpire?.()
        }}
      />
    </div>
  )
}

export default Dashboard
