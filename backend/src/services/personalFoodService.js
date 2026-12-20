// Personal foods: food a student enters themself (a protein bar, a coffee from
// off campus). Each is a Foods document with personal: true and owner_id set
// to the student (see models/Food.js). They have no Menu_Items, so they never
// show up in menu search, and only their owner can see, log or delete them.
//
// Foods has no price field, so a personal food's price is kept on each logged
// meal (its snapshot), and listFoods reports the price from the last time it
// was logged.
const mongoose = require("mongoose");
const Food = require("../models/Food");
const FoodLog = require("../models/FoodLog");
const { SCHEMA_VERSION } = require("../constants/tags");
const { notFound } = require("../utils/httpError");

const { ObjectId } = mongoose.Types;

// API units (calories, grams) -> stored units (tenths of a calorie, milligrams).
// Unknown values are left out, as in every other Foods document.
const MACROS = [
    ["proteinG", "protein"],
    ["carbsG", "carb"],
    ["fatG", "fat"],
];

// A validated, NOT yet saved Food for `food` from validators/logInput.parseCustomFood.
async function prepareFood(userId, food) {
    const nutrition = { macros: {} };
    if (food.calories !== null) nutrition.calorie = Math.round(food.calories * 10);
    for (const [key, field] of MACROS) {
        if (food[key] !== null) nutrition.macros[field] = Math.round(food[key] * 1000);
    }
    const doc = new Food({
        version: SCHEMA_VERSION,
        name: food.name,
        personal: true,
        owner_id: new ObjectId(userId),
        beverage: food.beverage,
        wellness: null,
        vegetarian: null,
        vegan: null,
        sustainability: null,
        ingredients: [],
        allergens: {},
        nutrition,
    });
    await doc.validate();
    return doc;
}

// The stored food, if it's this user's personal food. 404 otherwise, so other
// students' foods look the same as foods that don't exist.
async function ownedFood(userId, foodId) {
    const food = await Food.findOne({ _id: foodId, personal: true, owner_id: userId }).lean();
    if (!food) throw notFound(`Food "${foodId}" not found`);
    return food;
}

const scaled = (value, per) => (typeof value === "number" ? value / per : null);

function toFoodDto(food, usage = {}) {
    const nutrition = food.nutrition ?? {};
    const macros = nutrition.macros ?? {};
    return {
        id: food._id,
        name: food.name,
        beverage: food.beverage,
        calories: scaled(nutrition.calorie, 10),
        proteinG: scaled(macros.protein, 1000),
        carbsG: scaled(macros.carb, 1000),
        fatG: scaled(macros.fat, 1000),
        lastPriceCents: usage.lastPriceCents ?? null,
        lastLoggedAt: usage.lastLoggedAt ?? null,
        timesLogged: usage.timesLogged ?? 0,
    };
}

// POST /api/me/foods: saves a personal food without logging it.
async function createFood(userId, food) {
    const doc = await prepareFood(userId, food);
    await doc.save();
    return toFoodDto(doc.toObject());
}

// GET /api/me/foods: this user's personal foods, most recently logged first.
async function listFoods(userId) {
    const [foods, log] = await Promise.all([
        Food.find({ personal: true, owner_id: userId }).lean(),
        FoodLog.findOne({ user_id: userId }, { days: 1 }).lean(),
    ]);
    const usage = new Map(foods.map((food) => [String(food._id), { timesLogged: 0 }]));
    for (const day of Object.values(log?.days ?? {})) {
        for (const meal of day.meals ?? []) {
            const entry = usage.get(String(meal.food_id));
            if (!entry) continue;
            entry.timesLogged++;
            if (!entry.lastLoggedAt || meal.log_ts > entry.lastLoggedAt) {
                entry.lastLoggedAt = meal.log_ts;
                entry.lastPriceCents = meal.snapshot?.price ?? null;
            }
        }
    }
    const dtos = foods.map((food) => toFoodDto(food, usage.get(String(food._id))));
    // Most recently logged first; never-logged foods last, by name.
    return dtos.sort(
        (a, b) => (b.lastLoggedAt ?? 0) - (a.lastLoggedAt ?? 0) || a.name.localeCompare(b.name),
    );
}

// DELETE /api/me/foods/:foodId. Meals already logged keep their name and
// numbers (they're in each meal's snapshot).
async function deleteFood(userId, foodId) {
    const result = await Food.deleteOne({ _id: foodId, personal: true, owner_id: userId });
    if (!result.deletedCount) throw notFound(`Food "${foodId}" not found`);
}

module.exports = { prepareFood, ownedFood, createFood, listFoods, deleteFood, toFoodDto };
