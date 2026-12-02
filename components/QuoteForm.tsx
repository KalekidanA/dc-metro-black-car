"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { tenant } from "@/config/tenant";
import { hourlyFare, minuteOfDay, pointToPointFare, routeToMilesMinutes } from "@/lib/fare";
import { autocomplete, drivingRoute, mapsApiKey, newSessionToken, placeDetails, type Suggestion } from "@/lib/maps";
import { checkDropoff, checkPickup, regionFromState, regionFromText, servedAirport, tripArea, type AreaCheck } from "@/lib/serviceArea";
import { submitLead } from "@/lib/lead";
import { pricingNotes, rates, vehicle } from "@/lib/pricing";
import { PhoneLink } from "./PhoneLink";

type Mode = "metered" | "hourly";
type Location = { text: string; placeId?: string; state?: string | null };
type Route = { miles: number; minutes: number };

const EMPTY: Location = { text: "" };
const HOUR_OPTIONS = Array.from({ length: 21 }, (_, i) => rates.hourly.minimumHours + i * 0.5); // 2 → 12 h

const inputClass =
  "w-full rounded-sm border border-black/15 bg-white px-4 py-3 text-base text-black placeholder:text-black/35 focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold sm:text-sm";
const labelClass = "text-xs font-semibold uppercase tracking-wide text-black/60";

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** Region from the geocoded state when we have it, else a best-effort text guess. */
function regionOf(loc: Location) {
  return loc.state !== undefined ? regionFromState(loc.state) : regionFromText(loc.text);
}

function areaCheck(loc: Location, kind: "pickup" | "dropoff"): AreaCheck | null {
  if (!loc.text.trim()) return null;
  return kind === "pickup" ? checkPickup(regionOf(loc)) : checkDropoff(regionOf(loc));
}

/* ------------------------------------------------------------------ */
/* Address input: Google Places autocomplete when a key is configured. */
/* ------------------------------------------------------------------ */

function AddressInput({
  id,
  label,
  placeholder,
  value,
  onChange,
  required,
}: {
  id: string;
  label: string;
  placeholder: string;
  value: Location;
  onChange: (v: Location) => void;
  required?: boolean;
}) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const session = useRef<string | null>(null);
  const listId = useId();

  // Debounced autocomplete while typing (only for free text, not a picked place).
  const searching = Boolean(mapsApiKey) && !value.placeId && value.text.trim().length >= 3;

  useEffect(() => {
    if (!searching) return;
    const ctrl = new AbortController();
    const t = window.setTimeout(() => {
      session.current ??= newSessionToken();
      autocomplete(value.text, session.current, ctrl.signal)
        .then((s) => {
          setSuggestions(s);
          setActive(-1);
        })
        .catch(() => setSuggestions([]));
    }, 250);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [searching, value.text]);

  async function pick(s: Suggestion) {
    setOpen(false);
    setSuggestions([]);
    const label = s.secondary ? `${s.main}, ${s.secondary}` : s.main;
    onChange({ text: label, placeId: s.placeId, state: undefined });
    try {
      const d = await placeDetails(s.placeId, session.current ?? newSessionToken());
      onChange({ text: d.address || label, placeId: d.placeId, state: d.state });
    } catch {
      // Keep the picked label; region falls back to a text guess.
    } finally {
      session.current = null; // a session ends with a details call
    }
  }

  const showList = open && searching && suggestions.length > 0;

  return (
    <div className="relative">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        value={value.text}
        required={required}
        placeholder={placeholder}
        autoComplete="off"
        role={mapsApiKey ? "combobox" : undefined}
        aria-expanded={mapsApiKey ? showList : undefined}
        aria-controls={mapsApiKey ? listId : undefined}
        aria-autocomplete={mapsApiKey ? "list" : undefined}
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        className={`mt-1.5 ${inputClass}`}
        onChange={(e) => {
          onChange({ text: e.target.value });
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!showList) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, suggestions.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && active >= 0) {
            e.preventDefault();
            void pick(suggestions[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-sm border border-black/15 bg-white shadow-lg"
        >
          {suggestions.map((s, i) => (
            <li
              key={s.placeId}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                void pick(s);
              }}
              className={`cursor-pointer px-4 py-3 text-sm ${i === active ? "bg-gold/15" : "hover:bg-black/5"}`}
            >
              <span className="font-medium text-black">{s.main}</span>
              {s.secondary && <span className="block text-xs text-black/50">{s.secondary}</span>}
            </li>
          ))}
          <li className="px-4 py-1.5 text-right text-[10px] text-black/40">Powered by Google</li>
        </ul>
      )}
    </div>
  );
}

function AreaNotice({ check }: { check: AreaCheck | null }) {
  if (!check || check.status === "ok") return null;
  const tone =
    check.status === "blocked"
      ? "border-red-300 bg-red-50 text-red-800"
      : "border-gold/40 bg-gold/10 text-black/80";
  return (
    <p role={check.status === "blocked" ? "alert" : "status"} className={`mt-2 rounded-sm border px-3 py-2 text-sm ${tone}`}>
      {check.message}
    </p>
  );
}

/* ------------------------------------------------------------------ */

export function QuoteForm() {
  const [mode, setMode] = useState<Mode>("metered");
  const [pickup, setPickup] = useState<Location>(EMPTY);
  const [dropoff, setDropoff] = useState<Location>(EMPTY);
  const [hours, setHours] = useState(rates.hourly.minimumHours);
  const [hourlyMiles, setHourlyMiles] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [reservedWait, setReservedWait] = useState(false);

  // Route: from Google when both places are picked; manual entry when no key.
  const [routeResult, setRouteResult] = useState<{ key: string; route: Route | null } | null>(null);
  const [manualMiles, setManualMiles] = useState("");
  const [manualMinutes, setManualMinutes] = useState("");

  const [status, setStatus] = useState<"idle" | "submitting" | "posted" | "mailto" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  const pickupCheck = areaCheck(pickup, "pickup");
  const dropoffCheck = areaCheck(dropoff, "dropoff");
  const pickupBlocked = pickupCheck?.status === "blocked";

  const airport = servedAirport(pickup.text) ?? servedAirport(dropoff.text);
  const area = pickup.text.trim() && dropoff.text.trim() ? tripArea(regionOf(pickup), regionOf(dropoff)) : null;
  const startMinute = minuteOfDay(time);

  const routeKey =
    mapsApiKey && mode === "metered" && pickup.placeId && dropoff.placeId
      ? `${pickup.placeId}|${dropoff.placeId}|${date}T${time}`
      : null;

  useEffect(() => {
    if (!routeKey || !pickup.placeId || !dropoff.placeId) return;
    let cancelled = false;
    const departure = date && time ? new Date(`${date}T${time}`) : undefined;
    drivingRoute(pickup.placeId, dropoff.placeId, departure)
      .then((r) => {
        if (!cancelled) setRouteResult({ key: routeKey, route: routeToMilesMinutes(r.distanceMeters, r.durationSeconds) });
      })
      .catch(() => {
        if (!cancelled) setRouteResult({ key: routeKey, route: null });
      });
    return () => {
      cancelled = true;
    };
  }, [routeKey, pickup.placeId, dropoff.placeId, date, time]);

  const current = routeKey && routeResult?.key === routeKey ? routeResult : null;
  const route = current?.route ?? null;
  const routeState: "idle" | "loading" | "error" = !routeKey ? "idle" : !current ? "loading" : route ? "idle" : "error";

  const effectiveRoute: Route | null = useMemo(() => {
    if (route) return route;
    if (mapsApiKey && routeState !== "error") return null;
    const miles = parseFloat(manualMiles);
    const minutes = parseFloat(manualMinutes);
    return miles >= 0 && minutes >= 0 ? { miles, minutes } : null;
  }, [route, routeState, manualMiles, manualMinutes]);

  // All fare math happens in lib/fare.ts.
  const metered =
    mode === "metered" && effectiveRoute
      ? pointToPointFare(
          {
            miles: effectiveRoute.miles,
            minutes: effectiveRoute.minutes,
            airport: Boolean(airport),
            vaOnly: area === "va_only",
            reservedWait,
            startMinuteOfDay: startMinute,
          },
          tenant.pricing,
        )
      : null;
  const estMiles = parseFloat(hourlyMiles);
  const hourly =
    mode === "hourly"
      ? hourlyFare(
          {
            hours,
            miles: estMiles >= 0 ? estMiles : 0,
            airport: Boolean(airport),
            startMinuteOfDay: startMinute,
          },
          tenant.pricing,
        )
      : null;

  const tripStatus = metered?.status ?? "ok";
  const outside = tripStatus === "outside";
  const longDistance = tripStatus === "confirm";
  const estimate = outside ? null : (metered?.total ?? hourly?.total ?? null);
  const needsManualRoute = mode === "metered" && (!mapsApiKey || routeState === "error");
  const canRequest = !pickupBlocked && !outside;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canRequest) return;
    const f = Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string, string>;
    if (!pickup.text.trim() || (mode === "metered" && !dropoff.text.trim()) || !f.name || !f.phone || !date || !time) {
      setStatus("error");
      setError("Please fill in pickup, drop-off, date, time, your name and phone.");
      return;
    }
    setStatus("submitting");
    setError(null);
    const fees = [
      airport ? `airport ${money((metered ?? hourly)!.airportFee)} (${airport})` : "",
      metered?.reservedWaitFee ? `reserved wait ${money(metered.reservedWaitFee)}` : "",
      (metered ?? hourly)?.earlyLateFee ? `early/late ${money((metered ?? hourly)!.earlyLateFee)}` : "",
    ].filter(Boolean);
    try {
      const how = await submitLead(`Ride request — ${f.name} (${date} ${time})`, [
        ["Service", mode === "metered" ? "Metered point-to-point" : `Hourly / as directed (${hours} h booked)`],
        ["Long distance", longDistance ? `Over ${rates.limits.confirmOverMiles} miles — confirm before booking` : ""],
        ["Trip area", area ?? ""],
        ["Contract hours", metered?.contractHours ? String(metered.contractHours) : ""],
        ["Pickup", pickup.text],
        ["Drop-off", dropoff.text || (mode === "hourly" ? "As directed" : "")],
        ["Drop-off note", dropoffCheck?.status === "confirm" ? "Outside DC/VA — confirm availability" : ""],
        ["Date", date],
        ["Time", time],
        ["Reserved wait", metered && reservedWait ? `Yes (driver waits up to ${rates.wait.reservedFreeMinutes} min)` : ""],
        ["Passengers", f.passengers],
        [
          "Estimated route",
          metered ? `${metered.miles} mi, ${metered.minutes} min${route ? " (Google Maps)" : " (entered by rider)"}` : "",
        ],
        ["Estimated miles", hourly && estMiles >= 0 ? `${estMiles} mi (rider estimate)` : ""],
        ["Fees", fees.join(", ")],
        ["Estimated fare", estimate !== null ? `${money(estimate)} (estimate; tolls at cost, gratuity optional)` : ""],
        ["Name", f.name],
        ["Phone", f.phone],
        ["Email", f.email],
        ["Notes", f.notes],
      ]);
      setStatus(how);
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  if (status === "posted" || status === "mailto") {
    return (
      <div className="rounded-sm border border-gold/40 bg-gold/10 p-6 text-center">
        <h2 className="font-display text-xl font-semibold text-black">
          {status === "posted" ? "Request received" : "Almost done"}
        </h2>
        <p className="mt-2 text-sm text-black/70">
          {status === "posted"
            ? "Thanks — we'll reply to confirm your ride. For anything time sensitive, please call."
            : "Your email app should have opened with your ride details filled in — just hit send. If nothing opened, please call."}
        </p>
        <PhoneLink className="mt-4 inline-flex rounded-sm bg-gold px-6 py-3 text-sm font-semibold uppercase tracking-wide text-black">
          Call {tenant.phone.display}
        </PhoneLink>
      </div>
    );
  }

  const row = (label: string, value: number, tone = "") => (
    <div className={`flex justify-between gap-4 ${tone}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{money(value)}</dd>
    </div>
  );

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {/* Mode switch */}
      <div role="radiogroup" aria-label="Type of service" className="grid grid-cols-2 gap-1 rounded-sm border border-black/15 bg-ivory p-1">
        {(
          [
            ["metered", "Metered", "Point-to-point"],
            ["hourly", "Hourly", `${rates.hourly.minimumHours}-hr minimum`],
          ] as const
        ).map(([value, title, sub]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            onClick={() => setMode(value)}
            className={`rounded-sm px-3 py-3 text-center transition ${
              mode === value ? "bg-black text-ivory" : "text-black/70 hover:bg-black/5"
            }`}
          >
            <span className="block text-sm font-semibold uppercase tracking-wide">{title}</span>
            <span className={`block text-xs ${mode === value ? "text-gold" : "text-black/50"}`}>{sub}</span>
          </button>
        ))}
      </div>

      <div className="space-y-5">
        <div>
          <AddressInput
            id="quote-pickup"
            label="Pickup *"
            placeholder="Address, hotel or airport (e.g. DCA)"
            value={pickup}
            onChange={setPickup}
            required
          />
          <AreaNotice check={pickupCheck} />
        </div>
        <div>
          <AddressInput
            id="quote-dropoff"
            label={mode === "metered" ? "Drop-off *" : "Drop-off (optional)"}
            placeholder={mode === "metered" ? "Address, hotel or airport (e.g. IAD)" : "As directed"}
            value={dropoff}
            onChange={setDropoff}
            required={mode === "metered"}
          />
          <AreaNotice check={dropoffCheck} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="quote-date" className={labelClass}>
              Pickup date *
            </label>
            <input id="quote-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={`mt-1.5 ${inputClass}`} />
          </div>
          <div>
            <label htmlFor="quote-time" className={labelClass}>
              Pickup time *
            </label>
            <input id="quote-time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={`mt-1.5 ${inputClass}`} />
          </div>
        </div>

        {mode === "metered" && (
          <label htmlFor="quote-reserved-wait" className="flex cursor-pointer items-start gap-3 rounded-sm border border-black/15 bg-white p-4">
            <input
              id="quote-reserved-wait"
              type="checkbox"
              checked={reservedWait}
              onChange={(e) => setReservedWait(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-gold"
            />
            <span>
              <span className="block text-sm font-semibold text-black">
                Reserve wait (+{money(rates.wait.reservedWaitFee)}, driver waits up to {rates.wait.reservedFreeMinutes} min)
              </span>
              <span className="mt-0.5 block text-xs text-black/55">
                Ideal for airport arrivals and meet-and-greet. Without it, pickups include {rates.wait.freeMinutes} free minutes; after
                the free minutes, waiting is {money(rates.wait.perMinute)}/min.
              </span>
            </span>
          </label>
        )}

        {mode === "hourly" && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="quote-hours" className={labelClass}>
                Hours *
              </label>
              <select
                id="quote-hours"
                value={hours}
                onChange={(e) => setHours(Number(e.target.value))}
                className={`mt-1.5 ${inputClass}`}
              >
                {HOUR_OPTIONS.map((h) => (
                  <option key={h} value={h}>
                    {h} hours
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="quote-hourly-miles" className={labelClass}>
                Est. total miles
              </label>
              <input
                id="quote-hourly-miles"
                type="number"
                inputMode="decimal"
                min={0}
                step="1"
                placeholder={`${hours * rates.hourly.includedMilesPerHour} included`}
                value={hourlyMiles}
                onChange={(e) => setHourlyMiles(e.target.value)}
                className={`mt-1.5 ${inputClass}`}
              />
            </div>
          </div>
        )}

        {needsManualRoute && (
          <div className="rounded-sm border border-black/10 bg-ivory p-4">
            <p className="text-sm text-black/70">
              {routeState === "error"
                ? "We couldn't look up that route. Enter approximate driving miles and minutes for an estimate:"
                : "Enter approximate driving miles and minutes (from your maps app) for an estimate:"}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="quote-miles" className={labelClass}>
                  Miles
                </label>
                <input
                  id="quote-miles"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.1"
                  value={manualMiles}
                  onChange={(e) => setManualMiles(e.target.value)}
                  className={`mt-1.5 ${inputClass}`}
                />
              </div>
              <div>
                <label htmlFor="quote-minutes" className={labelClass}>
                  Minutes
                </label>
                <input
                  id="quote-minutes"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step="1"
                  value={manualMinutes}
                  onChange={(e) => setManualMinutes(e.target.value)}
                  className={`mt-1.5 ${inputClass}`}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Estimate */}
      {!pickupBlocked && (
        <div className="rounded-sm border border-white/10 bg-black p-6 text-ivory" aria-live="polite">
          {outside ? (
            <>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">Outside our service radius</p>
              <p className="mt-2 text-sm text-ivory/75">
                This trip is over {rates.limits.maxMiles} miles, which is beyond what we can serve in our all-electric{" "}
                {vehicle.name}. We&apos;re not able to book it.
              </p>
            </>
          ) : (
            <>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">Estimated fare</p>
              {routeState === "loading" ? (
                <p className="mt-2 text-sm text-ivory/70">Calculating route…</p>
              ) : estimate === null ? (
                <p className="mt-2 text-sm text-ivory/70">Enter pickup and drop-off to see an estimate.</p>
              ) : (
                <>
                  <p className="font-display mt-1 text-4xl font-semibold">{money(estimate)}</p>
                  {longDistance && (
                    <p role="status" className="mt-2 rounded-sm border border-gold/40 bg-gold/10 px-3 py-2 text-sm text-ivory">
                      Long distance: we&apos;ll confirm. Trips over {rates.limits.confirmOverMiles} miles aren&apos;t booked
                      instantly — send your request and we&apos;ll confirm availability and the fare.
                    </p>
                  )}
                  <dl className="mt-4 space-y-1 text-sm text-ivory/75">
                    {metered && (
                      <>
                        <p className="pb-1 text-xs font-semibold uppercase tracking-wide text-ivory/50">
                          Distance &amp; time
                        </p>
                        {row("Base fare", metered.base)}
                        {row(`${metered.miles} mi × ${money(metered.mileRate)}`, metered.distanceCharge)}
                        {row(
                          `${metered.minutes} min × ${money(rates.pointToPoint.perMinute)}${metered.timeCapped ? " (capped)" : ""}`,
                          metered.timeCharge,
                        )}
                        {metered.minimumApplied &&
                          row(
                            metered.vaOnly
                              ? `Virginia trip minimum (${metered.contractHours}-hr contract)`
                              : `Minimum fare (${money(metered.minimumFare)})`,
                            metered.rideFare,
                            "text-gold",
                          )}
                        {metered.airportFee > 0 &&
                          row(`Airport fee (${airport}${metered.vaOnly ? ", Virginia trip" : ""})`, metered.airportFee)}
                        {metered.reservedWaitFee > 0 && row("Reserved wait", metered.reservedWaitFee)}
                        {metered.earlyLateFee > 0 && row("Early/late fee (midnight–5 AM)", metered.earlyLateFee)}
                      </>
                    )}
                    {hourly && (
                      <>
                        {row(
                          `${hourly.billedHours} h × ${money(rates.hourly.rate)}${
                            hourly.minimumApplied ? ` (${rates.hourly.minimumHours}-hr minimum)` : ""
                          }`,
                          hourly.timeCharge,
                        )}
                        {hourly.extraMiles > 0 &&
                          row(
                            `${hourly.extraMiles} extra mi × ${money(rates.hourly.extraMileRate)} (${hourly.includedMiles} included)`,
                            hourly.extraMileCharge,
                          )}
                        {hourly.airportFee > 0 && row(`Airport fee (${airport})`, hourly.airportFee)}
                        {hourly.earlyLateFee > 0 && row("Early/late fee (midnight–5 AM)", hourly.earlyLateFee)}
                      </>
                    )}
                    <div className="mt-2 flex justify-between gap-4 border-t border-white/10 pt-2 font-semibold text-ivory">
                      <dt>Total</dt>
                      <dd className="tabular-nums">{money(estimate)}</dd>
                    </div>
                  </dl>
                  <p className="mt-4 border-t border-white/10 pt-3 text-xs text-ivory/60">
                    {mode === "metered"
                      ? "Estimated fare. Final fare is metered on actual miles and minutes; tolls at cost; gratuity optional."
                      : `Estimated fare. Hourly bookings are billed for the hours booked; time past them is ${money(
                          rates.hourly.overtimePerMinute,
                        )}/min and miles beyond ${hourly?.includedMiles ?? 0} are ${money(
                          rates.hourly.extraMileRate,
                        )} each; tolls at cost; gratuity optional.`}
                  </p>
                </>
              )}
            </>
          )}
        </div>
      )}

      {!canRequest ? (
        <p className="text-sm text-black/70">
          Questions? Call <PhoneLink className="font-semibold text-gold underline">{tenant.phone.display}</PhoneLink>.
        </p>
      ) : (
        <fieldset className="space-y-5">
          <legend className="font-display text-xl font-semibold text-black">
            {longDistance ? "Request a long-distance quote" : "Request this ride"}
          </legend>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="quote-name" className={labelClass}>
                Full name *
              </label>
              <input id="quote-name" name="name" required autoComplete="name" className={`mt-1.5 ${inputClass}`} />
            </div>
            <div>
              <label htmlFor="quote-phone" className={labelClass}>
                Phone *
              </label>
              <input id="quote-phone" name="phone" type="tel" required autoComplete="tel" className={`mt-1.5 ${inputClass}`} />
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="quote-email" className={labelClass}>
                Email
              </label>
              <input id="quote-email" name="email" type="email" autoComplete="email" className={`mt-1.5 ${inputClass}`} />
            </div>
            <div>
              <label htmlFor="quote-passengers" className={labelClass}>
                Passengers
              </label>
              <select id="quote-passengers" name="passengers" defaultValue="1" className={`mt-1.5 ${inputClass}`}>
                {Array.from({ length: vehicle.capacity }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="quote-notes" className={labelClass}>
              Notes
            </label>
            <textarea
              id="quote-notes"
              name="notes"
              rows={3}
              placeholder="Flight number, luggage, stops, special requests…"
              className={`mt-1.5 ${inputClass}`}
            />
          </div>

          {status === "error" && error && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={status === "submitting"}
            className="w-full rounded-sm bg-gold px-8 py-4 text-sm font-semibold uppercase tracking-wide text-black transition hover:bg-gold-light disabled:opacity-60 sm:w-auto"
          >
            {status === "submitting" ? "Sending…" : longDistance ? "Request confirmation" : "Request this ride"}
          </button>
          <p className="text-xs text-black/50">
            {pricingNotes} We&apos;ll reply to confirm before your trip. A no-show, or a cancellation after the driver has waited the{" "}
            {rates.wait.freeMinutes} free minutes, is charged {Math.round(rates.wait.noShowRate * 100)}% of the quoted fare.
          </p>
        </fieldset>
      )}
    </form>
  );
}
