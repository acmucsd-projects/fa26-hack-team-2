// Fake "Sign in with Google" ID tokens for tests: signed with a key made here,
// which the tests hand to auth/google.js in place of Google's real keys.
// (No tests in this file; `node --test` runs it and finds none.)
const crypto = require("node:crypto");

const CLIENT_ID = "test-client.apps.googleusercontent.com";

function makeGoogleKeys(kid = "test-key") {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" };
    const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

    // An ID token like Google's; `claims` overrides the defaults.
    function sign(claims = {}, { header = {}, key = privateKey } = {}) {
        const now = Math.floor(Date.now() / 1000);
        const body = {
            iss: "https://accounts.google.com",
            aud: CLIENT_ID,
            sub: "1100000000000000001",
            email: "tester@ucsd.edu",
            email_verified: true,
            name: "Test Er",
            iat: now,
            exp: now + 3600,
            ...claims,
        };
        const unsigned = `${b64({ alg: "RS256", kid, typ: "JWT", ...header })}.${b64(body)}`;
        return `${unsigned}.${crypto.sign("RSA-SHA256", Buffer.from(unsigned), key).toString("base64url")}`;
    }

    return { keys: [jwk], sign };
}

module.exports = { CLIENT_ID, makeGoogleKeys };
