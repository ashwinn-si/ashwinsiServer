const mongoose = require("mongoose");
const analyticModel = require("./../../models/analyticsModel");
const websiteModel = require("./../../models/websiteModel");
const { multiDayRangeUtils } = require("./../../utils/dateRangeUtils");

const addAnalyticDetails = async (req, res) => {
  try {
    const trafficType = req.query.trafficType;

    const website = req.query.website;
    if (!website) {
      throw Error("WEBSITE NOT FOUND");
    }

    const newAnalytic = new analyticModel({
      website: website,
      trafficType: trafficType
    });

    await newAnalytic.save();

    res.status(200).json({ message: "analytics saved" })
  } catch (err) {
    res.status(500).json({ message: "internal server error" })
  }
}

const getAnalyticDetails = async (req, res) => {
  try {
    const website = req.query.website;
    const date = req.query.date; // Expected format: YYYY-MM-DD

    if (!website) {
      throw Error("WEBSITE NOT FOUND");
    }

    // Validate date format if provided
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({
        status: "error",
        message: "Invalid date format. Use YYYY-MM-DD"
      });
    }

    // Build query filter
    let query = { website: website };

    // If date is provided, filter by date
    if (date) {
      const startOfDay = new Date(date);
      const endOfDay = new Date(date);
      endOfDay.setUTCDate(endOfDay.getUTCDate() + 1);

      query.createdAt = {
        $gte: startOfDay,
        $lt: endOfDay
      };
    }

    // Get analytics data based on query
    const analyticsData = await analyticModel.find(query).select([
      "_id",
      "website",
      "trafficType",
      "createdAt"
    ]).lean();

    // Aggregate traffic types
    let trafficStats = {
      normal: 0,
      portfolio: 0,
      linkdin: 0,
      total: 0
    };

    // Process the filtered data
    const processedData = analyticsData.map((element) => {
      // Count traffic types
      if (element.trafficType) {
        // The schema stores "linkedin"; the response key keeps its existing "linkdin" spelling
        const key = element.trafficType === "linkedin" ? "linkdin" : element.trafficType;
        trafficStats[key] = (trafficStats[key] || 0) + 1;
      }
      trafficStats.total += 1;

      // Convert to IST timezone
      const createdAtIST = new Date(element.createdAt).toLocaleString(
        "en-IN",
        { timeZone: "Asia/Kolkata", hour12: false }
      );

      return {
        _id: element._id,
        website: element.website,
        trafficType: element.trafficType,
        time: createdAtIST.split(",")[1].trim().split(" ")[0],
        date: createdAtIST.split(",")[0]
      };
    });

    res.status(200).json({
      status: "success",
      website: website,
      date: date || "all dates",
      totalViews: trafficStats.total,
      trafficBreakdown: {
        normal: trafficStats.normal,
        portfolio: trafficStats.portfolio,
        linkdin: trafficStats.linkdin
      },
      analyticsData: processedData,
      count: processedData.length
    });

  } catch (err) {
    res.status(500).json({
      status: "error",
      message: err.message
    });
  }
}


const getAnalyticRange = async (req, res) => {
  try {
    const { website, from, to } = req.query; // from/to expected format: YYYY-MM-DD

    // Aggregation pipelines are not cast, so reject operator objects like website[$ne]=x
    if (!website || typeof website !== "string") {
      return res.status(400).json({ status: "error", message: "website is required" });
    }

    const range = multiDayRangeUtils(from, to);
    if (range.error) {
      return res.status(400).json({ status: "error", message: range.error });
    }

    const rows = await analyticModel.aggregate([
      {
        $match: {
          website: website,
          createdAt: { $gte: range.start, $lt: range.end }
        }
      },
      {
        $group: {
          _id: {
            day: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "UTC" } },
            trafficType: "$trafficType"
          },
          count: { $sum: 1 }
        }
      }
    ]);

    const statsByDay = new Map(range.days.map((date) => [
      date,
      { date, totalViews: 0, trafficBreakdown: { normal: 0, portfolio: 0, linkdin: 0 } }
    ]));

    rows.forEach(({ _id, count }) => {
      const stats = statsByDay.get(_id.day);
      stats.totalViews += count;
      // The schema stores "linkedin"; the response key keeps its existing "linkdin" spelling
      const key = _id.trafficType === "linkedin" ? "linkdin" : _id.trafficType;
      if (key in stats.trafficBreakdown) {
        stats.trafficBreakdown[key] += count;
      }
    });

    res.status(200).json({
      status: "success",
      website: website,
      data: range.days.map((date) => statsByDay.get(date))
    });
  } catch (err) {
    res.status(500).json({ status: "error", message: "Internal server error" });
  }
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const IST_DATE = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric"
});
const IST_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
});

const MAX_OVERVIEW_RECORDS = 1000;

// One request for a website and ALL of its sub-pages over a date range:
// site-wide hits (website=<name>), every sub-page (website=<name>_<slug>),
// per-day series, traffic mix and, for a single day, hourly counts and the raw records.
const getAnalyticOverview = async (req, res) => {
  try {
    const { website, from, to } = req.query;

    // Aggregation pipelines are not cast, so reject operator objects like website[$ne]=x
    if (!website || typeof website !== "string") {
      return res.status(400).json({ status: "error", message: "website is required" });
    }

    const range = multiDayRangeUtils(from, to);
    if (range.error) {
      return res.status(400).json({ status: "error", message: range.error });
    }

    const siteDoc = await websiteModel.findOne({ name: website }).select("subPages").lean();
    const registered = siteDoc?.subPages || [];

    // Matches `<website>` and `<website>_<slug>` (slugs are a-z, 0-9 and -)
    const match = {
      website: { $regex: `^${escapeRegExp(website)}(_[a-z0-9-]+)?$` },
      createdAt: { $gte: range.start, $lt: range.end }
    };

    const rows = await analyticModel.aggregate([
      { $match: match },
      {
        $group: {
          _id: {
            website: "$website",
            day: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "UTC" } },
            trafficType: "$trafficType"
          },
          count: { $sum: 1 }
        }
      }
    ]);

    const dayIndex = new Map(range.days.map((day, index) => [day, index]));
    const emptyBucket = () => ({
      views: 0,
      // The schema stores "linkedin"; the response key keeps its existing "linkdin" spelling
      breakdown: { normal: 0, portfolio: 0, linkdin: 0 },
      daily: new Array(range.days.length).fill(0)
    });

    const site = emptyBucket();
    const subPages = new Map(registered.map((slug) => [slug, { name: slug, registered: true, ...emptyBucket() }]));

    rows.forEach(({ _id, count }) => {
      let bucket = site;
      if (_id.website !== website) {
        const slug = _id.website.slice(website.length + 1);
        if (!subPages.has(slug)) {
          subPages.set(slug, { name: slug, registered: false, ...emptyBucket() });
        }
        bucket = subPages.get(slug);
      }

      bucket.views += count;
      bucket.daily[dayIndex.get(_id.day)] += count;
      const key = _id.trafficType === "linkedin" ? "linkdin" : _id.trafficType;
      if (key in bucket.breakdown) {
        bucket.breakdown[key] += count;
      }
    });

    const subPageList = [...subPages.values()].sort(
      (a, b) => b.views - a.views || a.name.localeCompare(b.name)
    );

    const totals = { views: site.views, breakdown: { ...site.breakdown } };
    subPageList.forEach((page) => {
      totals.views += page.views;
      Object.keys(totals.breakdown).forEach((key) => {
        totals.breakdown[key] += page.breakdown[key];
      });
    });

    const response = {
      status: "success",
      website,
      from,
      to,
      days: range.days,
      site,
      subPages: subPageList,
      totals
    };

    // A single day also gets hourly counts (IST) and the raw records for cleanup
    if (from === to) {
      const [hourRows, records] = await Promise.all([
        analyticModel.aggregate([
          { $match: match },
          {
            $group: {
              _id: {
                hour: { $hour: { date: "$createdAt", timezone: "Asia/Kolkata" } },
                isSite: { $eq: ["$website", website] }
              },
              count: { $sum: 1 }
            }
          }
        ]),
        analyticModel.find(match)
          .select(["_id", "website", "trafficType", "createdAt"])
          .sort({ createdAt: -1 })
          .limit(MAX_OVERVIEW_RECORDS)
          .lean()
      ]);

      const hourly = { site: new Array(24).fill(0), subPages: new Array(24).fill(0) };
      hourRows.forEach(({ _id, count }) => {
        hourly[_id.isSite ? "site" : "subPages"][_id.hour] += count;
      });

      response.hourly = hourly;
      response.records = records.map((record) => ({
        _id: record._id,
        website: record.website,
        trafficType: record.trafficType,
        date: IST_DATE.format(record.createdAt),
        time: IST_TIME.format(record.createdAt)
      }));
      response.recordsTruncated = totals.views > records.length;
    }

    res.status(200).json(response);
  } catch (err) {
    res.status(500).json({ status: "error", message: "Internal server error" });
  }
}

const deleteAnalyticRecord = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ status: "error", message: "ID is required" });
    }
    await analyticModel.findByIdAndDelete(id);
    res.status(200).json({ status: "success", message: "Record deleted successfully" });
  } catch (err) {
    res.status(500).json({ status: "error", message: "Internal server error" });
  }
}

const getWebsites = async (req, res) => {
  try {
    const websites = await websiteModel.find({}).sort({ createdAt: 1 }).lean();
    res.status(200).json({ status: "success", data: websites });
  } catch (err) {
    res.status(500).json({ status: "error", message: "Internal server error" });
  }
}

const SUB_PAGE_SLUG = /^[a-z0-9-]+$/;

// Returns a de-duplicated array of lowercase slugs, or null when the input is invalid
const normalizeSubPages = (input) => {
  if (input === undefined) return [];
  if (!Array.isArray(input)) return null;
  const slugs = [...new Set(input.map((s) => String(s).trim().toLowerCase()))];
  return slugs.every((s) => SUB_PAGE_SLUG.test(s)) ? slugs : null;
};

const addWebsite = async (req, res) => {
  try {
    const { name } = req.body;
    if (!name) {
      return res.status(400).json({ status: "error", message: "Website name is required" });
    }

    const subPages = normalizeSubPages(req.body.subPages);
    if (!subPages) {
      return res.status(400).json({
        status: "error",
        message: "subPages must be a list of slugs using only a-z, 0-9 and -"
      });
    }

    // The unique index on name rejects duplicates, so no existence check is needed
    const newWebsite = new websiteModel({ name, subPages });
    await newWebsite.save();
    
    res.status(201).json({ status: "success", data: newWebsite });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({ status: "error", message: "Website already exists" });
    }
    res.status(500).json({ status: "error", message: "Internal server error" });
  }
}

const addSubPages = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ status: "error", message: "Invalid website id" });
    }

    const subPages = normalizeSubPages(req.body.subPages);
    if (!subPages || subPages.length === 0) {
      return res.status(400).json({
        status: "error",
        message: "subPages must be a non-empty list of slugs using only a-z, 0-9 and -"
      });
    }

    const website = await websiteModel.findByIdAndUpdate(
      id,
      { $addToSet: { subPages: { $each: subPages } } },
      { new: true }
    ).lean();
    if (!website) {
      return res.status(404).json({ status: "error", message: "Website not found" });
    }

    res.status(200).json({ status: "success", data: website });
  } catch (err) {
    res.status(500).json({ status: "error", message: "Internal server error" });
  }
}

module.exports = {
  getAnalyticOverview,
  addSubPages,
  addAnalyticDetails,
  getAnalyticDetails, 
  getAnalyticRange,
  deleteAnalyticRecord,
  getWebsites,
  addWebsite
}