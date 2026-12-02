/**
 * Fare for a trip record, via lib/fare.ts (the only place fares are computed).
 * Used for the quote when a trip is entered, the final fare at End trip, and
 * no-show charges. Pure; type-only imports so node --test can load it.
 */
import type { HourlyFare, PointToPointFare, PricingRules } from "./fare.ts";
import { hourlyFare, pointToPointFare } from "./fare.ts";
import type { Trip, TripAreaCode } from "./trip.ts";

export type TripFareInput = Pick<
  Trip,
  | "service_type"
  | "trip_area"
  | "airport"
  | "reserved_wait"
  | "booked_hours"
  | "scheduled_pickup_at"
  | "wait_minutes"
  | "overtime_minutes"
  | "tolls"
> & { miles: number; minutes: number };

const hmFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "numeric",
  minute: "numeric",
  hourCycle: "h23",
});

/** Minutes after midnight in Washington, DC time (for the early/late fee). */
export function dcMinuteOfDay(iso: string): number {
  const parts = hmFormatter.formatToParts(new Date(iso));
  const h = Number(parts.find((p) => p.type === "hour")!.value) % 24;
  const m = Number(parts.find((p) => p.type === "minute")!.value);
  return h * 60 + m;
}

/** Contract hours stored on the trip: VA-only point-to-point = the 1-hr contract; hourly = booked hours. */
export function contractHoursFor(
  serviceType: Trip["service_type"],
  area: TripAreaCode,
  bookedHours: number | null,
  rules: PricingRules,
): number {
  if (serviceType === "hourly") return Math.max(bookedHours ?? 0, area === "va_only" ? 1 : 0);
  return area === "va_only" ? rules.pointToPoint.vaOnlyContractHours : 0;
}

export function computeTripFare(t: TripFareInput, rules: PricingRules): PointToPointFare | HourlyFare {
  const startMinuteOfDay = dcMinuteOfDay(t.scheduled_pickup_at);
  if (t.service_type === "hourly") {
    return hourlyFare(
      {
        hours: t.booked_hours ?? rules.hourly.minimumHours,
        miles: t.miles,
        overtimeMinutes: t.overtime_minutes,
        airport: Boolean(t.airport),
        startMinuteOfDay,
        tolls: t.tolls,
      },
      rules,
    );
  }
  return pointToPointFare(
    {
      miles: t.miles,
      minutes: t.minutes,
      airport: Boolean(t.airport),
      vaOnly: t.trip_area === "va_only",
      reservedWait: t.reserved_wait,
      startMinuteOfDay,
      waitMinutes: t.wait_minutes,
      tolls: t.tolls,
    },
    rules,
  );
}

/** Whole minutes from a to b (0 if b is before a or either is missing). */
export function minutesBetween(a: string | null | undefined, b: string | null | undefined): number {
  if (!a || !b) return 0;
  return Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000));
}

/**
 * Suggested End-trip numbers from the timestamps (all editable by the driver):
 * wait = time past the booked pickup until the passenger got in;
 * driving = pickup to drop-off; overtime (hourly) = time past the booked hours.
 */
export function suggestedMinutes(t: Pick<Trip, "service_type" | "scheduled_pickup_at" | "booked_hours">, pickupAt: string, dropoffAt: string) {
  const driving = minutesBetween(pickupAt, dropoffAt);
  if (t.service_type === "hourly") {
    // Hourly time runs from the booked start (or the actual start if later).
    const start = new Date(pickupAt) > new Date(t.scheduled_pickup_at) ? pickupAt : t.scheduled_pickup_at;
    const used = minutesBetween(start, dropoffAt);
    return { wait: 0, driving, overtime: Math.max(0, used - Math.round((t.booked_hours ?? 0) * 60)) };
  }
  return { wait: minutesBetween(t.scheduled_pickup_at, pickupAt), driving, overtime: 0 };
}
