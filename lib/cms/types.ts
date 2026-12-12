/**
 * Shapes of the content the public site renders. Produced by the CMS content layer (lib/cms/content.ts, from the
 * database) and by the built-in fallback (lib/cms/fallback.ts, from lib/content). Both must produce identical values
 * for the imported content: tests-db/public-content.test.ts checks this.
 *
 * Images are resolved to SiteImage (src, width, height, alt). A hidden section is `null`.
 */
import type { BookFormat } from "@/lib/content/books";
import type { Rich } from "@/lib/content/types";
import type { SiteImage } from "@/lib/images";

export type { SiteImage };
export type CmsLink = { label: string; href: string };

export type NavItem = { label: string; href: string; external?: boolean; children?: NavItem[] };
export type Navigation = { main: NavItem[]; footer: NavItem[]; landing: NavItem[] };

export type SocialLinkValue = { network: "facebook" | "x" | "youtube" | "linkedin" | "instagram"; label: string; href: string | null };

export type SiteSettings = {
  organisation: { name: string; description: string; locale: string; lang: string };
  contact: {
    phoneDisplay: string;
    phoneHref: string;
    whatsappHref: string;
    email: string;
    emailHref: string;
    whatsappLead: string;
    whatsappNumberDisplay: string;
    address: string;
  };
  social: SocialLinkValue[];
  footer: { informationHeading: string; quickLinksHeading: string; copyright: string };
  /** Images used by the layout itself. */
  logo: SiteImage;
};

export type HomeContent = {
  title: string;
  slides: { image: SiteImage; kicker: string; heading: string; focus: string }[];
  slideInterval: number;
  search: CmsLink;
  cta: CmsLink;
};

export type AboutContent = {
  title: string;
  intro: { kicker: string; heading: string; text: string } | null;
  mission: { award: { image: SiteImage; caption: string }; items: { title: string; paragraphs: string[]; list: string[] }[] } | null;
  whyChooseUs: { kicker: string; heading: string; items: { title: string; text: string }[] } | null;
  counters: { background: SiteImage; items: { icon: SiteImage; value: number; label: string }[] } | null;
  team: {
    heading: string;
    text: string;
    buttonLabel: string;
    members: {
      name: string;
      role: string;
      image: SiteImage;
      social: { facebook?: string; twitter?: string; linkedin?: string };
      bio: { paragraphs: string[]; list: string[] };
    }[];
  } | null;
  clients: { heading: string; logos: SiteImage[] } | null;
};

export type ServicesContent = {
  title: string;
  hero: { image: SiteImage; heading: string } | null;
  whatWeOffer: { kicker: string; heading: string; image: SiteImage; items: { icon: string; title: string; text: Rich }[] } | null;
  keyFocus: { kicker: string; heading: string; image: SiteImage; items: { number: string; title: string; paragraphs: string[] }[] } | null;
  getACopy: { kicker: string; headingBefore: string; animatedWords: string[]; headingAfter: string; carousel: SiteImage[] } | null;
  features: { items: { icon: string; title: string; text: string }[] } | null;
  whoWeAre: { kicker: string; heading: string; text: string; image: SiteImage; button: CmsLink } | null;
  offerCards: { kicker: string; heading: string; cards: { image: SiteImage; title: string; text: string }[] } | null;
  bookSession: { kicker: string; heading: Rich; text: string; image: SiteImage; button: CmsLink } | null;
};

/** Rich text document (Tiptap/ProseMirror JSON), rendered by components/cms/RichDocument. */
export type RichDoc = { type: "doc"; content: unknown[] };

export type ArticleContent = {
  slug: string;
  title: string;
  category: string;
  /** ISO timestamp. */
  published: string;
  publishedDisplay: string;
  hits: number;
  ratingCount: number;
  image: SiteImage | null;
  excerpt: string;
  body: RichDoc;
};

export type InsightsContent = { title: string; readMore: string; articles: ArticleContent[] };

export type BookContent = {
  slug: string;
  title: string;
  shortTitle: string;
  author: string | null;
  cover: SiteImage | null;
  coverAlt: string;
  tagline: string;
  quote: { lead: string; body: string; emphasis: string; by: string; role: string };
  overview: { heading: string; intro: string[]; topicsLead: string; topics: string[]; outro: string[]; closing: string[] };
  excerpt: string[];
  formats: Record<BookFormat, { available: boolean; price: number | null }>;
  /** Amazon product page; when set, the order buttons open it (new tab). */
  amazonUrl: string | null;
};

export type PublicationsContent = {
  intro: { title: string; description: string; notes: string[]; closingText: string };
  books: BookContent[];
};

export type ContactContent = {
  page: {
    bannerTitle: string;
    breadcrumb: { label: string; href: string | null }[];
    heading: string;
    formHeading: string;
    formLegend: string;
    requiredNote: string;
  };
  form: {
    fields: Record<"name" | "email" | "subject" | "message", { label: string; maxLength: number }>;
    consent: { legend: string; label: string };
    submit: string;
    messages: { required: string; invalid: string; consentRequired: string; formInvalid: string[]; success: string; sending: string; failure: string; tooFast: string; rateLimited: string };
  };
};

export type PageSeo = {
  title: string;
  description: string | null;
  canonical: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  ogImage: SiteImage | null;
  robotsIndex: boolean;
  robotsFollow: boolean;
};
