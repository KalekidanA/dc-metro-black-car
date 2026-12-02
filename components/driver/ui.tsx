"use client";

/** Small shared UI bits for the phone-first driver tools. */

export const input =
  "w-full rounded-md border border-black/20 bg-white px-3 py-3 text-base text-black placeholder:text-black/35 focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold";
export const label = "block text-xs font-semibold uppercase tracking-wide text-black/60";
export const btn =
  "inline-flex min-h-12 items-center justify-center rounded-md px-4 py-3 text-sm font-semibold uppercase tracking-wide transition disabled:cursor-not-allowed disabled:opacity-50";
export const btnPrimary = `${btn} bg-gold text-black hover:bg-gold-light`;
export const btnDark = `${btn} bg-black text-ivory hover:bg-charcoal`;
export const btnGhost = `${btn} border border-black/20 bg-white text-black hover:border-gold`;
export const btnDanger = `${btn} border border-red-300 bg-white text-red-700 hover:bg-red-50`;

export const usd = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD" });

export function dcDateTime(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" }) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", ...opts });
}

/** Value for <input type="datetime-local"> in the phone's local time. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function Field({ id, text, children, hint }: { id: string; text: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <label htmlFor={id} className={label}>
        {text}
      </label>
      <div className="mt-1">{children}</div>
      {hint && <p className="mt-1 text-xs text-black/50">{hint}</p>}
    </div>
  );
}

export function Banner({ tone = "info", children }: { tone?: "info" | "warn" | "error" | "ok"; children: React.ReactNode }) {
  const cls = {
    info: "border-black/10 bg-white text-black/80",
    warn: "border-gold/50 bg-gold/10 text-black",
    error: "border-red-300 bg-red-50 text-red-800",
    ok: "border-green-300 bg-green-50 text-green-900",
  }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-md border px-3 py-2 text-sm ${cls}`}>
      {children}
    </div>
  );
}

export function StatusChip({ status, label: text }: { status: string; label: string }) {
  const cls: Record<string, string> = {
    requested: "bg-gold/20 text-black",
    confirmed: "bg-black text-ivory",
    in_progress: "bg-green-600 text-white",
    completed: "bg-green-100 text-green-900",
    declined: "bg-black/10 text-black/60",
    cancelled: "bg-black/10 text-black/60",
    no_show: "bg-red-100 text-red-800",
  };
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls[status] ?? "bg-black/10"}`}>{text}</span>;
}
