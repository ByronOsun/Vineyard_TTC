import type { FieldHints } from "@/components/admin/editor/JsonForm";

/** Labels and help for the generic editor (anything not listed gets a label made from its field name). */

export const settingHints: Record<string, FieldHints> = {
  organisation: {
    "value.name": { label: "Organisation name" },
    "value.description": { label: "Description", help: "Used as the site-wide description for search engines and link previews.", kind: "textarea" },
    "value.locale": { label: "Locale", help: "Open Graph locale, e.g. en_GB." },
    "value.lang": { label: "Language", help: "Page language, e.g. en-GB." },
  },
  contact: {
    "value.phoneDisplay": { label: "Phone number (as shown)" },
    "value.phoneHref": { label: "Phone link", help: "tel: followed by the number in international format, e.g. tel:+254706671468." },
    "value.whatsappHref": { label: "WhatsApp link", help: "https://wa.me/ followed by the number, digits only, e.g. https://wa.me/254706671468." },
    "value.email": { label: "Email address" },
    "value.emailHref": { label: "Email link", help: "mailto: followed by the address." },
    "value.whatsappLead": { label: "WhatsApp heading", help: "Shown above the number, e.g. “Just WhatsApp to us:”." },
    "value.whatsappNumberDisplay": { label: "WhatsApp number (as shown)" },
    "value.address": { label: "Physical address", help: "Not published on the original site; leave empty unless you want it shown.", optional: true, kind: "textarea" },
  },
  social: {
    "value.links": { label: "Social media profiles" },
    "value.links.*.network": { hidden: true },
    "value.links.*.label": { label: "Network" },
    "value.links.*.href": { label: "Profile address", help: "A full https:// address of your own profile. Leave empty to show the icon without a link.", optional: true },
  },
  footer: {
    "value.informationHeading": { label: "Information column heading" },
    "value.quickLinksHeading": { label: "Quick Links column heading" },
    "value.copyright": { label: "Copyright line", help: "{year} is replaced with the current year and {siteName} with the organisation name." },
  },
};

export const sectionHints: FieldHints = {
  position: { hidden: true },
  visible: { label: "Show this section on the website" },
  "data.heading": { label: "Heading" },
  "data.kicker": { label: "Small heading above" },
  "data.button.href": { label: "Button link" },
  "data.button.label": { label: "Button text" },
  "data.slideInterval": { label: "Time each slide is shown (milliseconds)", help: "6000 = 6 seconds. Between 2000 and 60000." },
  "data.items.*.icon": {
    label: "Icon",
    kind: "select",
    options: [
      { value: "comment-medical", label: "Speech bubble with cross" },
      { value: "user-pen", label: "Person with pen" },
      { value: "elementor", label: "Elementor mark" },
      { value: "chalkboard-user", label: "Teacher at board" },
      { value: "book-open-reader", label: "Reader with book" },
      { value: "bullhorn", label: "Megaphone" },
    ],
  },
  "data.breadcrumb.*.href": { label: "Link", optional: true },
  "data.award.imageId": { label: "Award photo" },
  "data.backgroundId": { label: "Background photo" },
  "data.logoIds": { label: "Client logos" },
  "data.carouselIds": { label: "Publication photos" },
  "data.cards.*.imageId": { label: "Card photo" },
  "data.items.*.paragraphs": { label: "Paragraphs" },
  "data.items.*.list": { label: "Bullet points" },
  "data.animatedWords": { label: "Typed words", help: "The heading types these words in turn." },
};

/** Section types whose heading is inline rich text (bold runs). */
export const richSectionHints: Record<string, FieldHints> = {
  "book-session": { "data.heading": { label: "Heading", kind: "rich" } },
};

export const slideHints: FieldHints = {
  position: { hidden: true },
  imageId: { label: "Photo" },
  kicker: { label: "First line" },
  heading: { label: "Emphasised line (blue capitals)" },
  headingBold: { label: "Bold heading (original slider)" },
  overlay: { label: "Photo overlay (CSS gradient)", help: "Used by the original slider; leave as it is unless you know CSS." },
  focus: { label: "Photo focus point", help: "Which part of the photo stays in view, as two percentages: across then down. 0% 50% = left edge, middle." },
  buttons: { label: "Buttons (original slider, not shown on the poster)" },
  enabled: { label: "Show this slide" },
};

export const navHints: FieldHints = {
  position: { hidden: true },
  label: { label: "Text" },
  href: { label: "Link", help: "/page or /page#section for pages of this site; https://, mailto: or tel: for others." },
  external: { label: "Open in a new tab" },
  enabled: { label: "Show this item" },
};

export const pageHints: FieldHints = { title: { label: "Page title", help: "Shown in the page banner and the browser tab." } };

/** Services ("What we offer" grid). Details, image and button are stored but not shown by the page design. */
export const serviceHints: FieldHints = {
  position: { hidden: true },
  details: { hidden: true },
  imageId: { hidden: true },
  buttonLabel: { hidden: true },
  buttonHref: { hidden: true },
  icon: {
    label: "Icon",
    kind: "select",
    options: [
      { value: "chalkboard-user", label: "Teacher at board" },
      { value: "book-open-reader", label: "Reader with book" },
      { value: "comment-medical", label: "Speech bubble with cross" },
      { value: "bullhorn", label: "Megaphone" },
    ],
  },
  title: { label: "Title" },
  summary: { label: "Description", kind: "rich" },
};

export const memberHints: FieldHints = {
  position: { hidden: true },
  name: { label: "Name" },
  role: { label: "Role (under the name)" },
  photoId: { label: "Photo", help: "A portrait photo; the card shows it square." },
  bioParagraphs: { label: "Biography paragraphs", help: "Shown when a visitor opens the person's card." },
  bioList: { label: "Biography bullet points", help: "Optional, shown after the paragraphs." },
  visible: { label: "Show on the About page" },
  links: { label: "Social media profiles", help: "The cards show Facebook, X and LinkedIn." },
  "links.*.network": {
    label: "Network",
    kind: "select",
    options: [
      { value: "facebook", label: "Facebook" },
      { value: "x", label: "X (Twitter)" },
      { value: "linkedin", label: "LinkedIn" },
      { value: "youtube", label: "YouTube (not shown on the cards)" },
      { value: "instagram", label: "Instagram (not shown on the cards)" },
    ],
  },
  "links.*.url": { label: "Profile address", help: "A full https:// address." },
  "links.*.enabled": { label: "Show this link" },
};

export const counterHints: FieldHints = {
  position: { hidden: true },
  iconId: { label: "Icon" },
  value: { label: "Number" },
  label: { label: "Text under the number" },
  visible: { label: "Show this counter" },
};

export function articleHints(categories: { value: string; label: string }[]): FieldHints {
  return {
    title: { label: "Title" },
    slug: { label: "Web address", help: "vineyard-insights/<this>. Lower-case letters, numbers and hyphens. Changing it on a published article breaks links to the old address." },
    categoryId: { label: "Category", kind: "select", optional: true, options: [{ value: "", label: "(no category)" }, ...categories] },
    author: { label: "Author", optional: true, help: "Not shown by the current design; kept for the record." },
    excerpt: { label: "Teaser", kind: "textarea", help: "Shown in the Insights listing under the title." },
    imageId: { label: "Main photo", optional: true },
    imageCaption: { label: "Photo caption", optional: true, help: "Not shown by the current design; kept for the record." },
    publishAt: {
      label: "Publication date",
      kind: "datetime",
      help: "Leave empty to publish now. A future time schedules the article: after you publish, it stays hidden until then and appears on its own. A past time back-dates it.",
    },
    body: { label: "Article", kind: "richdoc" },
  };
}

export const bookHints: FieldHints = {
  position: { hidden: true },
  title: { label: "Full title" },
  shortTitle: { label: "Short title", help: "Used where space is tight (cards, order form)." },
  slug: { label: "Web address", help: "publications/<this>. Lower-case letters, numbers and hyphens. Changing it on a published book breaks links to the old address." },
  author: { label: "Author", optional: true },
  coverId: { label: "Cover image", optional: true, help: "Empty: a designed cover with the title is shown instead." },
  coverAlt: { label: "Cover description (for screen readers)" },
  tagline: { label: "Tagline", help: "One line under the title." },
  quote: { label: "Quote block" },
  "quote.lead": { label: "Opening words" },
  "quote.body": { label: "Quote" },
  "quote.emphasis": { label: "Emphasised words" },
  "quote.by": { label: "Quoted person" },
  "quote.role": { label: "Their role" },
  overview: { label: "Overview" },
  "overview.intro": { label: "Introduction paragraphs" },
  "overview.topicsLead": { label: "Line before the topics" },
  "overview.topics": { label: "Topics (bullet points)" },
  "overview.outro": { label: "Paragraphs after the topics" },
  "overview.closing": { label: "Closing paragraphs" },
  excerpt: { label: "Sample pages", help: "Paragraphs shown in the flip-book preview. Optional." },
  formats: { label: "Formats and prices", help: "Price in Kenyan shillings, whole numbers. Empty price: “price on request”." },
  amazonUrl: {
    label: "Amazon product page",
    optional: true,
    help: "The book's full Amazon address (https://…). When set, “Order your copy” and “Checkout” open it in a new tab; when empty, they open the site's own order form.",
  },
  "formats.hardcopy": { label: "Hard copy" },
  "formats.ebook": { label: "Ebook" },
  "formats.hardcopy.available": { label: "Available" },
  "formats.ebook.available": { label: "Available" },
  "formats.hardcopy.price": { label: "Price (KES)", kind: "number", optional: true },
  "formats.ebook.price": { label: "Price (KES)", kind: "number", optional: true },
};
