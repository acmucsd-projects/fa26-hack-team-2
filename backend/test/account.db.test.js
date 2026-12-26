// Accounts and the food log over real HTTP, against a real MongoDB, in a
// separate "HT2_DB_test_accounts" database that is wiped before and after.
// (Its own database, so it can run at the same time as menu.db.test.js.)
// Skipped when MONGODB_URI isn't set.
require("dotenv").config({ quiet: true });

const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const app = require("../src/app");
const { connectDB, disconnectDB } = require("../src/config/db");
const { applyValidators } = require("../src/config/validators");
const { importHall } = require("../src/importers/hallImporter");
const Food = require("../src/models/Food");
const FoodLog = require("../src/models/FoodLog");
const Location = require("../src/models/Location");
const MenuItem = require("../src/models/MenuItem");
const User = require("../src/models/User");
const google = require("../src/auth/google");
const { CLIENT_ID, makeGoogleKeys } = require("./helpers/googleToken");

const TEST_DB = "HT2_DB_test_accounts";

const HALL = {
    dining_hall: { id: "log-hall", name: "Log Hall", type: "dining_hall", area: "Test College" },
    stations: [
        {
            id: "log-grill", name: "Grill", hours: null,
            items: [
                { category: "Mains", name: "Cheese Pizza", price_cents: 500, calories: 300, tags: ["dairy"] },
                { category: "Tea & Lemonade", name: "Lemonade", price_cents: 325, calories: null, tags: [] },
            ],
        },
    ],
};

async function wipe(connection) {
    for (const c of await connection.db.collections()) await c.drop();
}

describe("accounts and food log", { skip: !process.env.MONGODB_URI && "MONGODB_URI not set" }, () => {
    let server;
    let base;
    let pizza;
    let lemonade;

    // A tiny client that keeps the session cookie, like a browser would.
    function client() {
        let cookie = "";
        return async function call(method, path, body) {
            const res = await fetch(base + path, {
                method,
                headers: { ...(body !== undefined && { "content-type": "application/json" }), ...(cookie && { cookie }) },
                body: body === undefined ? undefined : JSON.stringify(body),
            });
            for (const header of res.headers.getSetCookie()) {
                const [pair] = header.split(";");
                cookie = pair.endsWith("=") ? "" : pair;
            }
            return { status: res.status, body: await res.json(), setCookie: res.headers.getSetCookie() };
        };
    }

    before(async () => {
        const connection = await connectDB({ dbName: TEST_DB, autoIndex: false });
        assert.equal(connection.name, TEST_DB, "refusing to run against a non-test database");
        await wipe(connection);
        await applyValidators(connection.db);
        await Promise.all([Location, Food, MenuItem, User, FoodLog].map((model) => model.createIndexes()));
        const { locationId } = await importHall(HALL);
        const items = await MenuItem.aggregate([
            { $match: { loc_id: locationId } },
            { $lookup: { from: "Foods", localField: "food_id", foreignField: "_id", as: "food" } },
            { $unwind: "$food" },
        ]);
        pizza = String(items.find((i) => i.food.name === "Cheese Pizza")._id);
        lemonade = String(items.find((i) => i.food.name === "Lemonade")._id);

        server = app.listen(0);
        await new Promise((resolve) => server.once("listening", resolve));
        base = `http://localhost:${server.address().port}`;
    });

    after(async () => {
        await new Promise((resolve) => server.close(resolve));
        if (mongoose.connection.name === TEST_DB) await wipe(mongoose.connection);
        await disconnectDB();
    });

    const phoebe = client();

    test("signed-out requests to /api/me are refused", async () => {
        const { status, body } = await client()("GET", "/api/me");
        assert.equal(status, 401);
        assert.equal(body.error.code, "unauthorized");
    });

    test("registering creates the account with default goals and signs in", async () => {
        const { status, body, setCookie } = await phoebe("POST", "/api/auth/register", { name: "Phoebe", email: "Phoebe@UCSD.edu", password: "longenough" });
        assert.equal(status, 201);
        assert.equal(body.data.email, "phoebe@ucsd.edu");
        assert.deepEqual(body.data.goals.calories, { min: null, max: 2200 });
        assert.deepEqual(body.data.goals.proteinG, { min: 110, max: null });
        assert.equal(body.data.budget.dailyCents, 2000);
        assert.equal("password" in body.data, false);
        assert.match(setCookie[0], /^ht2_session=.+; Max-Age=604800; Path=\/api; Expires=.+; HttpOnly; SameSite=Lax$/);

        const stored = await User.findOne({ "contact.email": "phoebe@ucsd.edu" }).lean();
        assert.match(stored.password, /^scrypt:/);
        assert.equal(stored.version, 1);
        assert.equal(stored.nutrition_goals.calorie.max, 22000); // tenths of a calorie
    });

    test("an email can only be registered once (any capitalization)", async () => {
        const { status, body } = await client()("POST", "/api/auth/register", { name: "Copy", email: "PHOEBE@ucsd.edu", password: "longenough" });
        assert.equal(status, 409);
        assert.equal(body.error.code, "conflict");
    });

    test("signing in checks the password", async () => {
        const wrong = await client()("POST", "/api/auth/login", { email: "phoebe@ucsd.edu", password: "wrong-password" });
        assert.equal(wrong.status, 401);
        const missing = await client()("POST", "/api/auth/login", { email: "nobody@ucsd.edu", password: "longenough" });
        assert.equal(missing.status, 401);
        assert.equal(missing.body.error.message, wrong.body.error.message); // doesn't reveal which accounts exist

        const again = client();
        assert.equal((await again("POST", "/api/auth/login", { email: "phoebe@ucsd.edu", password: "longenough" })).status, 200);
        assert.equal((await again("GET", "/api/me")).body.data.name, "Phoebe");
    });

    test("a tampered cookie is refused", async () => {
        const res = await fetch(`${base}/api/me`, { headers: { cookie: "ht2_session=eyJzdWIiOiJ4In0.forged" } });
        assert.equal(res.status, 401);
    });

    test("profile changes are saved in the schema's units, and null clears a value", async () => {
        const { status, body } = await phoebe("PATCH", "/api/me", {
            name: "Phoebe Y",
            phone: "+1 (858) 555-0123",
            goals: { calories: { min: 1800, max: 2500 }, fatG: { max: 65.5 } },
            budget: { dailyCents: 2500, weeklyCents: 17500 },
            balanceCents: 123456,
        });
        assert.equal(status, 200);
        assert.equal(body.data.name, "Phoebe Y");
        assert.deepEqual(body.data.goals.calories, { min: 1800, max: 2500 });
        assert.equal(body.data.goals.fatG.max, 65.5);
        assert.equal(body.data.balanceCents, 123456);

        const stored = await User.findOne({ "contact.email": "phoebe@ucsd.edu" }).lean();
        assert.equal(stored.nutrition_goals.calorie.min, 18000);
        assert.equal(stored.nutrition_goals.fat.max, 65500); // milligrams

        const cleared = await phoebe("PATCH", "/api/me", { phone: null, goals: { calories: { min: null } } });
        assert.equal(cleared.body.data.phone, null);
        assert.deepEqual(cleared.body.data.goals.calories, { min: null, max: 2500 });

        assert.equal((await phoebe("PATCH", "/api/me", { email: "new@ucsd.edu" })).status, 400);
    });

    test("the dining plan is saved by id, next to the budget", async () => {
        assert.equal((await phoebe("GET", "/api/me")).body.data.diningPlan, null); // accounts from before the field

        const picked = await phoebe("PATCH", "/api/me", { diningPlan: "triton-gold", budget: { dailyCents: 2800, weeklyCents: 19600 } });
        assert.equal(picked.status, 200);
        assert.equal(picked.body.data.diningPlan, "triton-gold");
        assert.equal(picked.body.data.budget.dailyCents, 2800);
        const stored = async () => (await User.findOne({ "contact.email": "phoebe@ucsd.edu" }).lean()).finances;
        assert.equal((await stored()).plan, "triton-gold");

        // Other changes leave it alone; a plan that doesn't exist is refused.
        assert.equal((await phoebe("PATCH", "/api/me", { name: "Phoebe Y" })).body.data.diningPlan, "triton-gold");
        assert.equal((await phoebe("PATCH", "/api/me", { diningPlan: "Triton Gold" })).status, 400);

        const own = await phoebe("PATCH", "/api/me", { diningPlan: null, budget: { dailyCents: 2500, weeklyCents: 17500 } });
        assert.equal(own.body.data.diningPlan, null);
        assert.ok(!("plan" in (await stored()))); // left out, not null

        // MongoDB's own rule refuses an unknown plan too.
        await assert.rejects(User.collection.updateOne({ "contact.email": "phoebe@ucsd.edu" }, { $set: { "finances.plan": "gold" } }), { code: 121 });
    });

    test("an empty range comes back as empty days", async () => {
        const { body } = await phoebe("GET", "/api/me/log?from=2026-11-15&to=2026-11-16");
        assert.deepEqual(body.data.map((d) => [d.date, d.meals.length, d.totals.calories]), [["2026-11-15", 0, 0], ["2026-11-16", 0, 0]]);
    });

    let pizzaMeal;
    let lemonadeMeal;

    test("logging meals updates the day's totals and counts unknowns", async () => {
        const first = await phoebe("POST", "/api/me/log/2026-11-17/meals", { menuItemId: pizza });
        assert.equal(first.status, 201);
        pizzaMeal = first.body.data.mealId;

        const second = await phoebe("POST", "/api/me/log/2026-11-17/meals", { menuItemId: lemonade, servings: 2 });
        lemonadeMeal = second.body.data.mealId;
        const day = second.body.data.day;
        assert.equal(day.meals.length, 2);
        assert.deepEqual(day.totals, { calories: 300, proteinG: 0, carbsG: 0, fatG: 0, spentCents: 500 + 650 });
        assert.deepEqual(day.unknown, { calories: 1, macros: 2, price: 0 });
        assert.deepEqual(
            day.meals.map((m) => [m.name, m.locationName, m.stationName, m.servings, m.priceCents, m.calories]),
            [["Cheese Pizza", "Log Hall", "Grill", 1, 500, 300], ["Lemonade", "Log Hall", "Grill", 2, 650, null]],
        );

        const stored = (await FoodLog.findOne({}).lean()).days["2026-11-17"];
        assert.deepEqual(stored.totals, { calorie: 3000, protein: 0, carb: 0, fat: 0 }); // tenths, milligrams
        assert.equal(stored.meals[0].snapshot.price, 500);
    });

    test("changing servings recomputes the totals", async () => {
        const { status, body } = await phoebe("PATCH", `/api/me/log/2026-11-17/meals/${pizzaMeal}`, { servings: 1.5 });
        assert.equal(status, 200);
        assert.equal(body.data.totals.calories, 450);
        assert.equal(body.data.totals.spentCents, 750 + 650);
    });

    test("the week summary shows progress toward the goals", async () => {
        const { body } = await phoebe("GET", "/api/me/week?start=2026-11-15");
        assert.equal(body.data.days.length, 7);
        const tuesday = body.data.days.find((d) => d.date === "2026-11-17");
        assert.deepEqual(tuesday, { date: "2026-11-17", mealCount: 2, calories: 450, spentCents: 1400, caloriesPercent: 18, budgetPercent: 56 });
        assert.deepEqual(body.data.goals, { calories: 2500, dailyBudgetCents: 2500, weeklyBudgetCents: 17500 });
        assert.equal(body.data.totals.spentCents, 1400);
    });

    test("removing meals updates totals, and an emptied day disappears", async () => {
        const one = await phoebe("DELETE", `/api/me/log/2026-11-17/meals/${lemonadeMeal}`);
        assert.equal(one.body.data.meals.length, 1);
        assert.equal(one.body.data.totals.spentCents, 750);

        await phoebe("DELETE", `/api/me/log/2026-11-17/meals/${pizzaMeal}`);
        const stored = await FoodLog.findOne({}).lean();
        assert.equal("2026-11-17" in stored.days, false);
        assert.equal((await phoebe("DELETE", `/api/me/log/2026-11-17/meals/${pizzaMeal}`)).status, 404);
    });

    test("meals logged at the same moment all count", async () => {
        const results = await Promise.all(Array.from({ length: 10 }, () => phoebe("POST", "/api/me/log/2026-11-18/meals", { menuItemId: pizza })));
        assert.ok(results.every((r) => r.status === 201));
        const [day] = (await phoebe("GET", "/api/me/log?from=2026-11-18")).body.data;
        assert.equal(day.meals.length, 10);
        assert.equal(day.totals.calories, 3000);
        assert.equal(day.totals.spentCents, 5000);
    });

    test("each person only sees their own log", async () => {
        const other = client();
        await other("POST", "/api/auth/register", { name: "Other", email: "other@ucsd.edu", password: "longenough" });
        const [day] = (await other("GET", "/api/me/log?from=2026-11-18")).body.data;
        assert.equal(day.meals.length, 0);
        assert.equal((await other("DELETE", `/api/me/log/2026-11-18/meals/${pizzaMeal}`)).status, 404);
    });

    test("bad log requests get clear errors", async () => {
        assert.equal((await phoebe("POST", "/api/me/log/2026-02-30/meals", { menuItemId: pizza })).status, 400);
        assert.equal((await phoebe("POST", "/api/me/log/2026-11-18/meals", { menuItemId: "000000000000000000000000" })).status, 404);
        assert.equal((await phoebe("POST", "/api/me/log/2026-11-18/meals", { menuItemId: pizza, servings: -1 })).status, 400);
        assert.equal((await phoebe("PATCH", "/api/me/log/2026-11-18/meals/nope", { servings: 1 })).status, 404);
    });

    // ---- personal foods (Foods.owner_id, optional menu_item_id) ----

    let barFood;
    let barMeal;

    test("a custom item is saved as a personal food and logged in one request", async () => {
        const { status, body } = await phoebe("POST", "/api/me/log/2026-11-19/meals", {
            custom: { name: "  Protein bar ", calories: 210, proteinG: 20, carbsG: 22 },
            priceCents: 250,
            servings: 2,
        });
        assert.equal(status, 201);
        barFood = body.data.foodId;
        barMeal = body.data.mealId;
        const [meal] = body.data.day.meals;
        assert.equal(meal.name, "Protein bar");
        assert.equal(meal.custom, true);
        assert.equal(meal.menuItemId, null);
        assert.equal(meal.locationName, null);
        assert.deepEqual([meal.priceCents, meal.calories, meal.proteinG, meal.fatG], [500, 420, 40, null]);
        assert.deepEqual(meal.perServing, { priceCents: 250, calories: 210, proteinG: 20, carbsG: 22, fatG: null });
        assert.deepEqual(body.data.day.unknown, { calories: 0, macros: 1, price: 0 });

        const food = await Food.findById(barFood).lean();
        assert.equal(food.personal, true);
        assert.equal(String(food.owner_id), String((await User.findOne({ "contact.email": "phoebe@ucsd.edu" }))._id));
        assert.deepEqual(food.nutrition, { calorie: 2100, macros: { protein: 20000, carb: 22000 } }); // fat unknown: left out
        assert.deepEqual(food.allergens, {});
        const stored = (await FoodLog.findOne({ "days.2026-11-19": { $exists: true } }).lean()).days["2026-11-19"];
        assert.equal("menu_item_id" in stored.meals[0], false);
        assert.equal(stored.totals.calorie, 4200);
    });

    test("a saved personal food can be logged again by foodId, and is listed with its last price", async () => {
        const again = await phoebe("POST", "/api/me/log/2026-11-20/meals", { foodId: barFood, priceCents: 275 });
        assert.equal(again.status, 201);
        assert.equal(again.body.data.foodId, null); // nothing new was created
        assert.equal(again.body.data.day.meals[0].priceCents, 275);

        const { body } = await phoebe("GET", "/api/me/foods");
        assert.equal(body.data.length, 1);
        assert.deepEqual(
            [body.data[0].name, body.data[0].calories, body.data[0].lastPriceCents, body.data[0].timesLogged],
            ["Protein bar", 210, 275, 2],
        );
    });

    test("personal foods are private and never appear in menu search", async () => {
        const other = client();
        await other("POST", "/api/auth/login", { email: "other@ucsd.edu", password: "longenough" });
        assert.deepEqual((await other("GET", "/api/me/foods")).body.data, []);
        assert.equal((await other("POST", "/api/me/log/2026-11-19/meals", { foodId: barFood })).status, 404);
        assert.equal((await other("DELETE", `/api/me/foods/${barFood}`)).status, 404);

        const search = await client()("GET", "/api/menus/search?q=protein");
        assert.equal(search.status, 200);
        assert.equal(search.body.data.items.some((item) => item.name === "Protein bar"), false);
    });

    test("a repeated mealId logs the meal only once", async () => {
        const mealId = "65a1b2c3d4e5f60718293a4b";
        const body = { custom: { name: "Coffee" }, priceCents: 300, mealId };
        const results = await Promise.all([1, 2, 3].map(() => phoebe("POST", "/api/me/log/2026-11-21/meals", body)));
        assert.ok(results.every((r) => r.status === 201 && r.body.data.mealId === mealId));
        const [day] = (await phoebe("GET", "/api/me/log?from=2026-11-21")).body.data;
        assert.equal(day.meals.length, 1);
        assert.equal(day.meals[0].calories, null);
    });

    test("deleting a personal food keeps the meals already logged", async () => {
        assert.equal((await phoebe("DELETE", `/api/me/foods/${barFood}`)).status, 200);
        assert.equal(await Food.exists({ _id: barFood }), null);
        const [day] = (await phoebe("GET", "/api/me/log?from=2026-11-19")).body.data;
        assert.equal(day.meals[0].name, "Protein bar"); // from the meal's snapshot
        assert.equal(day.totals.calories, 420);
        assert.equal((await phoebe("POST", "/api/me/log/2026-11-19/meals", { foodId: barFood })).status, 404);
        assert.equal((await phoebe("DELETE", `/api/me/foods/${barMeal}`)).status, 404);
    });

    test("POST /api/me/foods saves a food without logging it", async () => {
        const { status, body } = await phoebe("POST", "/api/me/foods", { name: "Banana", calories: 105, beverage: false });
        assert.equal(status, 201);
        assert.deepEqual([body.data.name, body.data.calories, body.data.proteinG, body.data.timesLogged], ["Banana", 105, null, 0]);
    });

    test("bad custom items get clear errors", async () => {
        const post = (body) => phoebe("POST", "/api/me/log/2026-11-19/meals", body);
        assert.equal((await post({ custom: { name: "" } })).status, 400);
        assert.equal((await post({ custom: { name: "Bar", calories: -5 } })).status, 400);
        assert.equal((await post({ custom: { name: "Bar", sugar: 3 } })).status, 400);
        assert.equal((await post({ custom: { name: "Bar" }, priceCents: 2.5 })).status, 400);
        assert.equal((await post({ custom: { name: "Bar" }, menuItemId: pizza })).status, 400);
        assert.equal((await post({ menuItemId: pizza, priceCents: 100 })).status, 400);
        assert.equal((await post({ menuItemId: pizza, mealId: "nope" })).status, 400);
    });

    describe("Sign in with Google", () => {
        const { keys, sign } = makeGoogleKeys();
        const savedClientId = process.env.GOOGLE_CLIENT_ID;
        before(() => {
            process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
            google.useKeySource(async () => keys);
        });
        after(() => {
            google.useKeySource(null);
            if (savedClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
            else process.env.GOOGLE_CLIENT_ID = savedClientId;
        });

        test("the sign-in page can ask whether Google sign-in is on", async () => {
            const { body } = await client()("GET", "/api/auth/config");
            assert.equal(body.data.googleClientId, CLIENT_ID);
        });

        test("a new Google account gets an account with no password and the default goals", async () => {
            const gina = client();
            const { status, body } = await gina("POST", "/api/auth/google", { credential: sign({ sub: "g-gina", email: "gina@ucsd.edu", name: "Gina" }) });
            assert.equal(status, 201);
            assert.equal(body.data.name, "Gina");
            assert.deepEqual(body.data.signIn, { password: false, google: true });
            assert.equal(body.data.budget.dailyCents, 2000);
            assert.equal((await gina("GET", "/api/me")).body.data.email, "gina@ucsd.edu");

            const stored = await User.findOne({ "contact.email": "gina@ucsd.edu" }).lean();
            assert.equal(stored.google_id, "g-gina");
            assert.equal("password" in stored, false);

            // Signing in again finds the same account (200, not a second one).
            const again = await client()("POST", "/api/auth/google", { credential: sign({ sub: "g-gina", email: "gina@ucsd.edu" }) });
            assert.equal(again.status, 200);
            assert.equal(again.body.data.id, body.data.id);
            assert.equal(await User.countDocuments({ "contact.email": "gina@ucsd.edu" }), 1);
        });

        test("a password sign-in on a Google-only account gets the usual wrong-password answer", async () => {
            const { status, body } = await client()("POST", "/api/auth/login", { email: "gina@ucsd.edu", password: "longenough" });
            assert.equal(status, 401);
            assert.equal(body.error.message, "Email or password is incorrect");
        });

        test("a verified Google email links to the existing account, and its password still works", async () => {
            const { status, body } = await client()("POST", "/api/auth/google", { credential: sign({ sub: "g-phoebe", email: "phoebe@ucsd.edu" }) });
            assert.equal(status, 200);
            assert.equal(body.data.name, "Phoebe Y"); // the existing account, not a new one
            assert.deepEqual(body.data.signIn, { password: true, google: true });
            assert.equal((await client()("POST", "/api/auth/login", { email: "phoebe@ucsd.edu", password: "longenough" })).status, 200);
        });

        test("an unverified Google email is refused and links nothing", async () => {
            const { status } = await client()("POST", "/api/auth/google", { credential: sign({ sub: "g-other", email: "gina@ucsd.edu", email_verified: false }) });
            assert.equal(status, 401);
            assert.equal((await User.findOne({ "contact.email": "gina@ucsd.edu" }).lean()).google_id, "g-gina");
        });

        test("an account already linked to one Google account can't be taken by another", async () => {
            const { status, body } = await client()("POST", "/api/auth/google", { credential: sign({ sub: "g-imposter", email: "phoebe@ucsd.edu" }) });
            assert.equal(status, 409);
            assert.equal(body.error.code, "conflict");
        });

        test("bad tokens and bodies are refused", async () => {
            assert.equal((await client()("POST", "/api/auth/google", { credential: "nope" })).status, 401);
            assert.equal((await client()("POST", "/api/auth/google", { credential: sign({ aud: "other-app" }) })).status, 401);
            assert.equal((await client()("POST", "/api/auth/google", {})).status, 400);
            assert.equal((await client()("POST", "/api/auth/google", { credential: sign(), extra: 1 })).status, 400);
        });

        test("the database refuses an account with neither a password nor a Google id", async () => {
            await assert.rejects(
                User.collection.insertOne({ version: 1, name: "Nobody", contact: { email: "nobody2@ucsd.edu" }, nutrition_goals: { calorie: {}, protein: {}, carb: {}, fat: {} }, finances: { goals: {} } }),
                (error) => error.code === 121,
            );
        });
    });

    test("signing out clears the cookie", async () => {
        const { status, setCookie } = await phoebe("POST", "/api/auth/logout");
        assert.equal(status, 200);
        assert.match(setCookie[0], /^ht2_session=;.*Expires=Thu, 01 Jan 1970/);
        assert.equal((await phoebe("GET", "/api/me")).status, 401);
    });
});
