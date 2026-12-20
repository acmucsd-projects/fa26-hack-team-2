const userService = require("../services/userService");
const { parseGoogleSignIn, parseLogin, parseRegister } = require("../validators/accountInput");
const { clearSessionCookie, setSessionCookie } = require("../auth/session");
const google = require("../auth/google");

// POST /api/auth/register { name, email, password, phone? } — creates the
// account and signs it in.
async function register(req, res) {
    const user = await userService.register(parseRegister(req.body));
    setSessionCookie(res, user.id);
    res.status(201).json({ data: user });
}

// POST /api/auth/login { email, password }
async function login(req, res) {
    const user = await userService.login(parseLogin(req.body));
    setSessionCookie(res, user.id);
    res.json({ data: user });
}

// GET /api/auth/config: what the sign-in page can offer. googleClientId is
// null when Google sign-in isn't set up (no GOOGLE_CLIENT_ID).
function config(req, res) {
    res.json({ data: { googleClientId: google.clientId(), googleAllowedDomain: google.allowedDomain() } });
}

// POST /api/auth/google { credential } — signs in with Google, linking or
// creating the account (see userService.googleSignIn). 201 when it was created.
async function googleSignIn(req, res) {
    const { credential } = parseGoogleSignIn(req.body);
    const { user, created } = await userService.googleSignIn(await google.verifyGoogleIdToken(credential));
    setSessionCookie(res, user.id);
    res.status(created ? 201 : 200).json({ data: user });
}

// POST /api/auth/logout
function logout(req, res) {
    clearSessionCookie(res);
    res.json({ data: { signedOut: true } });
}

module.exports = { register, login, logout, config, googleSignIn };
