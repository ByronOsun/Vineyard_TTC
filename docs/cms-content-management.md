# CMS content management

How the public website gets its content from the CMS, and how content is managed. This document grows with each
stage; the editing screens arrive in Stages 4–8.

## How the public site reads content (Stage 3)

```
PostgreSQL ──► lib/cms/read.ts ──► lib/cms/content.ts ──► pages and components (unchanged markup)
 (published      (maps rows to the     ('use cache', tags,
  rows only)      rendered shapes)      built-in fallback)
```

- **Only published content is public.** `lib/cms/read.ts` returns rows with `status = 'published'`; hidden sections
  (`visible = false`), disabled slides and disabled menu items are left out. A hidden section renders nothing; it
  never leaves an empty box.
- **Same shapes, same markup.** The readers return exactly the data shapes the components rendered before the CMS
  (`lib/cms/types.ts`), with images resolved to real files (`src`, `width`, `height`, `alt`). The components only
  changed where their data comes from.
- **Cached and tagged.** Every reader in `lib/cms/content.ts` is a `'use cache'` function with the longest lifetime
  and cache tags, so pages remain prerendered (fast, part of the static shell). Publishing invalidates the tags
  (Stage 4), so changes appear without a new deployment.

| Function | Used by | Cache tags |
|---|---|---|
| `getSiteSettings()` | header, footer, phone menu, home screen, metadata | `cms`, `cms:settings`, `cms:media` |
| `getNavigation()` | main menu and dropdowns, footer links, home-screen menu | `cms`, `cms:navigation` |
| `getHomeContent()` | home screen (slides, interval, search pill, Book Now) | `cms`, `cms:page:home`, `cms:slides`, `cms:media` |
| `getAboutContent()` | About (intro, mission, why choose us, counters, team, clients) | `cms`, `cms:page:about`, `cms:counters`, `cms:team`, `cms:media` |
| `getServicesContent()` | Services (all sections) | `cms`, `cms:page:services`, `cms:services`, `cms:media` |
| `getInsightsContent()`, `getArticle()` | Insights listing and articles | `cms`, `cms:page:vineyard-insights`, `cms:articles`, `cms:media` |
| `getPublicationsContent()`, `getBook()` | Publications, book pages, checkout validation | `cms`, `cms:page:publications`, `cms:books`, `cms:media` |
| `getContactContent()` | Contact page and form wording | `cms`, `cms:page:contact` |
| `getSeo(kind, key)` | page metadata, sitemap | `cms`, `cms:seo`, `cms:media` |
| `getSearchIndex()` | site search | `cms` |

### When the database is unavailable

If a reader fails (database unreachable, or required content missing), `lib/cms/content.ts`:

1. logs `[cms] <what>: database content unavailable, serving the built-in content (<reason>)` on the server;
2. serves the **built-in content** (`lib/cms/fallback.ts`): the same shapes built from `lib/content`, i.e. the
   content that was imported, so visitors see a complete page and never an error or a blank section;
3. caches that result for minutes only, so the site returns to the database content by itself.

The proxy's 404 check uses the published article and book slugs (cached 30 seconds per server instance) and falls
back to the built-in slugs in the same way.

### Proof that nothing changed

- `tests-db/public-content.test.ts`: for every page, the menus, settings and SEO, the content read from the database
  after the import **equals** the built-in content (the site before the CMS). It also checks that drafts, hidden
  sections, disabled slides and menu items stay private.
- A pixel comparison of all public pages (desktop and phone) before and after the switch, recorded in
  [cms-testing-report.md](cms-testing-report.md).

### Rich text

Article bodies are stored as rich-text documents (Tiptap/ProseMirror JSON) and rendered by
`components/cms/RichDocument.tsx` with an allowlist: paragraphs, headings, lists, quotes, line breaks, images, bold,
italic, underline and links, plus text alignment. Nothing is injected as HTML. Unknown elements are dropped; links
must be `/path`, `https:`, `mailto:` or `tel:`; images must be site paths or `https:` URLs. Article teasers are plain
text. The original article renders exactly as before (tested).

### What stays in code (not CMS content)

| Item | Why |
|---|---|
| `site.url` (canonical origin) | Deployment configuration |
| Search page wording, breadcrumb lead ("You are here:") | Interface text with code-built parts (result counts) |
| Contact form validation limits and server messages | Part of the security checks (`lib/contact/schema.ts`); the form's labels come from the CMS |
| Order validation messages | Part of the order security checks (`lib/orders/form-state.ts`) |
| Layout styling, animations, icons | Design (the CMS never changes the design) |

Book orders are validated against the **published** catalogue: a book that is unpublished cannot be ordered.
Book formats are always listed hardcopy first (`bookFormatOrder`), because `jsonb` does not keep key order.
