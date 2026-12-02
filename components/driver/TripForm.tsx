"use client";

import { useState, type FormEvent } from "react";
import { tenant } from "@/config/tenant";
import { AddressInput, regionOf, type Location } from "@/components/AddressInput";
import { tripStatus, routeToMilesMinutes } from "@/lib/fare";
import { drivingRoute, mapsApiKey } from "@/lib/maps";
import { servedAirport, tripArea } from "@/lib/serviceArea";
import { computeTripFare, contractHoursFor } from "@/lib/tripFare";
import { AREA_LABEL, type BookedVia, type Trip, type TripAreaCode } from "@/lib/trip";
import { Banner, Field, btnGhost, btnPrimary, fromLocalInput, input, toLocalInput, usd } from "./ui";

const rules = tenant.pricing;

const BOOKED_VIA: { v: BookedVia; t: string }[] = [
  { v: "phone", t: "Phone call" },
  { v: "text", t: "Text" },
  { v: "email", t: "Email" },
  { v: "website", t: "Website request" },
  { v: "app", t: "App" },
  { v: "other", t: "Other" },
];

const num = (s: string) => (s.trim() === "" ? null : Number(s));

/**
 * Enter a trip (Kal types in phone/text/email/website bookings) or edit one
 * before pickup. The quote is computed with lib/fare.ts.
 */
export function TripForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial?: Trip;
  onSubmit: (row: Partial<Trip>) => Promise<void>;
  onCancel: () => void;
}) {
  const [arrangedBy, setArrangedBy] = useState(initial?.arranged_by ?? "");
  const [phone, setPhone] = useState(initial?.passenger_phone ?? "");
  const [email, setEmail] = useState(initial?.passenger_email ?? "");
  const [bookedVia, setBookedVia] = useState<BookedVia>(initial?.booked_via ?? "phone");
  const [status, setStatus] = useState<"requested" | "confirmed">(initial?.status === "requested" ? "requested" : "confirmed");
  const [service, setService] = useState<Trip["service_type"]>(initial?.service_type ?? "point_to_point");
  const [when, setWhen] = useState(toLocalInput(initial?.scheduled_pickup_at));
  const [pickup, setPickup] = useState<Location>({ text: initial?.pickup_address ?? "" });
  const [dropoff, setDropoff] = useState<Location>({ text: initial?.dropoff_address ?? "" });
  const [passengers, setPassengers] = useState(String(initial?.passenger_count ?? 1));
  const [hours, setHours] = useState(String(initial?.booked_hours ?? rules.hourly.minimumHours));
  const [reservedWait, setReservedWait] = useState(initial?.reserved_wait ?? false);
  const [areaChoice, setAreaChoice] = useState<TripAreaCode | "">(initial?.trip_area ?? "");
  const [airportChoice, setAirportChoice] = useState<"auto" | "DCA" | "IAD" | "none">(
    initial ? (initial.airport ?? "none") : "auto",
  );
  const [miles, setMiles] = useState(initial?.quoted_miles?.toString() ?? "");
  const [minutes, setMinutes] = useState(initial?.quoted_minutes?.toString() ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [routeMsg, setRouteMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Derived: area and airport suggestions from the addresses (driver can override).
  const suggestedArea = tripArea(regionOf(pickup), regionOf(dropoff));
  const area: TripAreaCode | "" = areaChoice || (suggestedArea !== "other" ? suggestedArea : "");
  const autoAirport = servedAirport(pickup.text) ?? servedAirport(dropoff.text);
  const airport = airportChoice === "auto" ? autoAirport : airportChoice === "none" ? null : airportChoice;
  const scheduledIso = fromLocalInput(when);
  const bookedHours = service === "hourly" ? num(hours) : null;
  const milesN = num(miles);
  const minutesN = num(minutes);

  const quote =
    area && scheduledIso && milesN !== null && (service === "hourly" || minutesN !== null)
      ? computeTripFare(
          {
            service_type: service,
            trip_area: area,
            airport,
            reserved_wait: service === "point_to_point" && reservedWait,
            booked_hours: bookedHours,
            scheduled_pickup_at: scheduledIso,
            wait_minutes: 0,
            overtime_minutes: 0,
            tolls: 0,
            miles: milesN,
            minutes: minutesN ?? 0,
          },
          rules,
        )
      : null;
  const distanceStatus = milesN !== null && service === "point_to_point" ? tripStatus(milesN, rules) : "ok";

  async function lookupRoute() {
    if (!pickup.placeId || !dropoff.placeId) {
      setRouteMsg("Pick both addresses from the suggestions first.");
      return;
    }
    setRouteMsg("Looking up the route…");
    try {
      const r = await drivingRoute(pickup.placeId, dropoff.placeId, scheduledIso ? new Date(scheduledIso) : undefined);
      const mm = routeToMilesMinutes(r.distanceMeters, r.durationSeconds);
      setMiles(String(mm.miles));
      setMinutes(String(mm.minutes));
      setRouteMsg(null);
    } catch (e) {
      setRouteMsg(e instanceof Error ? e.message : "Route lookup failed — enter miles and minutes.");
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!scheduledIso) return setError("Enter the pickup date and time.");
    if (!area) return setError("Choose the trip area.");
    if (service === "hourly" && (!bookedHours || bookedHours <= 0)) return setError("Enter the booked hours.");
    const pc = Number(passengers);
    if (!Number.isInteger(pc) || pc < 1 || pc > 4) return setError("Passengers must be 1–4.");
    if (service === "point_to_point" && !dropoff.text.trim()) return setError("Enter the drop-off address.");

    const row: Partial<Trip> = {
      status: initial && initial.status !== "requested" && initial.status !== "confirmed" ? initial.status : status,
      booked_via: bookedVia,
      arranged_by: arrangedBy.trim(),
      passenger_phone: phone.trim() || null,
      passenger_email: email.trim() || null,
      service_type: service,
      trip_area: area,
      contract_hours: contractHoursFor(service, area, bookedHours, rules),
      booked_hours: bookedHours,
      reserved_wait: service === "point_to_point" && reservedWait,
      airport,
      passenger_count: pc,
      scheduled_pickup_at: scheduledIso,
      pickup_address: pickup.text.trim(),
      dropoff_address: dropoff.text.trim() || (service === "hourly" ? "As directed" : null),
      quoted_miles: milesN,
      quoted_minutes: minutesN === null ? null : Math.round(minutesN),
      quoted_fare: quote?.total ?? null,
      // The quote breakdown; replaced by the final fare at End trip.
      fare: quote,
      notes: notes.trim() || null,
    };
    setBusy(true);
    try {
      await onSubmit(row);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the trip.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <h1 className="font-display text-2xl font-semibold">
        {initial ? `Edit ${initial.trip_number}` : "New trip"}
      </h1>

      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Service">
        {(["point_to_point", "hourly"] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={service === s}
            onClick={() => setService(s)}
            className={service === s ? btnPrimary : btnGhost}
          >
            {s === "point_to_point" ? "Metered" : "Hourly"}
          </button>
        ))}
      </div>

      <Field id="t-name" text="Passenger name (arranged by)">
        <input id="t-name" required value={arrangedBy} onChange={(e) => setArrangedBy(e.target.value)} className={input} autoComplete="off" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="t-phone" text="Phone">
          <input id="t-phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={input} />
        </Field>
        <Field id="t-pax" text="Passengers">
          <input id="t-pax" type="number" min={1} max={4} required value={passengers} onChange={(e) => setPassengers(e.target.value)} className={input} />
        </Field>
      </div>
      <Field id="t-email" text="Email (for the receipt)">
        <input id="t-email" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field id="t-via" text="Booked via">
          <select id="t-via" value={bookedVia} onChange={(e) => setBookedVia(e.target.value as BookedVia)} className={input}>
            {BOOKED_VIA.map((b) => (
              <option key={b.v} value={b.v}>
                {b.t}
              </option>
            ))}
          </select>
        </Field>
        {(!initial || initial.status === "requested" || initial.status === "confirmed") && (
          <Field id="t-status" text="Status">
            <select id="t-status" value={status} onChange={(e) => setStatus(e.target.value as "requested" | "confirmed")} className={input}>
              <option value="confirmed">Confirmed</option>
              <option value="requested">Requested (not yet confirmed)</option>
            </select>
          </Field>
        )}
      </div>

      <Field id="t-when" text="Pickup date & time">
        <input id="t-when" type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} className={input} />
      </Field>

      <AddressInput id="t-pickup" label="Pickup" placeholder="Address, hotel or airport" value={pickup} onChange={setPickup} required />
      <AddressInput
        id="t-dropoff"
        label={service === "hourly" ? "Drop-off (blank = as directed)" : "Drop-off"}
        placeholder="Address, hotel or airport"
        value={dropoff}
        onChange={setDropoff}
        required={service === "point_to_point"}
      />

      <div className="grid grid-cols-2 gap-3">
        <Field
          id="t-area"
          text="Trip area"
          hint={areaChoice === "" && suggestedArea === "other" ? "Couldn't tell from the addresses — choose one." : undefined}
        >
          <select id="t-area" required value={area} onChange={(e) => setAreaChoice(e.target.value as TripAreaCode)} className={input}>
            <option value="" disabled>
              Choose…
            </option>
            {(Object.keys(AREA_LABEL) as TripAreaCode[]).map((a) => (
              <option key={a} value={a}>
                {AREA_LABEL[a]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="t-airport" text="Airport">
          <select
            id="t-airport"
            value={airportChoice}
            onChange={(e) => setAirportChoice(e.target.value as typeof airportChoice)}
            className={input}
          >
            <option value="auto">Auto ({autoAirport ?? "none"})</option>
            <option value="none">None</option>
            <option value="DCA">DCA</option>
            <option value="IAD">IAD</option>
          </select>
        </Field>
      </div>

      {service === "hourly" ? (
        <div className="grid grid-cols-2 gap-3">
          <Field id="t-hours" text="Booked hours" hint={`Minimum ${rules.hourly.minimumHours}`}>
            <input id="t-hours" type="number" min={1} step={0.5} value={hours} onChange={(e) => setHours(e.target.value)} className={input} />
          </Field>
          <Field id="t-miles" text="Est. miles">
            <input id="t-miles" type="number" min={0} step={0.1} inputMode="decimal" value={miles} onChange={(e) => setMiles(e.target.value)} className={input} />
          </Field>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field id="t-miles" text="Miles">
              <input id="t-miles" type="number" min={0} step={0.1} inputMode="decimal" value={miles} onChange={(e) => setMiles(e.target.value)} className={input} />
            </Field>
            <Field id="t-minutes" text="Minutes">
              <input id="t-minutes" type="number" min={0} step={1} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} className={input} />
            </Field>
          </div>
          {mapsApiKey && (
            <button type="button" onClick={lookupRoute} className={`${btnGhost} w-full`}>
              Get miles &amp; minutes from Google
            </button>
          )}
          {routeMsg && <Banner tone="info">{routeMsg}</Banner>}
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" checked={reservedWait} onChange={(e) => setReservedWait(e.target.checked)} className="h-5 w-5 accent-gold" />
            Reserved wait (meet &amp; greet)
          </label>
        </>
      )}

      <Field id="t-notes" text="Notes (flight, sign name, etc.)">
        <textarea id="t-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={input} />
      </Field>

      {distanceStatus === "outside" && <Banner tone="error">Over {rules.limits.maxMiles} miles — outside the service radius.</Banner>}
      {distanceStatus === "confirm" && <Banner tone="warn">Long distance (over {rules.limits.confirmOverMiles} mi) — confirm the price with the passenger.</Banner>}

      <div className="rounded-md border border-black/10 bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-black/60">Quote</p>
        <p className="mt-1 font-display text-3xl font-semibold">{quote ? usd(quote.total) : "—"}</p>
        {quote?.kind === "pointToPoint" && quote.vaOnly && (
          <p className="mt-1 text-xs text-black/60">
            Virginia-only: {quote.contractHours}-hr contract, {usd(quote.minimumFare)} minimum.
          </p>
        )}
        {!quote && <p className="mt-1 text-xs text-black/50">Fill in the time, area and miles{service === "point_to_point" ? "/minutes" : ""}.</p>}
      </div>

      {error && <Banner tone="error">{error}</Banner>}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={onCancel} className={btnGhost}>
          Cancel
        </button>
        <button type="submit" disabled={busy} className={btnPrimary}>
          {busy ? "Saving…" : initial ? "Save" : "Add trip"}
        </button>
      </div>
    </form>
  );
}
