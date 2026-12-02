/**
 * GPS mileage for Start/End trip. Accumulates great-circle distance between
 * position fixes, skipping inaccurate fixes and impossible jumps. The driver
 * can always correct the result before ending the trip.
 */

export type Fix = { lat: number; lon: number; accuracy: number; time: number };
export type Track = { miles: number; last: Fix | null; points: number };

export const EMPTY_TRACK: Track = { miles: 0, last: null, points: 0 };

const EARTH_RADIUS_MI = 3958.7613;
const MAX_ACCURACY_M = 50; // ignore fixes worse than this
const MIN_STEP_MI = 0.005; // ~8 m: ignore jitter while stopped
const MAX_SPEED_MPH = 110; // ignore jumps faster than this

export function haversineMiles(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function addFix(track: Track, fix: Fix): Track {
  if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lon) || fix.accuracy > MAX_ACCURACY_M) return track;
  if (!track.last) return { miles: track.miles, last: fix, points: track.points + 1 };
  const step = haversineMiles(track.last, fix);
  const hours = (fix.time - track.last.time) / 3_600_000;
  if (hours <= 0) return track;
  if (step / hours > MAX_SPEED_MPH) return track; // a glitch; keep the previous anchor
  if (step < MIN_STEP_MI) return track; // jitter; keep the anchor so slow creeping still adds up
  return { miles: track.miles + step, last: fix, points: track.points + 1 };
}

/** Rounded to 0.1 mi, as stored on the trip. */
export function trackMiles(track: Track): number {
  return Math.round(track.miles * 10) / 10;
}
