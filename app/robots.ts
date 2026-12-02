import type { MetadataRoute } from "next";
import { tenant } from "@/config/tenant";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Private driver tools — not for search engines.
      disallow: "/driver/",
    },
    sitemap: `${tenant.site.domain}/sitemap.xml`,
  };
}
