/**
 * Earnings and mileage summaries + CSV exports for /driver/earnings and the
 * inspector. Months and years are in Washington, DC time.
 */
import type { Trip } from "./trip.ts";

export type Totals = {
  trips: number;
  /** Fares excluding tolls (tolls are pass-through) and excluding tips. */
  fares: number;
  airportFees: number;
  tolls: number;
  tips: number;
  businessMiles: number;
  irsDeduction: number;
};

const ZERO: Totals = { trips: 0, fares: 0, airportFees: 0, tolls: 0, tips: 0, businessMiles: 0, irsDeduction: 0 };
const cents = (n: number) => Math.round(n * 100) / 100;

const ymFormatter = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric" });

/** { year, month (1-12) } of an ISO timestamp in Washington, DC time. */
export function dcYearMonth(iso: string): { year: number; month: number } {
  const parts = ymFormatter.formatToParts(new Date(iso));
  return {
    year: Number(parts.find((p) => p.type === "year")!.value),
    month: Number(parts.find((p) => p.type === "month")!.value),
  };
}

/** Trips that earned money: completed rides and charged no-shows. */
export function isEarning(t: Trip): boolean {
  return (t.status === "completed" || t.status === "no_show") && t.fare_total !== null;
}

function add(acc: Totals, t: Trip, irsRate: number): Totals {
  const fareTotal = t.fare_total ?? 0;
  const tolls = t.tolls ?? 0;
  const miles = t.status === "completed" ? (t.miles ?? 0) : 0;
  return {
    trips: acc.trips + 1,
    fares: cents(acc.fares + fareTotal - tolls),
    airportFees: cents(acc.airportFees + (t.status === "completed" ? (t.fare?.airportFee ?? 0) : 0)),
    tolls: cents(acc.tolls + tolls),
    tips: cents(acc.tips + (t.tip ?? 0)),
    businessMiles: Math.round((acc.businessMiles + miles) * 10) / 10,
    irsDeduction: cents((acc.businessMiles + miles) * irsRate),
  };
}

/** Monthly (index 0 = January) and yearly totals for one year. */
export function summarizeYear(trips: Trip[], year: number, irsRate: number) {
  const months: Totals[] = Array.from({ length: 12 }, () => ({ ...ZERO }));
  let total: Totals = { ...ZERO };
  for (const t of trips) {
    if (!isEarning(t)) continue;
    const when = t.pickup_at ?? t.scheduled_pickup_at;
    const ym = dcYearMonth(when);
    if (ym.year !== year) continue;
    months[ym.month - 1] = add(months[ym.month - 1], t, irsRate);
    total = add(total, t, irsRate);
  }
  return { months, total };
}

// ---- CSV ----

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  // Neutralize spreadsheet formulas (CSV injection) and quote as needed.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

const dcTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", hour12: false }) : "";

/** Full DFHV manifest CSV (one row per trip). */
export function manifestCsv(trips: Trip[]): string {
  return toCsv(
    [
      "Trip number",
      "Status",
      "Operator",
      "Pickup date/time",
      "Pickup location",
      "Drop-off date/time",
      "Drop-off location",
      "Mileage",
      "Total fare",
      "Payment method",
      "Vehicle plate",
      "Passengers",
      "Trip area",
      "Service",
      "Contract hours",
      "Booked via",
      "Booked at",
      "Arranged by",
      "Tolls",
      "Tip",
      "Airport fee",
    ],
    trips.map((t) => [
      t.trip_number,
      t.status,
      t.operator,
      dcTime(t.pickup_at ?? t.scheduled_pickup_at),
      t.pickup_address,
      dcTime(t.dropoff_at),
      t.dropoff_address,
      t.miles,
      t.fare_total,
      t.payment_method,
      t.plate,
      t.passenger_count,
      t.trip_area,
      t.service_type,
      t.contract_hours,
      t.booked_via,
      dcTime(t.booked_at),
      t.arranged_by,
      t.tolls,
      t.tip,
      t.fare?.airportFee ?? 0,
    ]),
  );
}

/** Monthly earnings CSV for one year. */
export function earningsCsv(summary: ReturnType<typeof summarizeYear>, year: number, irsRate: number): string {
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const row = (label: string, t: Totals) => [
    label,
    t.trips,
    t.fares.toFixed(2),
    t.airportFees.toFixed(2),
    t.tolls.toFixed(2),
    t.tips.toFixed(2),
    t.businessMiles.toFixed(1),
    t.irsDeduction.toFixed(2),
  ];
  return toCsv(
    ["Month", "Trips", "Fares (excl. tolls)", "Airport fees", "Tolls", "Tips", "Business miles", `IRS deduction @ $${irsRate}/mi`],
    [...summary.months.map((m, i) => row(`${names[i]} ${year}`, m)), row(`Total ${year}`, summary.total)],
  );
}
