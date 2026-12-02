"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { earningsCsv, manifestCsv, summarizeYear, dcYearMonth, type Totals } from "@/lib/earnings";
import type { Trip } from "@/lib/trip";
import { downloadText, fetchTrips } from "@/lib/tripsApi";
import { DriverShell } from "./DriverShell";
import { Banner, Field, btnGhost, input, usd } from "./ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DEFAULT_IRS_RATE = 0.725;

export function EarningsScreen() {
  return <DriverShell tab="earnings">{(ctx) => (ctx.supabase ? <Earnings supabase={ctx.supabase} /> : null)}</DriverShell>;
}

function Earnings({ supabase }: { supabase: SupabaseClient }) {
  const thisYear = dcYearMonth(new Date().toISOString()).year;
  const [year, setYear] = useState(thisYear);
  const [loaded, setLoaded] = useState<{ year: number; trips: Trip[] } | null>(null);
  const [irsRate, setIrsRate] = useState<number>(DEFAULT_IRS_RATE);
  const [rateInput, setRateInput] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // IRS mileage rate setting (editable; stored in the settings table).
  useEffect(() => {
    supabase
      .from("settings")
      .select("value")
      .eq("key", "irs_mileage_rate")
      .maybeSingle()
      .then(({ data }) => {
        const v = Number(data?.value);
        if (Number.isFinite(v) && v > 0) setIrsRate(v);
      });
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    // A day of margin either side; summarizeYear assigns months in DC time.
    fetchTrips(supabase, { fromIso: `${year - 1}-12-31T00:00:00Z`, toIso: `${year + 1}-01-02T00:00:00Z` })
      .then((trips) => !cancelled && (setLoaded({ year, trips }), setError(null)))
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Couldn't load trips."));
    return () => {
      cancelled = true;
    };
  }, [supabase, year]);

  const trips = loaded?.year === year ? loaded.trips : null;
  const yearTrips = trips?.filter((t) => dcYearMonth(t.pickup_at ?? t.scheduled_pickup_at).year === year) ?? [];
  const summary = trips ? summarizeYear(trips, year, irsRate) : null;

  async function saveRate() {
    const v = Number(rateInput);
    if (!Number.isFinite(v) || v <= 0 || v > 5) return setMsg("Enter a rate like 0.725");
    const { error: err } = await supabase
      .from("settings")
      .update({ value: v, updated_at: new Date().toISOString() })
      .eq("key", "irs_mileage_rate");
    if (err) return setMsg(err.message);
    setIrsRate(v);
    setRateInput(null);
    setMsg(`IRS rate saved: $${v}/mi`);
  }

  async function backup() {
    setMsg("Preparing backup…");
    try {
      const all = await fetchTrips(supabase, { ascending: true });
      const stamp = new Date().toISOString().slice(0, 10);
      downloadText(`trips-backup-${stamp}.json`, JSON.stringify(all, null, 2), "application/json");
      downloadText(`trips-backup-${stamp}.csv`, manifestCsv(all));
      setMsg(`Backed up ${all.length} trips.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Backup failed.");
    }
  }

  const years = Array.from({ length: 4 }, (_, i) => thisYear - i);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold">Earnings</h1>
        <label className="sr-only" htmlFor="year">
          Year
        </label>
        <select id="year" value={year} onChange={(e) => setYear(Number(e.target.value))} className={`${input} w-auto`}>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>

      {error && <Banner tone="error">{error}</Banner>}
      {msg && <Banner tone="info">{msg}</Banner>}
      {!summary && !error && <p className="text-sm text-black/60">Loading…</p>}

      {summary && (
        <>
          <Tiles t={summary.total} irsRate={irsRate} />

          <section>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-black/60">By month</h2>
            <div className="overflow-x-auto rounded-md border border-black/10 bg-white">
              <table className="w-full min-w-[560px] text-right text-sm">
                <thead className="bg-ivory text-xs uppercase tracking-wide text-black/60">
                  <tr>
                    <th className="p-2 text-left">Month</th>
                    <th className="p-2">Trips</th>
                    <th className="p-2">Fares</th>
                    <th className="p-2">Airport</th>
                    <th className="p-2">Tolls</th>
                    <th className="p-2">Tips</th>
                    <th className="p-2">Miles</th>
                    <th className="p-2">IRS ded.</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.months.map((m, i) => (
                    <tr key={i} className={`border-t border-black/5 ${m.trips ? "" : "text-black/35"}`}>
                      <td className="p-2 text-left">{MONTHS[i]}</td>
                      <td className="p-2">{m.trips}</td>
                      <td className="p-2">{usd(m.fares)}</td>
                      <td className="p-2">{usd(m.airportFees)}</td>
                      <td className="p-2">{usd(m.tolls)}</td>
                      <td className="p-2">{usd(m.tips)}</td>
                      <td className="p-2">{m.businessMiles.toFixed(1)}</td>
                      <td className="p-2">{usd(m.irsDeduction)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-black/50">
              Fares exclude tolls (pass-through) and tips. Business miles are trip miles only — add deadhead miles from
              your own log at tax time.
            </p>
          </section>

          <div className="grid grid-cols-2 gap-3">
            <button type="button" className={btnGhost} onClick={() => downloadText(`earnings-${year}.csv`, earningsCsv(summary, year, irsRate))}>
              Earnings CSV
            </button>
            <button
              type="button"
              className={btnGhost}
              disabled={yearTrips.length === 0}
              onClick={() => downloadText(`trips-${year}.csv`, manifestCsv(yearTrips))}
            >
              Trips CSV ({yearTrips.length})
            </button>
          </div>
        </>
      )}

      <section className="space-y-3 rounded-md border border-black/10 bg-white p-4">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-black/60">Settings &amp; backup</h2>
        <Field id="irs" text="IRS mileage rate ($/mi)" hint="Update each January from the IRS standard mileage rate.">
          <div className="flex gap-2">
            <input
              id="irs"
              type="number"
              step={0.001}
              min={0}
              inputMode="decimal"
              value={rateInput ?? String(irsRate)}
              onChange={(e) => setRateInput(e.target.value)}
              className={input}
            />
            <button type="button" className={`${btnGhost} shrink-0`} disabled={rateInput === null} onClick={saveRate}>
              Save
            </button>
          </div>
        </Field>
        <button type="button" className={`${btnGhost} w-full`} onClick={backup}>
          Download full backup (all trips)
        </button>
        <p className="text-xs text-black/50">
          Trips are never deleted and are kept at least 3 years. The free database has no automatic backups — download
          one every month and keep it somewhere safe.
        </p>
      </section>
    </div>
  );
}

function Tiles({ t, irsRate }: { t: Totals; irsRate: number }) {
  const tiles: [string, string][] = [
    ["Trips", String(t.trips)],
    ["Fares", usd(t.fares)],
    ["Tips", usd(t.tips)],
    ["Airport fees", usd(t.airportFees)],
    ["Tolls", usd(t.tolls)],
    ["Business miles", t.businessMiles.toFixed(1)],
  ];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map(([k, v]) => (
          <div key={k} className="rounded-md border border-black/10 bg-white p-3">
            <p className="text-xs uppercase tracking-wide text-black/50">{k}</p>
            <p className="mt-1 font-display text-xl font-semibold">{v}</p>
          </div>
        ))}
      </div>
      <div className="rounded-md bg-black p-4 text-ivory">
        <p className="text-xs uppercase tracking-wide text-gold">IRS mileage deduction</p>
        <p className="font-display text-3xl font-semibold">{usd(t.irsDeduction)}</p>
        <p className="text-xs text-ivory/60">
          {t.businessMiles.toFixed(1)} mi × ${irsRate}/mi
        </p>
      </div>
    </div>
  );
}
