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

## Drafts, preview, publishing and versions (Stage 4)

### How it works

| Step | What happens | The public site |
|---|---|---|
| **Save draft** | The editable fields are validated and stored as a draft version (`content_revisions`, state *draft*); the item points at it (`draft_revision_id`). Saving again replaces the same draft | Unchanged |
| **Preview** | `/api/preview?path=…` (signed-in administrators only) switches on Next.js Draft Mode and opens the real public page, which then shows unpublished items and saved drafts. A banner says so; **Exit preview** switches it off. Signing out also ends preview | Visitors still see the published version |
| **Publish** | The draft (or the current values) is validated again and copied onto the live row; that version becomes *published*, the previous one *superseded*; image usage is recorded; the affected cache tags are refreshed (`updateTag`) | Shows the change on the next request, without a deployment |
| **Unpublish / Archive** | The item's status becomes *draft* (or *archived* for articles); its tags are refreshed | Removed. Archived items are also hidden from preview |
| **Discard changes** | The draft is deleted | Unchanged |
| **Restore a version** | An earlier version becomes the draft again (preview it, then publish) | Unchanged until published |

Rules: invalid content can never be saved (required text cannot be blank; links and images are checked); pages cannot
be unpublished (their addresses must keep working; hide sections instead); settings are always live once published.
Every operation is one database transaction and is written to the activity log.

### What can be published

Defined once in [`lib/cms/entities.ts`](../lib/cms/entities.ts) (editable fields, validation, image fields, cache
tags, preview page): page sections, home slides, counters, services, team members (including their social links),
articles, books, menu items, page titles and site settings. The editing screens for each arrive in Stages 5–6 and all
use this engine.

### Admin screens

- **Unpublished changes** (`/admin/unpublished`): everything with a saved draft or not yet published, with Preview and
  Review & publish.
- **Versions** (`/admin/history/<type>/<id>`): the item's state, the Preview / Publish / Discard / Unpublish controls,
  and its version history (author, time, note, which fields changed), with **Restore as draft** on each version.

### Code

| File | Role |
|---|---|
| `lib/cms/publishing.ts` | `saveDraft`, `publish`, `unpublish`, `discardDraft`, `restoreVersion`, `listRevisions`, `listUnpublished` (database only, testable) |
| `lib/cms/publish-actions.ts` | Server Actions: session and permission check, then the engine, then `updateTag` for the affected tags |
| `lib/cms/read.ts` | `preview` option: merges drafts and includes unpublished (not archived) items |
| `app/api/preview/route.ts`, `app/api/preview/exit/route.ts` | Switch Draft Mode on (signed-in administrators only) and off |
| `components/cms/PreviewBanner.tsx` | The banner on public pages while previewing |
| `components/admin/PublishControls.tsx`, `components/admin/RestoreButton.tsx` | Reusable controls for the editors |

### Security notes

- Preview is only switched on through `/api/preview`, which requires a valid administrator session (401 otherwise),
  accepts only public site paths (no admin, API or external addresses), and is logged. The Draft Mode cookie is
  HttpOnly and unique to each build.
- While previewing, the proxy lets unpublished article and book addresses through, so they can be checked before
  publishing; addresses that do not exist still answer "not found".
- Publishing actions check the session and permission on the server for every request and accept only known content
  types.

## Site-wide editors (Stage 5)

Every editor saves a **draft** first; nothing changes on the public site until it is published (on the editor itself,
on the Versions page, or under Unpublished changes). SEO is the one exception, see below.

| Screen | Path | Edits |
|---|---|---|
| Homepage | `/admin/homepage` | The two hero slides (text, image, order, show/hide, add, remove), the home search box, the BOOK NOW button and the poster settings |
| Pages | `/admin/pages`, `/admin/pages/<page>` | Each page's sections: text, images, lists, show/hide. "Publish all section changes" publishes the page's drafts together |
| Navigation | `/admin/navigation` | Header, home poster and footer menus: labels, links, order, show/hide, sub-items, add, remove |
| Contact Information | `/admin/contact` | Address, phone, email, WhatsApp number and wording, social media profiles |
| General Settings | `/admin/settings` | Organisation name and description, footer headings and copyright. Credentials (database, email, storage) are never shown here: they stay in the hosting environment settings |
| SEO Settings | `/admin/seo`, `/admin/seo/<kind>/<id>` | Title, description, share image, canonical address, search-engine indexing for each page, article and book |

How the forms work: the fields of each section are generated from its validated content, with labels and help text
from `lib/admin/hints.ts`. Short rich text (such as a heading with a bold word) is written as `**bold**`, and line
breaks are kept. Links must be site paths (`/about`), `https://`, `mailto:` or `tel:` addresses. Images are chosen
from the imported images (uploads arrive with the media library, Stage 7). Every save is validated on the server
against the same schema the public site reads with.

### Limitations

- **Section order** on About and Services is set by the page layout, so sections can be shown or hidden but not
  reordered (reordering would require a public redesign, which is out of scope). Items inside a section (list
  entries, slides, menu items) can be reordered.
- **Removing a menu item or slide is immediate**, not a draft (after a confirmation); removing a menu item also
  removes its dropdown items. The last published hero slide cannot be removed. A new slide or menu item starts as an unpublished draft.
- **SEO changes apply as soon as they are saved** (metadata has no visible preview). Each save is recorded as a new
  version, continuing the imported history, and in the activity log.

## Content collections (Stage 6)

| Screen | Path | Edits |
|---|---|---|
| Services | `/admin/services` | The services of the “What we offer” grid: icon (the four the page can show), title, description; order; add; delete |
| Team Members | `/admin/team` | People of “Meet the team”: name, role, photo, biography paragraphs and bullet points, Facebook / X / LinkedIn profiles (https only), show/hide, order, add, delete. Also the About page counters (icon, number, text, show/hide, order, add, delete) |
| Vineyard Insights | `/admin/insights`, `/admin/insights/<id>` | Articles: title, web address, category, teaser, main photo, publication date, and the article itself in the rich text editor; categories (add, rename, delete) |
| Publications | `/admin/publications`, `/admin/publications/<id>` | Books: titles, web address, author, cover, tagline, quote block, overview, sample pages, formats and prices (KES; empty = “price on request”); catalogue order; add; delete |

All of these use the Stage 4 drafts: save a draft, preview, publish; every published version is kept and can be
restored. New items start **unpublished**. Articles and books have their own SEO settings (link on the editor).

### Rich text editor (Insights articles)

Tiptap, offering only what the public article page renders: paragraphs, headings (H2–H4), bullet and numbered
lists, quotes, bold, italic, underline, links, alignment, and images from the media library. Links must be site
paths, `https://`, `mailto:` or `tel:`. Whatever is pasted or sent, the server reduces the article to that allowlist
before saving (`editedRichDocument` in `lib/cms/schemas.ts`): no HTML, scripts, styles, event handlers or unsafe
links can be stored, and the public renderer applies the same allowlist again.

### Scheduling

An article's **Publication date** is optional. Empty: it goes live when published, dated that day. A future time:
after publishing, the article stays off the website (listing, article page, sitemap, search, 404 check) and appears
on its own at that time. The cached listing is kept only until the next scheduled time, so no one needs to publish
again (it shows within about a minute of the time). The admin list marks it **Scheduled**. A past time back-dates
the article.

### Rules and limitations

- **Deleting:** services, team members, counters, articles and books can be deleted only when they are not on the
  website (unpublish first). Articles can also be **archived** (off the site and out of preview, kept in the CMS).
  Deleting a book keeps its past orders (they hold the book's title); deleting an article or book also removes its
  SEO record.
- **Web addresses** must be unique (checked when saving and publishing). Changing the address of a published
  article or book breaks links to the old address; there are no automatic redirects.
- **Photos and icons:** a team member needs a photo and a counter an icon (the page cannot show them without).
  A new member or counter starts with a copy of the first one's photo or icon, to be replaced. Uploading new images
  comes with the media library (Stage 7).
- **Fields kept but not shown** by the current design are hidden or marked so in the editor (service details, image
  and button; article author and photo caption), rather than offering edits that change nothing.
- **Categories** are applied at once (they are labels). Deleting one leaves its articles without a category.
- A newly published article or book page is reachable within **5 seconds** (the proxy's list of published
  addresses is reloaded on a miss at most every 5 seconds).

## Media library (Stage 7)

`/admin/media`: every image of the site (the 29 originals and uploads), searchable by name or description and
filterable by folder. Each image has its own page with its size, address, storage and uploader, **where it is used**
(with links), its description and folder, **Replace** and **Delete**. Images can also be uploaded straight from any
image picker in the editors ("Upload a new image"); the new image is selected at once.

### Uploads

- **Accepted:** JPEG, PNG, WebP and AVIF, up to **4 MB** and 10,000 pixels a side (Vercel limits a request to 4.5 MB).
  The type is read from the file's content with Sharp, never from its name or the browser.
- **Refused:** SVG (it can contain scripts), GIF, HEIC, TIFF, PDF, anything that is not a readable image, files over
  the limits, and an exact copy of an image already in the library. A description (alternative text) is required.
- **Cleaned:** every image is decoded and re-encoded: the camera's rotation is applied and all metadata is removed
  (EXIF including GPS location, XMP, comments), as is anything hidden after the image data.
- **Stored** under an unguessable, never-reused name, `uploads/<year>/<month>/<name>-<random>.<ext>`:
  - **development** (`MEDIA_STORAGE=local`): the project's `.media/` folder (gitignored), served by
    `/media/...` with `nosniff` and a sandboxing Content-Security-Policy; only keys of that form are served;
  - **production** (`MEDIA_STORAGE=blob`): Vercel Blob, public read, using `BLOB_READ_WRITE_TOKEN` from the hosting
    settings. The token is never shown in the CMS, sent to the browser or stored in the database. Without it,
    uploads are refused with a clear message.
- The 29 original images stay in `public/` at their original paths. They are never copied or uploaded anywhere.

### Where-used, deleting and replacing

- **Where used** covers live content (every image field, sections, settings, the logo, SEO sharing images), saved
  **drafts**, and images placed inside **article texts** (by address).
- **Delete** is offered only when nothing uses the image, and never for the original site images (they are part of
  the site's files; they can be replaced). The stored file is removed with the record.
- **Replace** swaps the file everywhere at once: the record keeps its id, so pages, drafts and versions follow, and
  article texts and drafts that contain the old address are updated. The old file is removed unless an earlier
  version of some content refers to its address, so restoring an old version never shows a broken image. Replacing
  an original image leaves its file in `public/` untouched.
- Editing a description or folder applies at once; the site uses the new description.

### Limitations

- Restoring an old version that used an image which has since been **deleted** cannot be published (the image no
  longer exists); choose another image in it first.
- No cropping or resizing in the CMS (Next.js serves suitably sized versions automatically).

## Inbox and dashboard (Stage 8)

### Messages and orders are saved first

The contact form and the book checkout now **save every submission in the database before sending its email**
(`lib/inbox/store.ts`). The email's delivery is recorded separately on the saved message:

| Email status | Meaning |
|---|---|
| Email sent | Resend accepted it (its message id is kept) |
| Email failed | Resend refused it or could not be reached (the reason is kept, shortened) |
| Email not configured | `RESEND_API_KEY` / `RESEND_FROM_EMAIL` are not set on the server |

The visitor sees "Thank you" once the submission is safely kept: saved, or (if the database is unavailable) accepted by
the email provider. Only when both fail does the visitor see the failure message. A repeated submission (double click,
resubmit, another server instance) is stored and emailed once: the form's one-time key is unique in the database.
All earlier protections are unchanged (honeypot, signed form token, rate limit, validation). IP addresses are kept only
as keyed hashes. Spam caught by the honeypot and invalid submissions are not stored.

### Contact Enquiries (`/admin/enquiries`)

- Two inboxes, **Contact messages** and **Book orders**, each with **Inbox / Unread / Email not sent / Archived**
  views, unread counts, 50 per page, newest first.
- Select several to **mark read / unread, archive, restore or delete** (delete is permanent, after confirmation).
- A message's page shows everything the visitor sent, **as plain text** (never as HTML), the email status (and the
  reason when it failed), **Reply by email** (opens the administrator's email program, addressed to the sender), and
  **Send the email again** when it was not sent. Opening an unread message marks it read.
- An order's page also links to the book and shows its current listed price (no payment is taken online).
- Deliberate changes are in the activity log, without the sender's personal details.
- The Resend API key is never shown: the inbox shows only whether email is configured and what happened.

### Dashboard

Figures counted from the database, each linking to where it is managed: unread messages, unread book orders, emails
not sent, unpublished changes (highlighted when not zero), published pages, live and scheduled articles, books on
sale, services, team members shown, images. Below: the five latest messages and orders, and recent activity.

### Limitations

- No automatic deletion after a retention period yet: old messages are archived or deleted by hand.
- Replies are written in the administrator's own email program (the CMS does not send replies).
- Submissions made before Stage 8 were emailed only; they are not in the inbox.
