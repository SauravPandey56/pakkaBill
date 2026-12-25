import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

/** Keeps crawlers out of pages that need an account. Access itself is enforced on the server. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/dashboard", "/admin"] }, sitemap: `${siteUrl}/sitemap.xml` };
}
