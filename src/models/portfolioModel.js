const mongoose = require("mongoose")

const portfolioSchema = new mongoose.Schema({
    text : "String"

},{
    timestamps : true
})

portfolioSchema.index({ createdAt: 1 })

const portfolioModel = mongoose.model("portfolio", portfolioSchema)

module.exports = portfolioModel