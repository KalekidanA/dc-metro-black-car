/**
 * The 8 DFHV trip-manifest items. A trip can't be ended (completed) until
 * every item is present. Mirrors the dfhv_complete constraint in
 * supabase/migrations so the app and the database agree.
 */
import type { Trip } from "./trip.ts";

export type ManifestFields = Pick<
  Trip,
  | "operator"
  | "pickup_at"
  | "pickup_address"
  | "dropoff_at"
  | "dropoff_address"
  | "miles"
  | "fare_total"
  | "payment_method"
  | "plate"
  | "passenger_count"
  | "trip_number"
>;

export const DFHV_ITEMS = [
  { n: 1, key: "operator", label: "Company / operator name" },
  { n: 2, key: "pickupDropoff", label: "Pickup & drop-off date, time and location" },
  { n: 3, key: "mileage", label: "Mileage" },
  { n: 4, key: "fare", label: "Total fare" },
  { n: 5, key: "payment", label: "Payment method" },
  { n: 6, key: "plate", label: "Vehicle plate" },
  { n: 7, key: "passengers", label: "Number of passengers" },
  { n: 8, key: "tripNumber", label: "Unique trip number" },
] as const;

export type DfhvKey = (typeof DFHV_ITEMS)[number]["key"];

const filled = (s: string | null | undefined) => Boolean(s && s.trim());

/** True when the destination is a real place (not "As directed"). */
export function hasRealDestination(address: string | null | undefined): boolean {
  return filled(address) && address!.trim().toLowerCase() !== "as directed";
}

export function dfhvStatus(t: ManifestFields): Record<DfhvKey, boolean> {
  return {
    operator: filled(t.operator),
    pickupDropoff:
      Boolean(t.pickup_at) && filled(t.pickup_address) && Boolean(t.dropoff_at) && hasRealDestination(t.dropoff_address),
    mileage: t.miles !== null && t.miles !== undefined && Number.isFinite(t.miles) && t.miles >= 0,
    fare: t.fare_total !== null && t.fare_total !== undefined && Number.isFinite(t.fare_total),
    payment: Boolean(t.payment_method),
    plate: filled(t.plate),
    passengers: Number.isInteger(t.passenger_count) && t.passenger_count >= 1,
    tripNumber: filled(t.trip_number),
  };
}

/** Labels of the DFHV items still missing; empty means the trip can be ended. */
export function dfhvMissing(t: ManifestFields): string[] {
  const s = dfhvStatus(t);
  return DFHV_ITEMS.filter((i) => !s[i.key]).map((i) => i.label);
}
