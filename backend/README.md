# Backend

Express 5 + MongoDB (Mongoose), using the team's `HT2_DB` database. Serves the API under `/api` on port 3001.

## Setup

1. `npm install`
2. Copy `.env.example` to `.env` and set `MONGODB_URI` to the Atlas connection string (Atlas → Connect → Drivers). In Atlas → Network Access, allow your current IP.
3. Start the server with `npm run dev`, then open http://localhost:3001/api/health.

`HT2_DB` on the shared cluster already has its validators, indexes and menu data. On a new, empty database, run these first:

```bash
npm run db:validators
npm run db:indexes
npm run db:import
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start with auto-restart on file changes |
| `npm test` | Run tests. Database tests use separate `HT2_DB_test` and `HT2_DB_test_accounts` databases (wiped each run) and are skipped if `MONGODB_URI` isn't set |
| `npm run db:validators` | Push the `$jsonSchema` rules in `db/validators/*.json` to MongoDB. **This overwrites the rules in the database**, so only run it when the files are the newest version |
| `npm run db:indexes` | Create the indexes in the schema doc (never drops any) |
| `npm run db:import` | Import every `.json` file in `data/halls`, including subfolders. Pass a file or folder to import just that (`npm run db:import -- data/halls/mobile`). Safe to re-run |
| `npm run db:seed-guest -- --db HT2_DB` | Create or reset the shared guest account and its sample meals (see [Guest account](#guest-account)). `--dry-run` shows what it would do; `--remove` deletes it |
| `npm run data:merge` | Combine the mobile data and the web scraper's data into `data/merged/` (files only, no database). See "Combining the mobile and web data" |
| `npm run check` | Syntax-check and load the app |

## Guest account

For testing the frontend without making your own account. It's in `HT2_DB`.

- **Email:** `guest@example.com` (name "Guest User")
- **Password:** in the team Trello's secrets card. To run the seed script, put it in
  your `backend/.env` as `GUEST_PASSWORD`.
- **Data:** default goals (2,200 cal, $20 a day, $140 a week) and about 30 real menu
  items logged over 12 days: the 11 days before the day it was seeded (one left
  empty, one over the daily budget, one item with unknown calories, one with 2
  servings), that day, and one meal planned for the next day. Protein, carbs and fat
  show 0 g because the menu data in `HT2_DB` has no macros yet.
- **Signing in:** the Login page has no form yet, so sign in from the browser console
  on the frontend's dev site (`npm run dev` in `frontend/`, with the backend running).
  The cookie is set for the site, so the Dashboard loads afterwards:

  ```js
  await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'guest@example.com', password: '<the guest password>' }),
  }).then((r) => r.json())
  ```

  Then reload the page. To sign out: `await fetch('/api/auth/logout', { method: 'POST' })`.
- **Everyone shares it.** Meals you add or remove change what the next person sees.
  To put the sample data back (with dates counted from today), run
  `npm run db:seed-guest -- --db HT2_DB` with `GUEST_PASSWORD` in your `.env`. That
  also resets the password to the value in your `.env`, so use the shared one.

## Database (`HT2_DB`)

Follows the team's schema doc of November 13, 2026.

| Collection | One document per | Used by the backend |
| --- | --- | --- |
| `Locations` | Dining hall, cafe or market, with its stations and one set of opening hours | Yes |
| `Foods` | Food or drink, with nutrition, allergens and diet flags | Yes |
| `Menu_Items` | A food offered at a location/station, with its price | Yes |
| `Users` | A student account: name, email, hashed password, nutrition and budget goals | Yes |
| `Food_Logs` | Everything one student logged, by date, with each day's totals | Yes |

Conventions:

- Every document has `version` (currently `1`).
- **Whole numbers only.** Money is cents. Calories (`calorie`, `fat_cal`) are tenths of a calorie, so 965 cal is `9650`. Serving size is tenths of an ounce. All other nutrition values are milligrams.
- **Unknown values.** A nutrition number is left out (never `null` or `0`). `wellness`, `vegetarian`, `vegan` and `sustainability` are `null`. `allergens` is an empty object.
- **Unknown hours.** The rules require `hours` on every location, so unknown hours are stored as `{ "days": [], "open": "00:00", "close": "00:00" }`. The API returns `hours: null` for these.
- **Logged meals carry two extra fields** (the rules allow them; they're not in the schema doc yet): `meal_id`, a stable id for editing and removing, and `snapshot`, the price and nutrition of one serving when it was logged. The snapshot keeps past days unchanged when menus or prices change, and lets each day's `totals` be recomputed from its meals in the same update. Totals count unknown nutrition as 0; the API reports how many meals were unknown.
- **Passwords** are hashed with scrypt (`src/auth/password.js`) and never returned by the API.

`db/validators/*.json` holds the MongoDB-side rules for all five collections. MongoDB rejects any write that breaks them. When the schema changes in Atlas, update these files in the same pull request so the repo and the database stay in step.

## API

Success: `{ data }`. Failure: `{ error: { code, message } }` with 400 (bad input), 404 (not found), 503 (database down) or 500.

The API uses camelCase, prices in integer cents, calories, grams and ounces. `src/services/dto.js` converts from the database's units. Unknown values are `null`.

| Method | Route | Returns |
| --- | --- | --- |
| GET | `/api/health` | `{ status, service, db }` after pinging MongoDB |
| GET | `/api/locations` | `[{ id, name, type, area, geo, hours, isOpenNow, stationCount, itemCount }]`. `hours` is `{ days, open, close }` or `null`. `isOpenNow` is `true`, `false`, or `null` when the hours are unknown |
| GET | `/api/locations/:id/stations` | `[{ id, name, itemCount }]` |
| GET | `/api/menus?location=<id>&exclude=dairy,gluten&diet=vegan&sort=protein` | Every menu item at one location, with `priceCents`, `stationName`, `allergens`, `allergensKnown`, diet flags and `nutrition` |
| GET | `/api/menus/search?q=chicken bowl&maxPriceCents=1000&limit=30` | `{ items, total, limit, offset }`: keyword search and browsing across every location, one page at a time. Items have the same fields as `/api/menus` plus `locationName` |

`/api/menus` parameters:
- `location` (required): an `id` from `/api/locations`.
- `exclude`: allergens to remove (`dairy, eggs, fish, shellfish, tree_nuts, peanuts, soy, wheat, sesame, gluten`). Items whose allergens are unknown are also removed.
- `diet`: `vegan` or `vegetarian`. Vegetarian includes vegan items. Items whose diet is unknown are removed.
- `sort`: `price` (default), `protein` or `name`.

`/api/menus/search` parameters (all optional; with none it lists everything):
- `q`: up to 6 keywords. Every keyword must appear in the food's name, one of its other names (the HDH website's name, when the mobile app's is used), its station's name or its location's name, so `pines burger` finds burgers at Pines. Upper/lower case and order don't matter. A result whose own name didn't match but whose website name did has `matchedName`: that website name (otherwise `null`), so the app can show "Did you mean <name>?".
- `location`, `station`: ids, to stay inside one location or station.
- `exclude`, `diet`: as for `/api/menus`.
- `beverage`: `true` for drinks only, `false` for food only.
- `maxPriceCents`, `maxCalories`: whole numbers. Items with unknown calories never pass a calorie limit.
- `sort`: `relevance` (default: matches in the food's name first), `price`, `name`, `calories` or `protein`. Unknown values sort last.
- `limit` (default 30, at most 100) and `offset`, for paging. `total` is the number of matches across all pages.

In a menu item, `allergensKnown: false` means the `allergens` list is empty because we don't know, not because the food is allergen-free.

### Accounts and the food log

Signing in sets an httpOnly cookie (`ht2_session`, 7 days). Every `/api/me` route uses the signed-in user from that cookie, never an id in the request, and answers 401 without it. Errors add 401 (not signed in, or wrong email/password) and 409 (email already registered).

| Method | Route | Body | Returns |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | `{ name, email, password, phone? }` | 201, the user, signed in. Password 8–200 characters; phone like `+1 (858) 555-0123` |
| POST | `/api/auth/login` | `{ email, password }` | the user, signed in |
| POST | `/api/auth/logout` | | `{ signedOut: true }`, cookie cleared |
| GET | `/api/me` | | `{ id, name, email, phone, goals, budget, balanceCents, diningPlan, signIn }` |
| PATCH | `/api/me` | any of `name`, `phone`, `goals`, `budget`, `balanceCents`, `diningPlan` | the updated user. `null` clears an optional value |
| GET | `/api/me/log?from=&to=` | | one entry per date (default today on campus, at most 62 days): `{ date, totals, unknown, meals }` |
| POST | `/api/me/log/:date/meals` | one of `{ menuItemId }`, `{ foodId, priceCents? }`, `{ custom, priceCents? }`, plus `servings?`, `mealId?` | 201, `{ mealId, foodId, day }` (`foodId`: the personal food a `custom` meal created) |
| PATCH | `/api/me/log/:date/meals/:mealId` | `{ servings }` | the updated day |
| DELETE | `/api/me/log/:date/meals/:mealId` | | the updated day (a day with no meals left is removed) |
| GET | `/api/me/week?start=` | | 7 days from `start` (default this week's Sunday): calories, spending and percent of goal per day, plus the week's totals |
| GET | `/api/me/foods` | | your personal foods, most recently logged first: `{ id, name, beverage, calories, proteinG, carbsG, fatG, lastPriceCents, lastLoggedAt, timesLogged }` |
| POST | `/api/me/foods` | `{ name, calories?, proteinG?, carbsG?, fatG?, beverage? }` | 201, the food (saved without logging it) |
| DELETE | `/api/me/foods/:foodId` | | `{ deleted: true }`. Meals already logged keep their name and numbers |

- `goals`: `{ calories, proteinG, carbsG, fatG }`, each `{ min, max }`. `budget`: `{ dailyCents, weeklyCents, monthlyCents, yearlyCents }`. New accounts start with 2,200 cal, 110 g protein, 275 g carbs, 70 g fat, and $20 a day / $140 a week.
- `diningPlan`: the plan's id (`triton-gold`, `triton-blue`, `triton`, `sun-god-gold`, `sun-god-blue`, `triton-community` or `custom`), or null when the student set their own budget. It only records the choice, in `finances.plan`; send the `budget` with it.
- A day's `totals` are `{ calories, proteinG, carbsG, fatG, spentCents }`. `unknown` counts meals whose calories, macros or price aren't known, since those are left out of the totals.
- Each meal: `{ id, menuItemId, foodId, custom, name, locationName, stationName, servings, loggedAt, priceCents, calories, proteinG, carbsG, fatG, perServing }`, with price and nutrition for the servings logged (`perServing`: the same for one serving). `custom` is true for a personal food; its `menuItemId`, `locationName` and `stationName` are null.
- Dates are `YYYY-MM-DD`. "Today" and "this week" use campus (Pacific) time.
- `mealId` (optional, 24 hex characters) lets the client pick the new meal's id, so a retried request doesn't log the meal twice.

### Personal foods (custom items)

A custom item is a `Foods` document with `personal: true` (the field the schema doc already has), so only its name is required and unknown values are left out like any other food. It has no `Menu_Items`, so menu search and the importer never see it, and only its owner can list, log or delete it. Foods has no price, so the price is kept on each logged meal's `snapshot`.

Two rules allow this (in `db/validators`, and live in `HT2_DB` since Dec 25, 2026):

- `Foods`: new optional `owner_id` (the user who entered a personal food).
- `Food_Logs`: `menu_item_id` is no longer required on a meal (a personal food isn't on a menu).

Against a database without them, logging a personal food is refused with 422 `rejected_by_database`, and nothing is written.

## Layout

```
src/
  server.js           connects to MongoDB, then starts listening
  app.js              Express app: JSON parsing, /api routes, error handling
  config/db.js        Mongoose connection
  config/validators.js applies db/validators to MongoDB
  models/             Mongoose models for Locations, Foods, Menu_Items, Users, Food_Logs
  routes/             URL → controller
  controllers/        read req, call one service, send { data }
  validators/         check query params and bodies, throw 400s
  services/           business logic (filters, isOpenNow, accounts, food log) and dto.js (DB → API shape)
  importers/          data/halls JSON → Locations + Foods + Menu_Items
  auth/               password hashing and the signed sign-in cookie
  middleware/         error → { error: { code, message } }; requireUser for /api/me
db/validators/        MongoDB $jsonSchema rules for all five collections
scripts/              validators, indexes, import
data/halls/mobile/    menus for 15 locations (Pines, 64 Degrees, Canyon Vista, markets, ...) transcribed from mobile ordering app screenshots
data/tag-legend.json  which HDH icon each tag stands for (shared by all hall files)
test/                 node:test tests
```

## Import notes

- A location is matched by name, a station by name within the location, and a menu item by station + food name. Re-running updates them in place, so ids don't change.
- Item `tags` use the keys in `data/tag-legend.json` (e.g. the pink milk bottle icon is `"dairy"`). Hall files don't repeat the legend. To add a tag, add it to `tag-legend.json` and `src/constants/tags.js`; `npm test` fails if they disagree or a hall file uses an unknown tag.
- An item with no tags at all is imported as "allergens and diet unknown", because many such items clearly have allergens (a latte with no dairy icon). An item with at least one tag gets `false` for every icon it doesn't show.
- Same-named items at different stations are separate foods (Calrose Rice is 49 cal at Heat, 294 cal at Char).
- Values the files don't have (macros, ingredients, meal period) are only set when a document is first created, so values added later aren't overwritten. The same goes for hours and for the allergens of items without tags.
- `beverage` comes from the menu category (Coffeehouse, Beverages, Tea & Lemonade, ...). Vegan items are also marked vegetarian.
- **Hours.** The schema has one `{ days, open, close }` per location. To set it, add `"hours": { "days": ["mon", ...], "open": "07:00", "close": "21:00" }` under `"dining_hall"` in the hall file. Without it, the import spans the stations' hours (earliest open to latest close, every day), or stores "unknown" if the file has none. Per-station hours and mid-day breaks can't be stored in this schema.
- Items removed from a JSON file are not deleted from the database. The import warns when counts differ.

## Combining the mobile and web data

Two sources describe the same menus:

- **mobile** `data/halls/mobile/*.json`: transcribed from the HDH mobile ordering app (15 locations, prices, calories, icons).
- **web** `data/web/output/web-dataset.json`: the HDH web scraper (`src/scrapers`, 10 locations, one day's menu, plus each item's nutrition page: macros, sodium, ingredients, meal periods).

`npm run data:merge` combines them into one file per location in `data/merged/` (git-ignored; regenerate any time), in the format the importer reads. Neither source is edited. The rule:

- An item only one source has is kept as it is (some items only show on mobile, and the web capture is a single day).
- For an item both have, **the web values win** (description, calories, nutrition, ingredients, wellness and sustainability); a mobile value only fills a gap.
- **Allergen and diet icons are combined the safe way**, because each source has mistakes (the website drops shellfish from a California Roll and marks a salmon dish vegan): an allergen is listed if either source lists it, and vegan / vegetarian only if both say so. A source with no icons for the item doesn't count.
- Two more exceptions to "web wins", because students order through the mobile app:
  - **Name: the mobile name.** It's what students see when they order and what they'll type. The web's official name goes in `also_known_as`, and menu search finds the item by either one (see "Search by the website's name" below).
  - **Price: the mobile price** whenever it has one. When the web price differs it's kept in the file as `web_price_cents`, for reference; the importer ignores it.

Matching:

- **Locations and stations** by name, through `data/merge/stations.json` (e.g. web "Wolftown Latin" is mobile "Wolftown"). Mobile names are kept, so the database keeps the same location and station ids.
- **Items**, within a station: the same name ignoring case, punctuation and "&"/"and"; or the same name ignoring a trailing count "(2)", plurals, spaces and word order ("Handpie" = "Hand Pie", "Pepperoni Personal Pizza" = "Personal Pepperoni Pizza").
- **Close names** ("Chicken Udon Stir Fry" / "Chicken Udon Stir Fry Bowl") are never merged automatically. They're listed in `data/merge/review.json`: set `"same"` to `true` (one item) or `false` (two items) and run the merge again. Until then they stay two items.

**Search by the website's name.** A matched item keeps the mobile name, and the importer stores the web's official name on the food as `also_known_as` (in the model and `db/validators/Foods.json`, not yet in the schema doc). `/api/menus/search` matches keywords against it too, and a result found that way has `matchedName` set to the website name. The app shows that as "Did you mean Boba Oatmilk Tea?" when a student searched "Oat Milk Tea Boba". Because the stored name is the mobile one, the importer still matches items that were imported from the mobile data, so ids are kept.

Other details:

- **Meal periods**: one period as is, lunch + dinner as `lunch/dinner`, anything else served at several meals as `all`. Mobile-only items stay `unknown`.
- **Nutrition** uses the scraper's own conversion, which leaves out nutrition pages whose calories disagree with the menu (146 items keep only their calories). The nutrition page's published allergen and diet labels are added to the menu icons.
- **The same food at several meals** in one web station (e.g. breakfast without a price, lunch with one) is kept once, with every meal period and the priced copy's numbers.
- **Hours**: the web's one captured day is used for every day, until it captures more days.
- **No price** in either source: the menu item is stored without a price (the API shows `null`).

Then import (this writes to the database in `MONGODB_DB`):

```bash
npm run data:merge
npm run db:import -- data/merged
```

The importer, for combined files, also takes `db_nutrition`, `ingredients`, `meal_period`, `beverage`, `also_known_as` and `price_cents: null`; values in the file replace the stored ones. As before, items that disappear from the files are not deleted.

Imported into HT2_DB on 2026-12-19 (backup of the menu collections taken first). Last run: 462 items in both sources, 687 mobile-only, 668 web-only (16 locations, Cecil's at Faculty Club is new); every close name in `review.json` has been decided (153 pairs, by hand). Checked by importing the combined files into a throwaway test database (`HT2_DB_test_merge`, emptied afterwards): 1,817 items, 192 with a website name, and searching a website name finds the mobile item with `matchedName`.
