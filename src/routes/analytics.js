const express = require("express");
const router = express.Router();

const authRequest = require("./../middlewares/authRequest")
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
router.get("/get-analytics", authRequest, getAnalyticDetails)
router.get("/get-analytics/range", authRequest, getAnalyticRange)
router.get("/get-analytics/overview", authRequest, getAnalyticOverview)
router.delete("/delete-analytics/:id", authRequest, deleteAnalyticRecord)

router.get("/websites", getWebsites)
router.post("/websites", authRequest, addWebsite)
router.post("/websites/:id/sub-pages", authRequest, addSubPages)

module.exports = router;