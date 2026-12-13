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
const { requirePage } = authAdmin;

Router.get("/portfolio/count/date", authAdmin, requirePage("portfolio"), dateController)
Router.get("/portfolio/count/range", authAdmin, requirePage("portfolio"), rangeController)
Router.get("/count", authAdmin, requirePage("portfolio"), countController)
Router.post("/addAdmin", authRequest, addAdminController);
Router.post("/login", loginController);
Router.delete("/logout", logoutController);
module.exports = Router;