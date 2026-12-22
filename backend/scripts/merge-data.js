// Combines the mobile and web menu data into one hall file per location.
// Reads files only; never connects to a database.
//
//   npm run data:merge
//
// Reads:   data/halls/mobile/*.json             mobile app data (never edited by this script)
//          data/web/output/web-dataset.json      web scraper output (never edited)
//          data/merge/stations.json              name mapping, web -> mobile
//          data/merge/review.json                close names a person marked "same": true / false
// Writes:  data/merged/<location>.json           the combined files (git-ignored, regenerate any time)
//          data/merge/review.json                updated with any new close names to check
//
// Then load them with:  npm run db:import -- data/merged
// See src/merge/mergeData.js for the rules.
const fs = require("node:fs");
const path = require("node:path");
const { mergeAll } = require("../src/merge/mergeData");

const ROOT = path.join(__dirname, "..", "data");
const MOBILE_DIR = path.join(ROOT, "halls", "mobile");
const WEB_FILE = path.join(ROOT, "web", "output", "web-dataset.json");
const CONFIG_FILE = path.join(ROOT, "merge", "stations.json");
const REVIEW_FILE = path.join(ROOT, "merge", "review.json");
const OUT_DIR = path.join(ROOT, "merged");

const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback);

function main() {
    if (!fs.existsSync(WEB_FILE)) throw new Error(`Missing ${path.relative(process.cwd(), WEB_FILE)}. Run npm run scrape:web first.`);
    const mobileFiles = fs.readdirSync(MOBILE_DIR).filter((f) => f.endsWith(".json")).sort()
        .map((f) => readJson(path.join(MOBILE_DIR, f)));
    const web = readJson(WEB_FILE);
    const config = readJson(CONFIG_FILE, {});
    const reviewFile = readJson(REVIEW_FILE, { pairs: [] });

    const { files, reports, review } = mergeAll({ mobileFiles, web, config, reviewed: reviewFile.pairs ?? [] });

    fs.mkdirSync(OUT_DIR, { recursive: true });
    for (const old of fs.readdirSync(OUT_DIR).filter((f) => f.endsWith(".json"))) fs.unlinkSync(path.join(OUT_DIR, old));
    for (const file of files) {
        fs.writeFileSync(path.join(OUT_DIR, `${file.dining_hall.id}.json`), `${JSON.stringify(file, null, 2)}\n`);
    }

    fs.writeFileSync(REVIEW_FILE, `${JSON.stringify({
        _about: 'Close but not identical item names. Set "same" to true (one item: the web version wins) or false (two different items), then run npm run data:merge again. null = not checked yet (kept as two items).',
        pairs: review
    }, null, 2)}\n`);

    const sum = (k) => reports.reduce((n, r) => n + r[k], 0);
    console.log("Location            both  mobile-only  web-only  (auto rule / confirmed)");
    for (const r of reports) {
        console.log(`${r.id.padEnd(18)} ${String(r.both).padStart(5)} ${String(r.mobileOnly).padStart(12)} ${String(r.webOnly).padStart(9)}  (${r.autoRule} / ${r.confirmed})`);
    }
    console.log(`${"Total".padEnd(18)} ${String(sum("both")).padStart(5)} ${String(sum("mobileOnly")).padStart(12)} ${String(sum("webOnly")).padStart(9)}  (${sum("autoRule")} / ${sum("confirmed")})`);
    console.log(`Web copies of one food at different meals, combined: ${sum("combinedWebCopies")}; same name for different foods, renamed: ${sum("renamedWebCopies")}.`);
    const open = review.filter((p) => p.same === null).length;
    console.log(`Wrote ${files.length} files to ${path.relative(process.cwd(), OUT_DIR)}/. ${open} close name(s) to check in ${path.relative(process.cwd(), REVIEW_FILE)}.`);
}

try {
    main();
} catch (err) {
    console.error(err.message);
    process.exit(1);
}
