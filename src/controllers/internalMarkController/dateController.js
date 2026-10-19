const InternalMarkModel = require("../../models/internalMark");
const dateRangeUtils = require("../../utils/dateRangeUtils");
const summarizeMarks = require("../../utils/internalMarkSummaryUtils");

const dateController = async (req, res) => {
  try {
    const date = req.query.date; // Expected format: YYYY-MM-DD
    const range = dateRangeUtils(date);
    const markData = range
      ? await InternalMarkModel.find({
        createdAt: { $gte: range.start, $lt: range.end },
      })
        .select([
          "mark",
          "nptel",
          "bonus",
          "category",
          "pt1",
          "pt2",
          "pt3",
          "createdAt",
          "-_id",
        ])
        .lean()
      : [];

    const responseMarkData = summarizeMarks(markData);

    const filteredData = markData
      .map((element) => {
        const createdAtIST = new Date(element.createdAt).toLocaleString(
          "en-IN",
          { timeZone: "Asia/Kolkata", hour12: false }
        );
        return {
          time: createdAtIST.split(",")[1].trim().split(" ")[0],
        };
      });

    res.status(200).send({
      status: "success",
      viewsData: filteredData,
      nptelData: {
        pass: responseMarkData.nptel,
        fail: filteredData.length - responseMarkData.nptel,
      },
      bonusData: {
        pass: responseMarkData.bonus,
        fail: filteredData.length - responseMarkData.bonus,
      },
      markData: responseMarkData.mark,
      categoryData: responseMarkData.category,
      pt1Data: responseMarkData.pt1,
      pt2Data: responseMarkData.pt2,
      pt3Data: responseMarkData.pt3,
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
