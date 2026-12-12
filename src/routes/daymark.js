const express = require("express");
const mongoose = require("mongoose");
const { requireProductAccess } = require("../middlewares/authAdmin");

const { ObjectId } = mongoose.Types;
const DAYMARK_DB = "daymark";

class RequestError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function id(value) {
    if (!/^[a-f0-9]{24}$/i.test(value)) throw new RequestError(400, "Invalid ID.");
    return new ObjectId(value);
}

function nameOf(value, label, maxLength) {
    const text = typeof value === "string" ? value.trim() : "";
    if (!text || [...text].length > maxLength) {
        throw new RequestError(400, `${label} must be between 1 and ${maxLength} characters.`);
    }
    return text;
}

function reminderFrom(body, reminderId = new ObjectId()) {
    const { title, hour, minute, onceAt } = body ?? {};
    if (!Number.isInteger(hour) || hour < 0 || hour > 23 ||
        !Number.isInteger(minute) || minute < 0 || minute > 59) {
        throw new RequestError(400, "Choose a valid reminder time.");
    }
    const date = onceAt === null ? null : new Date(typeof onceAt === "string" ? onceAt : NaN);
    if (date && (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now())) {
        throw new RequestError(400, "Choose a future date and time for a one-time reminder.");
    }
    return { _id: reminderId, title: nameOf(title, "Reminder title", 100), hour, minute, onceAt: date };
}

function peopleCollection(uri) {
    let connecting;
    return async () => {
        if (!uri) throw new RequestError(503, "Daymark storage is unavailable.");
        if (!connecting) {
            const connection = mongoose.createConnection(uri, { dbName: DAYMARK_DB, serverSelectionTimeoutMS: 5000 });
            connecting = connection.asPromise().then(() => connection.db.collection("people")).catch(async () => {
                try {
                    await connection.destroy();
                } finally {
                    connecting = undefined;
                }
                throw new RequestError(503, "Daymark storage is unavailable.");
            });
        }
        return connecting;
    };
}

function createDaymarkRouter(uri) {
    const getPeople = peopleCollection(uri);
    const router = express.Router();
    router.use(requireProductAccess(DAYMARK_DB));
    router.use((_req, res, next) => {
        res.set("Cache-Control", "no-store");
        next();
    });

    const handle = (handler) => async (req, res, next) => {
        try {
            await handler(req, res, await getPeople());
        } catch (error) {
            if (error instanceof RequestError) {
                return res.status(error.status).json({ message: error.message });
            }
            return next(error);
        }
    };

    function sendUpdate(res, person) {
        if (!person) throw new RequestError(404, "This person or reminder could not be found.");
        return res.json({ person });
    }

    router.get("/people", handle(async (_req, res, people) => {
        res.json({ people: await people.find().sort({ _id: 1 }).toArray() });
    }));

    router.post("/people", handle(async (req, res, people) => {
        const person = { _id: new ObjectId(), name: nameOf(req.body?.name, "Name", 50), reminders: [] };
        await people.insertOne(person);
        res.status(201).json({ person });
    }));

    router.patch("/people/:personId", handle(async (req, res, people) => {
        const person = await people.findOneAndUpdate(
            { _id: id(req.params.personId) },
            { $set: { name: nameOf(req.body?.name, "Name", 50) } },
            { returnDocument: "after" }
        );
        sendUpdate(res, person);
    }));

    router.delete("/people/:personId", handle(async (req, res, people) => {
        const result = await people.deleteOne({ _id: id(req.params.personId) });
        if (!result.deletedCount) throw new RequestError(404, "This person could not be found.");
        res.sendStatus(204);
    }));

    router.post("/people/:personId/reminders", handle(async (req, res, people) => {
        const person = await people.findOneAndUpdate(
            { _id: id(req.params.personId) },
            { $push: { reminders: reminderFrom(req.body) } },
            { returnDocument: "after" }
        );
        sendUpdate(res.status(201), person);
    }));

    router.patch("/people/:personId/reminders/:reminderId", handle(async (req, res, people) => {
        const reminderId = id(req.params.reminderId);
        const person = await people.findOneAndUpdate(
            { _id: id(req.params.personId), "reminders._id": reminderId },
            { $set: { "reminders.$": reminderFrom(req.body, reminderId) } },
            { returnDocument: "after" }
        );
        sendUpdate(res, person);
    }));

    router.delete("/people/:personId/reminders/:reminderId", handle(async (req, res, people) => {
        const reminderId = id(req.params.reminderId);
        const person = await people.findOneAndUpdate(
            { _id: id(req.params.personId), "reminders._id": reminderId },
            { $pull: { reminders: { _id: reminderId } } },
            { returnDocument: "after" }
        );
        sendUpdate(res, person);
    }));

    router.use((error, _req, res, _next) => {
        console.error("Daymark database operation failed:", error.name);
        res.status(503).json({ message: "Daymark could not reach its storage. Try again shortly." });
    });
    return router;
}

module.exports = createDaymarkRouter;
