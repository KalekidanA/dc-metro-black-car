/**
 * Browser-side Google Maps Platform calls (Places API (New) + Routes API).
 * This site is static (GitHub Pages), so these run client-side with a
 * browser key. Both endpoints allow CORS.
 *
 * KEY SETUP (Google Cloud console):
 * - Enable "Places API (New)" and "Routes API".
 * - Restrict the key: Application restriction = Websites
 *   (https://kalekidana.github.io/* plus any custom domain), API restriction =
 *   only those two APIs.
 * - Add it as the GitHub Actions secret GOOGLE_MAPS_API_KEY; the deploy
 *   workflow exposes it at build time as NEXT_PUBLIC_GOOGLE_MAPS_API_KEY.
 * With no key, the quote page falls back to manual miles/minutes entry.
 */

export const mapsApiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";

// Bias suggestions toward the DC metro area (downtown DC, ~60 km radius).
const DC_CENTER = { latitude: 38.9072, longitude: -77.0369 };

export type Suggestion = { placeId: string; main: string; secondary: string };
export type PlaceDetails = { placeId: string; address: string; state: string | null };

type AutocompleteResponse = {
  suggestions?: {
    placePrediction?: {
      placeId: string;
      text?: { text: string };
      structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } };
    };
  }[];
};

type PlaceResponse = {
  id: string;
  formattedAddress?: string;
  displayName?: { text: string };
  addressComponents?: { shortText?: string; types?: string[] }[];
};

type RoutesResponse = { routes?: { distanceMeters?: number; duration?: string }[] };

function headers(fieldMask?: string): HeadersInit {
  return {
    "Content-Type": "application/json",
    "X-Goog-Api-Key": mapsApiKey,
    ...(fieldMask ? { "X-Goog-FieldMask": fieldMask } : {}),
  };
}

export function newSessionToken(): string {
  return crypto.randomUUID();
}

export async function autocomplete(input: string, sessionToken: string, signal?: AbortSignal): Promise<Suggestion[]> {
  const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
    method: "POST",
    headers: headers(),
    signal,
    body: JSON.stringify({
      input,
      sessionToken,
      includedRegionCodes: ["us"],
      locationBias: { circle: { center: DC_CENTER, radius: 60000 } },
    }),
  });
  if (!res.ok) throw new Error(`Autocomplete failed (${res.status})`);
  const data = (await res.json()) as AutocompleteResponse;
  return (data.suggestions ?? [])
    .map((s) => s.placePrediction)
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .map((p) => ({
      placeId: p.placeId,
      main: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "",
      secondary: p.structuredFormat?.secondaryText?.text ?? "",
    }));
}

export async function placeDetails(placeId: string, sessionToken: string): Promise<PlaceDetails> {
  const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?sessionToken=${encodeURIComponent(sessionToken)}`;
  const res = await fetch(url, { headers: headers("id,displayName,formattedAddress,addressComponents") });
  if (!res.ok) throw new Error(`Place lookup failed (${res.status})`);
  const p = (await res.json()) as PlaceResponse;
  const state =
    p.addressComponents?.find((c) => c.types?.includes("administrative_area_level_1"))?.shortText ?? null;
  const name = p.displayName?.text;
  const address = p.formattedAddress ?? name ?? "";
  return {
    placeId: p.id,
    // Keep a venue/airport name visible ("Washington Dulles International Airport, 1 Saarinen Cir…").
    address: name && !address.startsWith(name) ? `${name}, ${address}` : address,
    state,
  };
}

/** Driving distance (meters) and duration (seconds) between two places. */
export async function drivingRoute(
  originPlaceId: string,
  destinationPlaceId: string,
  departureTime?: Date,
): Promise<{ distanceMeters: number; durationSeconds: number }> {
  const body: Record<string, unknown> = {
    origin: { placeId: originPlaceId },
    destination: { placeId: destinationPlaceId },
    travelMode: "DRIVE",
    routingPreference: "TRAFFIC_AWARE",
  };
  // Routes API rejects past departure times; only send a future one.
  if (departureTime && departureTime.getTime() > Date.now() + 60_000) {
    body.departureTime = departureTime.toISOString();
  }
  const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: headers("routes.distanceMeters,routes.duration"),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Route lookup failed (${res.status})`);
  const data = (await res.json()) as RoutesResponse;
  const route = data.routes?.[0];
  if (!route?.distanceMeters || !route.duration) throw new Error("No driving route found");
  return { distanceMeters: route.distanceMeters, durationSeconds: parseFloat(route.duration) };
}
