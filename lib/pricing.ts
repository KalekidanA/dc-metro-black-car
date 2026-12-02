import { tenant } from "@/config/tenant";

/** The single vehicle currently in the fleet. */
export const vehicle = tenant.fleet.vehicleTypes[0];

const p2p = tenant.pricing.pointToPoint;

const money = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);

/** e.g. "$20 base + $3.25/mile + $0.75/minute, $65 minimum" */
export const pointToPointRateText = `${money(p2p.baseFare)} base + ${money(p2p.perMile)}/mile + ${money(p2p.perMinute)}/minute, ${money(p2p.minimumFare)} minimum`;

/** Applies to both metered and hourly service. */
export const pricingNotes = "Tolls are billed at cost, gratuity is optional, and there is no surge pricing.";

/** e.g. "$95/hr with a 2-hour minimum" */
export const hourlyRateText = `${money(vehicle.hourlyRate)}/hr with a ${vehicle.minimumHours}-hour minimum`;

export const pointToPointRates = [
  { label: "Base fare", value: money(p2p.baseFare) },
  { label: "Per mile", value: money(p2p.perMile) },
  { label: "Per minute", value: money(p2p.perMinute) },
  { label: "Minimum fare", value: money(p2p.minimumFare) },
];

/** Reviews that are real (not placeholders). Drives Testimonials + aggregateRating. */
export const realReviews = tenant.reviews.filter((r) => !r.isPlaceholder);
