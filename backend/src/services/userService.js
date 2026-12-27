const User = require("../models/User");
const { hashPassword, verifyPassword, verifyAgainstDummy } = require("../auth/password");
const { HttpError, conflict, unauthorized } = require("../utils/httpError");

// New accounts start with the goals from the designs: 2,200 calories,
// 110 g protein, 275 g carbs, 70 g fat, and $20 a day ($140 a week).
// Stored units: tenths of a calorie, milligrams, cents.
const DEFAULT_NUTRITION_GOALS = {
    calorie: { max: 22000 },
    protein: { min: 110000 },
    carb: { max: 275000 },
    fat: { max: 70000 },
};
const DEFAULT_BUDGET = { daily: 2000, weekly: 14000 };

// API field -> stored field and how many stored units make one API unit.
const GOAL_FIELDS = {
    calories: { field: "calorie", per: 10 },
    proteinG: { field: "protein", per: 1000 },
    carbsG: { field: "carb", per: 1000 },
    fatG: { field: "fat", per: 1000 },
};
const BUDGET_FIELDS = { dailyCents: "daily", weeklyCents: "weekly", monthlyCents: "monthly", yearlyCents: "yearly" };

const scaled = (value, per) => (typeof value === "number" ? value / per : null);

// What the API sends. Never includes the password hash.
function toUserDto(doc) {
    const goals = doc.nutrition_goals ?? {};
    const budget = doc.finances?.goals ?? {};
    return {
        id: doc._id,
        name: doc.name,
        email: doc.contact?.email ?? null,
        phone: doc.contact?.phone ?? null,
        goals: Object.fromEntries(
            Object.entries(GOAL_FIELDS).map(([key, { field, per }]) => [
                key,
                { min: scaled(goals[field]?.min, per), max: scaled(goals[field]?.max, per) },
            ]),
        ),
        budget: Object.fromEntries(Object.entries(BUDGET_FIELDS).map(([key, field]) => [key, budget[field] ?? null])),
        balanceCents: doc.finances?.balance ?? null,
        diningPlan: doc.finances?.plan ?? null,
        // How this account can sign in (Settings uses it).
        signIn: { password: Boolean(doc.password), google: Boolean(doc.google_id) },
    };
}

async function register({ name, email, password, phone }) {
    const user = newUser({ name, email, phone, password: await hashPassword(password) });
    try {
        await user.save();
    } catch (error) {
        if (error.code === 11000) throw conflict("An account with that email already exists");
        throw error;
    }
    return toUserDto(user.toObject());
}

function newUser({ name, email, phone, password, googleId }) {
    return new User({
        name,
        ...(password && { password }),
        ...(googleId && { google_id: googleId }),
        contact: phone ? { email, phone } : { email },
        nutrition_goals: DEFAULT_NUTRITION_GOALS,
        finances: { goals: DEFAULT_BUDGET },
    });
}

// A Google account that just signed in (see auth/google.js), as one of ours:
//   1. the account already linked to this Google id, or
//   2. the account with the same email, now linked. Only when Google has
//      verified the email, so nobody can take over an account by putting
//      someone else's address on a Google account. A password on it keeps
//      working too.
//   3. otherwise a new account, with no password and the default goals.
async function googleSignIn({ googleId, email, emailVerified, name }) {
    if (!emailVerified) throw unauthorized("Google hasn't verified this email address yet");

    const linked = await User.findOne({ google_id: googleId }).lean();
    if (linked) return { user: toUserDto(linked), created: false };

    const byEmail = await User.findOne({ "contact.email": email }).lean();
    if (byEmail) {
        if (byEmail.google_id) throw conflict("That email's account is linked to a different Google account");
        const user = await User.findByIdAndUpdate(byEmail._id, { $set: { google_id: googleId } }, { new: true }).lean();
        return { user: toUserDto(user), created: false };
    }

    const user = newUser({ name: name || email.split("@")[0], email, googleId });
    try {
        await user.save();
    } catch (error) {
        // Two sign-ins at once: the other one made the account.
        if (error.code === 11000) {
            const made = await User.findOne({ google_id: googleId }).lean();
            if (made) return { user: toUserDto(made), created: false };
        }
        if (error.code === 121) {
            throw new HttpError(503, "google_needs_db_update", "Google sign-in needs the database's updated Users rules first (npm run db:validators)");
        }
        throw error;
    }
    return { user: toUserDto(user.toObject()), created: true };
}

async function login({ email, password }) {
    const user = await User.findOne({ "contact.email": email }).lean();
    const valid = user ? await verifyPassword(password, user.password) : await verifyAgainstDummy(password);
    if (!valid) throw unauthorized("Email or password is incorrect");
    return toUserDto(user);
}

// The stored document, for other services. 401 if the account is gone.
async function findUser(userId) {
    const user = await User.findById(userId).lean();
    if (!user) throw unauthorized("This account no longer exists. Sign in again.");
    return user;
}

async function getProfile(userId) {
    return toUserDto(await findUser(userId));
}

// `changes` comes from validators/accountInput.parseProfileUpdate.
// null clears an optional value.
async function updateProfile(userId, changes) {
    const set = {};
    const unset = {};
    const put = (path, value) => (value === null ? (unset[path] = "") : (set[path] = value));

    if (changes.name !== undefined) set.name = changes.name;
    if (changes.phone !== undefined) put("contact.phone", changes.phone);
    for (const [key, ends] of Object.entries(changes.goals ?? {})) {
        const { field, per } = GOAL_FIELDS[key];
        for (const [end, value] of Object.entries(ends)) {
            put(`nutrition_goals.${field}.${end}`, value === null ? null : Math.round(value * per));
        }
    }
    for (const [key, value] of Object.entries(changes.budget ?? {})) put(`finances.goals.${BUDGET_FIELDS[key]}`, value);
    if (changes.balanceCents !== undefined) put("finances.balance", changes.balanceCents);
    if (changes.diningPlan !== undefined) put("finances.plan", changes.diningPlan);

    const update = {};
    if (Object.keys(set).length) update.$set = set;
    if (Object.keys(unset).length) update.$unset = unset;

    const user = await User.findByIdAndUpdate(userId, update, { new: true, runValidators: true }).lean();
    if (!user) throw unauthorized("This account no longer exists. Sign in again.");
    return toUserDto(user);
}

module.exports = { register, login, googleSignIn, findUser, getProfile, updateProfile, toUserDto, DEFAULT_NUTRITION_GOALS, DEFAULT_BUDGET };
