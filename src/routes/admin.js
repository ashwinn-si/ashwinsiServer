const express = require("express");
const Router = express.Router();

const dateController = require("../controllers/adminController/dateController")
const rangeController = require("../controllers/adminController/rangeController")
const countController = require("../controllers/adminController/countController")
const addAdminController = require("../controllers/adminController/addAdmin")
const loginController = require("./../controllers/adminController/login")
const logoutController = require("./../controllers/adminController/logoutController")
const authRequest = require("./../middlewares/authRequest")
const authAdmin = require("./../middlewares/authAdmin")

Router.get("/portfolio/count/date", authAdmin, dateController)
Router.get("/portfolio/count/range", authAdmin, rangeController)
Router.get("/count", authAdmin, countController)
Router.post("/addAdmin", authRequest, addAdminController);
Router.post("/login", loginController);
Router.delete("/logout", logoutController);
module.exports = Router;