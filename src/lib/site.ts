import type { Metadata } from "next";
import { brand } from "@/config/brand";

/** Public origin for canonical URLs. APP_URL has to be set when the site is built. */
export const siteUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

const image = { url: "/opengraph-image", width: 1200, height: 630, alt: `${brand.name}: ${brand.tagline}` };

/** Title, description, canonical URL and social tags for one public page. */
export function pageMetadata({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: brand.name, locale: "en_IN", type: "website", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
