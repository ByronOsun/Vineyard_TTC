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
