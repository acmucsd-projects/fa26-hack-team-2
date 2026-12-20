const mongoose = require("mongoose");
const { HttpError } = require("../utils/httpError");

function sendError(res, status, code, message) {
    res.status(status).json({ error: { code, message } });
}

// Any /api path that no router handled.
function notFoundRoute(req, res) {
    sendError(res, 404, "not_found", `No route for ${req.method} ${req.originalUrl}`);
}

// Express 5 forwards errors thrown in async handlers here automatically.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
    if (err instanceof HttpError) {
        return sendError(res, err.status, err.code, err.message);
    }
    if (err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError) {
        return sendError(res, 400, "invalid_input", err.message);
    }
    // A unique index said no, e.g. an email that's already registered.
    if (err.code === 11000) {
        return sendError(res, 409, "conflict", "That already exists");
    }
    // MongoDB's $jsonSchema rules said no. For example, logging a personal
    // food in a database that doesn't have the proposed Food_Logs rules yet.
    if (err.code === 121) {
        console.error("Document failed validation:", JSON.stringify(err.errInfo?.details ?? {}).slice(0, 500));
        return sendError(res, 422, "rejected_by_database", "The database's schema rules don't allow this yet");
    }
    if (err.type === "entity.parse.failed") {
        return sendError(res, 400, "invalid_json", "Request body is not valid JSON");
    }

    console.error(err);
    sendError(res, 500, "internal", "Something went wrong");
}

module.exports = { notFoundRoute, errorHandler };
