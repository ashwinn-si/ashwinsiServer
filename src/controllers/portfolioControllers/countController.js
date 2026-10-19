const portfolioModel = require("./../../models/portfolioModel")

const countController = async (req, res) => {
    try{
        console.log("started to fetch")
        const text = "new viwer"
        const newDetails = new portfolioModel({text});
        await newDetails.save();
        const count = await portfolioModel.estimatedDocumentCount();
        res.status(200).json(count);
    }catch(err){
        res.status(500).json({message: "internal server error"})
    }
    
}

module.exports = countController