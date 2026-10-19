const mongoose = require("mongoose")
const analyticsSchema = new mongoose.Schema({
  createdAt: {
    type: Date,
    default: Date.now
  },
  website: {
    type: String,
  },
  trafficType: {
    type: String,
    enum: ["normal", "portfolio", "linkedin"]
  }
})

analyticsSchema.index({ website: 1, createdAt: 1 })

const analyticModel = mongoose.model("analytics", analyticsSchema);

module.exports = analyticModel;