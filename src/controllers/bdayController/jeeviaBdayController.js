const jeeviaBdayModel = require("../../models/jeeviaBdayModel")
const dateRangeUtils = require("../../utils/dateRangeUtils")
const { multiDayRangeUtils } = dateRangeUtils
const dailyCountUtils = require("../../utils/dailyCountUtils")

const jeeviaBdayController = async (req, res) => {
  await new jeeviaBdayModel().save()
  res.status(200).json({ message: "saved" })
}

const jeeviaBdayCountController = async (req, res) => {
  try {
    console.log("started to fetch")
    const count = await jeeviaBdayModel.estimatedDocumentCount();
    res.status(200).json(count);
  } catch (err) {
    res.status(500).json({ message: "internal server error" })
  }

}

const jeeviaBdayDateController = async (req, res) => {
  try {
    const date = req.query.date; // Expected format: YYYY-MM-DD
    const range = dateRangeUtils(date);
    const data = range
      ? await jeeviaBdayModel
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

const jeeviaBdayRangeController = async (req, res) => {
  try {
    const range = multiDayRangeUtils(req.query.from, req.query.to); // Expected format: YYYY-MM-DD
    if (range.error) {
      return res.status(400).send({ status: "error", message: range.error });
    }

    const data = await dailyCountUtils(jeeviaBdayModel, {}, range);

    res.status(200).send({ status: "success", data });
  } catch (e) {
    res.status(500).send({ status: "error", message: "internal server error" });
  }
};

module.exports = { jeeviaBdayController, jeeviaBdayDateController, jeeviaBdayCountController, jeeviaBdayRangeController }