const mongoose = require("mongoose")

const jeeviaBdaySchema = new mongoose.Schema({
  createdAt: {
    type: Date,
    default: Date.now
  }
})

jeeviaBdaySchema.index({ createdAt: 1 })

const jeeviaBdayModel = mongoose.model("jeeviaBdayModel", jeeviaBdaySchema)

module.exports = jeeviaBdayModel