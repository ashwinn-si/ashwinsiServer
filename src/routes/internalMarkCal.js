const express = require("express");
const router = express.Router();

const internalMarkModel = require("../models/internalMark")

const addMarkController = require("../controllers/internalMarkController/addMark")
const dateController = require("./../controllers/internalMarkController/dateController")
const rangeController = require("./../controllers/internalMarkController/rangeController")
const backfillNewFields = require("../controllers/internalMarkController/backfillNewFields")

const authAdmin = require("./../middlewares/authAdmin")
const { requirePage } = authAdmin;

router.post("/addMark", addMarkController)
router.post("/backfill/new-fields", backfillNewFields)

router.get("/count/date", authAdmin, requirePage("marks"), dateController);
router.get("/count/range", authAdmin, requirePage("marks"), rangeController);

router.get("/getCount", authAdmin, requirePage("marks"), async (req, res) => {
  try {
    const calCount = await internalMarkModel.countDocuments();
    const visitCount = calCount;

    res.status(200).json({
      visitCount,
      calCount
    });
  } catch (err) {
    console.log(err)
    res.status(500).json({ message: "internal server error" })
  }
})

module.exports = router