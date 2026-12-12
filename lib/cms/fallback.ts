/**
 * Built-in content: the same shapes as the CMS content layer, built from the static files in lib/content.
 *
 * Used only when the database cannot be reached (the error is logged; visitors see the site as it was), and by
 * tests as the reference the database content must equal. It is the content that was imported, so a database
 * outage never shows blank sections.
 */
import { about } from "@/lib/content/about";
import { books, publications } from "@/lib/content/books";
import { contactForm, contactPage } from "@/lib/content/contact";
import { home } from "@/lib/content/home";
import { articles, insights } from "@/lib/content/insights";
import { landing } from "@/lib/content/landing";
import { services } from "@/lib/content/services";
import { clients, whatsappBlock } from "@/lib/content/shared";
import { images, type ImageKey } from "@/lib/images";
import { subNav } from "@/lib/nav";
import { contact, footer, footerNav, mainNav, site } from "@/lib/site";
import { socialLinks } from "@/lib/social";
import { htmlParagraphsToDoc } from "./migration/html-to-doc";
import type {
  AboutContent,
  ArticleContent,
  ContactContent,
  HomeContent,
  InsightsContent,
  Navigation,
  NavItem,
  PageSeo,
  PublicationsContent,
  ServicesContent,
  SiteSettings,
} from "./types";

const img = (key: ImageKey) => ({ ...images[key] });
/** The static content is declared `as const` (read-only); the rendered shapes are plain, mutable data. */
type DeepMutable<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends readonly (infer U)[]
    ? DeepMutable<U>[]
    : T extends object
      ? { -readonly [K in keyof T]: DeepMutable<T[K]> }
      : T;
const copy = <T,>(v: T): DeepMutable<T> => JSON.parse(JSON.stringify(v));

/** "27 August 2021" (the original's date format), in Kenyan time. */
export function formatPublished(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" }).format(new Date(iso));
}

export function fallbackSettings(): SiteSettings {
  return {
    organisation: { name: site.name, description: site.description, locale: site.locale, lang: site.lang },
    contact: {
      phoneDisplay: contact.phoneDisplay,
      phoneHref: contact.phoneHref,
      whatsappHref: contact.whatsappHref,
      email: contact.email,
      emailHref: contact.emailHref,
      whatsappLead: whatsappBlock.lead,
      whatsappNumberDisplay: whatsappBlock.number,
      address: "",
    },
    social: socialLinks.map((s) => ({ network: s.network, label: s.label, href: s.href })),
    footer: {
      informationHeading: footer.informationHeading,
      quickLinksHeading: footer.quickLinksHeading,
      copyright: footer.copyright(2000).replace("2000", "{year}").replace(site.name, "{siteName}"),
    },
    logo: img("logo"),
  };
}

const withChildren = (items: readonly { label: string; href: string }[]): NavItem[] =>
  items.map((i) => {
    const children = subNav[i.href]?.map((c) => ({ label: c.label, href: c.href, external: Boolean(c.external) }));
    return { label: i.label, href: i.href, external: false, ...(children ? { children } : {}) };
  });

export function fallbackNavigation(): Navigation {
  return {
    main: withChildren(mainNav),
    footer: footerNav.map((i) => ({ label: i.label, href: i.href, external: false })),
    landing: withChildren(landing.menu.items),
  };
}

export function fallbackHome(): HomeContent {
  return {
    title: home.title,
    slides: landing.slides.map((s) => ({ image: img(s.image), kicker: s.kicker, heading: s.heading, focus: s.focus })),
    slideInterval: landing.slideInterval,
    search: copy(landing.menu.search),
    cta: copy(landing.cta),
  };
}

export function fallbackAbout(): AboutContent {
  return {
    title: about.title,
    intro: copy(about.intro),
    mission: {
      award: { image: img(about.award.image), caption: about.award.caption },
      items: about.accordion.map((a) => ({ title: a.title, paragraphs: [...(a.paragraphs ?? [])], list: [...(a.list ?? [])] })),
    },
    whyChooseUs: copy(home.whyChooseUs),
    counters: { background: img(home.counters.background), items: home.counters.items.map((c) => ({ icon: img(c.icon), value: c.value, label: c.label })) },
    team: {
      heading: about.team.heading,
      text: about.team.text,
      buttonLabel: about.team.buttonLabel,
      members: about.team.members.map((m) => ({ name: m.name, role: m.role, image: img(m.image), social: copy(m.social), bio: copy(m.bio) })),
    },
    clients: { heading: clients.heading, logos: clients.logos.map(img) },
  };
}

export function fallbackServices(): ServicesContent {
  return {
    title: services.title,
    hero: { image: img(services.hero.image), heading: services.hero.heading },
    whatWeOffer: {
      kicker: services.whatWeOffer.kicker,
      heading: services.whatWeOffer.heading,
      image: img(services.whatWeOffer.image),
      items: copy(services.whatWeOffer.items),
    },
    keyFocus: { kicker: services.keyFocus.kicker, heading: services.keyFocus.heading, image: img(services.keyFocus.image), items: copy(services.keyFocus.items) },
    getACopy: {
      kicker: services.getACopy.kicker,
      headingBefore: services.getACopy.headingBefore,
      animatedWords: [...services.getACopy.animatedWords],
      headingAfter: services.getACopy.headingAfter,
      carousel: services.getACopy.carousel.map(img),
    },
    features: { items: copy(home.features) },
    whoWeAre: { kicker: home.whoWeAre.kicker, heading: home.whoWeAre.heading, text: home.whoWeAre.text, image: img(home.whoWeAre.image), button: copy(home.whoWeAre.button) },
    offerCards: { kicker: home.whatWeOffer.kicker, heading: home.whatWeOffer.heading, cards: home.whatWeOffer.cards.map((c) => ({ image: img(c.image), title: c.title, text: c.text })) },
    bookSession: {
      kicker: home.bookSession.kicker,
      heading: copy(home.bookSession.heading),
      text: home.bookSession.text,
      image: img(home.bookSession.image),
      button: copy(home.bookSession.button),
    },
  };
}

export function fallbackArticles(): ArticleContent[] {
  return articles.map((a) => ({
    slug: a.slug,
    title: a.title,
    category: a.category,
    published: new Date(a.published).toISOString(),
    publishedDisplay: formatPublished(a.published),
    hits: a.hits,
    ratingCount: a.ratingCount,
    image: img(a.image),
    excerpt: a.introHtml,
    body: htmlParagraphsToDoc(a.bodyHtml),
  }));
}

export function fallbackInsights(): InsightsContent {
  return { title: insights.title, readMore: insights.readMore, articles: fallbackArticles() };
}

export function fallbackPublications(): PublicationsContent {
  return {
    intro: { title: publications.title, description: publications.description, notes: [...publications.notes], closingText: publications.closingText },
    books: books.map((b) => ({
      slug: b.slug,
      title: b.title,
      shortTitle: b.shortTitle,
      author: b.author,
      cover: b.cover ? img(b.cover) : null,
      coverAlt: b.coverAlt,
      tagline: b.tagline,
      quote: copy(b.quote),
      overview: copy(b.overview),
      excerpt: [...b.excerpt],
      formats: copy(b.formats),
      amazonUrl: b.amazonUrl,
    })),
  };
}

export function fallbackContact(): ContactContent {
  return { page: copy(contactPage), form: copy(contactForm) };
}

/** SEO of each page as it is today (titles, the descriptions some pages set, search pages not indexed). */
const pageSeo: Record<string, Pick<PageSeo, "title" | "description" | "robotsIndex">> = {
  home: { title: home.title, description: null, robotsIndex: true },
  about: { title: about.title, description: about.team.text, robotsIndex: true },
  services: { title: services.title, description: services.whatWeOffer.heading, robotsIndex: true },
  "vineyard-insights": { title: insights.title, description: null, robotsIndex: true },
  publications: { title: publications.title, description: publications.description, robotsIndex: true },
  contact: { title: "Contact", description: null, robotsIndex: true },
  search: { title: "Search", description: null, robotsIndex: false },
};

export function fallbackSeo(kind: "page" | "article" | "book", key: string): PageSeo | null {
  const base = { canonical: null, ogTitle: null, ogDescription: null, ogImage: null, robotsFollow: true };
  if (kind === "page") return pageSeo[key] ? { ...base, ...pageSeo[key] } : null;
  if (kind === "article") {
    const a = articles.find((x) => x.slug === key);
    return a ? { ...base, title: a.title, description: null, robotsIndex: true } : null;
  }
  const b = books.find((x) => x.slug === key);
  return b ? { ...base, title: b.title, description: b.tagline, robotsIndex: true } : null;
}
