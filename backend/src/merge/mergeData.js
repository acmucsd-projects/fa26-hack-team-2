// Combines the two menu sources into one hall file per location, in the
// format the importer reads (data/halls/**/*.json, plus a few extra fields):
//
//   mobile  data/halls/mobile/*.json            transcribed from the HDH mobile ordering app
//   web     data/web/output/web-dataset.json    Rishit's scraper (menus + nutrition pages)
//
// The rule (from the team): items only one source has are kept as they are
// (some items only show on mobile). For an item both have, the web data is
// more accurate and takes priority (description, calories, nutrition,
// ingredients); a mobile value only fills a gap. Allergen and diet icons are
// combined the safe way (see combineTags): the two sources disagree, and each
// has mistakes. Two exceptions, because
// students order through the mobile app: its price wins whenever it has one
// (the web price is kept as `web_price_cents` when the two differ), and its
// name is the item's name (the web's official name is kept in
// `also_known_as`, so a search for it still finds the item).
//
// Matching, top down:
//   locations  by id, through data/merge/stations.json "locations" (web id -> mobile id)
//   stations   by name, through data/merge/stations.json "stations", else the same name
//   items      within a station: the same name (case, punctuation, "&"/"and"
//              ignored); then the same name ignoring a trailing count "(2)",
//              plurals and spaces ("Hand Pie" = "Handpie"). Names that are only
//              close ("Chicken Udon Stir Fry" / "... Bowl") are never merged
//              automatically: they go on the review list (data/merge/review.json),
//              where a person marks each pair "same": true or false.
//
// Mobile names are kept for locations, stations and matched items, so the
// database keeps their ids.
//
// Pure functions only; scripts/merge-data.js reads and writes the files.
const { convertNutrition, classifyBeverage } = require("../scrapers/databaseTransform");
const { MEAL_PERIODS, TAGS, DAYS, ALLERGENS, PROGRAMS } = require("../constants/tags");

// ---- names ----

function normalizeName(name) {
    return String(name ?? "")
        .normalize("NFKD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/&/g, " and ")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
}

// The automatic "same item" rules, beyond normalizeName: a trailing count
// "(2)" (the web puts it in the description), plurals and spaces.
function looseWords(name) {
    const withoutCount = String(name ?? "").replace(/\s*\(\d+\)\s*$/, "");
    return normalizeName(withoutCount)
        .split(" ")
        .map((word) => (word.length > 3 && /[^su]s$/.test(word) ? word.slice(0, -1) : word));
}

const looseKey = (name) => looseWords(name).join("");

// One more rule: the same words in another order ("Pepperoni Personal Pizza"
// = "Personal Pepperoni Pizza").
const wordsKey = (name) => [...looseWords(name)].sort().join(" ");

// How alike two names are, 0 to 1 (Dice coefficient on letter pairs).
function similarity(a, b) {
    const pairs = (text) => {
        const s = normalizeName(text).replace(/ /g, "");
        const out = new Map();
        for (let i = 0; i < s.length - 1; i++) out.set(s.slice(i, i + 2), (out.get(s.slice(i, i + 2)) ?? 0) + 1);
        return out;
    };
    const x = pairs(a);
    const y = pairs(b);
    let shared = 0;
    let total = 0;
    for (const [pair, n] of x) shared += Math.min(n, y.get(pair) ?? 0);
    for (const n of x.values()) total += n;
    for (const n of y.values()) total += n;
    return total ? (2 * shared) / total : 0;
}

const NEAR_MISS = 0.8; // at least this similar: put on the review list

const slug = (text) => normalizeName(text).replace(/ /g, "-");

// ---- meal periods ----

// HT2_DB has one meal_period per menu item, from a fixed list. The web lists
// every period an item is served in: one period stays as is, lunch + dinner is
// "lunch/dinner", anything else served at several times is "all".
function toMealPeriod(periods) {
    const set = new Set((periods ?? []).map((p) => String(p).replace(/_/g, "-")));
    if (set.size === 0) return "unknown";
    if (set.size === 1) {
        const [only] = set;
        return MEAL_PERIODS.includes(only) ? only : "unknown";
    }
    if (set.size === 2 && set.has("lunch") && set.has("dinner")) return "lunch/dinner";
    return "all";
}

// ---- one web item -> merged item fields ----

// Nutrition comes from the scraper's own conversion (HT2_DB units: tenths of a
// calorie, milligrams), which leaves out pages whose calories disagree with
// the menu. The nutrition page's published allergens and diet labels are added
// to the menu's icons.
function fromWeb(item, stationName) {
    const converted = convertNutrition(item);
    const detail = converted.usable ? item.nutrition?.data : null;
    const tags = [...new Set([...(item.tags ?? []), ...(detail?.tags ?? [])])].filter((t) => TAGS.includes(t)).sort();
    return {
        category: item.category ?? null,
        name: item.name.trim(),
        description: item.description ?? null,
        price_cents: item.price_cents ?? null,
        calories: item.calories ?? null,
        tags,
        meal_periods: [...(item.meal_periods ?? [])],
        meal_period: toMealPeriod(item.meal_periods),
        beverage: classifyBeverage(item, stationName).value,
        ingredients: detail?.ingredients ?? [],
        db_nutrition: converted.nutrition,
        nutrition_url: item.nutrition_url ?? null
    };
}

// The same name twice in one web station is the same food served at different
// meals (breakfast without a price, lunch with one). Kept once, with every meal
// period; the priced, most-served copy supplies the numbers. Different foods
// that share a name (different description) get the description added.
function dedupeWebItems(items) {
    const groups = new Map();
    for (const item of items) {
        const key = normalizeName(item.name);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
    }
    const out = [];
    let combined = 0;
    let renamed = 0;
    for (const group of groups.values()) {
        const byDescription = new Map();
        for (const item of group) {
            const key = normalizeName(item.description);
            if (!byDescription.has(key)) byDescription.set(key, []);
            byDescription.get(key).push(item);
        }
        for (const copies of byDescription.values()) {
            const main = [...copies].sort((a, b) =>
                (b.price_cents != null) - (a.price_cents != null) || (b.meal_periods?.length ?? 0) - (a.meal_periods?.length ?? 0))[0];
            const periods = [...new Set(copies.flatMap((c) => c.meal_periods ?? []))];
            combined += copies.length - 1;
            let name = main.name;
            if (byDescription.size > 1 && main.description) {
                name = `${main.name} (${main.description})`;
                renamed++;
            }
            out.push({ ...main, name, meal_periods: periods });
        }
    }
    return { items: out, combined, renamed };
}

// ---- matched pairs ----

// Web wins, except for the name and the price: the mobile app's name and
// price are what students see when they order. A mobile value otherwise only
// fills what the web is missing.
function combine(mobile, web) {
    const merged = { ...web, name: mobile.name.trim(), source: "both" };
    if (mobile.price_cents != null) {
        if (web.price_cents != null && web.price_cents !== mobile.price_cents) merged.web_price_cents = web.price_cents;
        merged.price_cents = mobile.price_cents;
    }
    if (merged.calories == null && mobile.calories != null) {
        merged.calories = mobile.calories;
        merged.db_nutrition = { ...merged.db_nutrition, calorie: Math.round(mobile.calories * 10) };
    }
    merged.tags = combineTags(mobile.tags ?? [], web.tags ?? []);
    if (!merged.category) merged.category = mobile.category ?? null;
    if (web.name !== merged.name) merged.also_known_as = [web.name];
    return merged;
}

// Icons of an item both sources have, combined the safe way:
// - an allergen is listed if either source lists it (a missing warning is the
//   dangerous mistake: the website drops shellfish from a California Roll);
// - vegan / vegetarian only if both sources say so (the website marks a salmon
//   dish vegan);
// - wellness / sustainability from the web, as for other web values.
// A source with no icons at all doesn't know, so the other one is used as is.
function combineTags(mobileTags, webTags) {
    const known = (tags) => tags.filter((t) => TAGS.includes(t));
    const m = known(mobileTags), w = known(webTags);
    if (!m.length) return [...w].sort();
    if (!w.length) return [...m].sort();
    const vegan = (tags) => tags.includes("vegan");
    const vegetarian = (tags) => tags.includes("vegetarian") || vegan(tags);
    const tags = new Set([...m, ...w].filter((t) => ALLERGENS.includes(t)));
    for (const t of w) if (PROGRAMS.includes(t)) tags.add(t);
    if (vegan(m) && vegan(w)) tags.add("vegan");
    else if (vegetarian(m) && vegetarian(w)) tags.add("vegetarian");
    return [...tags].sort();
}

const fromMobile = (item) => ({ ...item, name: item.name.trim(), source: "mobile" });

// ---- one station ----

// decisions: Map of "mobile name|web name" (normalized) -> true / false.
function mergeStation({ location, station, mobileItems, webItems, decisions }) {
    const review = [];
    const counts = { both: 0, mobileOnly: 0, webOnly: 0, autoRule: 0, confirmed: 0 };
    const webLeft = new Map(webItems.map((w, i) => [i, w]));
    const take = (predicate) => {
        for (const [i, w] of webLeft) if (predicate(w)) {
            webLeft.delete(i);
            return w;
        }
        return null;
    };
    const decision = (m, w) => decisions.get(`${normalizeName(m.name)}|${normalizeName(w.name)}`);

    const merged = [];
    const unmatched = [];
    for (const m of mobileItems) {
        let w = take((x) => normalizeName(x.name) === normalizeName(m.name));
        if (!w) {
            w = take((x) => (looseKey(x.name) === looseKey(m.name) || wordsKey(x.name) === wordsKey(m.name)) && decision(m, x) !== false);
            if (w) counts.autoRule++;
        }
        if (!w) {
            w = take((x) => decision(m, x) === true);
            if (w) counts.confirmed++;
        }
        if (w) {
            merged.push(combine(m, w));
            counts.both++;
        } else {
            unmatched.push(merged.length);
            merged.push(fromMobile(m));
            counts.mobileOnly++;
        }
    }

    // Close names, for a person to decide. Each web item is suggested once, for
    // the mobile item it's most like.
    const suggested = new Set();
    for (const index of unmatched) {
        const m = merged[index];
        let best = null;
        for (const w of webLeft.values()) {
            if (suggested.has(w) || decision(m, w) === false) continue;
            const score = similarity(m.name, w.name);
            if (score >= NEAR_MISS && (!best || score > best.score)) best = { w, score };
        }
        if (best) {
            suggested.add(best.w);
            review.push({ location, station, mobile: m.name, web: best.w.name, similarity: Math.round(best.score * 100) / 100 });
        }
    }

    for (const w of webLeft.values()) {
        merged.push({ ...w, source: "web" });
        counts.webOnly++;
    }

    // Two different items can still end up with one name (e.g. a web name that
    // equals a mobile-only item's). The importer needs names unique per station.
    const seen = new Map();
    for (const item of merged) {
        const key = item.name.toLowerCase();
        if (seen.has(key)) item.name = `${item.name} (${item.category || "2"})`;
        seen.set(item.name.toLowerCase(), item);
    }

    return { items: merged, review, counts };
}

// ---- one location ----

// Hours: the web captures real hours for the day it scraped. Until it captures
// several days, that window is used for every day (the mobile data makes the
// same assumption for station hours).
function webHours(menus) {
    const withHours = menus.filter((m) => m.hours?.open && m.hours?.close);
    if (!withHours.length) return null;
    const latest = withHours.sort((a, b) => String(b.menu_date).localeCompare(String(a.menu_date)))[0].hours;
    return { days: DAYS, open: latest.open, close: latest.close };
}

// mobile: one data/halls/mobile file (or null); web: one web-dataset location (or null).
function mergeLocation({ mobile, web, stationNames = {}, decisions = new Map() }) {
    const id = mobile?.dining_hall.id ?? web.id;
    const menus = web?.menus ?? [];
    const report = { id, both: 0, mobileOnly: 0, webOnly: 0, autoRule: 0, confirmed: 0, combinedWebCopies: 0, renamedWebCopies: 0 };
    const review = [];

    // Web stations by their mobile name. Several days' menus are combined, the
    // newest day first, so its values win when a food appears on several days.
    const webStations = new Map();
    for (const menu of [...menus].sort((a, b) => String(b.menu_date).localeCompare(String(a.menu_date)))) {
        for (const s of menu.stations) {
            const name = stationNames[s.name] ?? s.name;
            const key = normalizeName(name);
            if (!webStations.has(key)) webStations.set(key, { name, items: [], sourceName: s.name });
            webStations.get(key).items.push(...s.items.map((item) => fromWeb(item, s.name)));
        }
    }
    for (const entry of webStations.values()) {
        const { items, combined, renamed } = dedupeWebItems(entry.items);
        entry.items = items.map((item) => ({ ...item, meal_period: toMealPeriod(item.meal_periods) }));
        report.combinedWebCopies += combined;
        report.renamedWebCopies += renamed;
    }

    const stations = [];
    for (const s of mobile?.stations ?? []) {
        const webStation = webStations.get(normalizeName(s.name));
        webStations.delete(normalizeName(s.name));
        const result = mergeStation({ location: id, station: s.name, mobileItems: s.items, webItems: webStation?.items ?? [], decisions });
        stations.push({ ...s, items: result.items });
        review.push(...result.review);
        for (const k of ["both", "mobileOnly", "webOnly", "autoRule", "confirmed"]) report[k] += result.counts[k];
    }
    for (const w of webStations.values()) {
        stations.push({ id: `${id}-${slug(w.name)}`, name: w.name, hours: null, items: w.items.map((item) => ({ ...item, source: "web" })) });
        report.webOnly += w.items.length;
    }

    const hall = mobile?.dining_hall ?? { id: web.id, name: web.name, type: menus[0]?.dining_hall?.type ?? "dining_hall", area: web.area };
    const hours = webHours(menus) ?? hall.hours;
    return {
        file: {
            dining_hall: { ...hall, ...(hours ? { hours } : {}) },
            stations,
            source: {
                merged_from: [mobile && "mobile app (data/halls/mobile)", web && `web (${menus.map((m) => m.menu_date).join(", ")})`].filter(Boolean),
                rule: "web values win for items in both; mobile-only and web-only items are kept"
            }
        },
        report,
        review
    };
}

// ---- everything ----

// mobileFiles: [{ dining_hall, stations, ... }]; web: the web-dataset.json object;
// config: data/merge/stations.json; reviewed: the pairs from data/merge/review.json.
function mergeAll({ mobileFiles, web, config = {}, reviewed = [] }) {
    const decisions = new Map(
        reviewed.filter((p) => typeof p.same === "boolean").map((p) => [`${normalizeName(p.mobile)}|${normalizeName(p.web)}`, p.same])
    );
    const webById = new Map((web?.locations ?? []).map((l) => [config.locations?.[l.id] ?? l.id, l]));
    const files = [];
    const reports = [];
    const review = [];
    for (const mobile of mobileFiles) {
        const id = mobile.dining_hall.id;
        const result = mergeLocation({ mobile, web: webById.get(id), stationNames: config.stations?.[id], decisions });
        webById.delete(id);
        files.push(result.file);
        reports.push(result.report);
        review.push(...result.review);
    }
    for (const [id, location] of webById) {
        const result = mergeLocation({ mobile: null, web: location, stationNames: config.stations?.[id], decisions });
        files.push(result.file);
        reports.push(result.report);
    }

    // One entry per location and pair of names (a decision covers every
    // station), closest first. Decisions already made are kept, including for
    // pairs that no longer come up.
    const pairKey = (p) => `${normalizeName(p.mobile)}|${normalizeName(p.web)}`;
    const previous = new Map(reviewed.map((p) => [pairKey(p), p]));
    const unique = new Map();
    for (const p of review) {
        const key = `${p.location}|${pairKey(p)}`;
        if (unique.has(key)) unique.get(key).stations.push(p.station);
        else unique.set(key, { location: p.location, stations: [p.station], mobile: p.mobile, web: p.web, similarity: p.similarity, same: previous.get(pairKey(p))?.same ?? null });
    }
    const pairs = [...unique.values()].sort((a, b) => b.similarity - a.similarity);
    const decided = reviewed.filter((p) => typeof p.same === "boolean" && !pairs.some((q) => pairKey(q) === pairKey(p)));
    return { files, reports, review: [...pairs, ...decided] };
}

module.exports = { normalizeName, looseKey, wordsKey, similarity, toMealPeriod, fromWeb, dedupeWebItems, combine, combineTags, mergeStation, mergeLocation, mergeAll };
