import {
  fallbackAbout,
  fallbackContact,
  fallbackHome,
  fallbackInsights,
  fallbackServices,
  fallbackSettings,
} from "./cms/fallback";
import { docToPlainText, type Doc } from "./cms/migration/html-to-doc";
import type { AboutContent, ContactContent, HomeContent, InsightsContent, ServicesContent, SiteSettings } from "./cms/types";
import { plain } from "./content/types";

/**
 * Site search over the site's PUBLISHED content. No external service: the index is built from the same CMS content
 * the pages render (lib/cms/content.ts), so results always match the pages. Hidden sections are not indexed.
 */

export type SearchDocument = { title: string; url: string; text: string };
export type SearchResult = { title: string; url: string; excerpt: string; score: number };

/** Removes tags from the article teaser (plain text in the CMS; the original stored inline HTML). */
const stripHtml = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");

const join = (...parts: (string | readonly string[] | undefined | null | false)[]) =>
  parts
    .flat()
    .filter(Boolean)
    .join(" \n ");

export type SearchSources = {
  home: HomeContent;
  about: AboutContent;
  services: ServicesContent;
  insights: InsightsContent;
  contact: ContactContent;
  settings: SiteSettings;
};

/**
 * One document per page (and per article). The sections that used to be on the home page (features, why choose us,
 * who we are, what we offer, counters, book a session, clients) are still indexed under "/", as before the CMS, so
 * search results are unchanged.
 */
export function buildIndexFrom(c: SearchSources): SearchDocument[] {
  const { home, about, services, insights, contact, settings } = c;
  return [
    {
      title: home.title,
      url: "/",
      text: join(
        home.slides.flatMap((s) => [s.kicker, s.heading]),
        services.features?.items.flatMap((f) => [f.title, f.text]) ?? [],
        about.whyChooseUs && [about.whyChooseUs.kicker, about.whyChooseUs.heading, ...about.whyChooseUs.items.flatMap((i) => [i.title, i.text])],
        services.whoWeAre && [services.whoWeAre.kicker, services.whoWeAre.heading, services.whoWeAre.text],
        services.offerCards && [services.offerCards.kicker, services.offerCards.heading, ...services.offerCards.cards.flatMap((card) => [card.title, card.text])],
        about.counters?.items.map((n) => `${n.value} ${n.label}`) ?? [],
        services.bookSession && [services.bookSession.kicker, plain(services.bookSession.heading), services.bookSession.text],
        settings.contact.whatsappLead,
        settings.contact.whatsappNumberDisplay,
        about.clients?.heading,
      ),
    },
    {
      title: about.title,
      url: "/about",
      text: join(
        about.intro && [about.intro.kicker, about.intro.heading, about.intro.text],
        about.mission && [about.mission.award.caption, ...about.mission.items.flatMap((a) => [a.title, ...a.paragraphs, ...a.list])],
        about.team && [about.team.heading, about.team.text, ...about.team.members.flatMap((m) => [m.name, m.role, ...m.bio.paragraphs, ...m.bio.list])],
      ),
    },
    {
      title: services.title,
      url: "/services",
      text: join(
        services.hero?.heading,
        services.whatWeOffer && [services.whatWeOffer.kicker, services.whatWeOffer.heading, ...services.whatWeOffer.items.flatMap((i) => [i.title, plain(i.text)])],
        services.keyFocus && [services.keyFocus.kicker, services.keyFocus.heading, ...services.keyFocus.items.flatMap((i) => [i.title, ...i.paragraphs])],
        services.getACopy && [services.getACopy.kicker, `${services.getACopy.headingBefore} ${services.getACopy.animatedWords[0]} ${services.getACopy.headingAfter}`],
      ),
    },
    {
      title: insights.title,
      url: "/vineyard-insights",
      text: join(insights.articles.flatMap((a) => [a.title, a.category, stripHtml(a.excerpt)])),
    },
    ...insights.articles.map((a) => ({
      title: a.title,
      url: `/vineyard-insights/${a.slug}`,
      text: join(a.category, a.publishedDisplay, docToPlainText(a.body as Doc)),
    })),
    {
      title: "Contact",
      url: "/contact",
      text: join(
        contact.page.bannerTitle,
        contact.page.formHeading,
        contact.page.formLegend,
        Object.values(contact.form.fields).map((f) => f.label),
        settings.contact.phoneDisplay,
        settings.contact.email,
        settings.organisation.name,
      ),
    },
  ].map((d) => ({ ...d, text: d.text.replace(/\s+/g, " ").trim() }));
}

/** The index of the built-in content (tests, and the default when no index is passed to `search`). */
export function buildIndex(): SearchDocument[] {
  return buildIndexFrom({
    home: fallbackHome(),
    about: fallbackAbout(),
    services: fallbackServices(),
    insights: fallbackInsights(),
    contact: fallbackContact(),
    settings: fallbackSettings(),
  });
}

/** Lower-case and strip accents/typographic punctuation so "counselling’s" matches "counselling". */
export function normalise(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .toLowerCase();
}

export function tokenise(q: string): string[] {
  return normalise(q)
    .split(/[^\p{L}\p{N}+@.]+/u)
    .map((t) => t.replace(/^[.]+|[.]+$/g, ""))
    .filter((t) => t.length > 0)
    .slice(0, 10);
}

function excerptFor(text: string, terms: string[], radius = 110): string {
  const lower = normalise(text);
  let pos = -1;
  for (const t of terms) {
    const i = lower.indexOf(t);
    if (i !== -1 && (pos === -1 || i < pos)) pos = i;
  }
  if (pos === -1) return text.slice(0, radius * 2).trimEnd() + (text.length > radius * 2 ? " …" : "");
  const start = Math.max(0, pos - radius);
  const end = Math.min(text.length, pos + radius);
  return (start > 0 ? "… " : "") + text.slice(start, end).trim() + (end < text.length ? " …" : "");
}

/** All terms must appear (AND). Title hits outrank body hits; more occurrences rank higher. */
export function search(query: string, index: SearchDocument[] = defaultIndex()): SearchResult[] {
  const terms = tokenise(query);
  if (terms.length === 0) return [];
  const results: SearchResult[] = [];
  for (const doc of index) {
    const title = normalise(doc.title);
    const text = normalise(doc.text);
    let score = 0;
    let all = true;
    for (const t of terms) {
      const inTitle = title.includes(t);
      const count = text.split(t).length - 1;
      if (!inTitle && count === 0) {
        all = false;
        break;
      }
      score += (inTitle ? 10 : 0) + Math.min(count, 10);
    }
    if (all) results.push({ title: doc.title, url: doc.url, excerpt: excerptFor(doc.text, terms), score });
  }
  return results.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
}

let cached: SearchDocument[] | undefined;
function defaultIndex(): SearchDocument[] {
  return (cached ??= buildIndex());
}
