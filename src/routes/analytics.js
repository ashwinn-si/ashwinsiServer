const express = require("express");
const router = express.Router();

const authAdmin = require("./../middlewares/authAdmin")
const { requirePage } = authAdmin;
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
router.get("/get-analytics", authAdmin, requirePage("websites"), getAnalyticDetails)
router.get("/get-analytics/range", authAdmin, requirePage("websites"), getAnalyticRange)
router.get("/get-analytics/overview", authAdmin, requirePage("websites"), getAnalyticOverview)
router.delete("/delete-analytics/:id", authAdmin, requirePage("websites"), deleteAnalyticRecord)

router.get("/websites", getWebsites)
router.post("/websites", authAdmin, requirePage("websites"), addWebsite)
router.post("/websites/:id/sub-pages", authAdmin, requirePage("websites"), addSubPages)

module.exports = router;