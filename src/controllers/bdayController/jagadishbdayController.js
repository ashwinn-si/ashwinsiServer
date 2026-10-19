const jagadishBdayModel = require("../../models/jagadishBdayModel");
const dateRangeUtils = require("../../utils/dateRangeUtils");
const { multiDayRangeUtils } = dateRangeUtils;
const dailyCountUtils = require("../../utils/dailyCountUtils");

const jagadishBdayController = async (req, res) => {
  const { page, attempt = 0 } = req.query;
  await new jagadishBdayModel({
    page: page,
    attempt: attempt
  }).save()
  res.status(200).json({ message: "saved" })
}

const jagadishBdayCountController = async (req, res) => {
  try {
    console.log("started to fetch")
    const count = await jagadishBdayModel.countDocuments({ page: 1 });
    res.status(200).json(count);
  } catch (err) {
    res.status(500).json({ message: "internal server error" })
  }

}

const jagadishBdayDateController = async (req, res) => {
  try {
    const date = req.query.date; // Expected format: YYYY-MM-DD
    const range = dateRangeUtils(date);
    const data = range
      ? await jagadishBdayModel
        .find({ page: 1, createdAt: { $gte: range.start, $lt: range.end } })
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

const jagadishBdayRangeController = async (req, res) => {
  try {
    const range = multiDayRangeUtils(req.query.from, req.query.to); // Expected format: YYYY-MM-DD
    if (range.error) {
      return res.status(400).send({ status: "error", message: range.error });
    }

    // page is stored as a String and aggregation does not cast, so match "1"
    const data = await dailyCountUtils(jagadishBdayModel, { page: "1" }, range);

    res.status(200).send({ status: "success", data });
  } catch (e) {
    res.status(500).send({ status: "error", message: "internal server error" });
  }
};

module.exports = { jagadishBdayController, jagadishBdayCountController, jagadishBdayDateController, jagadishBdayRangeController }