import type { MetadataRoute } from "next";
import { TOOLS } from "@/config/tools";
import { siteUrl } from "@/lib/site";

const PAGES = ["", "/features", "/pricing", "/about", "/contact", "/faq", "/privacy", "/terms", "/refunds"];

export default function sitemap(): MetadataRoute.Sitemap {
  return [...PAGES, ...TOOLS.map((tool) => `/${tool.slug}`)].map((path) => ({ url: `${siteUrl}${path}` }));
}
