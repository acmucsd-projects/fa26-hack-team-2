// Serves the built React app from the same origin as /api. The session cookie
// is SameSite=Lax and scoped to /api, so the browser sends it only when the
// page and the API share a host.
const path = require("path");
const express = require("express");

function mountFrontend(app, distDir) {
    app.use(express.static(distDir, { index: false }));

    app.use((req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") return next();
        if (req.path === "/api" || req.path.startsWith("/api/")) return next();
        // A missing script or stylesheet should 404, not come back as HTML.
        if (path.extname(req.path)) return res.status(404).type("txt").send("Not found");

        res.sendFile(path.join(distDir, "index.html"), (err) => {
            if (err) next(err);
        });
    });
}

module.exports = { mountFrontend };
