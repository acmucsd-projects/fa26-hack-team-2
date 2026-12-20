// Combining the mobile and web menu data (src/merge/mergeData.js). No database.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { combineTags, looseKey, wordsKey, toMealPeriod, dedupeWebItems, mergeStation, mergeAll } = require("../src/merge/mergeData");
const { toFood, toLocationType } = require("../src/importers/hallImporter");
const Food = require("../src/models/Food");
const MenuItem = require("../src/models/MenuItem");

// A web item as the scraper writes it, with usable nutrition.
function webItem(name, extra = {}) {
    const q = (value, unit) => ({ value, unit, original_unit: unit, qualifier: null, raw: `${value} ${unit}` });
    return {
        category: "Bowls",
        name,
        description: null,
        price_cents: 900,
        calories: 650,
        tags: ["soy"],
        meal_periods: ["lunch", "dinner"],
        prices_by_meal_period: { lunch: 900, dinner: 900 },
        nutrition_url: `https://example.test/${encodeURIComponent(name)}`,
        nutrition: {
            collection_status: "cached",
            verification_status: "no_known_calorie_conflict_date_unverified",
            data: {
                nutrients: { calorie: q(650, "kcal"), protein: q(18.2, "g"), carb: q(74.2, "g"), fat: q(25.2, "g"), sodium: q(961.6, "mg") },
                ingredients: ["Rice", "Salmon"],
                tags: ["fish"],
                flags: {}
            }
        },
        ...extra
    };
}

const mobileItem = (name, extra = {}) => ({ category: "Poke Bowls", name, price_cents: 900, calories: 836, tags: ["fish", "soy"], ...extra });

function station(mobileItems, webItems, reviewed = []) {
    const { fromWeb } = require("../src/merge/mergeData");
    const decisions = new Map(reviewed.map((p) => [`${p.mobile.toLowerCase()}|${p.web.toLowerCase()}`, p.same]));
    return mergeStation({ location: "pines", station: "Current", mobileItems, webItems: webItems.map((w) => fromWeb(w, "Current")), decisions });
}

test("same item in both: the web version wins, and keeps its nutrition", () => {
    const { items, counts } = station([mobileItem("Seafood Poke Single")], [webItem("Seafood Poke Single")]);
    assert.equal(items.length, 1);
    const [item] = items;
    assert.equal(item.source, "both");
    assert.equal(item.calories, 650); // web, not mobile's 836
    assert.deepEqual(item.tags, ["fish", "soy"]); // menu icons + the nutrition page's labels
    assert.equal(item.meal_period, "lunch/dinner");
    assert.equal(item.db_nutrition.calorie, 6500); // tenths of a calorie
    assert.equal(item.db_nutrition.macros.protein, 18200); // milligrams
    assert.deepEqual(item.ingredients, ["Rice", "Salmon"]);
    assert.equal(counts.both, 1);
});

test("a mobile value fills what the web is missing", () => {
    const { items } = station([mobileItem("Miso Soup", { price_cents: 375 })], [webItem("Miso Soup", { price_cents: null })]);
    assert.equal(items[0].price_cents, 375);
    assert.equal(items[0].calories, 650); // the web still wins where it has a value
});

test("the mobile price wins over a different web price, and the web price is kept", () => {
    const { items } = station([mobileItem("Miso Soup", { price_cents: 375 })], [webItem("Miso Soup", { price_cents: 350 })]);
    assert.equal(items[0].price_cents, 375);
    assert.equal(items[0].web_price_cents, 350);
    const same = station([mobileItem("Miso Soup", { price_cents: 375 })], [webItem("Miso Soup", { price_cents: 375 })]);
    assert.equal(same.items[0].web_price_cents, undefined);
});

test("allergen and diet icons are combined the safe way", () => {
    // An allergen either source lists is kept: the web dropped shellfish here.
    assert.deepEqual(combineTags(["fish", "shellfish", "soy"], ["fish", "soy", "sustainability"]), ["fish", "shellfish", "soy", "sustainability"]);
    // Vegan / vegetarian only when both agree: the web called a salmon dish vegan.
    assert.deepEqual(combineTags(["fish", "soy"], ["fish", "soy", "vegan"]), ["fish", "soy"]);
    assert.deepEqual(combineTags(["vegan"], ["vegetarian", "dairy"]), ["dairy", "vegetarian"]);
    assert.deepEqual(combineTags(["vegan", "soy"], ["vegan"]), ["soy", "vegan"]);
    // Wellness / sustainability come from the web.
    assert.deepEqual(combineTags(["wellness", "soy"], ["soy"]), ["soy"]);
    // A source with no icons doesn't know: the other is used as is.
    assert.deepEqual(combineTags([], ["vegan", "wellness"]), ["vegan", "wellness"]);
    assert.deepEqual(combineTags(["vegan"], []), ["vegan"]);

    const { items } = station([mobileItem("Miso Soup", { tags: ["fish", "shellfish"] })], [webItem("Miso Soup")]);
    assert.ok(items[0].tags.includes("shellfish"));
});

test("items only one source has are kept as they are", () => {
    const { items, counts } = station([mobileItem("Only On Mobile")], [webItem("Only On Web")]);
    assert.deepEqual(items.map((i) => [i.name, i.source]), [["Only On Mobile", "mobile"], ["Only On Web", "web"]]);
    assert.equal(items[0].calories, 836);
    assert.equal(counts.mobileOnly, 1);
    assert.equal(counts.webOnly, 1);
});

test("automatic rules: counts, plurals, spaces, '&' and word order", () => {
    assert.equal(looseKey("Carne Asada Tacos (2)"), looseKey("Carne Asada Tacos"));
    assert.equal(looseKey("Crispy Enoki Mushroom"), looseKey("Crispy Enoki Mushrooms"));
    assert.equal(looseKey("Jerk Chicken Handpie"), looseKey("Jerk Chicken Hand Pie"));
    assert.equal(looseKey("Salt & Pepper Wings"), looseKey("Salt and Pepper Wings"));
    assert.equal(wordsKey("Pepperoni Personal Pizza"), wordsKey("Personal Pepperoni Pizza"));
    assert.notEqual(looseKey("Birria Tacos"), looseKey("Birria Nachos"));

    const { items, counts } = station([mobileItem("Carne Asada Tacos (2)")], [webItem("Carne Asada Tacos")]);
    assert.equal(items.length, 1);
    assert.equal(items[0].name, "Carne Asada Tacos (2)"); // the mobile name: how students order it
    assert.deepEqual(items[0].also_known_as, ["Carne Asada Tacos"]); // the web's official name, for search
    assert.equal(counts.autoRule, 1);
});

test("close names are never merged automatically; a person decides", () => {
    const pair = [mobileItem("Chicken Udon Stir Fry")];
    const web = [webItem("Chicken Udon Stir Fry Bowl")];

    const open = station(pair, web);
    assert.equal(open.items.length, 2);
    assert.equal(open.review.length, 1);
    assert.equal(open.review[0].mobile, "Chicken Udon Stir Fry");

    const same = station(pair, web, [{ mobile: "chicken udon stir fry", web: "chicken udon stir fry bowl", same: true }]);
    assert.equal(same.items.length, 1);
    assert.equal(same.counts.confirmed, 1);

    const different = station(pair, web, [{ mobile: "chicken udon stir fry", web: "chicken udon stir fry bowl", same: false }]);
    assert.equal(different.items.length, 2);
    assert.equal(different.review.length, 0); // not asked again
});

test("meal periods fit HT2_DB's list", () => {
    assert.equal(toMealPeriod(["breakfast"]), "breakfast");
    assert.equal(toMealPeriod(["late_night"]), "late-night");
    assert.equal(toMealPeriod(["lunch", "dinner"]), "lunch/dinner");
    assert.equal(toMealPeriod(["breakfast", "lunch", "dinner"]), "all");
    assert.equal(toMealPeriod(["breakfast", "dinner"]), "all");
    assert.equal(toMealPeriod([]), "unknown");
});

test("one web food at several meals is kept once; different foods with one name are told apart", () => {
    const same = dedupeWebItems([
        { name: "Apple", description: "Fruit, Apple Whole", price_cents: null, calories: 119, meal_periods: ["breakfast"] },
        { name: "Apple", description: "Fruit, Apple Whole", price_cents: 75, calories: 119, meal_periods: ["lunch", "dinner"] }
    ]);
    assert.equal(same.items.length, 1);
    assert.equal(same.items[0].price_cents, 75); // the priced copy
    assert.deepEqual(same.items[0].meal_periods.sort(), ["breakfast", "dinner", "lunch"]);

    const different = dedupeWebItems([
        { name: "Bacon", description: "2 slices of crispy pork bacon", price_cents: 200, meal_periods: ["breakfast"] },
        { name: "Bacon", description: "Bacon, Precooked", price_cents: 175, meal_periods: ["dinner"] }
    ]);
    assert.equal(different.items.length, 2);
    assert.notEqual(different.items[0].name, different.items[1].name);
});

test("stations and locations map by name; new web locations are added", () => {
    const mobileFiles = [{ dining_hall: { id: "ocean-view", name: "Ocean View", type: "dining_hall" }, stations: [
        { id: "ov-spice", name: "Spice (Kosher Kitchen)", hours: null, items: [mobileItem("Falafel Plate")] }
    ] }];
    const web = { locations: [
        { id: "oceanview", name: "OceanView", menus: [{ menu_date: "2026-11-16", hours: { days: ["mon"], open: "08:00", close: "21:00" },
            dining_hall: { type: "dining_hall" }, stations: [{ name: "Spice", items: [webItem("Falafel Plate")] }] }] },
        { id: "cecils", name: "Cecil's", area: "UCSD", menus: [{ menu_date: "2026-11-16", hours: { days: ["mon"], open: "08:00", close: "15:00" },
            dining_hall: { type: "dining_hall" }, stations: [{ name: "Cecil's", items: [webItem("Club Sandwich")] }] }] }
    ] };
    const config = { locations: { oceanview: "ocean-view" }, stations: { "ocean-view": { Spice: "Spice (Kosher Kitchen)" } } };
    const { files } = mergeAll({ mobileFiles, web, config });
    assert.equal(files.length, 2);
    const ov = files[0];
    assert.equal(ov.dining_hall.name, "Ocean View"); // mobile names are kept
    assert.equal(ov.stations.length, 1);
    assert.equal(ov.stations[0].items[0].source, "both");
    // One day of web hours is used for every day.
    assert.deepEqual(ov.dining_hall.hours, { days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], open: "08:00", close: "21:00" });
    assert.equal(files[1].dining_hall.name, "Cecil's");
    assert.equal(files[1].stations[0].items[0].source, "web");
});

// ---- the real data (skipped when the web dataset isn't on this machine) ----

const DATA = path.join(__dirname, "..", "data");
const WEB_FILE = path.join(DATA, "web", "output", "web-dataset.json");

test("the real data merges into files the importer accepts", { skip: !fs.existsSync(WEB_FILE) && "no web dataset" }, async () => {
    const mobileDir = path.join(DATA, "halls", "mobile");
    const mobileFiles = fs.readdirSync(mobileDir).filter((f) => f.endsWith(".json"))
        .map((f) => JSON.parse(fs.readFileSync(path.join(mobileDir, f), "utf8")));
    const web = JSON.parse(fs.readFileSync(WEB_FILE, "utf8"));
    const config = JSON.parse(fs.readFileSync(path.join(DATA, "merge", "stations.json"), "utf8"));
    const { files } = mergeAll({ mobileFiles, web, config });

    // Every mobile item is still there, under its name or as an earlier name.
    for (const mobile of mobileFiles) {
        const merged = files.find((f) => f.dining_hall.id === mobile.dining_hall.id);
        for (const s of mobile.stations) {
            const out = merged.stations.find((x) => x.name === s.name);
            assert.ok(out, `${mobile.dining_hall.id}: station ${s.name} missing`);
            const names = new Set(out.items.flatMap((i) => [i.name, ...(i.also_known_as ?? [])].map((n) => n.toLowerCase())));
            for (const item of s.items) assert.ok(names.has(item.name.trim().toLowerCase()), `${s.name} / ${item.name} missing`);
        }
    }

    let checked = 0;
    for (const file of files) {
        assert.ok(toLocationType(file.dining_hall.type), `${file.dining_hall.id}: unknown location type`);
        for (const s of file.stations) {
            const names = s.items.map((i) => i.name.trim().toLowerCase());
            assert.equal(new Set(names).size, names.length, `${file.dining_hall.id} / ${s.name}: a name is listed twice`);
            for (const item of s.items) {
                const label = `${file.dining_hall.id} / ${s.name} / ${item.name}`;
                await Food.validate(toFood(item)).catch((e) => assert.fail(`${label}: ${e.message}`));
                const menuItem = { version: 1, food_id: "64b000000000000000000001", loc_id: "64b000000000000000000002",
                    meal_period: item.meal_period ?? "unknown", ...(item.price_cents != null ? { price: item.price_cents } : {}) };
                await MenuItem.validate(menuItem).catch((e) => assert.fail(`${label}: ${e.message}`));
                checked++;
            }
        }
    }
    assert.ok(checked > 1500);
});
