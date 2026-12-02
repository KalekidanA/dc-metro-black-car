"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Browser Supabase client for the driver tools. Uses the project's public
 * (anon / publishable) key — safe in the browser because every table is
 * protected by row-level security (supabase/migrations). Never put the
 * service-role key in the website.
 *
 * Set at build time (GitHub Actions secrets → deploy workflow):
 *   NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const supabaseConfigured = Boolean(url && anonKey);

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!supabaseConfigured) throw new Error("Supabase is not configured");
  client ??= createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" },
  });
  return client;
}

/** Optional Edge Function that emails receipts via Resend (supabase/functions/send-receipt). */
export const receiptFunctionEnabled = process.env.NEXT_PUBLIC_RECEIPT_EMAIL === "edge";
