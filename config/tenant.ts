/**
 * ============================================================================
 * TENANT CONFIG — the single source of truth for whichever operator is
 * currently "renting" this site.
 * ============================================================================
 *
 * WHY THIS FILE EXISTS
 * This is a rank-and-rent website: the domain, content, and SEO equity are a
 * long-term asset owned independently of whoever is currently fulfilling
 * rides. Every page in this project imports business identity (name, phone,
 * email, bio, service area, etc.) from THIS FILE ONLY — never hardcoded in a
 * page or component. That means swapping the site from one black car
 * operator to another is a one-file edit and a redeploy, not a content
 * rewrite.
 *
 * HOW TO SWAP TENANTS
 * 1. Edit the values below (name, phone, email, bio, credentials, etc).
 * 2. Replace image placeholders in /public/images (see comments at each
 *    field for the expected filenames).
 * 3. Update `reviews` with the new tenant's real testimonials, or leave the
 *    clearly-marked placeholders until real reviews are collected.
 * 4. Commit and redeploy (`vercel --prod` or push to your connected repo).
 * 5. Nothing else needs to change — every page, the JSON-LD structured data,
 *    metadata, and the sticky call button all read from this object.
 *
 * CALL TRACKING (e.g. CallRail)
 * `phone.number` and `phone.display` are the values rendered everywhere.
 * When you're ready to add call tracking, replace these two values with the
 * tracking number CallRail (or similar) issues you — the rest of the site
 * (tel: links, JSON-LD, sticky button) updates automatically because it all
 * flows through `tenant.phone`. If your provider needs a JS swap snippet
 * instead of a static number, that snippet can be dropped into
 * `app/layout.tsx` where the GA4 placeholder script lives, without touching
 * any page content.
 *
 * BOOKING METHOD
 * `booking.onlineBookingUrl` is left `null` for now. When an online booking
 * tool is added later, set it to that URL and any component that checks for
 * it (see components/BookNowButton.tsx) will automatically show a "Book
 * Online" option alongside call/contact-form.
 * ============================================================================
 */

import type { PricingRules } from "@/lib/fare";

export type Review = {
  /** Mark real reviews as isPlaceholder: false once collected. */
  isPlaceholder: boolean;
  author: string;
  rating: 1 | 2 | 3 | 4 | 5;
  text: string;
  source?: string;
};

export type Tenant = {
  /** Legal / DBA business name shown in headers, footer, and schema. */
  businessName: string;
  /** Short name used in tight spaces (mobile nav, sticky button). */
  shortName: string;
  tagline: string;

  phone: {
    /** E.164 format, used for tel: links and JSON-LD. Swap for a CallRail number later. */
    number: string;
    /** Human-formatted display version. */
    display: string;
  };

  email: string;

  address: {
    /** Car services are mobile-only; no public storefront. Used for schema "areaServed" + NAP consistency with Google Business Profile. */
    city: string;
    state: string;
    /** Keep in sync with the Google Business Profile service-area setting. */
    postalCode: string;
    country: string;
  };

  serviceArea: {
    summary: string;
    airports: { code: string; name: string; slug: string }[];
    primaryRegion: string;
    neighborhoods: string[];
    extendedRegion: string[];
  };

  operator: {
    bio: string;
    yearsExperience: number;
    insuranceStatement: string;
    credentials: string[];
  };

  booking: {
    phoneCallLabel: string;
    contactFormLabel: string;
    /** Set to a URL once an online booking tool is live; null = show phone + form only. */
    onlineBookingUrl: string | null;
    leadEmailTo: string;
    /**
     * GitHub Pages hosts this site as static files with no server, so the
     * contact form can't POST to an API route. Set this to a Formspree
     * endpoint (https://formspree.io/f/xxxxxxxx) once you've created a
     * free Formspree form pointed at leadEmailTo, and submissions will
     * post there directly. Until then (null), the form falls back to
     * opening a prefilled mailto: link — no signup required, but less
     * seamless than a real form POST.
     */
    leadFormEndpoint: string | null;
  };

  fleet: {
    vehicleTypes: {
      name: string;
      capacity: number;
      /** License plate — required on the DFHV trip manifest and receipts. */
      plate: string;
      description: string;
      imagePlaceholder: string;
    }[];
  };

  /**
   * EVERY price on the site and in the quote calculator comes from here.
   * Source of truth: the "Rates" tab of the Rate Card & Quote Calculator
   * sheet. Rules and test cases: docs/PROJECT_CONTEXT.md §2 and
   * lib/fare.test.ts (update the tests too when a rate changes).
   * Time-and-distance or hourly only — never flat fares.
   */
  pricing: PricingRules;

  /**
   * Only reviews with isPlaceholder: false are rendered on the site or used
   * for the JSON-LD aggregateRating. While every review is a placeholder, the
   * Testimonials section and aggregateRating are hidden automatically.
   */
  reviews: Review[];

  /**
   * Home-page photo carousel: the Lyriq around the DC metro area. Drop photos
   * into /public/images/gallery/ and set `image` to the path (e.g.
   * "/images/gallery/lyriq-georgetown.jpg"). null shows a labeled placeholder.
   */
  gallery: { image: string | null; alt: string; caption: string }[];

  social: {
    facebook?: string;
    instagram?: string;
    linkedin?: string;
    googleBusinessProfileUrl?: string;
  };

  legal: {
    /** Operator-of-record + "prearranged, not a taxi/app" statement (footer, FAQ, About). */
    serviceStatement: string;
  };

  /** Trip records and receipts (driver tools, /driver). Never shown on the public site. */
  records: {
    /** Operator name on every trip record and receipt. */
    operator: string;
    /** Trip numbers look like `${tripPrefix}-2026-0001` (set in the database migration). */
    tripPrefix: string;
    /** Complaints line printed on passenger receipts. */
    complaintsPhone: string;
  };

  site: {
    domain: string;
    /** Used for JSON-LD priceRange; keep in sync with pricing. */
    priceRange: string;
    /** GA4 Measurement ID placeholder — drop in your own, e.g. "G-XXXXXXXXXX". Leave null to disable. */
    gaMeasurementId: string | null;
  };
};

export const tenant: Tenant = {
  businessName: "DC Metro Black Car",
  shortName: "DC Metro Black Car",
  tagline: "Reliable Black Car Service in Washington, DC",

  phone: {
    number: "+15712901541",
    display: "(571) 290-1541",
  },

  email: "amariahva@gmail.com",

  address: {
    city: "Washington",
    state: "DC",
    postalCode: "20001",
    country: "US",
  },

  serviceArea: {
    summary:
      "Prearranged black car service throughout Washington, DC and Northern Virginia, with same-day airport transfers to Reagan National (DCA) and Dulles (IAD). Serving DC and Virginia only — Maryland service is not currently offered.",
    airports: [
      { code: "DCA", name: "Ronald Reagan Washington National Airport", slug: "reagan-dca" },
      { code: "IAD", name: "Washington Dulles International Airport", slug: "dulles-iad" },
    ],
    primaryRegion: "Washington, DC",
    neighborhoods: [
      "Georgetown",
      "Capitol Hill",
      "Downtown / Penn Quarter",
      "Dupont Circle",
      "Foggy Bottom",
      "The Wharf",
      "Navy Yard",
      "Logan Circle",
      "Adams Morgan",
      "Cleveland Park",
      "NoMa",
      "U Street Corridor",
    ],
    extendedRegion: ["Arlington, VA", "Alexandria, VA", "Tysons, VA", "McLean, VA"],
  },

  operator: {
    bio:
      "I've driven professionally in the Washington, DC and Northern Virginia market for over six years, including as a top-rated Uber Black driver, and I built DC Metro Black Car to give clients the reliability of a prearranged, professional car service without the unpredictability of app-dispatched rides. I know DC and Northern Virginia traffic patterns, embassy and government building access procedures, and the fastest routes to Reagan National and Dulles at any hour.",
    yearsExperience: 6,
    insuranceStatement:
      "Yes. The vehicle is commercially insured for prearranged black car service, and every driver is background-checked.",
    credentials: [
      "Commercially insured vehicle",
      "Background-checked driver",
      "Defensive driving trained",
      "6+ years professional driving experience in the DC metro area",
    ],
  },

  booking: {
    phoneCallLabel: "Call to Book",
    contactFormLabel: "Request a Reservation",
    onlineBookingUrl: null,
    leadEmailTo: "amariahva@gmail.com",
    leadFormEndpoint: null,
  },

  fleet: {
    vehicleTypes: [
      {
        name: "2024 Cadillac Lyriq",
        capacity: 4,
        plate: "AMRYAH",
        description:
          "All-electric Cadillac Lyriq luxury SUV seating up to 4 passengers — quiet, smooth, and spacious for airport runs, business travel, and hourly charters.",
        imagePlaceholder: "/images/fleet/cadillac-lyriq-placeholder.jpg",
      },
    ],
  },

  pricing: {
    pointToPoint: {
      baseFare: 15,
      perMinute: 0.9,
      perMileShort: 2.85,
      perMileLong: 2.0,
      longTripMiles: 70,
      longTripTimeCap: 106.5,
      minimumFare: 75,
      vaOnlyContractHours: 1, // VA-only trips: 1-hour contract minimum…
      vaOnlyMinimumFare: 85, //  …at $85
    },
    hourly: {
      rate: 95,
      minimumHours: 2,
      includedMilesPerHour: 20,
      extraMileRate: 3,
      overtimePerMinute: 0.9,
    },
    wait: {
      freeMinutes: 10,
      reservedWaitFee: 20,
      reservedFreeMinutes: 30,
      perMinute: 0.9,
      noShowRate: 0.8,
    },
    fees: {
      airportFee: 20,
      vaOnlyAirportFee: 10,
      earlyLateFee: 15,
      earlyLateStartMinute: 0, // midnight
      earlyLateEndMinute: 300, // 5:00 AM
    },
    limits: {
      confirmOverMiles: 70,
      maxMiles: 220,
    },
  },

  reviews: [
    {
      isPlaceholder: true,
      author: "Placeholder — Client Name",
      rating: 5,
      text: "PLACEHOLDER TESTIMONIAL — replace with a real client review before launch. Example tone: \"Driver was waiting curbside at Dulles, tracked my flight delay, and had cold water ready. Smoothest airport pickup I've had in DC.\"",
      source: "Google (placeholder)",
    },
    {
      isPlaceholder: true,
      author: "Placeholder — Client Name",
      rating: 5,
      text: "PLACEHOLDER TESTIMONIAL — replace with a real client review before launch. Example tone: \"Use this service for every client visit now — professional driver, spotless car.\"",
      source: "Google (placeholder)",
    },
    {
      isPlaceholder: true,
      author: "Placeholder — Client Name",
      rating: 5,
      text: "PLACEHOLDER TESTIMONIAL — replace with a real client review before launch. Example tone: \"Booked for a wedding party shuttle and communication leading up to the day was excellent.\"",
      source: "Google (placeholder)",
    },
  ],

  gallery: [
    { image: null, alt: "Cadillac Lyriq near the Lincoln Memorial", caption: "National Mall" },
    { image: null, alt: "Cadillac Lyriq on the Georgetown waterfront", caption: "Georgetown" },
    { image: null, alt: "Cadillac Lyriq with the U.S. Capitol in the background", caption: "Capitol Hill" },
    { image: null, alt: "Cadillac Lyriq at The Wharf", caption: "The Wharf" },
    { image: null, alt: "Cadillac Lyriq in Old Town Alexandria", caption: "Old Town Alexandria" },
    { image: null, alt: "Cadillac Lyriq at Reagan National Airport arrivals", caption: "Reagan National (DCA)" },
  ],

  social: {
    googleBusinessProfileUrl: undefined,
  },

  legal: {
    serviceStatement:
      "DC Metro Black Car is operated by Amariah LLC (Amariah Black Car) as a prearranged black car service, not a taxi or street-hail service — every ride is booked in advance by phone or online request and confirmed before pickup. Service is currently limited to DC and Virginia; Maryland is not served.",
  },

  records: {
    operator: "Amariah LLC (DC Metro Black Car)",
    tripPrefix: "AMR",
    complaintsPhone: "(855) 484-4966",
  },

  site: {
    // GitHub Pages project site — update if a custom domain is attached later.
    domain: "https://kalekidana.github.io/dc-metro-black-car",
    priceRange: "From $75 (metered) or $95/hr",
    gaMeasurementId: null,
  },
};

export default tenant;
