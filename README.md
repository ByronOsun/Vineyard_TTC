# Vineyard TTC website: Next.js reconstruction

A faithful rebuild of **<https://www.vineyardttc.co.ke>** (originally Joomla/PHP) in Next.js 16. The original site is the specification: this project replaces the technology, not the design, the content or the branding.

> **Not deployed.** This repository has not been pushed or deployed, and the live Joomla site and its DNS are untouched.

## Status

| Stage | State |
| --- | --- |
| 1. Website inspection | ✅ Complete. See [docs/website-audit.md](docs/website-audit.md) |
| 2. Asset and content collection | ✅ Complete. Images are in `public/images/` ([asset inventory](docs/asset-inventory.md)); copy is in `lib/content/` ([content inventory](docs/content-inventory.md)) |
| 3. Next.js setup | ✅ Complete. Architecture, routes, redirects, search, contact form backend. Pages render the full content with structural markup only |
| 4. Reconstruction | Pending: pixel-faithful layouts and interactions (slider, accordion, pop-ups, counters, carousel) |
| 5. Functionality | Partly done in Stage 3. Contact form **email delivery is untested** ([docs/contact-form.md](docs/contact-form.md)) |
| 6. QA | Pending |
| 7. Final report | Pending |

## Getting started

Requirements: Node.js 20.9 or later (developed on Node 26) and npm.

```sh
npm install
cp .env.example .env.local   # then fill in; see docs/contact-form.md
npm run dev                  # http://localhost:3000
```

The site runs without any environment variables. In that state, contact-form submissions are validated but fail with the failure message, because no email provider is configured. In production `CONTACT_FORM_SECRET` is required.

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Vitest: content fidelity, image integrity, redirects, search, contact form |
| `npm run typecheck` | Generates route types (`next typegen`), then runs `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run images` | Rebuilds `public/images/` from the originals using `lib/image-manifest.json`, then regenerates `docs/asset-inventory.md` |

## Content management system (in progress)

A database-driven CMS is being added in nine stages (status: [docs/cms-architecture.md](docs/cms-architecture.md)).
It runs locally only; nothing is deployed. Local setup (needs Docker):

```sh
npm run db:up            # PostgreSQL 17 in Docker (port 5434)
npm run db:migrate       # create the tables
npm run cms:import       # import the existing content (idempotent; report: docs/cms-content-migration.md)
npm run cms:create-admin # create the first Super Administrator (interactive; no default account exists)
npm run dev              # then sign in at http://localhost:3000/admin/login
```

`.env.local` needs `DATABASE_URL`, `DATABASE_URL_TEST` and `CMS_SECRET` (see `.env.example`).
`npm run test:db` runs the database integration tests against a separate test database.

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
- **Secrets** are read only on the server (`lib/contact/mailer.ts` is `server-only`). No variable is `NEXT_PUBLIC_`.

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
- CMS: [architecture](docs/cms-architecture.md), [database schema](docs/cms-database-schema.md), [authentication](docs/cms-authentication.md), [content management](docs/cms-content-management.md), [content migration](docs/cms-content-migration.md), [deployment](docs/cms-deployment.md), [testing report](docs/cms-testing-report.md)
