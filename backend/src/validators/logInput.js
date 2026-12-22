const { isObjectIdOrHexString } = require("mongoose");
const { badRequest, notFound } = require("../utils/httpError");

// Inputs for /api/me/log and /api/me/week.

const MAX_RANGE_DAYS = 62;
const MAX_SERVINGS = 20;

// "YYYY-MM-DD" that is a real calendar date.
function parseDate(value, name = "date") {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw badRequest(`${name} must be a date like 2026-11-17`);
    }
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        throw badRequest(`${name} ${value} isn't a real date`);
    }
    return value;
}

// Dates are compared and stepped through as UTC midnights.
const toTime = (date) => Date.parse(`${date}T00:00:00Z`);
const fromTime = (time) => new Date(time).toISOString().slice(0, 10);
const addDays = (date, days) => fromTime(toTime(date) + days * 86400000);

// Every date from `from` to `to`, inclusive.
function datesBetween(from, to) {
    const dates = [];
    for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date);
    return dates;
}

// GET /api/me/log?from=2026-11-15&to=2026-11-21 (both default to `today`).
function parseRange(query, today) {
    const from = query.from === undefined ? (query.to === undefined ? today : parseDate(query.to, "to")) : parseDate(query.from, "from");
    const to = query.to === undefined ? from : parseDate(query.to, "to");
    if (to < from) throw badRequest("to can't be before from");
    if ((toTime(to) - toTime(from)) / 86400000 + 1 > MAX_RANGE_DAYS) throw badRequest(`Ask for at most ${MAX_RANGE_DAYS} days at a time`);
    return { from, to };
}

// GET /api/me/week?start=2026-11-15 (defaults to the Sunday of this week).
function parseWeekStart(query, today) {
    if (query.start !== undefined) return parseDate(query.start, "start");
    const weekday = new Date(toTime(today)).getUTCDay(); // 0 = Sunday
    return addDays(today, -weekday);
}

function servings(value) {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > MAX_SERVINGS) {
        throw badRequest(`servings must be a number above 0 and at most ${MAX_SERVINGS}`);
    }
    return Math.round(value * 100) / 100;
}

function onlyKeys(body, allowed, where) {
    const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
    if (unknown.length) throw badRequest(`Unknown field(s) in ${where}: ${unknown.join(", ")}. Allowed: ${allowed.join(", ")}`);
}

const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

// A number from 0 to `max`, or null / left out for "unknown".
function optionalNumber(value, name, max) {
    if (value === undefined || value === null) return null;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > max) {
        throw badRequest(`${name} must be a number from 0 to ${max}, or null if unknown`);
    }
    return value;
}

function priceCents(value) {
    const cents = optionalNumber(value, "priceCents", 100000);
    if (cents !== null && !Number.isInteger(cents)) throw badRequest("priceCents must be whole cents");
    return cents;
}

const FOOD_KEYS = ["name", "calories", "proteinG", "carbsG", "fatG", "beverage"];

// A personal food a student enters: { name, calories?, proteinG?, carbsG?, fatG?, beverage? }
// (API units: calories and grams). Unknown values are null.
function parseCustomFood(body, where = "the food") {
    if (!isObject(body)) throw badRequest(`Send ${where} as { name, calories, proteinG, carbsG, fatG }`);
    onlyKeys(body, FOOD_KEYS, where);
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 80) {
        throw badRequest("name is required and must be 1–80 characters");
    }
    if (body.beverage !== undefined && typeof body.beverage !== "boolean") throw badRequest("beverage must be true or false");
    return {
        name: body.name.trim(),
        calories: optionalNumber(body.calories, "calories", 10000),
        proteinG: optionalNumber(body.proteinG, "proteinG", 1000),
        carbsG: optionalNumber(body.carbsG, "carbsG", 1000),
        fatG: optionalNumber(body.fatG, "fatG", 1000),
        beverage: body.beverage ?? false,
    };
}

// POST /api/me/log/:date/meals — exactly one of:
//   { menuItemId }                     a dining hall menu item
//   { foodId, priceCents? }            one of your personal foods (GET /api/me/foods)
//   { custom: {...}, priceCents? }     a new personal food, saved and logged at once
// plus { servings?, mealId? }. mealId is optional: a new id (24 hex characters)
// chosen by the client, so a retried request doesn't log the meal twice.
const MEAL_KEYS = ["menuItemId", "foodId", "custom", "priceCents", "servings", "mealId"];

function parseNewMeal(body) {
    if (!isObject(body)) throw badRequest("Send { menuItemId, servings } as JSON");
    onlyKeys(body, MEAL_KEYS, "the meal");
    const sources = ["menuItemId", "foodId", "custom"].filter((key) => body[key] !== undefined);
    if (sources.length !== 1) throw badRequest("Send exactly one of menuItemId, foodId or custom");
    if (body.mealId !== undefined && !isObjectIdOrHexString(body.mealId)) throw badRequest("mealId must be 24 hex characters");

    const meal = {
        servings: body.servings === undefined ? 1 : servings(body.servings),
        ...(body.mealId !== undefined && { mealId: String(body.mealId) }),
    };
    if (body.menuItemId !== undefined) {
        if (body.priceCents !== undefined) throw badRequest("priceCents comes from the menu for a menuItemId");
        if (!isObjectIdOrHexString(body.menuItemId)) throw badRequest("menuItemId must be an id from /api/menus or /api/menus/search");
        return { ...meal, menuItemId: String(body.menuItemId) };
    }
    const price = priceCents(body.priceCents);
    if (body.foodId !== undefined) {
        if (!isObjectIdOrHexString(body.foodId)) throw badRequest("foodId must be an id from /api/me/foods");
        return { ...meal, foodId: String(body.foodId), priceCents: price };
    }
    return { ...meal, custom: parseCustomFood(body.custom, "custom"), priceCents: price };
}

function parseFoodId(value) {
    if (!isObjectIdOrHexString(value)) throw notFound(`Food "${value}" not found`);
    return String(value);
}

// PATCH /api/me/log/:date/meals/:mealId { servings }
function parseServingsChange(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) throw badRequest("Send { servings } as JSON");
    const unknown = Object.keys(body).filter((key) => key !== "servings");
    if (unknown.length) throw badRequest(`Unknown field(s): ${unknown.join(", ")}. Allowed: servings`);
    return servings(body.servings);
}

function parseMealId(value) {
    if (!isObjectIdOrHexString(value)) throw notFound(`Meal "${value}" not found`);
    return String(value);
}

module.exports = {
    parseDate,
    parseRange,
    parseWeekStart,
    parseNewMeal,
    parseCustomFood,
    parseFoodId,
    parseServingsChange,
    parseMealId,
    datesBetween,
    addDays,
};
