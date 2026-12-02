"use client";

import { useEffect, useId, useRef, useState } from "react";
import { autocomplete, mapsApiKey, newSessionToken, placeDetails, type Suggestion } from "@/lib/maps";
import { regionFromState, regionFromText } from "@/lib/serviceArea";

/** A typed or picked address. `state` is set once Google returns the place (null = no state). */
export type Location = { text: string; placeId?: string; state?: string | null };

export const EMPTY_LOCATION: Location = { text: "" };

const inputClass =
  "w-full rounded-sm border border-black/15 bg-white px-4 py-3 text-base text-black placeholder:text-black/35 focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold sm:text-sm";
const labelClass = "text-xs font-semibold uppercase tracking-wide text-black/60";

/** Region from the geocoded state when we have it, else a best-effort text guess. */
export function regionOf(loc: Location) {
  return loc.state !== undefined ? regionFromState(loc.state) : regionFromText(loc.text);
}

/* ------------------------------------------------------------------ */
/* Address input: Google Places autocomplete when a key is configured. */
/* ------------------------------------------------------------------ */

export function AddressInput({
  id,
  label,
  placeholder,
  value,
  onChange,
  required,
}: {
  id: string;
  label: string;
  placeholder: string;
  value: Location;
  onChange: (v: Location) => void;
  required?: boolean;
}) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const session = useRef<string | null>(null);
  const listId = useId();

  // Debounced autocomplete while typing (only for free text, not a picked place).
  const searching = Boolean(mapsApiKey) && !value.placeId && value.text.trim().length >= 3;

  useEffect(() => {
    if (!searching) return;
    const ctrl = new AbortController();
    const t = window.setTimeout(() => {
      session.current ??= newSessionToken();
      autocomplete(value.text, session.current, ctrl.signal)
        .then((s) => {
          setSuggestions(s);
          setActive(-1);
        })
        .catch(() => setSuggestions([]));
    }, 250);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [searching, value.text]);

  async function pick(s: Suggestion) {
    setOpen(false);
    setSuggestions([]);
    const label = s.secondary ? `${s.main}, ${s.secondary}` : s.main;
    onChange({ text: label, placeId: s.placeId, state: undefined });
    try {
      const d = await placeDetails(s.placeId, session.current ?? newSessionToken());
      onChange({ text: d.address || label, placeId: d.placeId, state: d.state });
    } catch {
      // Keep the picked label; region falls back to a text guess.
    } finally {
      session.current = null; // a session ends with a details call
    }
  }

  const showList = open && searching && suggestions.length > 0;

  return (
    <div className="relative">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        value={value.text}
        required={required}
        placeholder={placeholder}
        autoComplete="off"
        role={mapsApiKey ? "combobox" : undefined}
        aria-expanded={mapsApiKey ? showList : undefined}
        aria-controls={mapsApiKey ? listId : undefined}
        aria-autocomplete={mapsApiKey ? "list" : undefined}
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        className={`mt-1.5 ${inputClass}`}
        onChange={(e) => {
          onChange({ text: e.target.value });
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!showList) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, suggestions.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && active >= 0) {
            e.preventDefault();
            void pick(suggestions[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-sm border border-black/15 bg-white shadow-lg"
        >
          {suggestions.map((s, i) => (
            <li
              key={s.placeId}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                void pick(s);
              }}
              className={`cursor-pointer px-4 py-3 text-sm ${i === active ? "bg-gold/15" : "hover:bg-black/5"}`}
            >
              <span className="font-medium text-black">{s.main}</span>
              {s.secondary && <span className="block text-xs text-black/50">{s.secondary}</span>}
            </li>
          ))}
          <li className="px-4 py-1.5 text-right text-[10px] text-black/40">Powered by Google</li>
        </ul>
      )}
    </div>
  );
}

