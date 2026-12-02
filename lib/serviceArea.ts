/**
 * Service-area rules (legal requirement — see docs/PROJECT_CONTEXT.md §2):
 * - Pickups: DC or Virginia only. Maryland pickups (incl. BWI) are not allowed.
 * - Drop-offs: DC or Virginia are fine; Maryland (or anywhere else) is
 *   "we'll confirm availability", never promised.
 * Pure functions, no imports, so they run under `node --test`.
 */

export type Region = "DC" | "VA" | "MD" | "OTHER" | "UNKNOWN";

export type AreaCheck =
  | { status: "ok" }
  | { status: "blocked"; message: string }
  | { status: "confirm"; message: string }
  | { status: "unknown"; message: string };

/** From a US state code (e.g. Google's administrative_area_level_1 shortText). */
export function regionFromState(state: string | null | undefined): Region {
  if (!state) return "UNKNOWN";
  const s = state.trim().toUpperCase();
  if (s === "DC" || s === "DISTRICT OF COLUMBIA") return "DC";
  if (s === "VA" || s === "VIRGINIA") return "VA";
  if (s === "MD" || s === "MARYLAND") return "MD";
  return "OTHER";
}

/** Best-effort guess from free text, used when no structured address is available. */
export function regionFromText(text: string): Region {
  const t = ` ${text} `;
  if (/\bBWI\b|Baltimore|Maryland|,\s*MD\b|\bMD\s+\d{5}\b/i.test(t)) return "MD";
  const zip = t.match(/\b(\d{5})(?:-\d{4})?\b/);
  if (zip) {
    const z = Number(zip[1]);
    // 201xx is Northern Virginia (Dulles, Herndon, Sterling) — check before DC's 200xx–205xx.
    if ((z >= 20100 && z <= 20199) || (z >= 22000 && z <= 24699)) return "VA";
    if (z >= 20600 && z <= 21999) return "MD";
    if (z >= 20000 && z <= 20599) return "DC";
  }
  if (/\bDCA\b|\bIAD\b|Reagan National|Dulles|Virginia|,\s*VA\b/i.test(t)) return "VA";
  if (/Washington,?\s*D\.?C\.?\b|,\s*DC\b|District of Columbia/i.test(t)) return "DC";
  return "UNKNOWN";
}

export function checkPickup(region: Region): AreaCheck {
  switch (region) {
    case "DC":
    case "VA":
      return { status: "ok" };
    case "MD":
      return {
        status: "blocked",
        message:
          "Sorry — we can't pick up in Maryland (including BWI). We pick up anywhere in DC and Virginia, and we're happy to help with a trip that starts there.",
      };
    case "OTHER":
      return {
        status: "blocked",
        message: "Sorry — pickups are available in DC and Virginia only.",
      };
    default:
      return {
        status: "unknown",
        message: "Pickups are available in DC and Virginia only. We'll confirm your pickup location when we reply.",
      };
  }
}

export function checkDropoff(region: Region): AreaCheck {
  switch (region) {
    case "DC":
    case "VA":
      return { status: "ok" };
    case "MD":
    case "OTHER":
      return {
        status: "confirm",
        message: "Drop-offs outside DC and Virginia aren't always available — we'll confirm availability for this destination before your trip.",
      };
    default:
      return { status: "ok" };
  }
}

export type ServedAirport = "DCA" | "IAD";

/**
 * Detects DCA or Dulles (IAD) for the airport fee. Requires an airport
 * name or code — a plain "Dulles, VA" street address (the town) is not the
 * airport. BWI is never served as a pickup (see checkPickup).
 */
export function servedAirport(text: string): ServedAirport | null {
  if (/\bDCA\b|Reagan (Washington )?National/i.test(text)) return "DCA";
  if (/\bIAD\b|Dulles International|Washington Dulles|Dulles Airport/i.test(text)) return "IAD";
  return null;
}

/** Trip area for pricing and the trip record. VA-only = pickup AND drop-off in Virginia. */
export type TripArea = "va_only" | "va_dc" | "dc_only" | "other";

export function tripArea(pickup: Region, dropoff: Region): TripArea {
  if (pickup === "VA" && dropoff === "VA") return "va_only";
  if (pickup === "DC" && dropoff === "DC") return "dc_only";
  if ((pickup === "VA" && dropoff === "DC") || (pickup === "DC" && dropoff === "VA")) return "va_dc";
  return "other";
}
