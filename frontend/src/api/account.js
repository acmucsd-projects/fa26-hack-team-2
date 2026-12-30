import { get, request } from './client'

// Accounts, the food log and personal foods (backend/src/routes/auth.js and
// me.js). The session is an httpOnly cookie the browser keeps for us.

// ---- sign in ----
export const register = (fields) => request('POST', '/api/auth/register', { body: fields })
export const login = (fields) => request('POST', '/api/auth/login', { body: fields })
export const logout = () => request('POST', '/api/auth/logout')
// { googleClientId, googleAllowedDomain }: googleClientId is null when the
// backend has no GOOGLE_CLIENT_ID, and the Google button is hidden.
export const getAuthConfig = () => get('/api/auth/config')
// credential: the ID token Google's button gives us (components/GoogleButton).
// Answers { user, created }: created is true when this made a new account (201).
export const googleSignIn = async (credential) => {
  const { data, status } = await request('POST', '/api/auth/google', { body: { credential }, withStatus: true })
  return { user: data, created: status === 201 }
}

// ---- profile: { id, name, email, phone, goals, budget, balanceCents,
//      diningPlan (an id in lib/dining.js, or null), signIn: { password, google } } ----
export const getMe = () => get('/api/me')
export const updateMe = (changes) => request('PATCH', '/api/me', { body: changes })

// ---- food log ----
// [{ date, totals, unknown, meals: [{ id, menuItemId, foodId, custom, name, servings, perServing, ... }] }]
export const getLog = (from, to) => get('/api/me/log', { from, to })
// body: { menuItemId | foodId | custom, priceCents?, servings?, mealId? }
export const addLogMeal = (date, body) => request('POST', `/api/me/log/${date}/meals`, { body })
export const changeLogMeal = (date, mealId, servings) =>
  request('PATCH', `/api/me/log/${date}/meals/${mealId}`, { body: { servings } })
export const removeLogMeal = (date, mealId) => request('DELETE', `/api/me/log/${date}/meals/${mealId}`)

// ---- personal foods ("My foods") ----
export const getMyFoods = () => get('/api/me/foods')
export const deleteMyFood = (foodId) => request('DELETE', `/api/me/foods/${foodId}`)
