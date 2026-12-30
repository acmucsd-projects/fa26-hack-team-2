const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const express = require("express");
const { mountFrontend } = require("../src/frontend");

const dist = fs.mkdtempSync(path.join(os.tmpdir(), "ht2-dist-"));
fs.writeFileSync(path.join(dist, "index.html"), "<!doctype html><title>app</title>");
fs.mkdirSync(path.join(dist, "assets"));
fs.writeFileSync(path.join(dist, "assets", "app.js"), "console.log(1)");

const app = express();
app.get("/api/health", (req, res) => {
    res.json({ data: { status: "ok" } });
});
mountFrontend(app, dist);

let server;
let base;

before(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

test("the app shell is served for client routes", async () => {
    for (const route of ["/", "/login", "/dashboard"]) {
        const res = await fetch(base + route);
        assert.equal(res.status, 200);
        assert.match(await res.text(), /<title>app<\/title>/);
    }
});

test("built assets are served and missing files 404", async () => {
    const asset = await fetch(base + "/assets/app.js");
    assert.equal(asset.status, 200);
    assert.equal(await asset.text(), "console.log(1)");

    const missing = await fetch(base + "/assets/missing.js");
    assert.equal(missing.status, 404);
    assert.equal(await missing.text(), "Not found");
});

test("API routes stay ahead of the app shell", async () => {
    const res = await fetch(base + "/api/health");
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { data: { status: "ok" } });
});
