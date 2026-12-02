# Project context: DC Metro Black Car

Read this whole file before any work in this repo. Read AGENTS.md first (this Next.js version differs from what you may know). Ask Kal before anything marked ASK.

## 1. The business

- Owner: Kal. Legal entity: Amariah LLC. Google Business Profile name: "Amariah Black Car".
- Website brand (rank-and-rent site): "DC Metro Black Car". All identity lives in `config/tenant.ts`. Never hardcode identity in pages; use `tenant.*`.
- Legal line to keep: "DC Metro Black Car is operated by Amariah LLC (Amariah Black Car)".
- Booking email: amariahva@gmail.com. Phone: (571) 290-1541.
- One vehicle: 2024 Cadillac Lyriq, all-electric luxury SUV, up to 4 passengers.
- Kal works from his phone. Everything he must see or approve has to be mobile friendly.

## 2. Service-area and pricing rules (never break)

- These rules are legal requirements. Do not change them. Do not publish license or permit details anywhere on the site (Kal shows them to customers in person on request).
- Allowed: trips within DC, within Virginia, and between DC and Virginia.
- Not allowed: pickups in Maryland (including BWI). Maryland drop-offs: "we'll confirm availability", never promised.
- Pricing must be time-and-distance or hourly, never flat fares (this is what keeps cross-border trips inside the WMATC taxicab exemption):
  - Metered: $20 base + $3.25 per mile + $0.75 per minute, $65 minimum.
  - Hourly ("as directed"): $95 per hour, 2-hour minimum.
  - Tolls billed at cost; gratuity optional; no surge pricing.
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
2. **Pricing copy:** metered + hourly rates from section 2 on home, FAQ, hourly and airport pages. No flat fares.
3. **Reviews:** Testimonials section and `aggregateRating` render only once non-placeholder reviews exist in `config/tenant.ts`.
4. **License details removed** from the site; the legal statement lives in `tenant.legal.serviceStatement`.

Now:

5. **Quote page `/quote`:**
   - Pickup and drop-off inputs with address autocomplete, plus a "Metered" / "Hourly" switch.
   - Driving miles and minutes from a maps API (key in an environment variable, restricted to the site's domain). This is a static GitHub Pages site, so call the API client-side, or ASK before adding a host with server functions.
   - Fare is computed in code (formula in one small `lib/fare.ts` with unit tests), shown as "Estimated fare. Final fare is metered on actual miles and minutes; tolls at cost; gratuity optional."
   - Block Maryland pickups with a polite message; flag Maryland drop-offs as "we'll confirm".
   - "Request this ride" sends the trip details through the existing contact-form path (`tenant.booking.leadFormEndpoint`, or the mailto fallback) to amariahva@gmail.com.
   - Link to /quote from the header, the sticky call area and the airport pages.
6. **Legal text:** reword `tenant.legal.serviceStatement` so it no longer says the service "does not use app-based dispatch" (a booking app is coming). Keep "prearranged, not a street-hail service".
7. Run `npx tsc --noEmit` and `npm run lint` after each task. Note that `npm run build` may fail in sandboxes that can't reach Google Fonts; GitHub Actions builds it fine.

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
