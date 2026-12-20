// auth/google.js: checking "Sign in with Google" ID tokens. No network or
// database: the tokens are signed with a test key (see helpers/googleToken).
const { describe, test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const google = require("../src/auth/google");
const { CLIENT_ID, makeGoogleKeys } = require("./helpers/googleToken");

describe("Google ID tokens", () => {
    const { keys, sign } = makeGoogleKeys();
    const saved = { id: process.env.GOOGLE_CLIENT_ID, domain: process.env.GOOGLE_ALLOWED_DOMAIN };

    before(() => {
        process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
        delete process.env.GOOGLE_ALLOWED_DOMAIN;
        google.useKeySource(async () => keys);
    });
    after(() => {
        google.useKeySource(null);
        for (const [name, value] of [["GOOGLE_CLIENT_ID", saved.id], ["GOOGLE_ALLOWED_DOMAIN", saved.domain]]) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    });

    const rejects = (token, status = 401) => assert.rejects(google.verifyGoogleIdToken(token), (error) => error.status === status);

    test("a valid token gives the person", async () => {
        assert.deepEqual(await google.verifyGoogleIdToken(sign({ email: "Tester@UCSD.edu" })), {
            googleId: "1100000000000000001",
            email: "tester@ucsd.edu",
            emailVerified: true,
            name: "Test Er",
        });
    });

    test("tokens for another app, from another issuer, or expired are refused", async () => {
        await rejects(sign({ aud: "someone-else.apps.googleusercontent.com" }));
        await rejects(sign({ iss: "https://evil.example.com" }));
        await rejects(sign({ exp: Math.floor(Date.now() / 1000) - 3600 }));
    });

    test("a forged or broken token is refused", async () => {
        const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
        await rejects(sign({}, { key: privateKey })); // signed with someone else's key
        await rejects(sign({}, { header: { kid: "unknown" } }));
        await rejects(sign({}, { header: { alg: "none" } }));
        const [h, , s] = sign().split(".");
        await rejects(`${h}.${Buffer.from(JSON.stringify({ sub: "x", aud: CLIENT_ID })).toString("base64url")}.${s}`);
        await rejects("not-a-token");
        await rejects(undefined);
    });

    test("GOOGLE_ALLOWED_DOMAIN limits which emails can sign in", async () => {
        process.env.GOOGLE_ALLOWED_DOMAIN = "ucsd.edu";
        try {
            assert.equal((await google.verifyGoogleIdToken(sign())).email, "tester@ucsd.edu");
            await rejects(sign({ email: "someone@gmail.com" }), 403);
            await rejects(sign({ email: "someone@notucsd.edu" }), 403);
        } finally {
            delete process.env.GOOGLE_ALLOWED_DOMAIN;
        }
    });

    test("without GOOGLE_CLIENT_ID, Google sign-in is off", async () => {
        delete process.env.GOOGLE_CLIENT_ID;
        try {
            await rejects(sign(), 503);
        } finally {
            process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
        }
    });
});
