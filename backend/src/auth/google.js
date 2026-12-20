// "Sign in with Google": checks the ID token Google's button gives the page,
// with Node's built-in crypto (no extra dependency).
//
// The token is a JWT signed by Google (RS256). It is valid when:
//   - its signature matches one of Google's published keys (by "kid"),
//   - it was issued by Google ("iss") for this app ("aud" = GOOGLE_CLIENT_ID),
//   - it hasn't expired ("exp").
// We only need to know who signed in, so no Google access tokens are asked
// for or stored, and no client secret is needed.
//
// Environment:
//   GOOGLE_CLIENT_ID       the OAuth client ID (Google Cloud Console > APIs &
//                          Services > Credentials). Not a secret. Without it,
//                          Google sign-in is off.
//   GOOGLE_ALLOWED_DOMAIN  optional, e.g. "ucsd.edu": only accept emails there.
const crypto = require("node:crypto");
const { HttpError, unauthorized } = require("../utils/httpError");

const KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);
const CLOCK_SKEW_SECONDS = 60;

const clientId = () => process.env.GOOGLE_CLIENT_ID?.trim() || null;
const allowedDomain = () => process.env.GOOGLE_ALLOWED_DOMAIN?.trim().toLowerCase() || null;

// Google's public keys, cached for as long as Google's Cache-Control says.
let cache = { keys: null, until: 0 };
async function fetchGoogleKeys(now = Date.now()) {
    if (cache.keys && now < cache.until) return cache.keys;
    const res = await fetch(KEYS_URL);
    if (!res.ok) throw new Error(`Google keys request failed: ${res.status}`);
    const { keys } = await res.json();
    const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1] ?? 3600);
    cache = { keys, until: now + maxAge * 1000 };
    return keys;
}

// Tests swap this for their own keys.
let keySource = fetchGoogleKeys;
function useKeySource(source) {
    keySource = source ?? fetchGoogleKeys;
}

function decodePart(part) {
    try {
        return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    } catch {
        return null;
    }
}

// The person in a valid token: { googleId, email, emailVerified, name }.
// Throws 401 for anything else.
async function verifyGoogleIdToken(idToken, now = Date.now()) {
    const audience = clientId();
    if (!audience) throw new HttpError(503, "google_not_configured", "Google sign-in isn't set up on this server");

    const invalid = () => unauthorized("Google sign-in didn't work. Try again.");
    if (typeof idToken !== "string") throw invalid();
    const parts = idToken.split(".");
    if (parts.length !== 3) throw invalid();
    const [headerPart, payloadPart, signaturePart] = parts;
    const header = decodePart(headerPart);
    const claims = decodePart(payloadPart);
    if (!header || !claims || header.alg !== "RS256" || typeof header.kid !== "string") throw invalid();

    const jwk = (await keySource(now)).find((key) => key.kid === header.kid);
    if (!jwk) throw invalid();
    const signed = crypto.verify(
        "RSA-SHA256",
        Buffer.from(`${headerPart}.${payloadPart}`),
        crypto.createPublicKey({ key: jwk, format: "jwk" }),
        Buffer.from(signaturePart, "base64url"),
    );
    if (!signed) throw invalid();

    const seconds = Math.floor(now / 1000);
    if (!ISSUERS.has(claims.iss) || claims.aud !== audience) throw invalid();
    if (typeof claims.exp !== "number" || claims.exp + CLOCK_SKEW_SECONDS < seconds) throw invalid();
    if (typeof claims.sub !== "string" || !claims.sub || typeof claims.email !== "string") throw invalid();

    const email = claims.email.trim().toLowerCase();
    const domain = allowedDomain();
    if (domain && !email.endsWith(`@${domain}`)) {
        throw new HttpError(403, "domain_not_allowed", `Sign in with your @${domain} Google account`);
    }

    return {
        googleId: claims.sub,
        email,
        emailVerified: claims.email_verified === true || claims.email_verified === "true",
        name: typeof claims.name === "string" ? claims.name.trim() : "",
    };
}

module.exports = { verifyGoogleIdToken, useKeySource, clientId, allowedDomain };
