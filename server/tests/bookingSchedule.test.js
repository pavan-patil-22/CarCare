import test from "node:test";
import assert from "node:assert/strict";
import { inspectionSchedule, isBookingDate } from "../utills/bookingSchedule.js";

test("inspection windows use the India calendar and exclude started slots", () => {
    const atNineIst = new Date("2026-12-09T03:30:00Z");
    const today = inspectionSchedule("2026-12-09", atNineIst);
    assert.deepEqual(today.slots.map((slot) => slot.selectable), [false, true, true]);
    const atMidnightIst = new Date("2026-12-09T18:30:00Z");
    assert.equal(inspectionSchedule(undefined, atMidnightIst).date, "2026-12-10");
    const afterLastStart = new Date("2026-12-09T09:31:00Z");
    assert.equal(inspectionSchedule(undefined, afterLastStart).earliestDate, "2026-12-10");
    assert.ok(inspectionSchedule("2026-12-09", afterLastStart).slots.every((slot) => !slot.selectable));
    assert.ok(inspectionSchedule("2026-12-10", afterLastStart).slots.every((slot) => slot.selectable));
});

test("calendar validation rejects impossible or malformed booking dates", () => {
    assert.equal(isBookingDate("2028-02-29"), true);
    assert.equal(isBookingDate("2026-02-29"), false);
    assert.equal(isBookingDate("2026-12-32"), false);
    assert.equal(isBookingDate("2026-1-01"), false);
    assert.equal(isBookingDate(["2026-12-09"]), false);
});
