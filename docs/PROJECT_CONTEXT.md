# Project context: DC Metro Black Car

Read this whole file before any work in this repo. Read AGENTS.md first (this Next.js version differs from what you may know). Ask Kal before anything marked ASK.

## 1. The business

- Owner: Kal. Legal entity: Amariah LLC. Google Business Profile name: "Amariah Black Car".
- Website brand (rank-and-rent site): "DC Metro Black Car". All identity lives in `config/tenant.ts`. Never hardcode identity in pages; use `tenant.*`.
- Legal line to keep: "DC Metro Black Car is operated by Amariah LLC (Amariah Black Car)".
- Booking email: amariahva@gmail.com. Phone: (571) 290-1541.
- One vehicle: 2024 Cadillac Lyriq, all-electric luxury SUV, up to 4 passengers. Plate: AMRYAH (`tenant.fleet.vehicleTypes[0].plate`; required on the DFHV manifest and receipts).
- Phone (571) 290-1541 lives only in `tenant.phone`, which feeds every tel: link, the sticky bar and JSON-LD.
- Kal works from his phone. Everything he must see or approve has to be mobile friendly.

## 2. Service-area and pricing rules (never break)

- These rules are legal requirements. Do not change them. Do not publish license or permit details anywhere on the site (Kal shows them to customers in person on request).
- Allowed: trips within DC, within Virginia, and between DC and Virginia.
- Not allowed: pickups in Maryland (including BWI). Maryland drop-offs: "we'll confirm availability", never promised.
- Pricing must be time-and-distance or hourly, never flat fares (this is what keeps cross-border trips inside the WMATC taxicab exemption). Point-to-point rides booked ahead are priced by distance and time. Source of truth: the "Rates" tab of the Rate Card & Quote Calculator sheet (https://claude.ai/artifact/EuUY654YzNQtpKYsys5QqX). Every number below lives in one config object (`tenant.pricing` in `config/tenant.ts`) so it can change in one place:
  - Metered (point-to-point): $15 base + $0.90 per driving minute + a per-mile rate set by trip length: trips of 70 miles or less pay $2.85 for every mile; trips over 70 miles pay $2.00 for every mile (the whole trip, not only the miles past 70). For trips over 70 miles the time charge is capped at $106.50. Minimum $75 for base + miles + time, before fees.
  - Virginia-only trips (pickup AND drop-off in Virginia, from the geocoded state): minimum is a 1-hour contract at $85 (instead of $75), and the airport fee is $10 (instead of $20). Trip area is recorded as `va_only`, `va_dc` or `dc_only` (`tripArea` in `lib/serviceArea.ts`).
  - Formula (point-to-point): total = max(base + miles × mileRate + timeCharge, $75) + airport fee + reserved wait + early/late fee + tolls + wait charge. mileRate = $2.85 if miles ≤ 70, else $2.00. timeCharge = minutes × $0.90, capped at $106.50 when miles > 70. Miles and minutes come from the maps API for the actual pickup and drop-off addresses, so every quote is location-specific.
  - Reserved wait: optional $20 when the rider books the driver to wait up to 30 min (e.g. greet at arrivals); those 30 minutes are free, then $0.90/min. Without it, standard pickups get 10 free minutes. Never on hourly bookings. The quote form needs a "Reserve wait (+$20)" toggle.
  - Hourly ("as directed"): $95 per hour, 2-hour minimum, billed for the hours booked. Minutes past the booked hours are billed at $0.90 per minute. Includes 20 miles per booked hour; extra miles $3.00 each.
  - Wait: standard pickups get 10 free minutes from the booked pickup time (30 with a reserved wait). If the rider asks the driver to keep waiting, $0.90 per minute after the free minutes (point-to-point only; on hourly bookings the clock is already running). No-show or cancellation after the 10 free minutes: charge 80% of the quoted fare.
  - Airport fee: flat $20 on any airport pickup or drop-off (DCA, IAD), auto-detected; $10 on Virginia-only trips.
  - Early/late fee: $15 for trips starting between midnight and 5 AM.
  - Tolls billed at cost; gratuity optional; no surge pricing.
  - Over 70 miles: show "Long distance: we'll confirm" and don't instantly book. Over 220 miles (EV range guardrail; New York is out): "Outside our service radius", no booking.
  - Test cases (must match exactly; encoded in `lib/fare.test.ts`): Old Town→DCA drop-off 5 mi/12 min, VA-only = $95.00; DCA→Old Town pickup 5 mi/12 min, VA-only, reserved wait, rider 40 min late = $124.00; Conrad DC→DCA 5 mi/15 min = $95.00; Conrad DC→Arlington 4 mi/12 min = $75.00; downtown DC→Dulles drop-off 27 mi/45 min = $152.45; Dulles→Tysons pickup 12 mi/20 min, VA-only, reserved wait, rider 50 min late = $133.00; Old Town→DCA (VA-only) at 4:30 AM = $110.00; hourly 3 h/45 mi = $285.00; hourly 2 h/55 mi, 15 min over = $248.50; Alexandria→Richmond 105 mi/120 min (VA-only) = $331.50; DC→Philadelphia 139 mi/150 min = $399.50; DC→NYC 228 mi = "Outside our service radius". No-show on the Old Town→DCA trip = $76.00 (80% of the fare, excluding wait charges).
- Never write guarantees or promises ("guaranteed", "always on time", "every time").

## 3. Architecture rule: code does the math, agents do the growth

- Code (website and app) handles everything that must be exact: fare calculation, booking records, the DFHV trip manifest, receipts. No AI ever calculates a fare or writes a manifest entry.
- AI agents handle growth only: finding leads, drafting outreach, follow-ups, Google Business posts, weekly reports. They never quote rides or book anything.

## 4. Agent workflows already running in the background (do not rebuild these)

- **Weekly Growth Run** (a Claude scheduled task, every Sunday 6:47 PM ET, runs in the cloud):
  1. Checks Gmail for replies from leads.
  2. Drafts follow-ups (Gmail drafts only) for leads contacted 5+ days ago.
  3. Adds 5 new verified leads (at least 3 in DC) to the lead sheet.
  4. Drafts up to 3 new outreach emails (drafts only; Kal sends them himself).
  5. Writes one Google Business Profile post.
  6. Emails Kal a short mobile summary and sends a push notification.
- **Lead sheet**: a Claude Sheet with tabs "Leads" (Account, Type, Priority, Status, Area, Why they need a car, First contact, Next step, Source, Last contacted, Contact email) and "Messages" (outreach templates).
- **OpenRouter** (for any future in-app or server-side AI): two keys.
  - `amariah-clients`: Claude only (`anthropic/claude-haiku-5.5` for routine work, `anthropic/claude-sonnet-5.5` for customer-facing writing). Anything containing a name, phone, email, address or trip uses this key, with `provider.data_collection: "deny"`.
  - `amariah-public`: free models for public-only tasks (research, general post drafts), with Haiku as fallback.
  - Route by a fixed code rule (client field present means Claude), never by asking an AI.
  - Keys go in environment variables, never in code or commits.
- **n8n** (local, on Kal's MacBook, for experiments only): a routing test workflow and an unpublished "Concierge" workflow. Not used in production.

## 5. Website tasks

Done:

1. **Fleet:** one vehicle only (the Lyriq, up to 4 passengers, $95/hr, 2-hour minimum). `site.priceRange` updated.
2. **Reviews:** Testimonials section and `aggregateRating` render only once non-placeholder reviews exist in `config/tenant.ts`.
3. **License details removed** from the site.
4. **Legal text:** `tenant.legal.serviceStatement` (formerly `dfhvStatement`) no longer says "does not use app-based dispatch"; keeps "prearranged, not a street-hail service".
5. **Quote page `/quote`** (first version): address autocomplete (Google Places API (New) + Routes API, client-side, key in `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` / GitHub secret `GOOGLE_MAPS_API_KEY`), Metered/Hourly switch, Maryland pickup block, Maryland drop-off "we'll confirm", "Request this ride" via `lib/lead.ts` (Formspree endpoint or mailto to amariahva@gmail.com), linked from header, sticky bar and airport pages.

6. **Rate card** (one config object `tenant.pricing`, computed only in `lib/fare.ts`, all test cases in `lib/fare.test.ts`, `npm test`), including the Virginia-only minimum and airport fee; pricing copy on home, FAQ, hourly and airport pages and in structured data.
7. **Quote page update:** pickup date and time (midnight–5 AM fee), "Reserve wait (+$20)" toggle, DCA/IAD airport detection, Virginia-only detection, full fare breakdown, >70 mi "Long distance: we'll confirm", >220 mi "Outside our service radius".

Open questions for Kal (pricing):
- The airport fee and the midnight–5 AM fee currently also apply to hourly bookings. Confirm or change.
- The FAQ says cancelling before the driver arrives is free (the 80% charge applies only to a no-show or cancellation after the free wait minutes). Confirm the wording.

8. **Driver tools** (decided with Kal: Supabase free tier; screens live in this site at `/driver`; website requests stay email/Formspree and Kal enters every trip himself; receipts by email via Resend, with a mail-app fallback). Setup steps: `docs/DRIVER_SETUP.md`.
   - **Database:** `supabase/migrations/20261202000001_driver_tools.sql`. Each trip gets a number `AMR-YYYY-0001` from the database (sequential per year in DC time, never reused). Trip fields: status, booked_via, booked_at, arranged_by (passenger name), trip_area (va_only | va_dc | dc_only), contract_hours (≥1 if VA-only), passenger_count, scheduled/actual pickup and drop-off time and address, miles, GPS miles, driving minutes, fare breakdown (JSON from `lib/fare.ts`), fare_total, tolls, tip, payment_method, plate (AMRYAH), operator "Amariah LLC (DC Metro Black Car)" (`tenant.records`).
   - **Rules enforced in the database:** row-level security (only users in `drivers`); trips and the audit log can't be deleted or truncated (records kept ≥3 years; cancel instead); trip numbers are immutable; a trip can't be `completed` without all 8 DFHV items; VA-only needs a contract of ≥1 hour; every change goes into `trip_audit`. Tests: `npm run test:db` (local Postgres).
   - **`/driver`** (phone-first; email-code or magic-link sign-in, no sign-ups): trip list; New trip form (quote from `lib/fare.ts` via `lib/tripFare.ts`); confirm/decline; edit before pickup; Start trip (pickup time + GPS miles, saved on the phone, screen kept awake); End trip with editable times, miles, minutes, wait/overtime, tolls, tip, payment and passengers. End is blocked until all 8 DFHV items are filled. Then the receipt (itemized, operator, phone, DFHV complaints (855) 484-4966): emailed through `supabase/functions/send-receipt` (Resend) when `RECEIPT_EMAIL=edge`, else opened in the phone's mail app, or shared/texted. No-show charge is 80% of the quote; cancel keeps the record.
   - **`/driver/inspector`:** trips driven in the last 48 hours, DC view (dc_only + va_dc) and Virginia view (va_only + va_dc), print and CSV. Works offline (service worker `public/driver-sw.js` + saved copy on the phone).
   - **`/driver/earnings`:** monthly/yearly trips, fares (excl. tolls and tips), airport fees, tolls, tips, business miles, IRS deduction (rate in the `settings` table, default $0.725/mi, editable), earnings CSV, trips CSV, full backup (JSON + CSV).
   - **Secrets:** only the Supabase URL and public anon key go in the site (GitHub secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY`). The Resend key lives in Supabase secrets. The service-role key is never used by the site.
   - `/driver` is hidden from search (noindex + robots.txt) and hides the public header, footer and call bar.

Always run `npx tsc --noEmit`, `npm run lint` and `npm test` after each task. Note that `npm run build` may fail in sandboxes that can't reach Google Fonts; GitHub Actions builds it fine.

## 6. Future app (plan only; ASK before starting)

- One codebase for iOS, Android and the web: Expo (React Native + web). Separate repo, private data.
- Week 1, what DFHV checks:
  - **Trip manifest** with all eight DFHV items: company/operator name; pickup and drop-off date, time and location; mileage; total fare; payment method; vehicle plate; number of passengers; unique trip number (e.g. AMR-2026-0001). The destination may read "as directed" during an hourly trip and is filled in at drop-off. Add a one-tap "Show inspector" screen and a PDF/CSV export.
  - **Trip flow on Kal's phone:** Start trip and End trip record the times and GPS miles; the fare comes from the same `fare.ts` rules; manual mileage correction is allowed.
  - **Receipts** by text or email: origin and destination, total distance and time, fare breakdown including fees and gratuity, trip number, company name, contact and plate.
- Week 2: client booking page (the website's /quote can hand off to it), company accounts with monthly statements, Stripe card payments.
- Storage: a hosted database (records must survive a lost phone), never only local storage.
- Agents can plug in later (for example, the Monday report reads the manifest), but agents never write manifest entries or fares.

## 7. Working rules

- Small commits with clear messages; never force-push; never commit secrets.
- Mobile-first layouts; test the quote page at phone width.
- When unsure about anything legal, pricing or licensing, ASK instead of guessing.
- This repo is public: never commit license/permit numbers, keys, or client data.
