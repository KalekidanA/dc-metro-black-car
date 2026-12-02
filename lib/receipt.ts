/**
 * Passenger receipt for a completed trip: itemized fare, trip number,
 * operator, contact, plate, and the DFHV complaints line. Pure function;
 * the driver app sends it (Edge Function + Resend, or the phone's mail app).
 */
import type { HourlyFare, PointToPointFare } from "./fare.ts";
import type { Trip } from "./trip.ts";

export type ReceiptBusiness = {
  brand: string;
  operator: string;
  phoneDisplay: string;
  email: string;
  /** DFHV complaints line, printed on every receipt. */
  complaintsPhone: string;
};

export type ReceiptLine = { label: string; amount: number };

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** Itemized lines for a fare breakdown (fees, tolls, wait). Tip is added separately. */
export function fareLines(fare: PointToPointFare | HourlyFare): ReceiptLine[] {
  const lines: ReceiptLine[] = [];
  if (fare.kind === "pointToPoint") {
    lines.push({ label: "Base fare", amount: fare.base });
    lines.push({ label: `Distance: ${fare.miles} mi × ${usd(fare.mileRate)}`, amount: fare.distanceCharge });
    lines.push({ label: `Time: ${fare.minutes} min${fare.timeCapped ? " (capped)" : ""}`, amount: fare.timeCharge });
    if (fare.minimumApplied) {
      lines.push({
        label: fare.vaOnly ? `Virginia trip minimum (${fare.contractHours}-hr contract) adjustment` : "Minimum fare adjustment",
        amount: Math.round((fare.rideFare - fare.rideSubtotal) * 100) / 100,
      });
    }
    if (fare.reservedWaitFee) lines.push({ label: "Reserved wait", amount: fare.reservedWaitFee });
    if (fare.waitCharge) lines.push({ label: `Wait time: ${fare.billedWaitMinutes} min`, amount: fare.waitCharge });
  } else {
    lines.push({
      label: `Hourly: ${fare.billedHours} h${fare.minimumApplied ? " (minimum)" : ""}`,
      amount: fare.timeCharge,
    });
    if (fare.extraMileCharge) lines.push({ label: `Extra miles: ${fare.extraMiles} mi`, amount: fare.extraMileCharge });
    if (fare.overtimeCharge) lines.push({ label: `Overtime: ${fare.overtimeMinutes} min`, amount: fare.overtimeCharge });
  }
  if (fare.airportFee) lines.push({ label: "Airport fee", amount: fare.airportFee });
  if (fare.earlyLateFee) lines.push({ label: "Early/late fee (midnight–5 AM)", amount: fare.earlyLateFee });
  if (fare.tolls) lines.push({ label: "Tolls (at cost)", amount: fare.tolls });
  return lines;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function when(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/New_York",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function buildReceipt(trip: Trip, biz: ReceiptBusiness) {
  if (trip.status !== "completed" || !trip.fare || trip.fare_total === null) {
    throw new Error("Receipts are only issued for completed trips with a final fare.");
  }
  const lines = fareLines(trip.fare);
  const fareTotal = trip.fare_total;
  const tip = trip.tip ?? 0;
  const charged = Math.round((fareTotal + tip) * 100) / 100;
  const minutes = trip.driving_minutes ?? (trip.fare.kind === "pointToPoint" ? trip.fare.minutes : null);

  const head: [string, string][] = [
    ["Trip number", trip.trip_number],
    ["Passenger", trip.arranged_by],
    ["Pickup", `${when(trip.pickup_at)} — ${trip.pickup_address}`],
    ["Drop-off", `${when(trip.dropoff_at)} — ${trip.dropoff_address ?? ""}`],
    ["Distance", `${trip.miles ?? 0} mi`],
    ["Time", minutes !== null ? `${minutes} min` : "—"],
    ["Passengers", String(trip.passenger_count)],
    ["Payment", trip.payment_method ?? "—"],
    ["Vehicle plate", trip.plate],
  ];
  const foot = [
    `${trip.operator}`,
    `${biz.phoneDisplay} · ${biz.email}`,
    `Questions or complaints about this trip: contact us, or the DC Department of For-Hire Vehicles at ${biz.complaintsPhone}.`,
  ];

  const subject = `Your ${biz.brand} receipt — ${trip.trip_number}`;
  const text = [
    `${biz.brand} — Receipt`,
    "",
    ...head.map(([k, v]) => `${k}: ${v}`),
    "",
    ...lines.map((l) => `${l.label}: ${usd(l.amount)}`),
    `Fare total: ${usd(fareTotal)}`,
    `Gratuity: ${usd(tip)}`,
    `Total charged: ${usd(charged)}`,
    "",
    ...foot,
  ].join("\n");

  const row = (k: string, v: string, bold = false) =>
    `<tr><td style="padding:4px 12px 4px 0;color:#555">${escapeHtml(k)}</td><td style="padding:4px 0;text-align:right${
      bold ? ";font-weight:600" : ""
    }">${escapeHtml(v)}</td></tr>`;
  const html = `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:16px;color:#111">
<h1 style="font-size:20px;margin:0 0 4px">${escapeHtml(biz.brand)}</h1>
<p style="margin:0 0 16px;color:#555">Receipt · ${escapeHtml(trip.trip_number)}</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">${head.map(([k, v]) => row(k, v)).join("")}</table>
<hr style="border:none;border-top:1px solid #ddd;margin:16px 0">
<table style="width:100%;border-collapse:collapse;font-size:14px">
${lines.map((l) => row(l.label, usd(l.amount))).join("")}
${row("Fare total", usd(fareTotal), true)}
${row("Gratuity", usd(tip))}
${row("Total charged", usd(charged), true)}
</table>
<hr style="border:none;border-top:1px solid #ddd;margin:16px 0">
${foot.map((f) => `<p style="margin:4px 0;font-size:12px;color:#555">${escapeHtml(f)}</p>`).join("")}
</body></html>`;

  return { subject, text, html, total: charged };
}
