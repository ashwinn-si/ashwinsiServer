const mongoose = require("mongoose")

const jagadishBdaySchema = new mongoose.Schema({
  page: {
    type: String,
    default: 0
  },
  attempts: {
    type: String,
    default: 0
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
})

jagadishBdaySchema.index({ page: 1, createdAt: 1 })

const jagadishBdayModel = mongoose.model("jagadishBdayModel", jagadishBdaySchema)

module.exports = jagadishBdayModel