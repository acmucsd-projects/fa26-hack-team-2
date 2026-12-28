// Keeping the macro goals (protein, carbs, fat) adding up to the calorie goal.
//
// Changing one macro moves the others so the total stays at the calories:
//   - the macros not set yet (in this visit to Settings) share what's left, in
//     the proportions they had;
//   - ones already set stay put, for as long as the rest can make room. Once
//     both others have been set, the one set longest ago gives way.
// A macro can't go past the whole calorie goal. Changing the calories scales
// all three. Amounts are whole grams, so the total can be a few calories off.

const CAL_PER_G = { proteinG: 4, carbsG: 4, fatG: 9 }
const MACROS = Object.keys(CAL_PER_G)

export const macroCalories = (goals) => MACROS.reduce((sum, key) => sum + goals[key] * CAL_PER_G[key], 0)

// The most grams of `key` that fit in the calorie goal.
export const macroLimit = (key, calories) => Math.floor(calories / CAL_PER_G[key])

// Shares `calories` between `keys` in the proportions of `mix` (calories each),
// evenly if they're all 0. Carbs or protein, with the smaller steps, go last
// and take the rounding.
function share(keys, calories, mix) {
  const order = [...keys].sort((a, b) => CAL_PER_G[b] - CAL_PER_G[a])
  const total = order.reduce((sum, key) => sum + mix[key], 0)
  const grams = {}
  let left = calories
  order.forEach((key, i) => {
    const part = i === order.length - 1 ? left : Math.min(left, total > 0 ? (calories * mix[key]) / total : calories / order.length)
    grams[key] = Math.max(0, Math.round(part / CAL_PER_G[key]))
    left = Math.max(0, left - grams[key] * CAL_PER_G[key])
  })
  return grams
}

// memory: { key, mix, set }: the goal being changed, the macros' calories when
// that began (so dragging a slider to its end and back restores the others),
// and the macros set so far, latest last. Start with null; pass back what's returned.
export function changeGoal(goals, key, value, memory = null) {
  const began = memory?.key === key ? memory : {
    key,
    mix: Object.fromEntries(MACROS.map((macro) => [macro, goals[macro] * CAL_PER_G[macro]])),
    set: memory?.set ?? [],
  }

  if (key === 'calories') {
    return { goals: { ...goals, calories: value, ...share(MACROS, value, began.mix) }, memory: began }
  }

  const grams = Math.min(value, macroLimit(key, goals.calories))
  const left = Math.max(0, goals.calories - grams * CAL_PER_G[key])
  const others = MACROS.filter((macro) => macro !== key)
  const set = began.set.filter((macro) => macro !== key)
  const free = others.filter((macro) => !set.includes(macro))
  const giving = free.length ? free : [set[0]] // set[0]: the one set longest ago
  const keeping = others.filter((macro) => !giving.includes(macro))
  const kept = {}
  let rest = left
  for (const macro of keeping) {
    kept[macro] = Math.min(Math.round(began.mix[macro] / CAL_PER_G[macro]), Math.floor(rest / CAL_PER_G[macro]))
    rest -= kept[macro] * CAL_PER_G[macro]
  }
  return {
    goals: { ...goals, [key]: grams, ...kept, ...share(giving, rest, began.mix) },
    memory: { ...began, set: [...set, key] },
  }
}
