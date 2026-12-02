/**
 * Trip record = one row of public.trips (supabase/migrations). Field names
 * match the database columns. Type-only imports so node --test can load
 * modules that use this file.
 */
import type { HourlyFare, PointToPointFare } from "./fare.ts";

export type TripStatus = "requested" | "confirmed" | "declined" | "in_progress" | "completed" | "cancelled" | "no_show";
export type BookedVia = "phone" | "text" | "email" | "website" | "app" | "other";
export type ServiceType = "point_to_point" | "hourly";
export type TripAreaCode = "va_only" | "va_dc" | "dc_only";
export type PaymentMethod = "card" | "cash" | "zelle" | "invoice" | "app" | "other";

export type Trip = {
  id: string;
  trip_number: string;
  status: TripStatus;
  booked_via: BookedVia;
  booked_at: string;
  arranged_by: string;
  passenger_phone: string | null;
  passenger_email: string | null;
  service_type: ServiceType;
  trip_area: TripAreaCode;
  contract_hours: number;
  booked_hours: number | null;
  reserved_wait: boolean;
  airport: "DCA" | "IAD" | null;
  passenger_count: number;
  scheduled_pickup_at: string;
  pickup_address: string;
  dropoff_address: string | null;
  pickup_at: string | null;
  dropoff_at: string | null;
  quoted_miles: number | null;
  quoted_minutes: number | null;
  quoted_fare: number | null;
  miles: number | null;
  gps_miles: number | null;
  driving_minutes: number | null;
  wait_minutes: number;
  overtime_minutes: number;
  fare: PointToPointFare | HourlyFare | null;
  fare_total: number | null;
  tolls: number;
  tip: number;
  payment_method: PaymentMethod | null;
  plate: string;
  operator: string;
  notes: string | null;
  receipt_sent_at: string | null;
  created_at: string;
  updated_at: string;
};

export const STATUS_LABEL: Record<TripStatus, string> = {
  requested: "Requested",
  confirmed: "Confirmed",
  declined: "Declined",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
};

export const AREA_LABEL: Record<TripAreaCode, string> = {
  va_only: "Virginia only",
  va_dc: "DC ↔ Virginia",
  dc_only: "DC only",
};

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  card: "Card",
  cash: "Cash",
  zelle: "Zelle",
  invoice: "Invoice",
  app: "App",
  other: "Other",
};

/** Numeric columns arrive from PostgREST as strings for numeric(…) types; normalize them. */
export function normalizeTrip(row: Record<string, unknown>): Trip {
  const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
  return {
    ...(row as Trip),
    contract_hours: num(row.contract_hours) ?? 0,
    booked_hours: num(row.booked_hours),
    quoted_miles: num(row.quoted_miles),
    quoted_minutes: num(row.quoted_minutes),
    quoted_fare: num(row.quoted_fare),
    miles: num(row.miles),
    gps_miles: num(row.gps_miles),
    driving_minutes: num(row.driving_minutes),
    wait_minutes: num(row.wait_minutes) ?? 0,
    overtime_minutes: num(row.overtime_minutes) ?? 0,
    fare_total: num(row.fare_total),
    tolls: num(row.tolls) ?? 0,
    tip: num(row.tip) ?? 0,
    passenger_count: num(row.passenger_count) ?? 1,
  };
}
