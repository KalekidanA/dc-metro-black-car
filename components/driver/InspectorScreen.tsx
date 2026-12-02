"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { manifestCsv } from "@/lib/earnings";
import { DFHV_ITEMS } from "@/lib/manifest";
import { AREA_LABEL, PAYMENT_LABEL, STATUS_LABEL, type Trip, type TripAreaCode } from "@/lib/trip";
import { downloadText, fetchTrips } from "@/lib/tripsApi";
import { DriverShell } from "./DriverShell";
import { Banner, btnGhost, dcDateTime, usd } from "./ui";

const WINDOW_H = 48;
const CACHE_KEY = "driver:inspector";

type Cache = { savedAt: string; trips: Trip[] };
type Jurisdiction = "dc" | "va";

/** DC inspectors: any trip touching DC. Virginia: any trip touching Virginia. */
const AREAS: Record<Jurisdiction, TripAreaCode[]> = { dc: ["dc_only", "va_dc"], va: ["va_only", "va_dc"] };

function readCache(): Cache | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Cache) : null;
  } catch {
    return null;
  }
}

/** Trips actually driven in the last 48 hours (by actual pickup time, else scheduled). */
function inWindow(trips: Trip[], now: number): Trip[] {
  const from = now - WINDOW_H * 3_600_000;
  return trips
    .filter((t) => t.status === "completed" || t.status === "in_progress")
    .filter((t) => {
      const at = new Date(t.pickup_at ?? t.scheduled_pickup_at).getTime();
      return at >= from && at <= now;
    })
    .sort((a, b) => (b.pickup_at ?? b.scheduled_pickup_at).localeCompare(a.pickup_at ?? a.scheduled_pickup_at));
}

export function InspectorScreen() {
  return <DriverShell tab="inspector" allowOffline>{(ctx) => <Inspector supabase={ctx.supabase} />}</DriverShell>;
}

function Inspector({ supabase }: { supabase: SupabaseClient | null }) {
  const [cache, setCache] = useState<Cache | null>(readCache);
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState(false);
  const [view, setView] = useState<Jurisdiction>("dc");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    // A little wider than 48 h on scheduled time; filtered precisely below.
    const fromIso = new Date(Date.now() - (WINDOW_H + 24) * 3_600_000).toISOString();
    fetchTrips(supabase, { fromIso })
      .then((trips) => {
        if (cancelled) return;
        const next = { savedAt: new Date().toISOString(), trips };
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(next));
        } catch {}
        setCache(next);
        setFresh(true);
        setNow(Date.now());
        setError(null);
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Couldn't load trips."));
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  const all = cache ? inWindow(cache.trips, now) : [];
  const trips = all.filter((t) => AREAS[view].includes(t.trip_area));

  return (
    <div className="space-y-5">
      <div className="print:hidden">
        <h1 className="font-display text-2xl font-semibold">Inspector view</h1>
        <p className="mt-1 text-sm text-black/60">Trips in the last {WINDOW_H} hours. Works offline from the last saved copy.</p>
      </div>

      <div className="grid grid-cols-2 gap-2 print:hidden" role="tablist" aria-label="Jurisdiction">
        {(["dc", "va"] as const).map((j) => (
          <button
            key={j}
            type="button"
            role="tab"
            aria-selected={view === j}
            onClick={() => setView(j)}
            className={`min-h-12 rounded-md text-sm font-semibold uppercase tracking-wide ${
              view === j ? "bg-black text-ivory" : "border border-black/20 bg-white text-black"
            }`}
          >
            {j === "dc" ? "DC" : "Virginia"}
          </button>
        ))}
      </div>

      {error && <Banner tone="warn">Couldn&apos;t refresh ({error}). Showing the saved copy.</Banner>}
      {cache && (
        <p className="text-xs text-black/50 print:hidden">
          {fresh ? "Up to date" : "Saved copy"} · updated {dcDateTime(cache.savedAt)}
        </p>
      )}
      {!cache && !error && <p className="text-sm text-black/60">{supabase ? "Loading…" : "No saved copy on this phone yet."}</p>}

      <div className="hidden print:block">
        <h1 className="text-lg font-semibold">
          Trip manifest — {view === "dc" ? "DC" : "Virginia"} — last {WINDOW_H} hours (printed {dcDateTime(new Date(now).toISOString())})
        </h1>
      </div>

      {cache && trips.length === 0 && <p className="text-sm text-black/60">No trips in the last {WINDOW_H} hours.</p>}

      <ol className="space-y-3">
        {trips.map((t) => (
          <li key={t.id} className="break-inside-avoid rounded-md border border-black/15 bg-white p-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-lg font-semibold">{t.trip_number}</span>
              <span className="text-xs text-black/60">
                {STATUS_LABEL[t.status]} · {AREA_LABEL[t.trip_area]}
              </span>
            </div>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt className="text-black/50">{DFHV_ITEMS[0].n}. Operator</dt>
              <dd>{t.operator}</dd>
              <dt className="text-black/50">{DFHV_ITEMS[1].n}. Pickup</dt>
              <dd>
                {dcDateTime(t.pickup_at)} — {t.pickup_address}
              </dd>
              <dt className="text-black/50">&nbsp;&nbsp;&nbsp;Drop-off</dt>
              <dd>
                {t.dropoff_at ? `${dcDateTime(t.dropoff_at)} — ` : "In progress — "}
                {t.dropoff_address ?? "As directed"}
              </dd>
              <dt className="text-black/50">{DFHV_ITEMS[2].n}. Mileage</dt>
              <dd>{t.miles !== null ? `${t.miles} mi` : "—"}</dd>
              <dt className="text-black/50">{DFHV_ITEMS[3].n}. Fare</dt>
              <dd>{usd(t.fare_total)}</dd>
              <dt className="text-black/50">{DFHV_ITEMS[4].n}. Payment</dt>
              <dd>{t.payment_method ? PAYMENT_LABEL[t.payment_method] : "—"}</dd>
              <dt className="text-black/50">{DFHV_ITEMS[5].n}. Plate</dt>
              <dd>{t.plate}</dd>
              <dt className="text-black/50">{DFHV_ITEMS[6].n}. Passengers</dt>
              <dd>{t.passenger_count}</dd>
              <dt className="text-black/50">{DFHV_ITEMS[7].n}. Trip no.</dt>
              <dd>{t.trip_number}</dd>
              {t.trip_area === "va_only" && (
                <>
                  <dt className="text-black/50">Contract</dt>
                  <dd>{t.contract_hours} hr · arranged by {t.arranged_by}</dd>
                </>
              )}
            </dl>
          </li>
        ))}
      </ol>

      {cache && (
        <div className="grid grid-cols-2 gap-3 print:hidden">
          <button type="button" className={btnGhost} onClick={() => window.print()}>
            Print
          </button>
          <button
            type="button"
            className={btnGhost}
            disabled={trips.length === 0}
            onClick={() => downloadText(`manifest-${view}-last-${WINDOW_H}h.csv`, manifestCsv(trips))}
          >
            CSV
          </button>
        </div>
      )}
    </div>
  );
}
