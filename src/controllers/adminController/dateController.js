const portfolioModel = require("../../models/portfolioModel");
const dateRangeUtils = require("../../utils/dateRangeUtils");

const dateController = async (req, res) => {
    try {
        const date = req.query.date; // Expected format: YYYY-MM-DD
        const range = dateRangeUtils(date);
        const data = range
            ? await portfolioModel
                .find({ createdAt: { $gte: range.start, $lt: range.end } })
                .select(["createdAt", "-_id"])
                .lean()
            : [];

        const filteredData = data
            .map((element) => {
                const createdAtIST = new Date(element.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour12: false });
                return { time: createdAtIST.split(",")[1].trim().split(" ")[0] }; // Return full IST time
            });

        res.status(200).send({
            status: "success",
            data: filteredData,
            length: filteredData.length,
        });
    } catch (e) {
        res.status(500).send({
            status: "error",
            error: e.message,
        });
    }
};

module.exports = dateController;
