import { test } from "node:test";
import assert from "node:assert/strict";
import { pointToPointFare, hourlyFare, type PricingRules } from "./fare.ts";
import { dfhvMissing, hasRealDestination } from "./manifest.ts";
import { addFix, haversineMiles, trackMiles, EMPTY_TRACK, type Fix } from "./gps.ts";
import { buildReceipt, fareLines } from "./receipt.ts";
import { summarizeYear, manifestCsv, earningsCsv, csvCell, dcYearMonth } from "./earnings.ts";
import type { Trip } from "./trip.ts";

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

function trip(over: Partial<Trip> = {}): Trip {
  const fare = pointToPointFare({ miles: 5, minutes: 12, airport: true, vaOnly: true }, RULES);
  return {
    id: "t1", trip_number: "AMR-2026-0001", status: "completed", booked_via: "phone",
    booked_at: "2026-03-01T15:00:00Z", arranged_by: "Jane Rider", passenger_phone: null, passenger_email: "jane@example.com",
    service_type: "point_to_point", trip_area: "va_only", contract_hours: 1, booked_hours: null, reserved_wait: false,
    airport: "DCA", passenger_count: 2, scheduled_pickup_at: "2026-03-02T14:00:00Z",
    pickup_address: "Old Town Alexandria, VA", dropoff_address: "Reagan National Airport (DCA)",
    pickup_at: "2026-03-02T14:05:00Z", dropoff_at: "2026-03-02T14:17:00Z",
    quoted_miles: 5, quoted_minutes: 12, quoted_fare: 95, miles: 5, gps_miles: 5.1, driving_minutes: 12,
    wait_minutes: 0, overtime_minutes: 0, fare, fare_total: fare.total, tolls: 0, tip: 15,
    payment_method: "card", plate: "AMRYAH", operator: "Amariah LLC (DC Metro Black Car)", notes: null,
    receipt_sent_at: null, created_at: "2026-03-01T15:00:00Z", updated_at: "2026-03-01T15:00:00Z",
    ...over,
  };
}

// ---- DFHV manifest ----

test("a complete trip has no missing DFHV items", () => {
  assert.deepEqual(dfhvMissing(trip()), []);
});

test("missing items are listed by DFHV label", () => {
  const missing = dfhvMissing(trip({ miles: null, payment_method: null, dropoff_at: null }));
  assert.deepEqual(missing, ["Pickup & drop-off date, time and location", "Mileage", "Payment method"]);
});

test("'As directed' is not a destination for the manifest", () => {
  assert.equal(hasRealDestination("As directed"), false);
  assert.equal(hasRealDestination("  as DIRECTED "), false);
  assert.equal(hasRealDestination("Union Station, DC"), true);
  assert.ok(dfhvMissing(trip({ dropoff_address: "As directed" })).includes("Pickup & drop-off date, time and location"));
});

test("zero passengers or a blank plate fail the manifest", () => {
  assert.ok(dfhvMissing(trip({ passenger_count: 0 })).includes("Number of passengers"));
  assert.ok(dfhvMissing(trip({ plate: " " })).includes("Vehicle plate"));
});

// ---- GPS ----

test("haversine: DCA to Old Town is about 4 miles as the crow flies", () => {
  const d = haversineMiles({ lat: 38.8512, lon: -77.0402 }, { lat: 38.8048, lon: -77.0469 });
  assert.ok(d > 3 && d < 3.5, String(d));
});

test("GPS track adds real movement, skips inaccurate fixes, jitter and impossible jumps", () => {
  const t0 = Date.parse("2026-03-02T14:05:00Z");
  const fix = (lat: number, lon: number, s: number, accuracy = 10): Fix => ({ lat, lon, accuracy, time: t0 + s * 1000 });
  let tr = EMPTY_TRACK;
  tr = addFix(tr, fix(38.8048, -77.0469, 0));
  tr = addFix(tr, fix(38.80481, -77.04691, 5)); // jitter (~1.4 m)
  tr = addFix(tr, fix(38.9, -77.0, 6, 10)); // ~7 mi in 1 s: glitch
  tr = addFix(tr, fix(38.81, -77.047, 60, 500)); // inaccurate
  tr = addFix(tr, fix(38.8193, -77.0469, 120)); // ~1 mi in 2 min
  assert.equal(trackMiles(tr), 1);
  assert.equal(tr.points, 2);
});

// ---- Receipt ----

test("receipt itemizes the fare, adds the tip and prints operator, plate and DFHV complaints line", () => {
  const r = buildReceipt(trip(), {
    brand: "DC Metro Black Car", operator: "Amariah LLC (DC Metro Black Car)",
    phoneDisplay: "(571) 290-1541", email: "amariahva@gmail.com", complaintsPhone: "(855) 484-4966",
  });
  assert.equal(r.total, 110); // $95 fare + $15 tip
  assert.match(r.subject, /AMR-2026-0001/);
  for (const s of ["Virginia trip minimum (1-hr contract) adjustment: $44.95", "Airport fee: $10.00", "Fare total: $95.00",
    "Gratuity: $15.00", "Total charged: $110.00", "Vehicle plate: AMRYAH", "(571) 290-1541", "(855) 484-4966",
    "Amariah LLC (DC Metro Black Car)"]) {
    assert.ok(r.text.includes(s), `missing: ${s}\n${r.text}`);
  }
  assert.ok(r.html.includes("Total charged"));
});

test("receipt lines sum to the fare total", () => {
  const f = pointToPointFare({ miles: 27, minutes: 45, airport: true, reservedWait: true, waitMinutes: 40, tolls: 6.75 }, RULES);
  const sum = fareLines(f).reduce((s, l) => s + l.amount, 0);
  assert.equal(Math.round(sum * 100) / 100, f.total);
  const h = hourlyFare({ hours: 2, miles: 55, overtimeMinutes: 15 }, RULES);
  assert.equal(Math.round(fareLines(h).reduce((s, l) => s + l.amount, 0) * 100) / 100, h.total);
});

test("receipt escapes HTML in names and refuses unfinished trips", () => {
  const r = buildReceipt(trip({ arranged_by: "<b>x</b>" }), {
    brand: "B", operator: "O", phoneDisplay: "P", email: "E", complaintsPhone: "C",
  });
  assert.ok(r.html.includes("&lt;b&gt;x&lt;/b&gt;"));
  assert.throws(() => buildReceipt(trip({ status: "in_progress" }), { brand: "", operator: "", phoneDisplay: "", email: "", complaintsPhone: "" }));
});

// ---- Earnings ----

test("dcYearMonth uses Washington, DC time (New Year's Eve 11 PM ET is still December)", () => {
  assert.deepEqual(dcYearMonth("2027-01-01T04:00:00Z"), { year: 2026, month: 12 });
  assert.deepEqual(dcYearMonth("2027-01-01T05:30:00Z"), { year: 2027, month: 1 });
});

test("year summary: completed trips and no-shows count; cancelled trips don't; IRS deduction uses the rate", () => {
  const trips = [
    trip(), // Mar: fare 95 (airport 10), tip 15, 5 mi
    trip({ id: "t2", trip_number: "AMR-2026-0002", pickup_at: "2026-03-20T14:00:00Z", tolls: 6.75, fare_total: 152.45 + 6.75, tip: 0, miles: 27,
      fare: pointToPointFare({ miles: 27, minutes: 45, airport: true, tolls: 6.75 }, RULES) }),
    trip({ id: "t3", status: "no_show", pickup_at: null, scheduled_pickup_at: "2026-04-02T14:00:00Z", fare_total: 76, tip: 0, miles: null }),
    trip({ id: "t4", status: "cancelled", fare_total: null }),
    trip({ id: "t5", pickup_at: "2025-12-31T15:00:00Z" }), // other year
  ];
  const { months, total } = summarizeYear(trips, 2026, 0.725);
  assert.equal(months[2].trips, 2);
  assert.equal(months[2].fares, 247.45); // 95 + 152.45 (tolls excluded)
  assert.equal(months[2].airportFees, 30);
  assert.equal(months[2].tolls, 6.75);
  assert.equal(months[2].tips, 15);
  assert.equal(months[2].businessMiles, 32);
  assert.equal(months[2].irsDeduction, 23.2); // 32 × 0.725
  assert.equal(months[3].trips, 1); // April no-show
  assert.equal(months[3].fares, 76);
  assert.equal(months[3].businessMiles, 0);
  assert.equal(total.trips, 3);
  assert.equal(total.fares, 323.45);
  const csv = earningsCsv({ months, total }, 2026, 0.725);
  assert.match(csv, /Mar 2026,2,247\.45,30\.00,6\.75,15\.00,32\.0,23\.20/);
  assert.match(csv, /Total 2026,3,323\.45/);
});

test("CSV escaping: quotes, commas, newlines and formula injection", () => {
  assert.equal(csvCell('He said "hi", ok'), '"He said ""hi"", ok"');
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(csvCell("-12.5"), "-12.5");
  assert.equal(csvCell(null), "");
  const csv = manifestCsv([trip()]);
  const [header, row] = csv.trim().split("\r\n");
  assert.ok(header.startsWith("Trip number,Status,Operator,Pickup date/time"));
  assert.ok(row.startsWith("AMR-2026-0001,completed,Amariah LLC (DC Metro Black Car),"));
  assert.ok(row.includes(",5,95,card,AMRYAH,2,va_only,"));
});
