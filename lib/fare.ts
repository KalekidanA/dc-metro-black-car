/**
 * Fare math. The ONLY place fares are calculated — the website quote page
 * (and later the trip app) must use these functions. Never let an AI compute
 * a fare. Pure functions, no imports, so they run under `node --test`.
 *
 * Rates are passed in (from tenant.pricing / tenant.fleet) rather than
 * imported, so the formula can be tested on its own.
 */

export type MeteredRates = {
  baseFare: number;
  perMile: number;
  perMinute: number;
  minimumFare: number;
};

export type MeteredFare = {
  miles: number;
  minutes: number;
  base: number;
  distanceCharge: number;
  timeCharge: number;
  /** base + distance + time, before the minimum is applied. */
  subtotal: number;
  minimumApplied: boolean;
  total: number;
};

export type HourlyFare = {
  requestedHours: number;
  billedHours: number;
  rate: number;
  minimumApplied: boolean;
  total: number;
};

/** Round to cents, avoiding binary float drift (e.g. 1.005). */
export function roundCents(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function assertNonNegative(name: string, n: number) {
  if (!Number.isFinite(n) || n < 0) throw new RangeError(`${name} must be a non-negative number`);
}

/** Metered point-to-point fare: base + per-mile + per-minute, with a minimum fare. Excludes tolls and gratuity. */
export function meteredFare(miles: number, minutes: number, rates: MeteredRates): MeteredFare {
  assertNonNegative("miles", miles);
  assertNonNegative("minutes", minutes);
  const base = roundCents(rates.baseFare);
  const distanceCharge = roundCents(miles * rates.perMile);
  const timeCharge = roundCents(minutes * rates.perMinute);
  const subtotal = roundCents(base + distanceCharge + timeCharge);
  const minimumApplied = subtotal < rates.minimumFare;
  return {
    miles,
    minutes,
    base,
    distanceCharge,
    timeCharge,
    subtotal,
    minimumApplied,
    total: minimumApplied ? roundCents(rates.minimumFare) : subtotal,
  };
}

/** Hourly / as-directed fare: hours (at least the minimum) × hourly rate. Excludes tolls and gratuity. */
export function hourlyFare(hours: number, rate: number, minimumHours: number): HourlyFare {
  assertNonNegative("hours", hours);
  const minimumApplied = hours < minimumHours;
  const billedHours = minimumApplied ? minimumHours : hours;
  return {
    requestedHours: hours,
    billedHours,
    rate,
    minimumApplied,
    total: roundCents(billedHours * rate),
  };
}

/** Convert a route's raw distance/duration into the miles/minutes the fare uses. */
export function routeToMilesMinutes(distanceMeters: number, durationSeconds: number) {
  return {
    miles: Math.round((distanceMeters / 1609.344) * 10) / 10,
    minutes: Math.ceil(durationSeconds / 60),
  };
}
