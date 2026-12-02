import type { Metadata } from "next";
import { tenant } from "@/config/tenant";
import { buildMetadata } from "@/lib/seo";
import { JsonLd, breadcrumbSchema } from "@/lib/schema";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { PageHero } from "@/components/PageHero";
import { QuoteForm } from "@/components/QuoteForm";
import { hourlyRateText, pointToPointRateText } from "@/lib/pricing";

const PATH = "/quote";

export const metadata: Metadata = buildMetadata({
  title: "Fare Estimate — Get a Quote for Your Ride",
  description: `Estimate your ${tenant.businessName} fare in seconds. Metered point-to-point trips (${pointToPointRateText}) or hourly service (${hourlyRateText}) across DC and Northern Virginia.`,
  path: PATH,
});

export default function Page() {
  return (
    <>
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", url: tenant.site.domain },
          { name: "Fare Estimate", url: `${tenant.site.domain}${PATH}` },
        ])}
      />
      <Breadcrumbs items={[{ name: "Fare Estimate", href: PATH }]} />

      <PageHero
        eyebrow="Fare Estimate"
        title="Get a Quote"
        description={`Metered trips are ${pointToPointRateText}. Hourly service is ${hourlyRateText}. Pickups in DC and Virginia.`}
      />

      <section className="bg-white">
        <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6 sm:py-16">
          <QuoteForm />
        </div>
      </section>
    </>
  );
}
