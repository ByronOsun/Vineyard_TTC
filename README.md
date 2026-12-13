# Vineyard TTC website: Next.js reconstruction

A faithful rebuild of **<https://www.vineyardttc.co.ke>** (originally Joomla/PHP) in Next.js 16. The original site is the specification: this project replaces the technology, not the design, the content or the branding.

> **Not deployed.** This repository has not been pushed or deployed, and the live Joomla site and its DNS are untouched.

## Status

| Stage | State |
| --- | --- |
| 1. Website inspection | ✅ Complete. See [docs/website-audit.md](docs/website-audit.md) |
| 2. Asset and content collection | ✅ Complete. Images are in `public/images/` ([asset inventory](docs/asset-inventory.md)); copy is in `lib/content/` ([content inventory](docs/content-inventory.md)) |
| 3. Next.js setup | ✅ Complete. Architecture, routes, redirects, search, contact form backend. Pages render the full content with structural markup only |
| 4. Reconstruction | ✅ Complete: layouts and interactions checked against the original ([docs/testing-report.md](docs/testing-report.md)) |
| 5. Functionality | Contact form and book checkout work; **email delivery is untested** (no email provider configured; [docs/contact-form.md](docs/contact-form.md)) |
| 6. QA | Audits: [accessibility](docs/accessibility-audit.md), [SEO](docs/seo-audit.md), [security](docs/security-audit.md) |
| 7. Final report | [Migration report](docs/migration-report.md) is a draft |
| CMS | ✅ All nine stages complete **locally** ([docs/cms-architecture.md](docs/cms-architecture.md)); not deployed |

## Getting started

Requirements: Node.js 20.9 or later (developed on Node 26) and npm.

```sh
npm install
cp .env.example .env.local   # then fill in; see docs/contact-form.md
npm run dev                  # http://localhost:3000
```

The public site runs without any environment variables (it then serves its built-in content). With the CMS database configured, contact messages and orders are saved in the CMS inbox even while no email provider is set up. In production `CONTACT_FORM_SECRET` is required.

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Vitest unit tests: content fidelity, image integrity, redirects, search, forms, CMS rendering and security |
| `npm run typecheck` | Generates route types (`next typegen`), then runs `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run images` | Rebuilds `public/images/` from the originals using `lib/image-manifest.json`, then regenerates `docs/asset-inventory.md` |

## Content management system

The public website is managed through a CMS built into this application: **`/admin`** (sign-in at
`/admin/login`). Administrators edit the homepage, every page's sections, services, team members, Insights articles
(rich text editor, categories, scheduling), publications, navigation, contact information, SEO and images; read
contact messages and book orders; and publish without a new deployment. Changes are saved as drafts, previewed, then
published; every published version is kept and can be restored. The public design is unchanged.

**It runs locally only; nothing is deployed.** Production steps are in
[docs/cms-deployment.md](docs/cms-deployment.md) and each needs the owner's approval.

### Local setup

Needs Docker (for PostgreSQL) in addition to Node.js.

```sh
npm install
cp .env.example .env.local   # set DATABASE_URL, DATABASE_URL_TEST and CMS_SECRET (values in the file)
npm run db:up                # PostgreSQL 17 in Docker (port 5434)
npm run db:migrate           # create the tables
npm run cms:import           # import the existing site content (idempotent; report: docs/cms-content-migration.md)
npm run dev                  # http://localhost:3000
```

### First administrator (bootstrap)

There is no default account and no registration page. Create the first administrator in an interactive terminal:

```sh
npm run cms:create-admin
```

It asks for a name, an email address and a sign-in PIN (8–12 digits; typed without being shown, never logged or
passed on the command line), and works only while no active administrator exists. Sign in at
<http://localhost:3000/admin/login>. Further administrators are created in the CMS (**Administrators**); they get a
temporary PIN and must change it at first sign-in. `npm run cms:set-pin` sets a forgotten or first PIN of an existing
account. For production, both commands need `--production` and a
confirmation variable ([docs/cms-authentication.md](docs/cms-authentication.md)).

### CMS scripts

| Script | What it does |
| --- | --- |
| `npm run db:up` / `npm run db:down` | Start / stop the local PostgreSQL container |
| `npm run db:generate` | Generate a SQL migration from `lib/db/schema.ts` (into `drizzle/`, committed) |
| `npm run db:migrate` | Apply migrations (refuses a remote database without `--production` and a confirmation) |
| `npm run cms:import` | Import the existing content into an empty database (never overwrites; same production guard). For a live database use `-- --dry-run` only: a normal re-import can recreate deleted or renamed content ([docs/cms-deployment.md](docs/cms-deployment.md)) |
| `npm run cms:create-admin` | Create the first administrator (same production guard) |
| `npm run test:db` | Database integration tests, against the separate `vineyard_cms_test` database |

## Architecture

```text
app/
  layout.tsx                 Root layout: Montserrat (next/font), metadata defaults, <html lang="en-GB">
  (site)/layout.tsx          Shared page chrome: Header (sticky), main, Footer, ScrollToTop
  (site)/page.tsx            /                      Home
  (site)/about/              /about
  (site)/services/           /services
  (site)/vineyard-insights/  /vineyard-insights and /vineyard-insights/[slug]
  (site)/contact/            /contact                (form token issued in a Suspense hole)
  (site)/search/             /search?q=              (site search, noindex)
  not-found.tsx              Standalone Helix-style 404 page
  sitemap.ts, robots.ts, icon.png
proxy.ts                     301s for legacy Joomla URLs; real 404 for unknown article slugs
components/
  layout/                    Header, MainNav, OffCanvas (menu + search + contact + social), StickyHeader,
                             Footer, PageTitle (banner + breadcrumb), ScrollToTop, BurgerIcon
  forms/ContactForm.tsx      Client form (useActionState) with Joomla-style messages
  ui/                        Icon (Font Awesome inline SVG), WhatsAppNumber, SystemMessage (Joomla alert)
  sections/                  Shared section helpers (RichText)
lib/
  site.ts                    Site identity, contact details, main and footer navigation, footer text
  social.ts                  Social profile URLs (central config; null until verified)
  content/                   All page copy, verbatim: home, about, services, insights, contact, search, shared
  images.ts                  Typed image registry (from image-manifest.json → image-data.json)
  search.ts                  In-process search index over the published content
  legacy-redirects.ts        Old URL → new route mapping
  contact/                   schema (Zod), spam (honeypot + signed token), rate-limit, mailer (Resend), submit, actions
scripts/                     organise-images.mjs, asset-inventory.mjs
tests/                       Vitest suites
docs/                        Audit, inventories, design reference, route mapping, contact form, reports
reference/                   Captures of the original site (see below)
tools/recon/                 Stage 1 capture scripts
```

### Conventions

- **Content is data.** Copy is never written inline in components. Change wording in `lib/content/*`, and `tests/content-fidelity.test.ts` will flag anything that no longer matches the original.
- **Navigation, contact details and social links** are defined once, in `lib/site.ts` and `lib/social.ts`.
- **Images** are always referenced by key through `lib/images.ts`, never by path.
- **Secrets** are read only on the server (`lib/email/resend.ts` is `server-only`). No variable is `NEXT_PUBLIC_`.

## Reference material

| Folder | Contents | In git |
| --- | --- | --- |
| `reference/pages/` | Every original page: `page.html`, `text.txt`, `data.json`, desktop (1440) and mobile (390) screenshots | Yes |
| `reference/states/` | Interactive states: off-canvas, sticky header, slide 2, accordion, pop-up, search, form validation, 404 | Yes |
| `reference/original-assets/images/` | All original images, byte-exact (including the 6–16 MB originals behind the delivery copies) | Yes |
| `reference/original-assets/` (other folders) | Original template CSS/JS/fonts (third-party, used for measurements only) | No (local only) |

## Documentation

- [Website audit](docs/website-audit.md), including the issues found and the owner decisions
- [Content inventory](docs/content-inventory.md)
- [Asset inventory](docs/asset-inventory.md)
- [Design reference](docs/design-reference.md)
- [Route mapping](docs/route-mapping.md)
- [Contact form](docs/contact-form.md): Resend setup, DNS requirements, go-live checklist
- [Testing report](docs/testing-report.md)
- [Migration report](docs/migration-report.md) (draft)
- CMS: [architecture](docs/cms-architecture.md), [database schema](docs/cms-database-schema.md), [authentication](docs/cms-authentication.md), [content management](docs/cms-content-management.md) (the administrator's guide), [media library](docs/cms-media-library.md), [content migration](docs/cms-content-migration.md), [deployment](docs/cms-deployment.md) (with the deployment checklist), [testing report](docs/cms-testing-report.md)
