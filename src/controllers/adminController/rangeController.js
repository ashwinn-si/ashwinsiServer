const portfolioModel = require("../../models/portfolioModel");
const { multiDayRangeUtils } = require("../../utils/dateRangeUtils");
const dailyCountUtils = require("../../utils/dailyCountUtils");

const rangeController = async (req, res) => {
    try {
        const range = multiDayRangeUtils(req.query.from, req.query.to); // Expected format: YYYY-MM-DD
        if (range.error) {
            return res.status(400).send({ status: "error", message: range.error });
        }

        const data = await dailyCountUtils(portfolioModel, {}, range);

        res.status(200).send({ status: "success", data });
    } catch (e) {
        res.status(500).send({ status: "error", message: "internal server error" });
    }
};

module.exports = rangeController;
