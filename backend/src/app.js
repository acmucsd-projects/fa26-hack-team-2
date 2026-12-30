const path = require("path");
const express = require("express");
const apiRoutes = require("./routes");
const { mountFrontend } = require("./frontend");
const { notFoundRoute, errorHandler } = require("./middleware/errorHandler");

const app = express();

// Render terminates HTTPS and forwards plain HTTP. The session cookie is
// Secure in production, and Express sets a Secure cookie only when it sees
// the request as HTTPS.
if (process.env.NODE_ENV === "production") {
    app.set("trust proxy", 1);
}

// Middleware to parse incoming JSON requests
app.use(express.json());

// All API endpoints (see src/routes/index.js)
app.use("/api", apiRoutes);

// Unknown /api paths get a JSON 404 instead of Express's HTML page
app.use("/api", notFoundRoute);

// Turns thrown errors into { error: { code, message } }
app.use(errorHandler);

// After the API, so unknown /api paths stay JSON. Development keeps using
// Vite; production (Render) serves frontend/dist from this process.
if (process.env.NODE_ENV === "production") {
    mountFrontend(app, path.join(__dirname, "../../frontend/dist"));
}

module.exports = app;
