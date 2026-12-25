import type { Metadata, Viewport } from "next";
import { Anek_Latin } from "next/font/google";
import type { ReactNode } from "react";
import { Analytics } from "@/components/layout/analytics";
import { brand } from "@/config/brand";
import { siteUrl } from "@/lib/site";
import "./globals.css";

const anek = Anek_Latin({ subsets: ["latin", "latin-ext"], axes: ["wdth"], variable: "--font-anek", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: `${brand.name}: ${brand.tagline}`, template: `%s | ${brand.name}` },
  description: brand.description,
  applicationName: brand.name,
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { themeColor: "#f3d73a", colorScheme: "light" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={anek.variable}>
      <body>
        <a href="#main" className="btn btn-primary absolute left-4 top-0 z-[500] -translate-y-[200%] focus-visible:translate-y-4">Skip to content</a>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
