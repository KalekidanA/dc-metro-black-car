import { tenant } from "@/config/tenant";

/** The single vehicle currently in the fleet. */
export const vehicle = tenant.fleet.vehicleTypes[0];

export const rates = tenant.pricing;
const { pointToPoint: p2p, hourly, wait, fees, limits } = rates;

export const money = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);

/** "$15 base + $2.85/mile + $0.90/minute, $75 minimum" */
export const pointToPointRateText = `${money(p2p.baseFare)} base + ${money(p2p.perMileShort)}/mile + ${money(p2p.perMinute)}/minute, ${money(p2p.minimumFare)} minimum`;

/** Long-distance rule in one sentence. */
export const longTripText = `Trips over ${p2p.longTripMiles} miles are ${money(p2p.perMileLong)}/mile for the whole trip, with the time charge capped at ${money(p2p.longTripTimeCap)}; we confirm those before booking.`;

/** "$95/hr with a 2-hour minimum" */
export const hourlyRateText = `${money(hourly.rate)}/hr with a ${hourly.minimumHours}-hour minimum`;

/** Virginia-only rule (pickup AND drop-off in Virginia). */
export const vaOnlyText = `Trips entirely within Virginia have a ${p2p.vaOnlyContractHours}-hour contract minimum of ${money(p2p.vaOnlyMinimumFare)} and a ${money(fees.vaOnlyAirportFee)} airport fee.`;

/** Airport fee in one phrase, e.g. "a $20 airport fee ($10 on Virginia-only trips)". */
export const airportFeeText = `a ${money(fees.airportFee)} airport fee (${money(fees.vaOnlyAirportFee)} on Virginia-only trips)`;

/** Hourly inclusions and overages. */
export const hourlyDetailText = `Includes ${hourly.includedMilesPerHour} miles per booked hour; extra miles are ${money(hourly.extraMileRate)} each, and time past your booked hours is ${money(hourly.overtimePerMinute)}/minute.`;

/** Fees that can apply on top of the fare. */
export const feesText = `${money(fees.airportFee)} airport fee on DCA and Dulles (IAD) pickups or drop-offs (${money(fees.vaOnlyAirportFee)} on trips entirely within Virginia). ${money(fees.earlyLateFee)} early/late fee for trips starting between midnight and 5 AM.`;

/** Wait-time policy. */
export const waitText = `Pickups include ${wait.freeMinutes} free wait minutes, then ${money(wait.perMinute)}/minute. Reserve a wait for ${money(wait.reservedWaitFee)} and your driver waits up to ${wait.reservedFreeMinutes} minutes (ideal for airport arrivals).`;

/** Applies to both metered and hourly service. */
export const pricingNotes = "Tolls are billed at cost, gratuity is optional, and there is no surge pricing.";

export const maxMilesText = `${limits.maxMiles} miles`;

export const pointToPointRates = [
  { label: "Base fare", value: money(p2p.baseFare) },
  { label: "Per mile", value: money(p2p.perMileShort) },
  { label: "Per minute", value: money(p2p.perMinute) },
  { label: "Minimum fare", value: money(p2p.minimumFare) },
];

/** Reviews that are real (not placeholders). Drives Testimonials + aggregateRating. */
export const realReviews = tenant.reviews.filter((r) => !r.isPlaceholder);
