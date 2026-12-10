/**
 * Site-wide configuration: identity, contact details, navigation.
 * Every value here is copied from the original vineyardttc.co.ke (see docs/content-inventory.md).
 */

export const site = {
  name: "Vineyard Transformative Training & Counseling",
  /**
   * Canonical origin: used for canonical links, the sitemap, robots.txt, Open Graph and the email footers.
   * The site is served at this Vercel subdomain for now; change it back to "https://www.vineyardttc.co.ke"
   * when the main domain points to this site.
   */
  url: "https://vineyard-ttc.vizia.co.ke",
  locale: "en_GB",
  lang: "en-GB",
  description:
    "Vineyard Transformative Training & Counseling is led by experienced professionals specializing in executive support, training, and personal growth.",
} as const;

export const contact = {
  /** Displayed exactly as on the original site. */
  phoneDisplay: "+254 706 671 468",
  phoneHref: "tel:+254706671468",
  /** wa.me requires the number in international format, digits only. */
  whatsappHref: "https://wa.me/254706671468",
  email: "info@vineyardttc.co.ke",
  emailHref: "mailto:info@vineyardttc.co.ke",
} as const;

export type NavItem = { label: string; href: string };

/** Main menu (header and off-canvas panel). Original order and wording. */
export const mainNav: readonly NavItem[] = [
  { label: "Home", href: "/" },
  { label: "About", href: "/about" },
  { label: "Services", href: "/services" },
  { label: "Vineyard Insights", href: "/vineyard-insights" },
  // Original pointed at /index.php/contact, which returns a 403 on the live site.
  // Per owner decision it now goes to the working contact page.
  { label: "Contact Us", href: "/contact" },
];

/** Footer "Quick Links". Original wording ("Contact", not "Contact Us"). */
export const footerNav: readonly NavItem[] = [
  { label: "Home", href: "/" },
  { label: "About", href: "/about" },
  { label: "Services", href: "/services" },
  { label: "Contact", href: "/contact" },
];

export const footer = {
  informationHeading: "Information",
  quickLinksHeading: "Quick Links",
  copyright: (year: number) => `© ${year} ${site.name}.`,
} as const;
