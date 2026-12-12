const test = require("node:test");
const assert = require("node:assert");
const dateRangeUtils = require("../src/utils/dateRangeUtils");
const { multiDayRangeUtils } = dateRangeUtils;
const { istDay, istTime } = require("../src/utils/istTime");

test("a day runs from IST midnight to IST midnight", () => {
    const { start, end } = dateRangeUtils("2026-12-13");
    assert.strictEqual(start.toISOString(), "2026-12-12T18:30:00.000Z");
    assert.strictEqual(end.toISOString(), "2026-12-13T18:30:00.000Z");
});

test("a range lists its calendar days and covers them in IST", () => {
    const range = multiDayRangeUtils("2026-12-11", "2026-12-13");
    assert.deepStrictEqual(range.days, ["2026-12-11", "2026-12-12", "2026-12-13"]);
    assert.strictEqual(range.start.toISOString(), "2026-12-10T18:30:00.000Z");
    assert.strictEqual(range.end.toISOString(), "2026-12-13T18:30:00.000Z");
});

test("a visit just after IST midnight belongs to the new day", () => {
    const visit = new Date("2026-12-12T18:35:00Z");
    assert.strictEqual(istDay(visit), "2026-12-13");
    assert.strictEqual(istTime(visit), "00:05:00");
});

test("invalid input is rejected", () => {
    assert.strictEqual(dateRangeUtils("13-12-2026"), null);
    assert.ok(multiDayRangeUtils("2026-12-13", "2026-12-11").error);
});
