"use client";

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { tenant } from "@/config/tenant";
import { noShowFee } from "@/lib/fare";
import { trackMiles } from "@/lib/gps";
import { DFHV_ITEMS, dfhvStatus, hasRealDestination } from "@/lib/manifest";
import { buildReceipt, fareLines } from "@/lib/receipt";
import { receiptFunctionEnabled } from "@/lib/supabase";
import { computeTripFare, suggestedMinutes } from "@/lib/tripFare";
import { AREA_LABEL, PAYMENT_LABEL, STATUS_LABEL, type PaymentMethod, type Trip } from "@/lib/trip";
import { updateTrip } from "@/lib/tripsApi";
import {
  Banner,
  Field,
  StatusChip,
  btnDanger,
  btnDark,
  btnGhost,
  btnPrimary,
  dcDateTime,
  fromLocalInput,
  input,
  toLocalInput,
  usd,
} from "./ui";
import { clearGpsTrack, useGpsTrack } from "./useGpsTrack";

const rules = tenant.pricing;
const PAYMENTS = Object.keys(PAYMENT_LABEL) as PaymentMethod[];
const num = (s: string) => (s.trim() === "" ? null : Number(s));

export const receiptBusiness = {
  brand: tenant.businessName,
  operator: tenant.records.operator,
  phoneDisplay: tenant.phone.display,
  email: tenant.email,
  complaintsPhone: tenant.records.complaintsPhone,
};

type Props = {
  trip: Trip;
  supabase: SupabaseClient;
  online: boolean;
  onChange: (t: Trip) => void;
  onEdit: () => void;
  onBack: () => void;
};

export function TripDetail({ trip, supabase, online, onChange, onEdit, onBack }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<"none" | "noShow">("none");

  async function save(patch: Partial<Trip>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await updateTrip(supabase, trip.id, patch));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  }

  const s = trip.status;
  return (
    <div className="space-y-5">
      <button type="button" onClick={onBack} className="text-sm font-semibold text-black/60">
        ← All trips
      </button>

      <div className="flex flex-wrap items-center gap-2">
        <h1 className="font-display text-2xl font-semibold">{trip.trip_number}</h1>
        <StatusChip status={s} label={STATUS_LABEL[s]} />
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-md border border-black/10 bg-white p-4 text-sm">
        <dt className="text-black/50">Passenger</dt>
        <dd className="font-semibold">{trip.arranged_by}</dd>
        {trip.passenger_phone && (
          <>
            <dt className="text-black/50">Phone</dt>
            <dd>
              <a className="text-black underline decoration-gold" href={`tel:${trip.passenger_phone}`}>
                {trip.passenger_phone}
              </a>
            </dd>
          </>
        )}
        {trip.passenger_email && (
          <>
            <dt className="text-black/50">Email</dt>
            <dd className="break-all">{trip.passenger_email}</dd>
          </>
        )}
        <dt className="text-black/50">Pickup</dt>
        <dd>
          {dcDateTime(trip.scheduled_pickup_at)}
          <br />
          {trip.pickup_address}
        </dd>
        <dt className="text-black/50">Drop-off</dt>
        <dd>{trip.dropoff_address ?? "—"}</dd>
        <dt className="text-black/50">Service</dt>
        <dd>
          {trip.service_type === "hourly" ? `Hourly · ${trip.booked_hours} h` : "Metered"} · {AREA_LABEL[trip.trip_area]}
          {trip.airport ? ` · ${trip.airport}` : ""}
          {trip.reserved_wait ? " · Reserved wait" : ""}
        </dd>
        <dt className="text-black/50">Passengers</dt>
        <dd>{trip.passenger_count}</dd>
        <dt className="text-black/50">Quote</dt>
        <dd>
          {usd(trip.quoted_fare)}
          {trip.quoted_miles !== null && ` · ${trip.quoted_miles} mi`}
          {trip.quoted_minutes !== null && trip.service_type === "point_to_point" && ` · ${trip.quoted_minutes} min`}
        </dd>
        {trip.notes && (
          <>
            <dt className="text-black/50">Notes</dt>
            <dd className="whitespace-pre-wrap">{trip.notes}</dd>
          </>
        )}
      </dl>

      {error && <Banner tone="error">{error}</Banner>}
      {!online && <Banner tone="warn">Offline — reconnect to save changes.</Banner>}

      {s === "requested" && (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" disabled={busy || !online} className={btnDanger} onClick={() => save({ status: "declined" }, "Decline this trip?")}>
            Decline
          </button>
          <button type="button" disabled={busy || !online} className={btnPrimary} onClick={() => save({ status: "confirmed" })}>
            Confirm
          </button>
        </div>
      )}

      {(s === "requested" || s === "confirmed") && (
        <button type="button" className={`${btnGhost} w-full`} onClick={onEdit}>
          Edit details
        </button>
      )}

      {s === "confirmed" && panel === "none" && (
        <div className="space-y-3">
          <button
            type="button"
            disabled={busy || !online}
            className={`${btnPrimary} w-full text-base`}
            onClick={() => save({ status: "in_progress", pickup_at: new Date().toISOString() })}
          >
            Start trip (passenger in car)
          </button>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" disabled={busy || !online} className={btnGhost} onClick={() => setPanel("noShow")}>
              No-show
            </button>
            <button
              type="button"
              disabled={busy || !online}
              className={btnDanger}
              onClick={() => save({ status: "cancelled" }, "Cancel this trip? (It stays on record as cancelled.)")}
            >
              Cancel trip
            </button>
          </div>
        </div>
      )}

      {s === "confirmed" && panel === "noShow" && (
        <NoShowPanel trip={trip} busy={busy || !online} onCancel={() => setPanel("none")} onSave={(patch) => save(patch)} />
      )}

      {s === "in_progress" && <EndTripPanel trip={trip} busy={busy || !online} onEnd={save} />}

      {s === "completed" && (
        <>
          <FinalFare trip={trip} />
          <ReceiptPanel trip={trip} supabase={supabase} online={online} onChange={onChange} />
        </>
      )}

      {s === "no_show" && (
        <Banner tone="info">
          No-show charge {usd(trip.fare_total)}
          {trip.payment_method ? ` · ${PAYMENT_LABEL[trip.payment_method]}` : ""}
        </Banner>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- */

function DfhvChecklist({ status }: { status: ReturnType<typeof dfhvStatus> }) {
  return (
    <ul className="space-y-1 text-sm" aria-label="DFHV trip record">
      {DFHV_ITEMS.map((i) => (
        <li key={i.key} className="flex items-start gap-2">
          <span aria-hidden className={status[i.key] ? "text-green-700" : "text-red-700"}>
            {status[i.key] ? "✓" : "✗"}
          </span>
          <span className={status[i.key] ? "text-black/70" : "font-semibold text-red-800"}>
            {i.n}. {i.label}
            <span className="sr-only">{status[i.key] ? " — done" : " — missing"}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function EndTripPanel({ trip, busy, onEnd }: { trip: Trip; busy: boolean; onEnd: (p: Partial<Trip>) => Promise<void> }) {
  const { track, error: gpsError } = useGpsTrack(trip.id, true);
  const gpsMiles = trackMiles(track);

  const [pickupAt, setPickupAt] = useState(toLocalInput(trip.pickup_at));
  const [dropoffAt, setDropoffAt] = useState("");
  const [dropoff, setDropoff] = useState(hasRealDestination(trip.dropoff_address) ? (trip.dropoff_address ?? "") : "");
  const [miles, setMiles] = useState("");
  const [driving, setDriving] = useState("");
  const [wait, setWait] = useState("");
  const [overtime, setOvertime] = useState("");
  const [tolls, setTolls] = useState("");
  const [tip, setTip] = useState("");
  const [payment, setPayment] = useState<PaymentMethod | "">(trip.payment_method ?? "");
  const [passengers, setPassengers] = useState(String(trip.passenger_count));
  const [invalid, setInvalid] = useState<string | null>(null);

  const nowLocal = () => toLocalInput(new Date().toISOString());
  const pickupIso = fromLocalInput(pickupAt);
  const dropoffIso = fromLocalInput(dropoffAt);
  const suggested =
    pickupIso && dropoffIso ? suggestedMinutes(trip, pickupIso, dropoffIso) : { wait: 0, driving: 0, overtime: 0 };

  // Blank fields use the suggestion (GPS miles, minutes from the times).
  const milesN = num(miles) ?? (gpsMiles > 0 ? gpsMiles : null);
  const drivingN = num(driving) ?? suggested.driving;
  const waitN = num(wait) ?? suggested.wait;
  const overtimeN = num(overtime) ?? suggested.overtime;
  const tollsN = num(tolls) ?? 0;
  const tipN = num(tip) ?? 0;
  const paxN = Number(passengers);

  const fare =
    milesN !== null && pickupIso
      ? computeTripFare(
          {
            ...trip,
            wait_minutes: Math.round(waitN),
            overtime_minutes: Math.round(overtimeN),
            tolls: tollsN,
            miles: milesN,
            minutes: Math.round(drivingN),
          },
          rules,
        )
      : null;

  const candidate: Trip = {
    ...trip,
    pickup_at: pickupIso,
    dropoff_at: dropoffIso,
    dropoff_address: dropoff.trim() || null,
    miles: milesN,
    fare_total: fare?.total ?? null,
    payment_method: payment || null,
    passenger_count: paxN,
  };
  const status = dfhvStatus(candidate);
  const missing = DFHV_ITEMS.filter((i) => !status[i.key]);

  async function end() {
    setInvalid(null);
    if (pickupIso && dropoffIso && dropoffIso < pickupIso) return setInvalid("Drop-off time is before pickup.");
    if ([milesN, drivingN, waitN, overtimeN, tollsN, tipN].some((n) => n !== null && (!Number.isFinite(n) || n < 0))) {
      return setInvalid("Numbers can't be negative.");
    }
    if (!Number.isInteger(paxN) || paxN < 1 || paxN > 4) return setInvalid("Passengers must be 1–4.");
    if (missing.length || !fare) return;
    await onEnd({
      status: "completed",
      pickup_at: pickupIso,
      dropoff_at: dropoffIso,
      dropoff_address: dropoff.trim(),
      miles: milesN,
      gps_miles: gpsMiles > 0 ? gpsMiles : null,
      driving_minutes: Math.round(drivingN),
      wait_minutes: Math.round(waitN),
      overtime_minutes: Math.round(overtimeN),
      tolls: tollsN,
      tip: tipN,
      payment_method: payment || null,
      passenger_count: paxN,
      fare,
      fare_total: fare.total,
    });
    clearGpsTrack(trip.id);
  }

  return (
    <div className="space-y-5">
      <div className="rounded-md bg-black p-4 text-ivory">
        <p className="text-xs uppercase tracking-wide text-gold">GPS miles</p>
        <p className="font-display text-4xl font-semibold">{gpsMiles.toFixed(1)}</p>
        <p className="mt-1 text-xs text-ivory/60">
          {gpsError ?? `Tracking · ${track.points} points. Keep this screen open.`}
        </p>
      </div>

      <h2 className="font-display text-xl font-semibold">End trip</h2>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="e-pickup" text="Pickup time">
          <input id="e-pickup" type="datetime-local" value={pickupAt} onChange={(e) => setPickupAt(e.target.value)} className={input} />
        </Field>
        <Field id="e-dropoff" text="Drop-off time">
          <div className="flex gap-2">
            <input id="e-dropoff" type="datetime-local" value={dropoffAt} onChange={(e) => setDropoffAt(e.target.value)} className={input} />
            <button type="button" onClick={() => setDropoffAt(nowLocal())} className={`${btnGhost} shrink-0`}>
              Now
            </button>
          </div>
        </Field>
      </div>

      <Field id="e-dest" text="Drop-off address" hint={trip.service_type === "hourly" ? "Where the passenger was finally dropped off." : undefined}>
        <input id="e-dest" value={dropoff} onChange={(e) => setDropoff(e.target.value)} className={input} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field id="e-miles" text="Miles" hint={gpsMiles > 0 ? `Blank = GPS ${gpsMiles}` : "Enter from odometer/map"}>
          <input id="e-miles" type="number" min={0} step={0.1} inputMode="decimal" placeholder={gpsMiles > 0 ? String(gpsMiles) : ""} value={miles} onChange={(e) => setMiles(e.target.value)} className={input} />
        </Field>
        <Field id="e-driving" text="Driving minutes" hint={`Blank = ${suggested.driving}`}>
          <input id="e-driving" type="number" min={0} inputMode="numeric" placeholder={String(suggested.driving)} value={driving} onChange={(e) => setDriving(e.target.value)} className={input} />
        </Field>
        {trip.service_type === "point_to_point" ? (
          <Field id="e-wait" text="Wait minutes" hint={`Past booked pickup. Blank = ${suggested.wait}`}>
            <input id="e-wait" type="number" min={0} inputMode="numeric" placeholder={String(suggested.wait)} value={wait} onChange={(e) => setWait(e.target.value)} className={input} />
          </Field>
        ) : (
          <Field id="e-ot" text="Overtime minutes" hint={`Blank = ${suggested.overtime}`}>
            <input id="e-ot" type="number" min={0} inputMode="numeric" placeholder={String(suggested.overtime)} value={overtime} onChange={(e) => setOvertime(e.target.value)} className={input} />
          </Field>
        )}
        <Field id="e-pax" text="Passengers">
          <input id="e-pax" type="number" min={1} max={4} value={passengers} onChange={(e) => setPassengers(e.target.value)} className={input} />
        </Field>
        <Field id="e-tolls" text="Tolls $">
          <input id="e-tolls" type="number" min={0} step={0.01} inputMode="decimal" placeholder="0" value={tolls} onChange={(e) => setTolls(e.target.value)} className={input} />
        </Field>
        <Field id="e-tip" text="Tip $">
          <input id="e-tip" type="number" min={0} step={0.01} inputMode="decimal" placeholder="0" value={tip} onChange={(e) => setTip(e.target.value)} className={input} />
        </Field>
      </div>

      <Field id="e-pay" text="Payment method">
        <select id="e-pay" value={payment} onChange={(e) => setPayment(e.target.value as PaymentMethod)} className={input}>
          <option value="">Choose…</option>
          {PAYMENTS.map((p) => (
            <option key={p} value={p}>
              {PAYMENT_LABEL[p]}
            </option>
          ))}
        </select>
      </Field>

      {fare && (
        <div className="rounded-md border border-black/10 bg-white p-4 text-sm">
          {fareLines(fare).map((l) => (
            <div key={l.label} className="flex justify-between gap-3 py-0.5">
              <span className="text-black/70">{l.label}</span>
              <span>{usd(l.amount)}</span>
            </div>
          ))}
          <div className="mt-2 flex justify-between border-t border-black/10 pt-2 font-semibold">
            <span>Fare total</span>
            <span>{usd(fare.total)}</span>
          </div>
          {tipN > 0 && (
            <div className="flex justify-between text-black/70">
              <span>+ Tip</span>
              <span>{usd(tipN)}</span>
            </div>
          )}
        </div>
      )}

      <div className="rounded-md border border-black/10 bg-white p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-black/60">DFHV trip record</p>
        <DfhvChecklist status={status} />
      </div>

      {invalid && <Banner tone="error">{invalid}</Banner>}
      {missing.length > 0 && (
        <Banner tone="warn">Fill in every item above to end the trip ({missing.length} missing).</Banner>
      )}
      <button type="button" disabled={busy || missing.length > 0 || !fare} onClick={end} className={`${btnDark} w-full text-base`}>
        End trip
      </button>
    </div>
  );
}

function NoShowPanel({
  trip,
  busy,
  onCancel,
  onSave,
}: {
  trip: Trip;
  busy: boolean;
  onCancel: () => void;
  onSave: (p: Partial<Trip>) => Promise<void>;
}) {
  const suggested = trip.fare ? noShowFee(trip.fare, rules) : null;
  const [amount, setAmount] = useState(suggested?.toFixed(2) ?? "");
  const [payment, setPayment] = useState<PaymentMethod | "">("");
  const amountN = num(amount);
  return (
    <div className="space-y-4 rounded-md border border-black/10 bg-white p-4">
      <h2 className="font-display text-xl font-semibold">No-show</h2>
      <p className="text-sm text-black/70">
        No-show charge is {Math.round(rules.wait.noShowRate * 100)}% of the quoted fare (before wait and tolls)
        {suggested !== null ? `: ${usd(suggested)}` : ""}.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field id="n-amt" text="Charge $">
          <input id="n-amt" type="number" min={0} step={0.01} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={input} />
        </Field>
        <Field id="n-pay" text="Payment">
          <select id="n-pay" value={payment} onChange={(e) => setPayment(e.target.value as PaymentMethod)} className={input}>
            <option value="">Not charged</option>
            {PAYMENTS.map((p) => (
              <option key={p} value={p}>
                {PAYMENT_LABEL[p]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={onCancel} className={btnGhost}>
          Back
        </button>
        <button
          type="button"
          disabled={busy || amountN === null || amountN < 0}
          className={btnDark}
          onClick={() =>
            onSave({
              status: "no_show",
              fare_total: payment ? amountN : null,
              payment_method: payment || null,
            })
          }
        >
          Mark no-show
        </button>
      </div>
    </div>
  );
}

function FinalFare({ trip }: { trip: Trip }) {
  return (
    <div className="rounded-md border border-black/10 bg-white p-4 text-sm">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-black/60">Final fare</p>
      {trip.fare &&
        fareLines(trip.fare).map((l) => (
          <div key={l.label} className="flex justify-between gap-3 py-0.5">
            <span className="text-black/70">{l.label}</span>
            <span>{usd(l.amount)}</span>
          </div>
        ))}
      <div className="mt-2 flex justify-between border-t border-black/10 pt-2 font-semibold">
        <span>Fare total</span>
        <span>{usd(trip.fare_total)}</span>
      </div>
      <div className="flex justify-between text-black/70">
        <span>Tip</span>
        <span>{usd(trip.tip)}</span>
      </div>
      <p className="mt-2 text-xs text-black/50">
        {dcDateTime(trip.pickup_at)} → {dcDateTime(trip.dropoff_at, { timeStyle: "short" })} · {trip.miles} mi
        {trip.gps_miles !== null ? ` (GPS ${trip.gps_miles})` : ""} · {trip.payment_method ? PAYMENT_LABEL[trip.payment_method] : ""}
      </p>
    </div>
  );
}

function ReceiptPanel({
  trip,
  supabase,
  online,
  onChange,
}: {
  trip: Trip;
  supabase: SupabaseClient;
  online: boolean;
  onChange: (t: Trip) => void;
}) {
  const [email, setEmail] = useState(trip.passenger_email ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(null);
  const receipt = buildReceipt(trip, receiptBusiness);
  const to = email.trim();

  async function markSent(extra: Partial<Trip> = {}) {
    onChange(await updateTrip(supabase, trip.id, { receipt_sent_at: new Date().toISOString(), ...extra }));
  }

  async function send() {
    setBusy(true);
    setMsg(null);
    try {
      const emailPatch = to !== (trip.passenger_email ?? "") ? { passenger_email: to } : {};
      if (receiptFunctionEnabled) {
        if (Object.keys(emailPatch).length) onChange(await updateTrip(supabase, trip.id, emailPatch));
        const { error } = await supabase.functions.invoke("send-receipt", {
          body: { tripId: trip.id, subject: receipt.subject, html: receipt.html, text: receipt.text },
        });
        if (error) throw new Error(error.message);
        await markSent();
        setMsg({ tone: "ok", text: `Receipt emailed to ${to}.` });
      } else {
        // No email service set up: open the phone's mail app with the receipt filled in.
        window.location.assign(`mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(receipt.subject)}&body=${encodeURIComponent(receipt.text)}`);
        await markSent(emailPatch);
        setMsg({ tone: "info", text: "Opened your mail app — tap Send there." });
      }
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof Error ? e.message : "Couldn't send the receipt." });
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: receipt.subject, text: receipt.text });
      else {
        await navigator.clipboard.writeText(receipt.text);
        setMsg({ tone: "ok", text: "Receipt copied — paste it into a text." });
      }
    } catch {
      /* share sheet dismissed */
    }
  }

  return (
    <div className="space-y-4 rounded-md border border-black/10 bg-white p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-semibold">Receipt</h2>
        {trip.receipt_sent_at && <span className="text-xs text-green-800">Sent {dcDateTime(trip.receipt_sent_at)}</span>}
      </div>
      <Field id="r-email" text="Passenger email">
        <input id="r-email" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
      </Field>
      {msg && <Banner tone={msg.tone}>{msg.text}</Banner>}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={share} className={btnGhost}>
          Share / text
        </button>
        <button type="button" disabled={busy || !online || !to.includes("@")} onClick={send} className={btnPrimary}>
          {busy ? "Sending…" : trip.receipt_sent_at ? "Email again" : "Email receipt"}
        </button>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-black/60">Preview</summary>
        <pre className="mt-2 whitespace-pre-wrap rounded bg-ivory p-3 text-xs">{receipt.text}</pre>
      </details>
    </div>
  );
}
