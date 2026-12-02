"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeTrip, type Trip } from "./trip";

const PAGE = 1000;

/** Trips whose scheduled pickup falls in [fromIso, toIso), newest first. Pages past the 1,000-row API limit. */
export async function fetchTrips(
  supabase: SupabaseClient,
  opts: { fromIso?: string; toIso?: string; ascending?: boolean } = {},
): Promise<Trip[]> {
  const out: Trip[] = [];
  for (let page = 0; ; page++) {
    let q = supabase.from("trips").select("*");
    if (opts.fromIso) q = q.gte("scheduled_pickup_at", opts.fromIso);
    if (opts.toIso) q = q.lt("scheduled_pickup_at", opts.toIso);
    const { data, error } = await q
      .order("scheduled_pickup_at", { ascending: Boolean(opts.ascending) })
      .order("trip_number", { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []).map((r) => normalizeTrip(r)));
    if (!data || data.length < PAGE) return out;
  }
}

export async function updateTrip(supabase: SupabaseClient, id: string, patch: Partial<Trip>): Promise<Trip> {
  const { data, error } = await supabase.from("trips").update(patch).eq("id", id).select("*").single();
  if (error) throw new Error(error.message);
  return normalizeTrip(data);
}

export async function insertTrip(supabase: SupabaseClient, row: Partial<Trip>): Promise<Trip> {
  const { data, error } = await supabase.from("trips").insert(row).select("*").single();
  if (error) throw new Error(error.message);
  return normalizeTrip(data);
}

/** Save a text file (CSV) on the phone / computer. */
export function downloadText(filename: string, text: string, type = "text/csv") {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
