// Creates (or resets) the shared guest account, so teammates can sign in and
// see the Dashboard with data, and fills its food log with sample meals.
//
//   npm run db:seed-guest -- --db HT2_DB             # create or reset the guest account
//   npm run db:seed-guest -- --db HT2_DB --dry-run   # show what it would do, write nothing
//   npm run db:seed-guest -- --db HT2_DB --remove    # delete the guest account and its log
//
// Account: guest@example.com, name "Guest User". The password is
// GUEST_PASSWORD from .env (share it privately; never commit it).
//
// The meals are real menu items from the database, logged through the same
// code as POST /api/me/log/:date/meals (services/logService.js), so prices,
// nutrition snapshots and day totals are exactly what the API would store.
// Dates are counted from today on campus: the past 11 days (one left empty,
// one over the $20 budget), today, and one meal planned for tomorrow.
//
// Re-running resets the account: the password is set from GUEST_PASSWORD
// again, the goals go back to the defaults, and the log is rebuilt with dates
// counted from the new today. It never touches any other account.
//
// --db is required, so the target database is always a deliberate choice.
require("dotenv").config({ quiet: true });

const { connectDB, disconnectDB } = require("../src/config/db");
const User = require("../src/models/User");
const FoodLog = require("../src/models/FoodLog");
const Food = require("../src/models/Food");
const Location = require("../src/models/Location");
const MenuItem = require("../src/models/MenuItem");
const userService = require("../src/services/userService");
const logService = require("../src/services/logService");
const { hashPassword } = require("../src/auth/password");
const { campusDate } = require("../src/services/hours");
const { addDays } = require("../src/validators/logInput");

const GUEST = { name: "Guest User", email: "guest@example.com" };

// [location, food name, servings?] per day, by days from today.
// A day with no meals is left empty on purpose.
const UNKNOWN_CALORIES = "a Pines item with unknown calories";
const PLAN = {
    "-11": [["Ocean View", "Plain Bagel"], ["Club Med", "Lilo Poke Rice Bowl"], ["Foodworx", "Banana"]],
    "-10": [["Goodys", "Egg Breakfast Burrito"], ["Canyon Vista", "Tomato Bisque"], ["64 Degrees", "Chocolate Chunk Cookie"]],
    "-9": [["Canyon Vista", "Mandarin Chicken Salad"], ["Ventanas", "Jerk Chicken Plate"]],
    "-8": [["Club Med", "Everything Bagel"], ["Pines", "Kabocha Red Curry Rice Bowl"], ["Foodworx", "Apple"]],
    "-7": [["Ocean View", "Plain Bagel"], ["Foodworx", "Caesar Salad"], ["Pines", "Vanilla Gelato"]],
    "-6": [["Goodys", "Goodys Egg Breakfast Bowl"], ["Sixth College", "Makai Poke Greens Bowl"]],
    "-5": [],
    "-4": [["Foodworx", "Banana"], ["Canyon Vista", "CV Single Smashburger"], ["Canyon Vista", "Tomato Bisque"]],
    "-3": [["Ocean View", "Plain Bagel"], ["64 Degrees", "Rainbow Roll"], ["Pines", UNKNOWN_CALORIES]],
    "-2": [["Ocean View", "Chicken Shawarma Medi Plate"], ["Sixth College", "Makai Poke Greens Bowl"]], // over budget
    "-1": [["Goodys", "Egg Breakfast Burrito"], ["Pines", "Kabocha Red Curry Rice Bowl"], ["Foodworx", "Banana", 2]],
    "0": [["Club Med", "Everything Bagel"], ["Club Med", "Lilo Poke Rice Bowl"]],
    "1": [["Pines", "Spicy Japchae Pork Belly Noodle Bowl"]], // planned
};

function parseArgs(argv) {
    const args = { db: null, dryRun: false, remove: false };
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === "--db") args.db = argv[++i];
        else if (argv[i] === "--dry-run") args.dryRun = true;
        else if (argv[i] === "--remove") args.remove = true;
        else throw new Error(`Unknown option "${argv[i]}"`);
    }
    if (!args.db) throw new Error("Pass --db <name> (for example --db HT2_DB), so the target database is a deliberate choice.");
    return args;
}

// One menu item: the food with this name at this location.
async function findMenuItem(locationName, foodName) {
    const location = await Location.findOne({ name: locationName }, { _id: 1 }).lean();
    if (!location) throw new Error(`No location named "${locationName}"`);
    if (foodName === UNKNOWN_CALORIES) {
        const items = await MenuItem.find({ loc_id: location._id, price: { $gt: 0 } }, { food_id: 1, price: 1 }).lean();
        const foods = await Food.find({ _id: { $in: items.map((i) => i.food_id) }, "nutrition.calorie": { $exists: false }, beverage: false }, { name: 1 })
            .sort({ name: 1 })
            .lean();
        if (!foods.length) throw new Error(`No item with unknown calories at ${locationName}`);
        const item = items.find((i) => String(i.food_id) === String(foods[0]._id));
        return { id: item._id, name: foods[0].name, price: item.price, calorie: null };
    }
    const foods = await Food.find({ name: foodName }, { _id: 1, nutrition: 1 }).lean();
    const item = await MenuItem.findOne({ loc_id: location._id, food_id: { $in: foods.map((f) => f._id) } }, { food_id: 1, price: 1 }).lean();
    if (!item) throw new Error(`No "${foodName}" on the menu at ${locationName}`);
    const food = foods.find((f) => String(f._id) === String(item.food_id));
    return { id: item._id, name: foodName, price: item.price ?? null, calorie: food.nutrition?.calorie ?? null };
}

const money = (cents) => (cents == null ? "price unknown" : `$${(cents / 100).toFixed(2)}`);

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const connection = await connectDB({ dbName: args.db });
    if (connection.name !== args.db) throw new Error(`Connected to "${connection.name}", not "${args.db}"`);
    console.log(`Database "${connection.name}"${args.dryRun ? " (dry run: nothing will be written)" : ""}`);

    try {
        const existing = await User.findOne({ "contact.email": GUEST.email }).lean();
        if (existing && existing.name !== GUEST.name) {
            throw new Error(`${GUEST.email} belongs to an account named "${existing.name}", not "${GUEST.name}". Not touching it.`);
        }

        if (args.remove) {
            if (!existing) return console.log("No guest account to remove.");
            if (args.dryRun) return console.log(`Would delete the guest account (${existing._id}) and its food log.`);
            await FoodLog.deleteOne({ user_id: existing._id });
            await User.deleteOne({ _id: existing._id });
            return console.log(`Deleted the guest account (${existing._id}) and its food log.`);
        }

        const password = process.env.GUEST_PASSWORD;
        if (!password || password.length < 8) throw new Error("Set GUEST_PASSWORD (8+ characters) in .env first.");

        // Look everything up before writing anything.
        const today = campusDate();
        const days = [];
        for (const [offset, meals] of Object.entries(PLAN).sort((a, b) => Number(a[0]) - Number(b[0]))) {
            const date = addDays(today, Number(offset));
            const items = [];
            for (const [location, food, servings = 1] of meals) items.push({ ...(await findMenuItem(location, food)), location, servings });
            days.push({ date, offset: Number(offset), items });
        }

        for (const day of days) {
            const spent = day.items.reduce((sum, i) => sum + (i.price ?? 0) * i.servings, 0);
            const calories = day.items.reduce((sum, i) => sum + (i.calorie ?? 0) * i.servings, 0) / 10;
            const label = day.offset === 0 ? " (today)" : day.offset > 0 ? " (planned)" : "";
            console.log(`${day.date}${label}: ${day.items.length ? `${day.items.length} ${day.items.length === 1 ? "meal" : "meals"}, ${money(spent)}, ${Math.round(calories)} cal${spent > 2000 ? " (over the $20 budget)" : ""}` : "nothing logged"}`);
            for (const i of day.items) {
                console.log(`    ${i.servings > 1 ? `${i.servings} × ` : ""}${i.name} (${i.location}), ${money(i.price)}, ${i.calorie == null ? "calories unknown" : `${i.calorie / 10} cal`}`);
            }
        }

        if (args.dryRun) {
            console.log(existing ? `Would reset the existing guest account (${existing._id}) and rebuild its log.` : `Would create ${GUEST.email} and log the meals above.`);
            return;
        }

        let userId;
        if (existing) {
            userId = String(existing._id);
            await User.updateOne(
                { _id: existing._id },
                { $set: { password: await hashPassword(password), nutrition_goals: userService.DEFAULT_NUTRITION_GOALS, finances: { goals: userService.DEFAULT_BUDGET } } },
                { runValidators: true },
            );
            await FoodLog.deleteOne({ user_id: existing._id });
            console.log(`Reset the guest account (${userId}).`);
        } else {
            const user = await userService.register({ name: GUEST.name, email: GUEST.email, password });
            userId = String(user.id);
            console.log(`Created the guest account (${userId}).`);
        }

        let logged = 0;
        for (const day of days) {
            for (const item of day.items) {
                await logService.addMeal(userId, day.date, { menuItemId: String(item.id), servings: item.servings });
                logged++;
            }
        }
        console.log(`Logged ${logged} meals over ${days.filter((d) => d.items.length).length} days. Sign in as ${GUEST.email} with GUEST_PASSWORD.`);
    } finally {
        await disconnectDB();
    }
}

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
