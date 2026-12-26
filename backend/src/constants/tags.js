// Tags follow the official HDH icon legend (data/tag-legend.json).
// Allergen filters exclude items; diet filters keep only matching items.
const ALLERGENS = ["dairy", "eggs", "fish", "shellfish", "tree_nuts", "peanuts", "soy", "wheat", "sesame", "gluten"];
const DIETS = ["vegan", "vegetarian"];
const PROGRAMS = ["wellness", "sustainability"];
const TAGS = [...ALLERGENS, ...DIETS, ...PROGRAMS];

// API allergen name -> field name in Foods.allergens (HT2_DB spells it "shell_fish").
const DB_ALLERGEN = Object.fromEntries(ALLERGENS.map((a) => [a, a === "shellfish" ? "shell_fish" : a]));

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

// HT2_DB enums
const LOCATION_TYPES = ["dining hall", "cafe", "market", "other"];
const MEAL_PERIODS = ["breakfast", "lunch", "dinner", "lunch/dinner", "late-night", "all", "unknown"];

// UCSD dining plans, by id (their names and amounts are in the frontend's
// lib/dining.js). "custom" = the student enters the money they have left.
const DINING_PLANS = ["triton-gold", "triton-blue", "triton", "sun-god-gold", "sun-god-blue", "triton-community", "custom"];

// Value of the required `version` field on documents this code writes.
// Bump it when a collection's document structure changes.
const SCHEMA_VERSION = 1;

module.exports = { ALLERGENS, DIETS, PROGRAMS, TAGS, DB_ALLERGEN, DAYS, LOCATION_TYPES, MEAL_PERIODS, DINING_PLANS, SCHEMA_VERSION };
