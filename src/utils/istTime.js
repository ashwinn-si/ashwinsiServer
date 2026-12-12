// Every report is read in India, so a "day" runs from IST midnight to IST
// midnight and hours are IST hours. Timestamps stay stored in UTC.
const TIME_ZONE = "Asia/Kolkata";
const IST_OFFSET = "+05:30";

const timeFormat = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
const dateFormat = new Intl.DateTimeFormat("en-IN", {
    timeZone: TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric",
});
// en-CA formats as YYYY-MM-DD
const dayFormat = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric",
});

module.exports = {
    TIME_ZONE,
    IST_OFFSET,
    istTime: (date) => timeFormat.format(date),
    istDate: (date) => dateFormat.format(date),
    istDay: (date) => dayFormat.format(date),
};
