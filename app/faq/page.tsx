import type { Metadata } from "next";
import { tenant } from "@/config/tenant";
import { vehicle, rates, money, hourlyRateText, hourlyDetailText, pointToPointRateText, longTripText, vaOnlyText, feesText, waitText, pricingNotes } from "@/lib/pricing";
import { buildMetadata } from "@/lib/seo";
import { JsonLd, faqSchema } from "@/lib/schema";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { PageHero } from "@/components/PageHero";
import { FAQAccordion, type FAQItem } from "@/components/FAQAccordion";
import { CallToAction } from "@/components/CallToAction";

const PATH = "/faq";

export const metadata: Metadata = buildMetadata({
  title: "Frequently Asked Questions",
  description: `Pricing, service area, safety, and booking policies for ${tenant.businessName}, a prearranged black car service in Washington, DC and Northern Virginia.`,
  path: PATH,
});

const FAQ_GROUPS: { heading: string; items: FAQItem[] }[] = [
  {
    heading: "Pricing & Booking",
    items: [
      {
        question: "How is pricing structured?",
        answer: `Point-to-point trips, including airport transfers, are metered at ${pointToPointRateText}. ${vaOnlyText} We don't offer flat fares on direct trips. Hourly / as-directed service in our ${vehicle.name} (up to ${vehicle.capacity} passengers) is ${hourlyRateText}. ${hourlyDetailText} ${longTripText} ${pricingNotes} Use our online fare estimator or call for an estimate before your trip.`,
      },
      {
        question: "Are there any extra fees?",
        answer: `${feesText} Tolls are billed at cost and gratuity is optional. There are no flat fares and no surge pricing.`,
      },
      {
        question: "How does wait time work?",
        answer: `${waitText} Wait time applies to point-to-point trips only — on hourly bookings the clock is already running.`,
      },
      {
        question: "What happens if I don't show up or cancel late?",
        answer: `A no-show, or a cancellation after the driver has waited the ${rates.wait.freeMinutes} free minutes, is charged ${Math.round(rates.wait.noShowRate * 100)}% of the quoted fare (wait charges excluded). Cancelling before your driver arrives is free.`,
      },
      {
        question: "How far will you drive?",
        answer: `Pickups are in DC and Virginia. ${longTripText} Trips over ${rates.limits.maxMiles} miles are outside our service radius.`,
      },
      {
        question: "Do prices change based on demand or time of day?",
        answer:
          `No surge pricing. Our metered and hourly rates are the same regardless of demand or weather. The only time-based fee is the ${money(rates.fees.earlyLateFee)} early/late fee for trips starting between midnight and 5 AM.`,
      },
      {
        question: "How far in advance do I need to book?",
        answer:
          "We recommend at least 24 hours' notice to secure your preferred time, especially for early-morning airport departures or weekend event dates. Same-day requests are accommodated when possible — call to check.",
      },
      {
        question: "Do you charge for wait time?",
        answer:
          "A reasonable grace period is included with every pickup (longer for international airport arrivals to account for customs). Extended wait time beyond that may incur an additional charge, confirmed with you in advance.",
      },
      {
        question: "What forms of payment do you accept?",
        answer:
          "Payment details are confirmed at the time of booking. Contact us directly for current accepted payment methods.",
      },
    ],
  },
  {
    heading: "Service Area & Availability",
    items: [
      {
        question: "What areas do you serve?",
        answer:
          "All of Washington, DC, plus nearby Northern Virginia (Arlington, Alexandria, Tysons, McLean). We serve DC and Virginia only — Maryland is not currently served. See our full service area page for neighborhood-level detail.",
      },
      {
        question: "Which airports do you serve?",
        answer:
          "Reagan National (DCA) and Dulles International (IAD), with flight tracking included on every airport booking.",
      },
      {
        question: "Are you available 24/7?",
        answer:
          "We accommodate early-morning and late-night bookings, including pre-dawn airport departures and late arrivals. Call to confirm availability for your specific date and time.",
      },
    ],
  },
  {
    heading: "Safety",
    items: [
      {
        question: "Are you insured?",
        answer: tenant.operator.insuranceStatement,
      },
      {
        question: "Is this a taxi or rideshare service?",
        answer: tenant.legal.serviceStatement,
      },
      {
        question: "Is the driver background-checked?",
        answer:
          `Yes. Every driver operating under ${tenant.businessName} is background-checked and professionally trained.`,
      },
    ],
  },
  {
    heading: "Cancellations & Changes",
    items: [
      {
        question: "What is your cancellation policy?",
        answer:
          "We ask for as much notice as possible if you need to cancel or reschedule — ideally several hours before pickup for point-to-point trips, and 24 hours for hourly or event bookings. Late cancellations or no-shows may be subject to a fee, which we'll confirm at the time of booking.",
      },
      {
        question: "Can I change my pickup time after booking?",
        answer:
          "Yes — call or email as soon as you know your schedule has changed and we'll do our best to accommodate the new time. For flight-tracked airport bookings, delays are handled automatically.",
      },
      {
        question: "What happens if my flight is delayed?",
        answer:
          "We track your flight and adjust your pickup time automatically at no extra charge for standard delays. If your flight is cancelled or changes significantly, contact us as soon as possible to rebook.",
      },
    ],
  },
];

const FLAT_FAQS = FAQ_GROUPS.flatMap((g) => g.items);

export default function Page() {
  return (
    <>
      <JsonLd data={faqSchema(FLAT_FAQS)} />
      <Breadcrumbs items={[{ name: "FAQ", href: PATH }]} />

      <PageHero
        eyebrow="Frequently Asked Questions"
        title="Everything you need to know before booking"
        description="Pricing, service area, safety, and policies — straight answers before you book."
      />

      <section className="bg-white">
        <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
          {FAQ_GROUPS.map((group) => (
            <div key={group.heading} className="mb-12 last:mb-0">
              <h2 className="font-display text-2xl font-semibold text-black">
                {group.heading}
              </h2>
              <FAQAccordion items={group.items} className="mt-4" />
            </div>
          ))}
        </div>
      </section>

      <section className="bg-black text-ivory">
        <div className="mx-auto max-w-4xl px-4 py-16 text-center sm:px-6 lg:px-8">
          <h2 className="font-display text-3xl font-semibold sm:text-4xl">
            Still have questions?
          </h2>
          <p className="mt-4 text-ivory/70">Call us directly — we&apos;re happy to help.</p>
          <CallToAction className="mt-8" align="center" />
        </div>
      </section>
    </>
  );
}
