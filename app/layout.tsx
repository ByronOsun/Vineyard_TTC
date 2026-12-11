import type { Metadata, Viewport } from "next";
import { Montserrat } from "next/font/google";
import { getSiteSettings } from "@/lib/cms/content";
import { openGraphBase } from "@/lib/cms/metadata";
import { site } from "@/lib/site";
import "./globals.css";

/** The original loads Montserrat (all weights, normal + italic) from Google Fonts; next/font self-hosts it. */
const montserrat = Montserrat({
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-montserrat",
});

/** Site-wide defaults; the description and share image come from the CMS settings. */
export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  return {
    metadataBase: new URL(site.url),
    // Original <title> elements are the bare page titles ("Home", "About", …) with no site-name suffix.
    title: { default: "Home", template: "%s" },
    description: settings.organisation.description,
    robots: { index: true, follow: true },
    openGraph: openGraphBase(settings),
    twitter: { card: "summary" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the inline script below adds data-js to <html> before React hydrates.
    <html lang="en-GB" className={montserrat.variable} suppressHydrationWarning>
      <body id="top">
        {/* Marks that JavaScript runs, so scroll-reveal content may start hidden (it stays visible without JS). */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.setAttribute('data-js','')" }} />
        {children}
      </body>
    </html>
  );
}
