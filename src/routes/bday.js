const express = require("express");
const { jagadishBdayController, jagadishBdayCountController, jagadishBdayDateController, jagadishBdayRangeController } = require("../controllers/bdayController/jagadishbdayController");
const { jeeviaBdayController, jeeviaBdayDateController, jeeviaBdayCountController, jeeviaBdayRangeController } = require("../controllers/bdayController/jeeviaBdayController");
const authAdmin = require("./../middlewares/authAdmin")
const router = express.Router()


router.get("/jagadish-bday", jagadishBdayController)

router.get("/jeevia-bday", jeeviaBdayController)

router.get("/jimmy/count/date", authAdmin, jagadishBdayDateController)

router.get("/jimmy/count/range", authAdmin, jagadishBdayRangeController)

router.get("/jimmy/count", authAdmin, jagadishBdayCountController)

router.get("/jeevia/count/date", authAdmin, jeeviaBdayDateController)

router.get("/jeevia/count/range", authAdmin, jeeviaBdayRangeController)

router.get("/jeevia/count", authAdmin, jeeviaBdayCountController)

module.exports = router;