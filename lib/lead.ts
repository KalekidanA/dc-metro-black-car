import { tenant } from "@/config/tenant";

/**
 * Sends a lead (reservation / ride request) through the site's only
 * delivery path. GitHub Pages has no server, so:
 * - if tenant.booking.leadFormEndpoint (e.g. Formspree) is set, POST there;
 * - otherwise open a prefilled mailto: to tenant.booking.leadEmailTo.
 * Returns which path was used so the UI can show the right confirmation.
 */
export async function submitLead(
  subject: string,
  fields: [label: string, value: string | null | undefined][],
): Promise<"posted" | "mailto"> {
  const filled = fields.filter((f): f is [string, string] => Boolean(f[1] && f[1].trim()));

  if (!tenant.booking.leadFormEndpoint) {
    const body = filled.map(([k, v]) => `${k}: ${v}`).join("\n");
    // encodeURIComponent, not URLSearchParams: the latter turns spaces into "+",
    // which some mail apps show literally.
    window.location.href = `mailto:${tenant.booking.leadEmailTo}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    return "mailto";
  }

  const res = await fetch(tenant.booking.leadFormEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ _subject: subject, ...Object.fromEntries(filled) }),
  });
  if (!res.ok) throw new Error("Something went wrong. Please try again or call us directly.");
  return "posted";
}
