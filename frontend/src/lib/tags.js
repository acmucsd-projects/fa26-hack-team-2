// The allergens the backend knows (backend/src/constants/tags.js), with labels.
export const ALLERGENS = [
  ['dairy', 'Dairy'],
  ['eggs', 'Eggs'],
  ['fish', 'Fish'],
  ['shellfish', 'Shellfish'],
  ['tree_nuts', 'Tree nuts'],
  ['peanuts', 'Peanuts'],
  ['soy', 'Soy'],
  ['wheat', 'Wheat'],
  ['sesame', 'Sesame'],
  ['gluten', 'Gluten'],
]

export const ALLERGEN_LABELS = Object.fromEntries(ALLERGENS)

export const DIET_LABELS = { vegetarian: 'Vegetarian', vegan: 'Vegan' }
