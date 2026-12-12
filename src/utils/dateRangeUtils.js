const { IST_OFFSET } = require("./istTime");

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;

const parseDay = (value) => {
    if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
        return null;
    }

    const day = new Date(value);
    return Number.isNaN(day.getTime()) ? null : day;
};

// The instant at which that calendar day begins in India.
const startOfIstDay = (day) => new Date(`${day.toISOString().slice(0, 10)}T00:00:00${IST_OFFSET}`);

// Converts a YYYY-MM-DD string (an IST calendar day) into a [start, end) range
// so the date filter can run inside MongoDB instead of in application memory.
// Returns null when the value is not a valid calendar date.
const dateRangeUtils = (date) => {
    const day = parseDay(date);
    if (!day) {
        return null;
    }

    const start = startOfIstDay(day);
    return { start, end: new Date(start.getTime() + DAY_MS) };
};

// Converts inclusive from/to YYYY-MM-DD strings (IST days) into a [start, end) range
// plus the list of every day inside it. Returns { error } for invalid input.
const multiDayRangeUtils = (from, to) => {
    const start = parseDay(from);
    const lastDay = parseDay(to);

    if (!start || !lastDay) {
        return { error: "from and to are required in YYYY-MM-DD format" };
    }
    if (start > lastDay) {
        return { error: "from date must be before or equal to to date" };
    }

    const totalDays = Math.round((lastDay - start) / DAY_MS) + 1;
    if (totalDays > MAX_RANGE_DAYS) {
        return { error: `date range cannot exceed ${MAX_RANGE_DAYS} days` };
    }

    const days = Array.from({ length: totalDays }, (_, index) =>
        new Date(start.getTime() + index * DAY_MS).toISOString().split("T")[0]
    );

    return { start: startOfIstDay(start), end: new Date(startOfIstDay(lastDay).getTime() + DAY_MS), days };
};

module.exports = dateRangeUtils;
module.exports.multiDayRangeUtils = multiDayRangeUtils;
