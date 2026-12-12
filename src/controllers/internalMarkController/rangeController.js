const InternalMarkModel = require("../../models/internalMark");
const { multiDayRangeUtils } = require("../../utils/dateRangeUtils");
const { istDay } = require("../../utils/istTime");
const summarizeMarks = require("../../utils/internalMarkSummaryUtils");

// pt entries are only needed by the single-day view; the range report just
// needs the totals, so they are dropped to keep the payload small.
const toPtTotals = ({ criteriaTotals, withDataCount, withoutDataCount }) => ({
  criteriaTotals,
  withDataCount,
  withoutDataCount,
});

const rangeController = async (req, res) => {
  try {
    const range = multiDayRangeUtils(req.query.from, req.query.to); // Expected format: YYYY-MM-DD
    if (range.error) {
      return res.status(400).send({ status: "error", message: range.error });
    }

    const markData = await InternalMarkModel.find({
      createdAt: { $gte: range.start, $lt: range.end },
    })
      .select(["mark", "nptel", "bonus", "category", "pt1", "pt2", "pt3", "createdAt", "-_id"])
      .lean();

    const summary = summarizeMarks(markData);

    const countByDay = new Map();
    markData.forEach((element) => {
      const day = istDay(element.createdAt);
      countByDay.set(day, (countByDay.get(day) || 0) + 1);
    });

    res.status(200).send({
      status: "success",
      data: range.days.map((date) => ({ date, count: countByDay.get(date) || 0 })),
      nptelData: { pass: summary.nptel, fail: markData.length - summary.nptel },
      bonusData: { pass: summary.bonus, fail: markData.length - summary.bonus },
      markData: summary.mark,
      categoryData: summary.category,
      pt1Data: toPtTotals(summary.pt1),
      pt2Data: toPtTotals(summary.pt2),
      pt3Data: toPtTotals(summary.pt3),
      length: markData.length,
    });
  } catch (e) {
    res.status(500).send({ status: "error", message: "internal server error" });
  }
};

module.exports = rangeController;
