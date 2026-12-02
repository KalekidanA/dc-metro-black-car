/**
 * Fare engine. The ONLY place fares are calculated — the website quote page
 * (and later the trip app) must use these functions. Never let an AI compute
 * a fare. Rules: docs/PROJECT_CONTEXT.md §2. Numbers: tenant.pricing.
 *
 * Pure functions with no imports, so `node --test` can run them directly.
 * Rates are passed in rather than imported, so the formula is testable alone.
 */

export type PricingRules = {
  pointToPoint: {
    baseFare: number;
    perMinute: number;
    /** Per-mile rate for trips of `longTripMiles` or less. */
    perMileShort: number;
    /** Per-mile rate for the WHOLE trip when it is over `longTripMiles`. */
    perMileLong: number;
    longTripMiles: number;
    /** Time charge cap that applies only to trips over `longTripMiles`. */
    longTripTimeCap: number;
    /** Minimum for base + miles + time, before fees. */
    minimumFare: number;
    /** Virginia-only trips (pickup AND drop-off in VA): minimum is a contract of this many hours… */
    vaOnlyContractHours: number;
    /** …at this price (replaces minimumFare for VA-only trips). */
    vaOnlyMinimumFare: number;
  };
  hourly: {
    rate: number;
    minimumHours: number;
    includedMilesPerHour: number;
    extraMileRate: number;
    /** Per minute past the booked hours. */
    overtimePerMinute: number;
  };
  wait: {
    freeMinutes: number;
    reservedWaitFee: number;
    reservedFreeMinutes: number;
    perMinute: number;
    /** Share of the quoted fare (excluding wait charges) charged on a no-show or late cancellation. */
    noShowRate: number;
  };
  fees: {
    /** Flat fee on any DCA or IAD pickup or drop-off. */
    airportFee: number;
    /** Airport fee on Virginia-only trips (replaces airportFee). */
    vaOnlyAirportFee: number;
    earlyLateFee: number;
    /** Early/late window, in minutes after midnight: [start, end). Default 0–300 = midnight–5 AM. */
    earlyLateStartMinute: number;
    earlyLateEndMinute: number;
  };
  limits: {
    /** Over this many miles: "Long distance: we'll confirm", no instant booking. */
    confirmOverMiles: number;
    /** Over this many miles: outside the service radius, no booking. */
    maxMiles: number;
  };
};

export type TripStatus = "ok" | "confirm" | "outside";

export type PointToPointInput = {
  miles: number;
  minutes: number;
  /** DCA or IAD is the pickup or drop-off. */
  airport?: boolean;
  /** Pickup AND drop-off are both in Virginia (from the geocoded state). */
  vaOnly?: boolean;
  /** Rider booked the driver to wait (e.g. greet at arrivals). */
  reservedWait?: boolean;
  /** Pickup time as minutes after midnight (local), for the early/late fee. */
  startMinuteOfDay?: number | null;
  /** Minutes the driver waited past the booked pickup time (known after the trip). */
  waitMinutes?: number;
  /** Tolls at cost (known after the trip). */
  tolls?: number;
};

export type PointToPointFare = {
  kind: "pointToPoint";
  status: TripStatus;
  vaOnly: boolean;
  /** VA-only trips: contracted hours for the minimum (0 otherwise). */
  contractHours: number;
  /** The minimum used: minimumFare, or vaOnlyMinimumFare for VA-only trips. */
  minimumFare: number;
  miles: number;
  minutes: number;
  base: number;
  mileRate: number;
  distanceCharge: number;
  timeCharge: number;
  timeCapped: boolean;
  /** base + distance + time, before the minimum. */
  rideSubtotal: number;
  minimumApplied: boolean;
  /** max(rideSubtotal, the applicable minimum). */
  rideFare: number;
  airportFee: number;
  reservedWaitFee: number;
  earlyLateFee: number;
  tolls: number;
  freeWaitMinutes: number;
  billedWaitMinutes: number;
  waitCharge: number;
  total: number;
};

export type HourlyInput = {
  hours: number;
  /** Total miles driven during the booking (estimate when quoting). */
  miles?: number;
  /** Minutes past the booked hours. */
  overtimeMinutes?: number;
  airport?: boolean;
  startMinuteOfDay?: number | null;
  tolls?: number;
};

export type HourlyFare = {
  kind: "hourly";
  requestedHours: number;
  billedHours: number;
  minimumApplied: boolean;
  timeCharge: number;
  includedMiles: number;
  extraMiles: number;
  extraMileCharge: number;
  overtimeMinutes: number;
  overtimeCharge: number;
  airportFee: number;
  earlyLateFee: number;
  tolls: number;
  total: number;
};

/** Round to cents, avoiding binary float drift (e.g. 1.005). */
export function roundCents(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function nonNegative(name: string, n: number | undefined): number {
  const v = n ?? 0;
  if (!Number.isFinite(v) || v < 0) throw new RangeError(`${name} must be a non-negative number`);
  return v;
}

export function tripStatus(miles: number, rules: PricingRules): TripStatus {
  if (miles > rules.limits.maxMiles) return "outside";
  if (miles > rules.limits.confirmOverMiles) return "confirm";
  return "ok";
}

export function isEarlyLate(startMinuteOfDay: number | null | undefined, rules: PricingRules): boolean {
  if (startMinuteOfDay == null) return false;
  const { earlyLateStartMinute: s, earlyLateEndMinute: e } = rules.fees;
  return startMinuteOfDay >= s && startMinuteOfDay < e;
}

/** Minutes after midnight from "HH:MM" (24h, as <input type="time"> gives). */
export function minuteOfDay(time: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/**
 * Point-to-point (metered):
 * total = max(base + miles × mileRate + timeCharge, minimum)
 *       + airport fee + reserved wait + early/late fee + tolls + wait charge
 * Virginia-only trips: minimum = 1-hour contract ($85) and a lower airport fee ($10).
 * Returns status "outside" over the service radius; the numbers are still
 * computed but must not be shown as a bookable fare.
 */
export function pointToPointFare(input: PointToPointInput, rules: PricingRules): PointToPointFare {
  const r = rules.pointToPoint;
  const miles = nonNegative("miles", input.miles);
  const minutes = nonNegative("minutes", input.minutes);
  const waitMinutes = nonNegative("waitMinutes", input.waitMinutes);
  const tolls = roundCents(nonNegative("tolls", input.tolls));

  const long = miles > r.longTripMiles;
  const mileRate = long ? r.perMileLong : r.perMileShort;
  const base = roundCents(r.baseFare);
  const distanceCharge = roundCents(miles * mileRate);
  const rawTime = roundCents(minutes * r.perMinute);
  const timeCapped = long && rawTime > r.longTripTimeCap;
  const timeCharge = timeCapped ? roundCents(r.longTripTimeCap) : rawTime;
  const rideSubtotal = roundCents(base + distanceCharge + timeCharge);
  const vaOnly = Boolean(input.vaOnly);
  const minimumFare = vaOnly ? r.vaOnlyMinimumFare : r.minimumFare;
  const minimumApplied = rideSubtotal < minimumFare;
  const rideFare = minimumApplied ? roundCents(minimumFare) : rideSubtotal;

  const airportFee = input.airport ? (vaOnly ? rules.fees.vaOnlyAirportFee : rules.fees.airportFee) : 0;
  const reservedWaitFee = input.reservedWait ? rules.wait.reservedWaitFee : 0;
  const earlyLateFee = isEarlyLate(input.startMinuteOfDay, rules) ? rules.fees.earlyLateFee : 0;

  const freeWaitMinutes = input.reservedWait ? rules.wait.reservedFreeMinutes : rules.wait.freeMinutes;
  const billedWaitMinutes = Math.max(0, Math.ceil(waitMinutes) - freeWaitMinutes);
  const waitCharge = roundCents(billedWaitMinutes * rules.wait.perMinute);

  return {
    kind: "pointToPoint",
    status: tripStatus(miles, rules),
    vaOnly,
    contractHours: vaOnly ? r.vaOnlyContractHours : 0,
    minimumFare,
    miles,
    minutes,
    base,
    mileRate,
    distanceCharge,
    timeCharge,
    timeCapped,
    rideSubtotal,
    minimumApplied,
    rideFare,
    airportFee,
    reservedWaitFee,
    earlyLateFee,
    tolls,
    freeWaitMinutes,
    billedWaitMinutes,
    waitCharge,
    total: roundCents(rideFare + airportFee + reservedWaitFee + earlyLateFee + tolls + waitCharge),
  };
}

/**
 * Hourly / as directed: booked hours (at least the minimum) × rate, plus
 * $/min past the booked hours and $/mile beyond the included miles
 * (includedMilesPerHour × billed hours). No wait charges or reserved wait —
 * the clock is already running.
 */
export function hourlyFare(input: HourlyInput, rules: PricingRules): HourlyFare {
  const h = rules.hourly;
  const hours = nonNegative("hours", input.hours);
  const miles = nonNegative("miles", input.miles);
  const overtimeMinutes = Math.ceil(nonNegative("overtimeMinutes", input.overtimeMinutes));
  const tolls = roundCents(nonNegative("tolls", input.tolls));

  const minimumApplied = hours < h.minimumHours;
  const billedHours = minimumApplied ? h.minimumHours : hours;
  const timeCharge = roundCents(billedHours * h.rate);
  const includedMiles = billedHours * h.includedMilesPerHour;
  const extraMiles = Math.max(0, roundCents(miles - includedMiles));
  const extraMileCharge = roundCents(extraMiles * h.extraMileRate);
  const overtimeCharge = roundCents(overtimeMinutes * h.overtimePerMinute);
  const airportFee = input.airport ? rules.fees.airportFee : 0;
  const earlyLateFee = isEarlyLate(input.startMinuteOfDay, rules) ? rules.fees.earlyLateFee : 0;

  return {
    kind: "hourly",
    requestedHours: hours,
    billedHours,
    minimumApplied,
    timeCharge,
    includedMiles,
    extraMiles,
    extraMileCharge,
    overtimeMinutes,
    overtimeCharge,
    airportFee,
    earlyLateFee,
    tolls,
    total: roundCents(timeCharge + extraMileCharge + overtimeCharge + airportFee + earlyLateFee + tolls),
  };
}

/** No-show / late cancellation: a share of the quoted fare, excluding wait charges (and tolls, which aren't incurred). */
export function noShowFee(fare: PointToPointFare | HourlyFare, rules: PricingRules): number {
  const excluded = fare.tolls + (fare.kind === "pointToPoint" ? fare.waitCharge : 0);
  return roundCents((fare.total - excluded) * rules.wait.noShowRate);
}

/** Convert a route's raw distance/duration into the miles/minutes the fare uses. */
export function routeToMilesMinutes(distanceMeters: number, durationSeconds: number) {
  return {
    miles: Math.round((distanceMeters / 1609.344) * 10) / 10,
    minutes: Math.ceil(durationSeconds / 60),
  };
}
