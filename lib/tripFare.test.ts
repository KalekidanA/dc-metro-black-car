import { test } from "node:test";
import assert from "node:assert/strict";
import type { PricingRules } from "./fare.ts";
import { computeTripFare, contractHoursFor, dcMinuteOfDay, suggestedMinutes } from "./tripFare.ts";

const RULES: PricingRules = {
  pointToPoint: {
    baseFare: 15, perMinute: 0.9, perMileShort: 2.85, perMileLong: 2.0, longTripMiles: 70,
    longTripTimeCap: 106.5, minimumFare: 75, vaOnlyContractHours: 1, vaOnlyMinimumFare: 85,
  },
  hourly: { rate: 95, minimumHours: 2, includedMilesPerHour: 20, extraMileRate: 3, overtimePerMinute: 0.9 },
  wait: { freeMinutes: 10, reservedWaitFee: 20, reservedFreeMinutes: 30, perMinute: 0.9, noShowRate: 0.8 },
  fees: { airportFee: 20, vaOnlyAirportFee: 10, earlyLateFee: 15, earlyLateStartMinute: 0, earlyLateEndMinute: 300 },
  limits: { confirmOverMiles: 70, maxMiles: 220 },
};

const base = {
  service_type: "point_to_point" as const, trip_area: "dc_only" as const, airport: null, reserved_wait: false,
  booked_hours: null, scheduled_pickup_at: "2026-06-10T14:00:00Z", wait_minutes: 0, overtime_minutes: 0, tolls: 0,
};

test("dcMinuteOfDay uses Washington time (EDT and EST)", () => {
  assert.equal(dcMinuteOfDay("2026-06-10T14:00:00Z"), 10 * 60); // 10:00 EDT
  assert.equal(dcMinuteOfDay("2026-01-10T05:30:00Z"), 30); // 00:30 EST
});

test("VA-only trip gets the $85 / 1-hr contract minimum and $10 airport fee", () => {
  const f = computeTripFare({ ...base, trip_area: "va_only", airport: "DCA", miles: 5, minutes: 12 }, RULES);
  assert.equal(f.kind, "pointToPoint");
  if (f.kind !== "pointToPoint") return;
  assert.equal(f.rideFare, 85);
  assert.equal(f.airportFee, 10);
  assert.equal(f.total, 95);
});

test("early/late fee from the scheduled pickup in DC time", () => {
  const f = computeTripFare({ ...base, scheduled_pickup_at: "2026-01-10T07:00:00Z", miles: 5, minutes: 12 }, RULES);
  assert.equal(f.earlyLateFee, 15); // 2:00 AM EST
});

test("hourly trip: billed hours, overtime and tolls", () => {
  const f = computeTripFare(
    { ...base, service_type: "hourly", booked_hours: 3, miles: 50, minutes: 0, overtime_minutes: 10, tolls: 4.5 },
    RULES,
  );
  assert.equal(f.kind, "hourly");
  assert.equal(f.total, 3 * 95 + 9 + 4.5);
});

test("contract hours", () => {
  assert.equal(contractHoursFor("point_to_point", "va_only", null, RULES), 1);
  assert.equal(contractHoursFor("point_to_point", "va_dc", null, RULES), 0);
  assert.equal(contractHoursFor("hourly", "va_only", 3, RULES), 3);
});

test("suggested wait / driving / overtime minutes", () => {
  const p2p = suggestedMinutes(base, "2026-06-10T14:12:00Z", "2026-06-10T14:40:00Z");
  assert.deepEqual(p2p, { wait: 12, driving: 28, overtime: 0 });
  const hourly = suggestedMinutes(
    { service_type: "hourly", scheduled_pickup_at: "2026-06-10T14:00:00Z", booked_hours: 2 },
    "2026-06-10T13:55:00Z",
    "2026-06-10T16:20:00Z",
  );
  assert.deepEqual(hourly, { wait: 0, driving: 145, overtime: 20 });
});
