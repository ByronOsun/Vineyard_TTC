import { z } from "zod";

/**
 * Validation for CMS content: page sections (by type), site settings (by key) and structured columns.
 * Used by the content import, by the admin editors before saving, and when reading data back.
 * Required text may not be empty, so a save can never publish a blank section.
 *
 * Image references are media_assets ids (UUIDs).
 */

// The site's Content-Security-Policy blocks `new Function`, which Zod's JIT probes for (see lib/contact/schema.ts).
z.config({ jitless: true });

const text = z.string().trim().min(1, "Required");
const optionalText = z.string().trim();
const mediaId = z.uuid();
/** Internal path ("/about", "/about#team"), or an absolute https/mailto/tel URL. */
export const href = z
  .string()
  .trim()
  .min(1, "Required")
  // A site path may not start with two slashes or a slash and a backslash (browsers read both as another site), nor
  // contain backslashes or spaces.
  .refine((v) => /^\/(?![/\\])[^\s\\]*$/.test(v) || /^https:\/\/[^\s\\]+$/.test(v) || /^(mailto|tel):\S+$/.test(v), "Use /path, https://…, mailto: or tel:");
const link = z.object({ label: text, href });

/** Inline rich text as rendered today: plain strings, bold segments and line breaks. */
export const richSegment = z.union([z.string(), z.object({ b: z.string() }).strict(), z.object({ br: z.literal(true) }).strict()]);
export const rich = z.union([z.string(), z.array(richSegment).min(1)]);

// ------------------------------------------------------------------------------------------- sections

export const sectionSchemas = {
  // Home (one-screen poster)
  "landing-search": link,
  "landing-cta": link,
  "landing-settings": z.object({ slideInterval: z.number().int().min(2000).max(60000) }),

  // About
  "about-intro": z.object({ kicker: text, heading: text, text }),
  "about-mission": z.object({
    award: z.object({ imageId: mediaId, caption: text }),
    /** Mission, Vision, Values (accordion panels). */
    items: z.array(z.object({ title: text, paragraphs: z.array(text), list: z.array(text) })).min(1),
  }),
  "why-choose-us": z.object({ kicker: text, heading: text, items: z.array(z.object({ title: text, text })).min(1) }),
  counters: z.object({ backgroundId: mediaId }),
  team: z.object({ heading: text, text, buttonLabel: text }),
  clients: z.object({ heading: text, logoIds: z.array(mediaId).min(1) }),

  // Services
  "services-hero": z.object({ imageId: mediaId, heading: text }),
  "services-what-we-offer": z.object({ kicker: text, heading: text, imageId: mediaId }),
  "services-key-focus": z.object({
    kicker: text,
    heading: text,
    imageId: mediaId,
    items: z.array(z.object({ number: text, title: text, paragraphs: z.array(text).min(1) })).min(1),
  }),
  "services-get-a-copy": z.object({
    kicker: text,
    headingBefore: text,
    animatedWords: z.array(text).min(1),
    headingAfter: text,
    carouselIds: z.array(mediaId).min(1),
  }),
  features: z.object({ items: z.array(z.object({ icon: text, title: text, text })).min(1) }),
  "who-we-are": z.object({ kicker: text, heading: text, text, imageId: mediaId, button: link }),
  "offer-cards": z.object({ kicker: text, heading: text, cards: z.array(z.object({ imageId: mediaId, title: text, text })).min(1) }),
  "book-session": z.object({ kicker: text, heading: rich, text, imageId: mediaId, button: link }),

  // Vineyard Insights
  "insights-listing": z.object({ title: text, readMore: text }),

  // Contact
  "contact-page": z.object({
    bannerTitle: text,
    breadcrumb: z.array(z.object({ label: text, href: href.nullable() })).min(1),
    heading: text,
    formHeading: text,
    formLegend: text,
    requiredNote: text,
  }),
  "contact-form": z.object({
    fields: z.object({
      name: z.object({ label: text, maxLength: z.number().int().positive() }),
      email: z.object({ label: text, maxLength: z.number().int().positive() }),
      subject: z.object({ label: text, maxLength: z.number().int().positive() }),
      message: z.object({ label: text, maxLength: z.number().int().positive() }),
    }),
    consent: z.object({ legend: text, label: text }),
    submit: text,
    messages: z.object({
      required: text,
      invalid: text,
      consentRequired: text,
      formInvalid: z.array(text).min(1),
      success: text,
      sending: text,
      failure: text,
      tooFast: text,
      rateLimited: text,
    }),
  }),

  // Publications
  "publications-intro": z.object({ title: text, description: text, notes: z.array(text).min(1), closingText: text }),
} as const;

export type SectionType = keyof typeof sectionSchemas;
export type SectionData<T extends SectionType> = z.infer<(typeof sectionSchemas)[T]>;

export function parseSection<T extends SectionType>(type: T, data: unknown): SectionData<T> {
  return sectionSchemas[type].parse(data) as SectionData<T>;
}

/** Image ids referenced by a section's data (for media_usages). */
export function sectionMediaRefs(data: unknown): { field: string; id: string }[] {
  const refs: { field: string; id: string }[] = [];
  const walk = (v: unknown, path: string) => {
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else if (v && typeof v === "object")
      for (const [k, x] of Object.entries(v)) {
        const p = path ? `${path}.${k}` : k;
        if ((k.endsWith("Id") || k.endsWith("Ids")) && typeof x === "string") refs.push({ field: p, id: x });
        else if (k.endsWith("Ids") && Array.isArray(x)) x.forEach((id, i) => typeof id === "string" && refs.push({ field: `${p}[${i}]`, id }));
        else walk(x, p);
      }
  };
  walk(data, "");
  return refs;
}

// ------------------------------------------------------------------------------------------- settings

export const settingSchemas = {
  organisation: z.object({ name: text, description: text, locale: text, lang: text }),
  contact: z.object({
    phoneDisplay: text,
    phoneHref: z.string().regex(/^tel:\+?\d+$/),
    whatsappHref: z.string().regex(/^https:\/\/wa\.me\/\d+$/),
    email: z.email(),
    emailHref: z.string().regex(/^mailto:\S+@\S+$/),
    /** "Just WhatsApp to us:" block. */
    whatsappLead: text,
    whatsappNumberDisplay: text,
    /** Physical address: not published on the original site, so empty until supplied. */
    address: optionalText,
  }),
  social: z.object({
    links: z
      .array(
        z.object({
          network: z.enum(["facebook", "x", "youtube", "linkedin", "instagram"]),
          label: text,
          /** Verified https profile URL, or null while unknown (rendered as a non-navigating icon). */
          href: z.string().regex(/^https:\/\/\S+$/).nullable(),
        }),
      )
      .length(5),
  }),
  footer: z.object({
    informationHeading: text,
    quickLinksHeading: text,
    /** "{year}" and "{siteName}" are replaced when rendered. */
    copyright: text,
  }),
} as const;

export type SettingKey = keyof typeof settingSchemas;
export type SettingValue<K extends SettingKey> = z.infer<(typeof settingSchemas)[K]>;

// ------------------------------------------------------------------------------------------- columns

export const bookQuote = z.object({ lead: text, body: text, emphasis: text, by: text, role: text });
export const bookOverview = z.object({
  heading: text,
  intro: z.array(text).min(1),
  topicsLead: text,
  topics: z.array(text).min(1),
  outro: z.array(text),
  closing: z.array(text),
});
const format = z.object({ available: z.boolean(), price: z.number().int().nonnegative().nullable() });
export const bookFormats = z.object({ hardcopy: format, ebook: format });

/** Rich text document (Tiptap/ProseMirror JSON). Structure is checked again by the renderer's allowlist. */
export const richDocument = z.object({ type: z.literal("doc"), content: z.array(z.record(z.string(), z.unknown())) });

// ------------------------------------------------------------------------------------------- rich text (edits)

type DocNode = { type: string; text?: string; attrs?: Record<string, unknown>; marks?: { type: string; attrs?: Record<string, unknown> }[]; content?: DocNode[] };

const blockAlign = (attrs: unknown) => {
  const a = (attrs as { textAlign?: unknown } | undefined)?.textAlign;
  return typeof a === "string" && ["center", "right", "justify"].includes(a) ? { textAlign: a } : undefined;
};
const imageSrc = (v: unknown) => typeof v === "string" && (/^\/(?!\/)\S*$/.test(v) || /^https:\/\/\S+$/.test(v));

function cleanMarks(marks: unknown): DocNode["marks"] {
  if (!Array.isArray(marks)) return undefined;
  const out: NonNullable<DocNode["marks"]> = [];
  for (const m of marks as { type?: unknown; attrs?: { href?: unknown } }[]) {
    if (m?.type === "bold" || m?.type === "italic" || m?.type === "underline") out.push({ type: m.type });
    else if (m?.type === "link" && typeof m.attrs?.href === "string" && href.safeParse(m.attrs.href).success) out.push({ type: "link", attrs: { href: m.attrs.href.trim() } });
  }
  return out.length ? out : undefined;
}

/** Keeps only what the public renderer supports (components/cms/RichDocument.tsx); everything else is dropped. */
function cleanNode(node: unknown): DocNode | null {
  if (!node || typeof node !== "object") return null;
  const n = node as { type?: unknown; text?: unknown; attrs?: Record<string, unknown>; marks?: unknown; content?: unknown };
  const kids = () => (Array.isArray(n.content) ? n.content.map(cleanNode).filter((c): c is DocNode => c !== null) : []);
  const withKids = (type: string, attrs?: Record<string, unknown>): DocNode => {
    const content = kids();
    return { type, ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) };
  };
  switch (n.type) {
    case "text": {
      if (typeof n.text !== "string" || !n.text) return null;
      const marks = cleanMarks(n.marks);
      return { type: "text", text: n.text, ...(marks ? { marks } : {}) };
    }
    case "hardBreak":
      return { type: "hardBreak" };
    case "paragraph":
      return withKids("paragraph", blockAlign(n.attrs));
    case "heading": {
      const level = [2, 3, 4].includes(Number(n.attrs?.level)) ? Number(n.attrs?.level) : 2;
      return withKids("heading", { level, ...blockAlign(n.attrs) });
    }
    case "bulletList":
    case "orderedList":
    case "listItem":
    case "blockquote":
      return withKids(n.type);
    case "image": {
      if (!imageSrc(n.attrs?.src)) return null;
      const attrs: Record<string, unknown> = { src: n.attrs!.src };
      if (typeof n.attrs?.alt === "string" && n.attrs.alt.trim()) attrs.alt = n.attrs.alt.trim();
      if (typeof n.attrs?.title === "string" && n.attrs.title.trim()) attrs.title = n.attrs.title.trim();
      return { type: "image", attrs };
    }
    default:
      return null;
  }
}

/**
 * A rich text document from an editor: reduced to the allowlist (no HTML, no scripts, safe links and image
 * addresses only) and required to contain some text or an image.
 */
export const editedRichDocument = richDocument
  .transform((doc) => ({ type: "doc" as const, content: doc.content.map(cleanNode).filter((c): c is DocNode => c !== null) as Record<string, unknown>[] }))
  .refine((doc) => JSON.stringify(doc).match(/"type":"(text|image)"/), "Write some text first");

/** The icons the Services page can show (Font Awesome keys). */
export const serviceIcons = ["chalkboard-user", "book-open-reader", "comment-medical", "bullhorn"] as const;
