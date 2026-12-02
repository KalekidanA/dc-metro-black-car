// Supabase Edge Function (Deno): email a trip receipt through Resend.
//
// Called by /driver with the signed-in driver's token. It checks the caller
// is a driver (row-level security), that the trip is completed, and sends
// ONLY to the passenger email saved on that trip. Secrets live in Supabase:
//   supabase secrets set RESEND_API_KEY=... RECEIPT_FROM="DC Metro Black Car <receipts@your-domain>"
//   (optional) RECEIPT_BCC=you@example.com  — a copy for your records
// Resend can only email customers from a domain you've verified with Resend.
// Deploy: supabase functions deploy send-receipt
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "POST only" });

  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("RECEIPT_FROM");
  if (!apiKey || !from) return json(500, { error: "RESEND_API_KEY / RECEIPT_FROM not set" });

  const authorization = req.headers.get("Authorization") ?? "";
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authorization } },
  });

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return json(401, { error: "Not signed in" });
  const { data: isDriver } = await supabase.rpc("is_driver");
  if (!isDriver) return json(403, { error: "Not a driver" });

  let body: { tripId?: string; subject?: string; html?: string; text?: string };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Bad JSON" });
  }
  if (!body.tripId || !body.subject || !body.html || !body.text) return json(400, { error: "Missing fields" });

  const { data: trip, error } = await supabase
    .from("trips")
    .select("trip_number, status, passenger_email")
    .eq("id", body.tripId)
    .maybeSingle();
  if (error || !trip) return json(404, { error: "Trip not found" });
  if (trip.status !== "completed") return json(400, { error: "Trip is not completed" });
  if (!trip.passenger_email) return json(400, { error: "No passenger email on this trip" });
  if (!body.subject.includes(trip.trip_number)) return json(400, { error: "Subject must name the trip" });

  const bcc = Deno.env.get("RECEIPT_BCC");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [trip.passenger_email],
      ...(bcc ? { bcc: [bcc] } : {}),
      subject: body.subject.slice(0, 200),
      html: body.html,
      text: body.text,
    }),
  });
  if (!res.ok) return json(502, { error: `Resend: ${await res.text()}` });
  return json(200, { ok: true });
});
