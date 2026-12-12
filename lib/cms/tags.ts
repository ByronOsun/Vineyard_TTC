/**
 * Cache tags of the public content (lib/cms/content.ts). Publishing refreshes the tags of what changed
 * (lib/cms/entities.ts), so only the affected pages are regenerated.
 */
export const cmsTags = {
  all: "cms",
  settings: "cms:settings",
  navigation: "cms:navigation",
  media: "cms:media",
  page: (key: string) => `cms:page:${key}`,
  slides: "cms:slides",
  counters: "cms:counters",
  services: "cms:services",
  team: "cms:team",
  articles: "cms:articles",
  books: "cms:books",
  seo: "cms:seo",
  search: "cms:search",
} as const;
