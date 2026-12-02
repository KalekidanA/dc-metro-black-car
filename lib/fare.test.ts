import { test } from "node:test";
import assert from "node:assert/strict";
import {
  pointToPointFare,
  hourlyFare,
  noShowFee,
  tripStatus,
  minuteOfDay,
  routeToMilesMinutes,
  type PricingRules,
} from "./fare.ts";

// Mirrors tenant.pricing (Rate Card "Rates" tab). Kept literal on purpose:
// changing the published rates in config without updating these tests
// should fail loudly. See docs/PROJECT_CONTEXT.md §2.
const RULES: PricingRules = {
  pointToPoint: {
    baseFare: 15,
    perMinute: 0.9,
    perMileShort: 2.85,
    perMileLong: 2.0,
    longTripMiles: 70,
    longTripTimeCap: 106.5,
    minimumFare: 75,
    vaOnlyContractHours: 1,
    vaOnlyMinimumFare: 85,
  },
  hourly: { rate: 95, minimumHours: 2, includedMilesPerHour: 20, extraMileRate: 3, overtimePerMinute: 0.9 },
  wait: { freeMinutes: 10, reservedWaitFee: 20, reservedFreeMinutes: 30, perMinute: 0.9, noShowRate: 0.8 },
  fees: { airportFee: 20, vaOnlyAirportFee: 10, earlyLateFee: 15, earlyLateStartMinute: 0, earlyLateEndMinute: 300 },
  limits: { confirmOverMiles: 70, maxMiles: 220 },
};

const p2p = (input: Parameters<typeof pointToPointFare>[0]) => pointToPointFare(input, RULES);

// ---- Rate card test cases (must match exactly) ----

test("Old Town -> DCA drop-off, 5 mi / 12 min, VA-only = $95.00 ($85 contract minimum + $10 airport)", () => {
  const f = p2p({ miles: 5, minutes: 12, airport: true, vaOnly: true });
  assert.equal(f.rideSubtotal, 40.05);
  assert.equal(f.minimumApplied, true);
  assert.equal(f.rideFare, 85);
  assert.equal(f.contractHours, 1);
  assert.equal(f.airportFee, 10);
  assert.equal(f.total, 95);
});

test("DCA -> Old Town pickup, 5 mi / 12 min, VA-only, reserved wait, rider 40 min late = $124.00", () => {
  const f = p2p({ miles: 5, minutes: 12, airport: true, vaOnly: true, reservedWait: true, waitMinutes: 40 });
  assert.equal(f.billedWaitMinutes, 10);
  assert.equal(f.waitCharge, 9);
  assert.equal(f.total, 124);
});

test("Conrad DC -> DCA, 5 mi / 15 min = $95.00 ($75 minimum + $20 airport)", () => {
  const f = p2p({ miles: 5, minutes: 15, airport: true });
  assert.equal(f.rideFare, 75);
  assert.equal(f.airportFee, 20);
  assert.equal(f.contractHours, 0);
  assert.equal(f.total, 95);
});

test("Conrad DC -> Arlington, 4 mi / 12 min = $75.00", () => {
  const f = p2p({ miles: 4, minutes: 12 });
  assert.equal(f.minimumApplied, true);
  assert.equal(f.total, 75);
});

test("downtown DC -> Dulles drop-off, 27 mi / 45 min = $152.45", () => {
  const f = p2p({ miles: 27, minutes: 45, airport: true });
  assert.equal(f.distanceCharge, 76.95);
  assert.equal(f.timeCharge, 40.5);
  assert.equal(f.rideFare, 132.45);
  assert.equal(f.total, 152.45);
});

test("Dulles -> Tysons pickup, 12 mi / 20 min, VA-only, reserved wait, rider 50 min late = $133.00", () => {
  const f = p2p({ miles: 12, minutes: 20, airport: true, vaOnly: true, reservedWait: true, waitMinutes: 50 });
  assert.equal(f.rideFare, 85);
  assert.equal(f.waitCharge, 18);
  assert.equal(f.total, 133);
});

test("Old Town -> DCA at 4:30 AM = $110.00", () => {
  const f = p2p({ miles: 5, minutes: 12, airport: true, vaOnly: true, startMinuteOfDay: minuteOfDay("04:30") });
  assert.equal(f.earlyLateFee, 15);
  assert.equal(f.total, 110);
});

test("hourly 3 h / 45 mi = $285.00", () => {
  const f = hourlyFare({ hours: 3, miles: 45 }, RULES);
  assert.equal(f.includedMiles, 60);
  assert.equal(f.extraMiles, 0);
  assert.equal(f.total, 285);
});

test("hourly 2 h / 55 mi, 15 min over = $248.50", () => {
  const f = hourlyFare({ hours: 2, miles: 55, overtimeMinutes: 15 }, RULES);
  assert.equal(f.extraMiles, 15);
  assert.equal(f.extraMileCharge, 45);
  assert.equal(f.overtimeCharge, 13.5);
  assert.equal(f.total, 248.5);
});

test("Alexandria -> Richmond, 105 mi / 120 min, VA-only = $331.50 (long-trip rate, time capped)", () => {
  const f = p2p({ miles: 105, minutes: 120, vaOnly: true });
  assert.equal(f.minimumApplied, false);
  assert.equal(f.mileRate, 2);
  assert.equal(f.timeCapped, true);
  assert.equal(f.timeCharge, 106.5);
  assert.equal(f.total, 331.5);
  assert.equal(f.status, "confirm");
});

test("DC -> Philadelphia, 139 mi / 150 min = $399.50", () => {
  const f = p2p({ miles: 139, minutes: 150 });
  assert.equal(f.total, 399.5);
  assert.equal(f.status, "confirm");
});

test("DC -> NYC, 228 mi = outside our service radius", () => {
  assert.equal(p2p({ miles: 228, minutes: 240 }).status, "outside");
});

test("no-show on the Old Town -> DCA trip = $76.00 (80%, excluding wait charges)", () => {
  assert.equal(noShowFee(p2p({ miles: 5, minutes: 12, airport: true, vaOnly: true }), RULES), 76);
  // Wait charges are excluded even if they had accrued: 80% of 85 + 10 + 20 = 92.
  assert.equal(
    noShowFee(p2p({ miles: 5, minutes: 12, airport: true, vaOnly: true, reservedWait: true, waitMinutes: 40 }), RULES),
    92,
  );
});

test("VA-only minimum is $85 (1-hour contract) vs $75 otherwise; airport fee $10 vs $20", () => {
  assert.equal(p2p({ miles: 4, minutes: 12, vaOnly: true }).total, 85);
  assert.equal(p2p({ miles: 4, minutes: 12 }).total, 75);
  // Above both minimums the VA-only flag changes nothing but the airport fee.
  assert.equal(p2p({ miles: 27, minutes: 45, airport: true, vaOnly: true }).total, 142.45);
});

// ---- Edges ----

test("70 miles exactly uses the short-trip rate with no time cap; 70.1 switches for the whole trip", () => {
  const at70 = p2p({ miles: 70, minutes: 150 });
  assert.equal(at70.mileRate, 2.85);
  assert.equal(at70.timeCapped, false);
  assert.equal(at70.timeCharge, 135);
  assert.equal(at70.status, "ok");
  const over = p2p({ miles: 70.1, minutes: 150 });
  assert.equal(over.mileRate, 2);
  assert.equal(over.distanceCharge, 140.2);
  assert.equal(over.timeCharge, 106.5);
});

test("trip status boundaries: 70 ok, 70.1 confirm, 220 confirm, 220.1 outside", () => {
  assert.equal(tripStatus(70, RULES), "ok");
  assert.equal(tripStatus(70.1, RULES), "confirm");
  assert.equal(tripStatus(220, RULES), "confirm");
  assert.equal(tripStatus(220.1, RULES), "outside");
});

test("standard pickup: 10 free wait minutes, then $0.90/min", () => {
  assert.equal(p2p({ miles: 4, minutes: 12, waitMinutes: 10 }).waitCharge, 0);
  assert.equal(p2p({ miles: 4, minutes: 12, waitMinutes: 15 }).waitCharge, 4.5);
});

test("early/late window is midnight to 5 AM (5:00 itself is not early)", () => {
  assert.equal(p2p({ miles: 4, minutes: 12, startMinuteOfDay: minuteOfDay("00:00") }).earlyLateFee, 15);
  assert.equal(p2p({ miles: 4, minutes: 12, startMinuteOfDay: minuteOfDay("04:59") }).earlyLateFee, 15);
  assert.equal(p2p({ miles: 4, minutes: 12, startMinuteOfDay: minuteOfDay("05:00") }).earlyLateFee, 0);
  assert.equal(p2p({ miles: 4, minutes: 12, startMinuteOfDay: minuteOfDay("23:59") }).earlyLateFee, 0);
  assert.equal(p2p({ miles: 4, minutes: 12, startMinuteOfDay: null }).earlyLateFee, 0);
});

test("hourly below the 2-hour minimum bills 2 hours", () => {
  const f = hourlyFare({ hours: 1 }, RULES);
  assert.equal(f.billedHours, 2);
  assert.equal(f.total, 190);
});

test("tolls are added at cost", () => {
  assert.equal(p2p({ miles: 27, minutes: 45, airport: true, tolls: 6.75 }).total, 159.2);
});

test("rejects negative or non-finite input", () => {
  assert.throws(() => p2p({ miles: -1, minutes: 10 }), RangeError);
  assert.throws(() => p2p({ miles: 5, minutes: Number.NaN }), RangeError);
  assert.throws(() => hourlyFare({ hours: -2 }, RULES), RangeError);
});

test("minuteOfDay parses HH:MM", () => {
  assert.equal(minuteOfDay("04:30"), 270);
  assert.equal(minuteOfDay("bad"), null);
});

test("routeToMilesMinutes: meters to miles (1 decimal), seconds up to whole minutes", () => {
  assert.deepEqual(routeToMilesMinutes(16093.44, 601), { miles: 10, minutes: 11 });
});
