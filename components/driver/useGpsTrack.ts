"use client";

import { useEffect, useState } from "react";
import { addFix, EMPTY_TRACK, type Track } from "@/lib/gps";

const key = (tripId: string) => `driver:gps:${tripId}`;

function load(tripId: string): Track {
  try {
    const raw = localStorage.getItem(key(tripId));
    return raw ? (JSON.parse(raw) as Track) : EMPTY_TRACK;
  } catch {
    return EMPTY_TRACK;
  }
}

export function clearGpsTrack(tripId: string) {
  try {
    localStorage.removeItem(key(tripId));
  } catch {}
}

/**
 * GPS miles for an in-progress trip. Saved on the phone (localStorage) so a
 * reload or a dropped connection doesn't lose the count. Keeps the screen
 * awake while tracking: browsers stop GPS when the phone locks.
 */
export function useGpsTrack(tripId: string, active: boolean) {
  const [track, setTrack] = useState<Track>(() => load(tripId));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    if (!("geolocation" in navigator)) {
      queueMicrotask(() => setError("This browser has no GPS — enter miles by hand."));
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setError(null);
        setTrack((prev) => {
          const next = addFix(prev, {
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            time: pos.timestamp,
          });
          if (next !== prev) {
            try {
              localStorage.setItem(key(tripId), JSON.stringify(next));
            } catch {}
          }
          return next;
        });
      },
      (err) =>
        setError(
          err.code === err.PERMISSION_DENIED
            ? "Location is blocked — allow it for this site, or enter miles by hand."
            : "Waiting for GPS…",
        ),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [tripId, active]);

  // Keep the screen on while tracking (re-acquired when the page is shown again).
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const acquire = () => {
      if (document.visibilityState === "visible") {
        navigator.wakeLock.request("screen").then((l) => (lock = l)).catch(() => {});
      }
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      document.removeEventListener("visibilitychange", acquire);
      lock?.release().catch(() => {});
    };
  }, [active]);

  return { track, error };
}
