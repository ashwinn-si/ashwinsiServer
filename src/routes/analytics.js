const express = require("express");
const router = express.Router();

const authAdmin = require("./../middlewares/authAdmin")
const { 
  addAnalyticDetails, 
  getAnalyticDetails,
  getAnalyticRange,
  getAnalyticOverview,
  deleteAnalyticRecord,
  getWebsites,
  addWebsite,
  addSubPages
} = require("./../controllers/analyticController/analyticController")

router.get("/add-analytics", addAnalyticDetails)
router.get("/get-analytics", authAdmin, getAnalyticDetails)
router.get("/get-analytics/range", authAdmin, getAnalyticRange)
router.get("/get-analytics/overview", authAdmin, getAnalyticOverview)
router.delete("/delete-analytics/:id", authAdmin, deleteAnalyticRecord)

router.get("/websites", getWebsites)
router.post("/websites", authAdmin, addWebsite)
router.post("/websites/:id/sub-pages", authAdmin, addSubPages)

module.exports = router;