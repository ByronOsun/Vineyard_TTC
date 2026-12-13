# CMS testing report

Results recorded as each stage was completed. Everything was run locally (Docker PostgreSQL, `next build` +
`next start`); no production system was involved.

**Final result (Stage 9, 12 December 2026):** lint clean; type check clean; **213 unit tests** (14 files) and
**127 database integration tests** (9 files) pass; production build succeeds (47 pages); `npm audit --omit=dev`:
0 vulnerabilities. The public pages are pixel-identical to the pre-CMS site in 17 of 18 captures and textually
identical in all 18 (see Stage 9). Coverage of the brief's testing requirements: [matrix](#coverage-of-the-briefs-testing-requirements).

## Commands

| Command | What it checks |
|---|---|
| `npm run lint` / `npx eslint …` | Code rules |
| `npm run typecheck` | Route types + TypeScript |
| `npm test` | Unit tests (no database) |
| `npm run test:db` | Database integration tests on the separate `vineyard_cms_test` database |
| `npm run build` | Production build (pages prerendered from the CMS database) |

## Stage 1 — Foundation

- 15 database tests: tables and constraints; import (dry run, first run, idempotent re-run, edits never
  overwritten); image files, sizes and checksums; in-use images cannot be deleted; every section validates; content
  equals the source; revision baseline; remote-database guards for `db:migrate` and `cms:import`.
- Import report: 140 records imported and 140 verified, 0 mismatches, 0 errors; 29 images mapped
  ([cms-content-migration.md](cms-content-migration.md)).

## Stage 2 — Authentication and roles

- 24 database tests: sign-in (generic errors, deactivated accounts), rate limits per email and per IP, lock-out,
  window expiry, no passwords in the log; sessions (hashed tokens, 30-minute idle and 8-hour absolute expiry,
  sign-out, password change, deactivation); administrator safeguards; Server Actions refusing signed-out visitors,
  deactivated accounts (including changes to someone else) and accounts with a temporary password.
- 15 unit tests: scrypt hashing and parameters, password rules, the single Administrator role, sidebar, safe
  redirects, IP hashing, secret detection in log summaries.
- **Revised 11 December 2026 (owner decision):** one role only (Administrator). Migration 0002 converts existing
  accounts; the role-specific tests were replaced by the checks above.
- Browser (production build): signed-out redirect, wrong password, sign-in, cookie attributes
  (`__Host-`, HttpOnly, Secure, SameSite=Strict), real dashboard figures, sign-out removes the cookie, (before the one-role change) Editor denied
  on Administrators and Activity Logs, phone layout; no browser or server errors.

## Stage 3 — Public website integration

- 14 database tests (`tests-db/public-content.test.ts`): for every page, the menus, the settings and the SEO of every
  page, article and book, the content read from the database **equals** the site before the CMS. Drafts (articles,
  books), hidden sections, disabled slides and disabled menu items stay off the public site; an unpublished page
  falls back instead of rendering blank; published edits reach the pages.
- 6 unit tests (`tests/cms-rendering.test.tsx`): the migrated article renders exactly the original paragraph HTML;
  headings, lists, quotes, links, underline, alignment and images render; unsafe content is dropped (unknown nodes,
  `javascript:` and `data:` links and images, injected styles; text is escaped); book formats are listed hardcopy
  first. Plus an order test: a book missing from the published catalogue cannot be ordered.
- **Pixel comparison** of 9 public pages × 2 viewports (1440×900 and 390×844), the build before the switch versus
  the CMS build, captured after every scroll animation had finished:

  | Result | Pages |
  |---|---|
  | Identical (0 pixels differ, text identical) | 17 of 18 captures: home, About (desktop), Services, Vineyard Insights, the article, Contact, Publications, a book page, search results |
  | Text identical, 0.26 % of pixels differ | About on a phone: single text lines and the accordion's edge lines, about 1 px, localised to anti-aliasing. The current build renders the same position on every load; the markup of that section is unchanged. Attributed to rendering at capture time, not to content |

  The comparison found one real difference, fixed before this result: the order of book formats (the database does
  not keep JSON key order; the checkout would have defaulted to Ebook). A second difference in the first capture was
  a scroll-animation timing artefact (an image that had not faded in yet), not a change; the slower capture removed it.
- Build: every page prerendered from the database, no fallback used, no server errors.
- **Database unavailable:** with `DATABASE_URL` pointing at a database that does not exist, the build succeeds
  (21 `[cms]` fallback messages in the server log) and every public page returns 200 with its full content; an
  unknown book still returns 404; no database error text appears in any page.

## Stage 4 — Publishing and previews

- 18 database tests (`tests-db/publishing.test.ts`): a draft leaves the live site unchanged and shows in preview;
  saving again replaces the draft; invalid content is refused (and a section draft is checked against its own
  section type); unpublished changes are listed; publishing applies the draft, records versions (published /
  superseded) and returns the tags to refresh; restoring an old version and publishing puts it back; discarding keeps
  the published version; publishing moves image usage; team links and settings work through drafts; a hidden section
  disappears in preview only; unpublish keeps an article in preview, archive hides it, re-publishing keeps the
  original date; pages cannot be unpublished; every operation is logged; the Server Actions refuse requests without a
  session and unknown content types, and refresh exactly the affected cache tags.
- Browser, production build (`next start`):
  1. a visitor sees the published value (30); `/api/preview` without a session answers 401;
  2. the saved draft is listed under Unpublished changes;
  3. the administrator in preview sees the draft (31) with the preview banner,
  4. while a separate visitor still sees 30;
  5. Exit preview returns to 30, banner gone;
  6. Publish in the admin: the visitor sees 31 at once (first request after publishing: cache MISS with the new value;
     following requests: HIT with the new value), without a rebuild or deployment;
  7. restoring version 1 and publishing returns the site to 30.
  A stale reading in an early run of step 7 was a test-script timing issue (it waited on a success message left over
  from the previous publish); it led to a fix: action messages now disappear after a few seconds.


## Stage 5 — Site-wide editors

- 10 database tests (`tests-db/editors.test.ts`): a valid draft saves; malformed requests, blank required fields and
  unknown content types are refused; every editor action refuses requests without a session; a new menu item stays
  off the public site until published, then appears last and refreshes the navigation cache; `javascript:` links are
  refused; reordering is saved as drafts and goes live when published; removing a menu item removes its dropdown
  items; a new slide is an unpublished copy; the last published slide cannot be removed; SEO saves refuse a non-https
  canonical address and a blank title, store empty fields as "none", apply at once, refresh the SEO cache and continue
  the imported version history; a page can be excluded from search engines.
- Unit test: the `**bold**` markup round trip for short rich text.
- Totals: 198 unit tests and 81 database tests pass; lint and type checks are clean; the production build succeeds.
- Browser, production build (`next start`), temporary local administrator (deleted afterwards):
  1. the sidebar shows every finished section; Homepage, Pages, About, Services, Contact, Navigation, Contact
     Information, General Settings and SEO Settings all load, with no browser or server errors;
  2. About, "Meet the team" heading changed and saved as a draft: a visitor still sees "Meet The Team";
  3. the administrator's preview shows "Meet Our Team";
  4. after "Publish all section changes" the visitor sees "Meet Our Team", without a rebuild;
  5. "+ Add" on a list adds a field and "Remove" takes it away;
  6. the original heading was put back and published the same way, and the public page shows "Meet The Team" again.

## Stage 6 — Content collections

- 17 database tests (`tests-db/collections.test.ts`):
  - **Services:** a new service is unpublished until published, then appears at the end of the grid and refreshes
    the services cache; an icon the page cannot show is refused; a published service cannot be deleted, an
    unpublished one can.
  - **Team and counters:** a new member with a LinkedIn link shows in preview only, then on the About page once
    published; `http://` profile links and a missing photo are refused; hiding a counter and changing a number work.
  - **Articles:** new articles get unique temporary addresses; a duplicate or malformed address is refused; the body
    is cleaned to the allowlist (heading level 1 → 2, a `javascript:` link and image dropped, a code block and a
    colour style dropped, unknown attributes removed); an empty body is refused.
  - **Scheduling:** a scheduled article stays out of the listing and the published addresses, shows in preview, and
    appears at its time, first in the listing with the scheduled date.
  - **Archiving:** an archived article leaves the listing and preview.
  - **Categories:** add (a duplicate is refused), rename (shown at once), delete (articles keep no category).
  - **Books:** a new book with prices goes live; reordering works; negative or fractional prices and duplicate
    addresses are refused; a published book cannot be deleted, and deleting an unpublished one removes its SEO record.
  - **Access:** every new action refuses requests without a session; unknown types cannot be created or deleted.
- 1 unit test (`tests/cms-slugs.test.ts`): a newly published address is found after the 5-second recheck, and
  unknown addresses do not query the database more often.
- Totals: 201 unit tests and 98 database tests pass; lint and type checks are clean; the production build succeeds.
- Browser, production build (`next start`), temporary local administrator; the local database was snapshotted
  before and restored afterwards:
  1. the four new screens load, with no browser or server errors;
  2. a service renamed as a draft is not visible to a visitor and is after publishing;
  3. a new article opens in its editor; text, bold, a heading and a bullet list typed with the toolbar are kept
     exactly; preview shows them; a visitor gets 404 before publishing and the article (200) after;
  4. an article scheduled two days ahead and published stays 404 and out of the listing, and the admin list shows
     it as Scheduled with its date;
  5. a book price changed in a draft shows in the book page preview (2,345) and is discarded.

Two defects found by the browser run and fixed:

- **A page published after the build could not render** (articles and books not prerendered at build time): the
  header menus read the current address outside a Suspense boundary, which a route's shared shell cannot do. The
  menus now read it inside Suspense, with the same menu as the fallback. Pages prerendered at build are unchanged
  (the current-page marker is still in their static HTML).
- **A newly published address could answer 404 for up to 30 seconds**: the proxy runs as its own bundle, so the
  publish action could not clear its list of published addresses. On a miss the proxy now reloads the list if it is
  more than 5 seconds old.

A first run also lost a few keystrokes typed straight after a toolbar click; the toolbar no longer takes the focus
from the text.

## Stage 7 — Media library

- 9 database tests (`tests-db/media.test.ts`), with local storage in a temporary folder and Vercel Blob mocked:
  - **Upload:** a JPEG carrying camera make/model and GPS data is stored re-encoded, with no EXIF and no trace of
    the camera name; real dimensions, type, size and uploader are recorded; the key is unguessable; logged.
  - **Refused:** an SVG with a script (as `.svg` and renamed `.png`), PHP code named `.jpg`, a GIF, a file over 4 MB,
    a 12,000-pixel-wide image, a missing description, and a duplicate. Only the one accepted file reached the disk.
  - **Where used:** an image used only by a draft, then by a published team member (shown on the About page with
    its size and description), then inside an article's text, is reported in each case, and deletion is refused.
  - **Delete:** original images cannot be deleted; an unused upload is deleted with its file; caches refreshed.
  - **Replace:** a used image is replaced; the About page and the article text show the new file; the old file is
    kept because a published version names its address; replacing with the same image is refused; replacing an
    original image leaves its file in `public/`.
  - **Details:** a new description reaches the site; a blank one is refused.
  - **Blob:** without a token uploads are refused; with one, the file goes to Blob as public with the server token
    and no overwrite; the record stores the Blob URL; the token appears in neither the response nor the database;
    delete removes the Blob.
  - **Access:** all four media actions refuse requests without a session.
- 2 unit tests (`tests/media-route.test.ts`): the local media route serves an upload with `nosniff` and a sandboxing
  CSP, and answers 404 for other files, path traversal (`..`), other extensions, upper-case names, missing files, and
  whenever Blob storage is configured.
- Totals: 205 unit tests and 107 database tests pass; lint and type checks are clean; the production build succeeds.
- Browser, production build (`next start`), temporary local administrator, uploads in a scratch folder; the local
  database was snapshotted before and restored afterwards:
  1. the library lists the 29 original images;
  2. choosing an SVG shows a warning and disables Upload;
  3. from a team member's photo picker, "Upload a new image" uploads a JPEG and selects it; saved as a draft, it
     shows in preview only; after publishing, visitors see it; the file is served (`image/jpeg`, `nosniff`) and the
     optimised version too; the stored file has no EXIF data;
  4. the image's page shows "Used in 1 place: Team member …" and offers no Delete;
  5. Replace with a PNG: visitors see the new image at once, and the old file is removed (no version refers to its
     address).

## Stage 8 — Inbox and dashboard

- Migration `0003_inbox_submission_keys` applied to the local database (and to the test database by the test setup).
- 12 database tests (`tests-db/inbox.test.ts`), with Resend mocked (never called for real):
  - **Contact:** a valid message is saved with its sent status and message id, its text kept exactly (a `<script>`
    is stored as text) and the IP only as a hash; when the email fails or is not configured, the visitor still sees
    success and the message is saved with that status and reason; a repeated submission from a second server
    instance (fresh module, same database) is stored and emailed once; with the database unavailable the form falls
    back to email alone (success if sent, failure if not); honeypot and invalid submissions store nothing.
  - **Orders:** saved with the book's id and title; an ebook is one copy and keeps no address; a hard-copy order is
    kept when its email fails.
  - **Inbox actions:** read (quietly on opening, not logged), unread, archive (two at once), restore, logged without
    personal details; resend refused while email is not configured, recorded as failed with the reason, then sent
    (message id stored), never sent twice; an order's resend carries the customer as Reply-To and the delivery
    address; the API key is never stored; permanent delete; malformed ids, unknown boxes and requests without a
    session are refused.
  - **Dashboard:** every figure equals a direct count; the latest messages are newest first and include orders.
- Totals: 207 unit tests and 119 database tests pass; lint and type checks are clean; the production build succeeds.
- Browser, production build (`next start`, no Resend keys, a throwaway form secret), temporary local administrator;
  the local database was snapshotted before and restored afterwards:
  1. a visitor sends the contact form and sees "Thank you for your email."; another orders a hard copy at checkout;
     the server log notes the emails were not sent and the submissions are in the inbox;
  2. the dashboard shows 1 unread message, 1 unread order and 2 emails not sent, and lists both;
  3. the inbox lists the message with "Email not configured"; its page shows the text as typed (an HTML tag is shown
     as text, not rendered), a Reply link addressed to the sender, and "Send the email again" explains that email is
     not configured;
  4. opening it marked it read; archiving moved it to Archived; the order page shows the book, format, quantity,
     price on request, phone, delivery address and email status.

## Stage 9 — Final testing and documentation

### Security suite

- **Every Server Action is checked automatically** (`tests-db/security.test.ts`). The test finds every
  `"use server"` module under `app/`, `lib/` and `components/` (26 actions today), and calls each protected action
  in four states: no session; a forged session cookie; the session of an account deactivated after signing in; an
  account that must still change a temporary password. Every call sends a form that would change data if allowed.
  Each must answer with the session or permission error, and a fingerprint of all content, settings, media, inbox and
  account tables must be unchanged. Only `loginAction`, `logoutAction`, the contact form and the checkout are public
  (they have their own protections), and the password change stays available to an account that must change its
  password. **Checked by mutation:** with the session check removed from one action, all four tests fail on it.
- **Input validation:** a 600 KB payload, broken JSON and unknown content types are refused; `__proto__` and
  `constructor` keys and unknown fields are dropped (no prototype pollution, nothing extra stored); identifiers such
  as `' OR 1=1 --` or `footer'; DROP TABLE …` are treated as data (nothing changes).
- **Unsafe HTML** (`tests/security.test.tsx`): structured data (JSON-LD) built from CMS settings cannot close its
  script element (`<`, `>`, `&` and the line separators are escaped; the data is unchanged); plain and short rich
  text are escaped; article rich text loses scripts, event handlers, styles, `javascript:`/`data:` links and images
  and protocol-relative addresses, both when saved and when displayed; CMS links accept only site paths, `https`,
  `mailto` and `tel`.
- **Preview redirects** go only to public pages of this site: other sites, `//`, `/\`, the admin area, API routes and
  dot-segment tricks (`/./admin`, `/x/%2e%2e/admin`) are refused.

Two defects found and fixed by this suite:

- **Backslash links:** the link validator accepted `/\evil.example`, which browsers open as another site
  (`//evil.example`). Site paths may no longer contain backslashes or spaces. The public renderer uses the same
  check, so such a link would also not be shown.
- **Preview dot segments:** `safePreviewPath` checked the text but not the address as a browser resolves it, so
  `/./admin` or `/x/%2e%2e/admin` passed (harmless in practice: same site, and the admin area still needs a session).
  The path is now also checked after resolution.

The structured-data escaping was moved into a tested helper (`lib/json-ld.ts`) and now also escapes `>`, `&` and the
line separators.

### HTTP checks on the production build (`next start`)

| Check | Result |
|---|---|
| 15 public addresses (all pages, the article, the 4 books, search, sitemap, robots, icon) | 200 |
| Unknown pages, article, book; encoded traversal in an article address and the media route | 404 |
| 8 legacy Joomla addresses | 301 to the new routes (search term kept) |
| All 25 admin routes (every `page.tsx` under `app/admin` except the login page; dynamic ones with real ids) without a session | 307 to `/admin/login`, with the page kept in `next` |
| `/admin` responses | `X-Robots-Tag: noindex, nofollow, noarchive`, `Cache-Control: private, no-store` |
| `/api/preview` without a session (also with an external address) | 401 |
| Public response headers | CSP (incl. Blob images), `nosniff`, `X-Frame-Options: DENY`, Referrer-Policy, HSTS, Permissions-Policy; no `X-Powered-By` |
| `robots.txt` / `sitemap.xml` | `Disallow: /admin`; 11 public addresses, no admin pages |
| Login page | No secrets or connection strings in the HTML |
| Session cookie after signing in | `__Host-vtc_admin`, HttpOnly, Secure, SameSite=Strict, path `/`, ends at the 8-hour limit |

### Design preserved

The nine public pages were captured at 1440 and 390 pixels with the Stage 3 script and compared with the captures
taken **before the CMS** was connected: 17 of 18 are pixel-identical; mobile About differs by 0.26% (the same
scroll-animation timing artefact recorded in Stage 3), and the page text is identical in all 18.

### Admin on phone, tablet and desktop

At 390, 820 and 1440 pixels, the dashboard, inbox, Insights, an About page editor, the media library and
Administrators fit without horizontal scrolling; on phone and tablet the menu opens from a Menu button; no errors.
(The browser checks used a temporary local administrator; the local database was snapshotted before and restored
afterwards.)

## Coverage of the brief's testing requirements

| Requirement (brief §22) | Where it is tested |
|---|---|
| **Authentication:** valid and invalid login | `tests-db/auth.test.ts` (login: right password, generic answer for wrong password and unknown email, lockouts) and browser runs in every stage |
| Session expiration | `tests-db/auth.test.ts` (30 minutes idle, 8 hours absolute) |
| Logout | `tests-db/auth.test.ts`, `tests/cms-auth.test.ts` (cookie removed with the same attributes) |
| Unauthorised access | `tests-db/security.test.ts` (every action, four states); Stage 9 HTTP checks (every admin route) |
| Role-based permissions | One role (owner decision); `tests/cms-auth.test.ts` (permissions), `tests-db/auth.test.ts` and `tests-db/security.test.ts` (temporary-password and deactivated accounts refused) |
| **Content:** create, read, update, delete | `tests-db/collections.test.ts`, `tests-db/editors.test.ts`, `tests-db/public-content.test.ts` |
| Draft, publish, unpublish, preview, version restoration | `tests-db/publishing.test.ts`; browser runs in Stages 4–6 |
| **Media:** upload, validate, replace, delete, referenced assets protected | `tests-db/media.test.ts`, `tests/media-route.test.ts`; browser run in Stage 7 |
| **Public website:** published content appears; drafts stay private | `tests-db/public-content.test.ts`, `tests-db/publishing.test.ts`, browser runs |
| Content changes do not break layouts | DB-equals-fallback tests (`tests-db/public-content.test.ts`), visual comparison (Stages 3 and 9) |
| Metadata updates correctly | `tests-db/editors.test.ts` (SEO), `tests/cms-rendering.test.tsx` |
| Existing URLs remain valid | `tests/legacy-redirects.test.ts`, Stage 9 HTTP checks, `tests/cms-slugs.test.ts` |
| **Security:** unauthorised Server Actions | `tests-db/security.test.ts` (automatic discovery) and each stage's access tests |
| Cross-user access attempts | `tests-db/security.test.ts` and `tests-db/auth.test.ts` (a deactivated account's session cannot change another account; one administrator cannot deactivate themselves or the last active one) |
| Unsafe HTML | `tests/security.test.tsx`, `tests-db/collections.test.ts` (article cleaning), `tests/cms-rendering.test.tsx` |
| Malicious uploads | `tests-db/media.test.ts` (SVG with script, PHP named `.jpg`, oversize, pixel bomb, metadata removal) |
| Session protection | `tests-db/auth.test.ts` (hashed tokens, expiry, revocation), Stage 9 cookie check |
| Input validation | `tests-db/security.test.ts`, the schema tests in every stage, `tests/contact.test.ts`, `tests/orders.test.ts` |
| TypeScript, ESLint, unit, integration, production build | Final result above |

## Storage change: Vercel Blob → Supabase Storage

Production media storage moved from Vercel Blob (never used in production) to a public Supabase Storage bucket
(`MEDIA_STORAGE=supabase`; storage only, the database stays Neon). The Stage 7 and Stage 9 results above that mention
Blob are kept as the record of that time; this section supersedes them for storage.

- **Supabase is always mocked**: no test talks to a real project or bucket.
- 18 unit tests (`tests/supabase-storage.test.ts`): settings are accepted only as an `https` project URL with no path
  and a valid bucket name; `next.config.ts` allows exactly that host and the bucket's public `uploads/` path for
  images and in the CSP, and nothing when unconfigured; `MEDIA_STORAGE` maps `local`/unset and `supabase`, and refuses
  anything else (including `blob`); local storage is refused on Vercel; an upload uses the server key in the
  `apikey` and `Authorization` headers, `upsert: false` and a one-year cache, and returns the bucket's public URL;
  keys the CMS did not generate (`..`, other folders or types) are refused before Supabase is contacted; a missing
  setting is named in the log, never its value; failed uploads and deletions show plain messages and log the
  provider error with the key redacted; an unexpected public URL is refused and the upload removed; the
  service-role key is read in exactly one source file, which is server-only, never through `NEXT_PUBLIC_`, and no
  client component imports the adapter, the storage module or the SDK. **Checked by mutation:** with the key
  redaction removed, both leak tests fail.
- **Key formats** (5 of the 18): a legacy `service_role` JWT (`eyJ…`) is sent on `apikey` and
  `Authorization: Bearer`; a new secret key (`sb_secret_…`) only on `apikey` (Supabase does not accept it as a
  Bearer token), with upload and delete unchanged; neither format appears in logs or errors when Supabase fails;
  seven malformed or wrong keys (a publishable key, a short or spaced `sb_secret_`, a pasted `Bearer …` value, a
  two-part `eyJ`, an unrelated string, a key with a newline) are refused before Supabase is contacted, and the log
  names the problem without the value. **Checked by mutation:** sending `Authorization` with a secret key fails two
  tests.
- 5 database tests (`tests-db/media.test.ts`, replacing the Blob test): uploads are refused, with nothing stored,
  when any setting is missing, the URL is not `https`, or `MEDIA_STORAGE=blob`; an upload stores the Sharp-processed
  image (no EXIF) in the bucket, records `storage = supabase` with the object path and public URL, and the key
  appears in neither the response nor the database; deletion removes the object; a refused upload stores no record
  and the log has no key; replacing stores the new object and removes the old one; a failed removal still deletes the
  unused record and is logged without the key.
- `tests/media-route.test.ts`: the local media route answers 404 when storage is `supabase` (or `blob`).
- Totals: 231 unit tests and 131 database tests pass; lint and type checks are clean; the production build succeeds;
  `npm audit --omit=dev`: 0 vulnerabilities.
- **Build with Supabase settings** (placeholder public URL and bucket, no key): succeeds; the built image allowlist
  is exactly that host and `/storage/v1/object/public/<bucket>/uploads/…`; no browser bundle contains
  `SUPABASE_SERVICE_ROLE_KEY`, `service_role`, `StorageClient`, `@supabase` or the project host.
- **Public pages** (normal build, `next start`): all addresses answer 200; with Supabase unconfigured the CSP allows no
  external image host; compared with the pre-CMS captures, 17 of 18 are pixel-identical and all 18 textually
  identical (mobile About: the known 0.26% animation artefact).

## Enquiry email (Resend)

Resend is always mocked: **no real email has been sent by these tests**, so they do not show that delivery works.

- `tests/email.test.ts` (7): the configured key, sender and recipient are used, Reply-To is the visitor, and repeats
  carry the same idempotency key; any missing or malformed setting sends nothing, with no default recipient;
  refusals and network errors are reported with the API key redacted; the HTML and plain-text bodies have every
  required detail; typed HTML is shown as text and never reaches the subject.
- `tests-db/inbox.test.ts`: the message is in the database before Resend is called; a repeated submission is emailed
  once; when Resend refuses, the message stays, the reason is recorded and the visitor is told it was received.
- Totals: 239 unit and 133 database tests pass; lint, types and the production build are clean; no Resend setting or
  code is in any browser bundle.

## PIN sign-in

Replaces the email-and-password results recorded above.

- 14 unit tests for hashing, PIN rules and access (`tests/cms-auth.test.ts`) and the rewritten sign-in, session and
  administrator tests (`tests-db/auth.test.ts`): right, wrong and impossible PINs; each limit, its expiry and the
  exemption for known networks; 30 simultaneous guesses (at most 5 are checked); an existing account keeps its id,
  email, name, role and password hash when it gets a PIN; temporary PINs; PIN changes end every session; no PIN or
  hash in logs, attempts, cookies, responses or lists. Every Server Action still refuses signed-out, forged,
  deactivated and temporary-PIN sessions (`tests-db/security.test.ts`).
- Totals: 243 unit and 139 database tests pass; lint, types and the production build are clean.
- Browser (production build, local database): an account made with a password, its PIN set with `cms:set-pin` in a real
  terminal (not echoed), then sign-in, show/hide, paste, lock-out, PIN change and sign-out, on desktop and phone.
