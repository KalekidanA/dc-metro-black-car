import { test } from "node:test";
import assert from "node:assert/strict";
import { meteredFare, hourlyFare, roundCents, routeToMilesMinutes } from "./fare.ts";

// Mirrors tenant.pricing.pointToPoint — kept literal so a config change
// that alters the published rates makes these tests fail loudly.
const RATES = { baseFare: 20, perMile: 3.25, perMinute: 0.75, minimumFare: 65 };

test("metered: base + miles + minutes above the minimum", () => {
  // DCA -> Dulles-ish: 27 mi, 35 min => 20 + 87.75 + 26.25 = 134.00
  const f = meteredFare(27, 35, RATES);
  assert.equal(f.base, 20);
  assert.equal(f.distanceCharge, 87.75);
  assert.equal(f.timeCharge, 26.25);
  assert.equal(f.subtotal, 134);
  assert.equal(f.minimumApplied, false);
  assert.equal(f.total, 134);
});

test("metered: short trip is raised to the $65 minimum", () => {
  // 5 mi, 15 min => 20 + 16.25 + 11.25 = 47.50 -> 65
  const f = meteredFare(5, 15, RATES);
  assert.equal(f.subtotal, 47.5);
  assert.equal(f.minimumApplied, true);
  assert.equal(f.total, 65);
});

test("metered: exactly at the minimum is not flagged", () => {
  // 20 + 3.25*8 + 0.75*25 = 20 + 26 + 18.75 = 64.75 (below); 20 + 3.25*8 + 0.75*26 = 65.50
  assert.equal(meteredFare(8, 26, RATES).minimumApplied, false);
  const atMin = meteredFare(0, 60, RATES); // 20 + 45 = 65
  assert.equal(atMin.subtotal, 65);
  assert.equal(atMin.minimumApplied, false);
  assert.equal(atMin.total, 65);
});

test("metered: fractional miles round to cents", () => {
  const f = meteredFare(12.3, 21, RATES); // 3.25*12.3 = 39.975 -> 39.98
  assert.equal(f.distanceCharge, 39.98);
  assert.equal(f.total, roundCents(20 + 39.98 + 15.75));
});

test("metered: rejects negative or non-finite input", () => {
  assert.throws(() => meteredFare(-1, 10, RATES), RangeError);
  assert.throws(() => meteredFare(5, Number.NaN, RATES), RangeError);
});

test("hourly: below the 2-hour minimum bills the minimum", () => {
  const f = hourlyFare(1, 95, 2);
  assert.equal(f.billedHours, 2);
  assert.equal(f.minimumApplied, true);
  assert.equal(f.total, 190);
});

test("hourly: above the minimum bills actual hours", () => {
  const f = hourlyFare(3.5, 95, 2);
  assert.equal(f.billedHours, 3.5);
  assert.equal(f.minimumApplied, false);
  assert.equal(f.total, 332.5);
});

test("routeToMilesMinutes: meters to miles (1 decimal), seconds up to whole minutes", () => {
  assert.deepEqual(routeToMilesMinutes(16093.44, 601), { miles: 10, minutes: 11 });
  assert.deepEqual(routeToMilesMinutes(0, 0), { miles: 0, minutes: 0 });
});
