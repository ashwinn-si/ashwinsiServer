const mongoose = require("mongoose");

const websiteSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        unique: true
    },
    // Optional sub-pages (slugs). Hits for a sub-page are tracked under the
    // website name `<name>_<slug>`, e.g. palakbday + jan => palakbday_jan.
    subPages: {
        type: [String],
        default: []
    }
}, {
    timestamps: true
});

const websiteModel = mongoose.model("website", websiteSchema);

module.exports = websiteModel;
