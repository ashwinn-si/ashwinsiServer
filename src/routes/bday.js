const express = require("express");
const { jagadishBdayController, jagadishBdayCountController, jagadishBdayDateController, jagadishBdayRangeController } = require("../controllers/bdayController/jagadishbdayController");
const { jeeviaBdayController, jeeviaBdayDateController, jeeviaBdayCountController, jeeviaBdayRangeController } = require("../controllers/bdayController/jeeviaBdayController");
const authAdmin = require("./../middlewares/authAdmin")
const { requirePage } = authAdmin;
const router = express.Router()


router.get("/jagadish-bday", jagadishBdayController)

router.get("/jeevia-bday", jeeviaBdayController)

router.get("/jimmy/count/date", authAdmin, requirePage("lux"), jagadishBdayDateController)

router.get("/jimmy/count/range", authAdmin, requirePage("lux"), jagadishBdayRangeController)

router.get("/jimmy/count", authAdmin, requirePage("lux"), jagadishBdayCountController)

router.get("/jeevia/count/date", authAdmin, requirePage("jeevia"), jeeviaBdayDateController)

router.get("/jeevia/count/range", authAdmin, requirePage("jeevia"), jeeviaBdayRangeController)

router.get("/jeevia/count", authAdmin, requirePage("jeevia"), jeeviaBdayCountController)

module.exports = router;