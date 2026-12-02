"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { STATUS_LABEL, type Trip } from "@/lib/trip";
import { fetchTrips, insertTrip, updateTrip } from "@/lib/tripsApi";
import { DriverShell, type DriverCtx } from "./DriverShell";
import { TripDetail } from "./TripDetail";
import { TripForm } from "./TripForm";
import { Banner, StatusChip, btnPrimary, btnGhost, dcDateTime, usd } from "./ui";

type View = { kind: "list" } | { kind: "new" } | { kind: "trip"; id: string } | { kind: "edit"; id: string };

const ACTIVE = new Set(["in_progress", "requested", "confirmed"]);
const RECENT_DAYS = 30;

export function TripsScreen() {
  return (
    <DriverShell tab="trips">
      {(ctx) => (ctx.supabase ? <Trips ctx={ctx as DriverCtx & { supabase: SupabaseClient }} /> : null)}
    </DriverShell>
  );
}

/** The open trip is kept in the URL hash (#trip=<id>) so a reload mid-trip returns to it. */
function viewFromHash(): View {
  const m = /^#trip=([0-9a-f-]+)$/i.exec(window.location.hash);
  return m ? { kind: "trip", id: m[1] } : { kind: "list" };
}

function Trips({ ctx }: { ctx: DriverCtx & { supabase: SupabaseClient } }) {
  const { supabase, online } = ctx;
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setViewState] = useState<View>(viewFromHash);

  const setView = useCallback((v: View) => {
    setViewState(v);
    const hash = v.kind === "trip" ? `#trip=${v.id}` : "";
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${hash}`);
    window.scrollTo(0, 0);
  }, []);

  const load = useCallback(async () => {
    try {
      const from = new Date(Date.now() - RECENT_DAYS * 86_400_000).toISOString();
      const [recent, active] = await Promise.all([
        fetchTrips(supabase, { fromIso: from, ascending: true }),
        // Anything still open from earlier (e.g. a trip never ended) stays visible too.
        supabase
          .from("trips")
          .select("id")
          .in("status", [...ACTIVE])
          .lt("scheduled_pickup_at", from)
          .then(({ data }) => data ?? []),
      ]);
      let all = recent;
      if (active.length) {
        const old = await fetchTrips(supabase, { toIso: from });
        all = [...old.filter((t) => ACTIVE.has(t.status)), ...recent];
      }
      setTrips(all);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load trips.");
    }
  }, [supabase]);

  useEffect(() => {
    // Load now and whenever the app comes back to the foreground.
    const first = window.setTimeout(load, 0);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  const upsert = (t: Trip) => setTrips((prev) => (prev ? [t, ...prev.filter((p) => p.id !== t.id)] : [t]));

  if (view.kind === "new") {
    return (
      <TripForm
        onCancel={() => setView({ kind: "list" })}
        onSubmit={async (row) => {
          const t = await insertTrip(supabase, row);
          upsert(t);
          setView({ kind: "trip", id: t.id });
        }}
      />
    );
  }

  const current = view.kind !== "list" ? trips?.find((t) => t.id === view.id) : undefined;

  if (view.kind === "edit" && current) {
    return (
      <TripForm
        initial={current}
        onCancel={() => setView({ kind: "trip", id: current.id })}
        onSubmit={async (row) => {
          upsert(await updateTrip(supabase, current.id, row));
          setView({ kind: "trip", id: current.id });
        }}
      />
    );
  }

  if (view.kind !== "list") {
    if (!trips) return <p className="text-sm text-black/60">Loading…</p>;
    if (!current) {
      return (
        <div className="space-y-4">
          <Banner tone="warn">Trip not found.</Banner>
          <button type="button" className={btnGhost} onClick={() => setView({ kind: "list" })}>
            All trips
          </button>
        </div>
      );
    }
    return (
      <TripDetail
        key={current.id}
        trip={current}
        supabase={supabase}
        online={online}
        onChange={upsert}
        onEdit={() => setView({ kind: "edit", id: current.id })}
        onBack={() => setView({ kind: "list" })}
      />
    );
  }

  const open = (trips ?? [])
    .filter((t) => ACTIVE.has(t.status))
    .sort((a, b) =>
      a.status === "in_progress" ? -1 : b.status === "in_progress" ? 1 : a.scheduled_pickup_at.localeCompare(b.scheduled_pickup_at),
    );
  const done = (trips ?? [])
    .filter((t) => !ACTIVE.has(t.status))
    .sort((a, b) => b.scheduled_pickup_at.localeCompare(a.scheduled_pickup_at));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold">Trips</h1>
        <button type="button" disabled={!online} className={btnPrimary} onClick={() => setView({ kind: "new" })}>
          + New trip
        </button>
      </div>
      {error && <Banner tone="error">{error}</Banner>}
      {!trips && !error && <p className="text-sm text-black/60">Loading…</p>}
      {trips && (
        <>
          <TripGroup title="Upcoming & in progress" trips={open} empty="No upcoming trips." onOpen={(id) => setView({ kind: "trip", id })} />
          <TripGroup title={`Last ${RECENT_DAYS} days`} trips={done} empty="Nothing yet." onOpen={(id) => setView({ kind: "trip", id })} />
        </>
      )}
    </div>
  );
}

function TripGroup({ title, trips, empty, onOpen }: { title: string; trips: Trip[]; empty: string; onOpen: (id: string) => void }) {
  return (
    <section>
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-black/60">{title}</h2>
      {trips.length === 0 ? (
        <p className="text-sm text-black/50">{empty}</p>
      ) : (
        <ul className="space-y-2">
          {trips.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => onOpen(t.id)}
                className="w-full rounded-md border border-black/10 bg-white p-3 text-left hover:border-gold"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{dcDateTime(t.scheduled_pickup_at)}</span>
                  <StatusChip status={t.status} label={STATUS_LABEL[t.status]} />
                </div>
                <p className="mt-1 text-sm">{t.arranged_by}</p>
                <p className="mt-0.5 truncate text-xs text-black/60">
                  {t.pickup_address} → {t.dropoff_address ?? "As directed"}
                </p>
                <p className="mt-1 flex justify-between text-xs text-black/50">
                  <span>{t.trip_number}</span>
                  <span>{usd(t.fare_total ?? t.quoted_fare)}</span>
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
