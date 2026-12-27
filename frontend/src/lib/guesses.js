// a student's own guess for a planned meal's unknown price, calories or
// macros (one serving), kept in this browser, per meal. A guess only fills a
// value the menu data doesn't have, and is always shown as a guess (~).
//
// Stored as { [mealId]: { priceCents?, calories?, proteinG?, carbsG?, fatG? } } under
// ht2-guesses. Signed in or not, it stays in this browser: the account's
// food log keeps the menu's values.

const KEY = 'ht2-guesses'

export const GUESS_FIELDS = ['priceCents', 'calories', 'proteinG', 'carbsG', 'fatG']

export function loadGuesses() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY))
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

export function saveGuesses(guesses) {
  try {
    localStorage.setItem(KEY, JSON.stringify(guesses))
  } catch {
    // Storage blocked: the guesses last for this visit.
  }
}

// The meal with its guesses filling unknown values, and `guessed` naming them.
// The stored plan never gets these values, so nothing guessed is saved as real.
export function withGuesses(meal, guesses) {
  const guess = guesses[meal.id]
  if (!guess) return meal
  const guessed = {}
  const out = { ...meal }
  for (const field of GUESS_FIELDS) {
    if (out[field] == null && guess[field] != null) {
      out[field] = guess[field]
      guessed[field] = true
    }
  }
  return Object.keys(guessed).length ? { ...out, guessed } : meal
}
