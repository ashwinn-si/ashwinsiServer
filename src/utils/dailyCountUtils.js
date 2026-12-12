const { TIME_ZONE } = require("./istTime");

const DAY_FORMAT = "%Y-%m-%d";

// Counts documents per IST day inside [start, end) with one aggregation and
// returns an entry for every day in `days`, using 0 where nothing was recorded.
// Aggregation pipelines are not cast by Mongoose, so `match` values must
// already use the schema's types.
const dailyCountUtils = async (model, match, { start, end, days }) => {
    const rows = await model.aggregate([
        { $match: { ...match, createdAt: { $gte: start, $lt: end } } },
        {
            $group: {
                _id: { $dateToString: { format: DAY_FORMAT, date: "$createdAt", timezone: TIME_ZONE } },
                count: { $sum: 1 },
            },
        },
    ]);

    const countByDay = new Map(rows.map((row) => [row._id, row.count]));
    return days.map((date) => ({ date, count: countByDay.get(date) || 0 }));
};

module.exports = dailyCountUtils;
