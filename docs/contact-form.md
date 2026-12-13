# Contact form: Resend integration

**Status: built and tested locally with a fake mailer. End-to-end delivery has NOT been tested** because no Resend account, API key or verified sending domain is available yet. Until the test in [Go-live checklist](#go-live-checklist) passes, do not assume emails reach info@vineyardttc.co.ke. Messages are not lost in the meantime: since CMS Stage 8, every valid submission is first **saved in the CMS database** (Contact Enquiries in `/admin`), and its email delivery is tracked separately on the saved message (sent / failed / not configured), with "Send the email again" in the inbox.

**Stage 6 audit (4 December 2026):** the implementation was reviewed and retested (see [Stage 6 audit results](#stage-6-audit-results)). Email delivery is **still untested**: Resend configuration is pending, and no credentials were created or invented.

## How it works

The contact page at `/contact` reproduces the original Joomla form: Name, Email, Subject, Message, the Privacy Note checkbox and "Send Email". The form posts to a React Server Action, so it works with JavaScript turned off too.

| Step | Where | What happens |
| --- | --- | --- |
| 1 | `components/forms/ContactForm.tsx` | In the browser, the form checks for empty fields and a malformed email address and shows the original Joomla messages. This is a convenience only. |
| 2 | `lib/contact/actions.ts` | The Server Action takes the client IP from `x-forwarded-for` or `x-real-ip` and calls `submitContact`. |
| 3 | `lib/contact/submit.ts` | Runs the checks in order: honeypot, field validation, form token, idempotency key, rate limit, then saves the message to the CMS inbox and sends the email (CMS Stage 8). |
| 4 | `lib/contact/mailer.ts`, `lib/email/resend.ts` | Builds the notification (subject “New Website Enquiry — Vineyard TTC”; branded HTML and plain text with the name, address, subject, message and time received; everything the visitor typed is escaped) and sends it through Resend from the one shared email service, which the book orders also use. `replyTo` is set to the visitor's address, so the office can answer with "Reply". |

**Success is reported only when the message is safely kept** (changed in CMS Stage 8, see
[cms-content-management.md](cms-content-management.md#inbox-and-dashboard-stage-8)): either it was saved in the CMS inbox
(`contact_enquiries`), or, if the database is unavailable, Resend accepted the email. The email's delivery is recorded
on the saved message separately (sent / failed / not configured), and an administrator can send it again from the
inbox. When neither works (no database and the email fails), the failure message is shown: "Your message could not be
sent. Please try again later, or email us directly at info@vineyardttc.co.ke." The visitor's text is kept in the form
so they can retry.

### Validation (server-side, always)

These checks are in `lib/contact/schema.ts`, using Zod.

| Field | Rule | Message (original Joomla wording) |
| --- | --- | --- |
| Name | Required; at most 100 characters; control characters and line breaks removed | "Please fill in this field" |
| Email | Required; valid address; at most 254 characters | "This value is not valid" |
| Subject | Required; at most 200 characters; line breaks removed (no header injection) | "Please fill in this field" |
| Message | Required; at most 5000 characters; line breaks kept | "Please fill in this field" |
| Privacy Note | Must be ticked | "One of the options must be selected" |

When any field fails, the site shows the original alert: "The form cannot be submitted as it's missing required data. Please correct the marked fields and try again."

### Spam protection (no third-party service, no cookies)

1. **Honeypot.** A hidden `website` field. People never fill it in, bots often do. When it is filled, the visitor sees the normal success message but nothing is sent.
2. **Signed form token.** It is issued when the page is rendered and signed with HMAC-SHA256 using `CONTACT_FORM_SECRET`. The token is rejected when:
   - the form was submitted within 3 seconds, which shows the message "Please wait a moment before submitting the form.";
   - the token is older than 24 hours;
   - the signature has been forged.
3. **Rate limit.** At most 5 submissions per IP address per hour (`lib/contact/rate-limit.ts`).

### Duplicate prevention

Each rendering of the form carries a random UUID, the idempotency key. Duplicates are caught in two places:

- **In the app.** A key that has already been sent successfully is acknowledged again and not resent. This covers double clicks and resubmitting the page.
- **At Resend.** The key is passed as Resend's `idempotencyKey` (`contact-form/<uuid>`), and Resend itself refuses to send the same key twice within 24 hours.

After a successful send the form gets a new key, so a genuine second message is still possible.

### Known limitation

The rate limit and the in-app "already delivered" list live in server memory.

- **On a single Node.js server** (`next start`) they are exact.
- **On serverless or multi-instance hosting** they apply per instance only. They are then a first line of defence; the form token, the honeypot and Resend's idempotency still apply.

If abuse becomes a problem there, move both to a shared store such as Redis or Upstash.

## Configuration

All variables are server-only (none starts with `NEXT_PUBLIC_`). Template: [`.env.example`](../.env.example). Put real values in `.env.local` for local use, or in the hosting provider's environment settings. Never commit them.

| Variable | Required | Purpose |
| --- | --- | --- |
| `RESEND_API_KEY` | Yes | Resend API key. Use a *Sending access* key, restricted to the sending domain. |
| `RESEND_FROM_EMAIL` | Yes | The sender, on a domain verified in Resend, e.g. `Website <website@your-verified-domain>`. |
| `CONTACT_TO_EMAIL` | Yes | The one address that receives every notification (enquiries and book orders). There is no default: without it, or with a malformed value, nothing is emailed and messages stay in the inbox marked “Email not configured”. |
| `CONTACT_FORM_SECRET` | Yes in production | 32 or more random characters, used to sign form tokens. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. |

**Missing variables have the following effects:**

- **No `CONTACT_FORM_SECRET` in production:** the server logs `CONTACT_FORM_SECRET must be set` and the form renders without a token, so every submission fails safely with the failure message. Implemented and tested in Stage 4: token verification returns `unconfigured` instead of throwing, and the page no longer crashes during render (it previously raised React error #441 in a production build).
- **No (or malformed) `RESEND_API_KEY`, `RESEND_FROM_EMAIL` or `CONTACT_TO_EMAIL`:** the message is still saved in the CMS inbox, the visitor sees "Thank you for your email.", the inbox marks it "Email not configured", and the server logs `[contact] email not sent (message <id> is in the inbox): Email is not configured…`. The email can be sent from the inbox once Resend is configured. Only if the database is also unavailable does the visitor see the failure message (`[contact] send failed: …`), because the message could then not be kept anywhere.

## Remaining production requirements

Everything below is outstanding. None of it can be done or verified from this repository, and none of it was done during the migration.

| # | Requirement | Who | How to verify |
| --- | --- | --- | --- |
| 1 | A Resend account, and the sending domain (a subdomain of `vineyardttc.co.ke` is recommended) added and **verified** (DKIM and SPF records published in DNS; existing MX records untouched) | Domain owner / DNS manager | The Resend dashboard shows the domain as *Verified* |
| 2 | A **sending-only** Resend API key, restricted to that domain, set as `RESEND_API_KEY` in the host's environment settings | Owner / deployer | Never in the repository or `.env.example` |
| 3 | `RESEND_FROM_EMAIL` set to an address on the verified domain, e.g. `Website <website@…>` | Owner / deployer | Resend rejects any other domain |
| 4 | `CONTACT_FORM_SECRET` set to 32 or more random characters (command in [Configuration](#configuration)) | Deployer | Without it every submission fails safely, and the server log says so |
| 5 | `CONTACT_TO_EMAIL` set to the address chosen by the owner | Deployer | A test enquiry arrives there |
| 6 | The site served behind a proxy or platform that sets `X-Forwarded-For` itself (Vercel and most managed hosts do). `next start` is not exposed directly; otherwise the per-IP rate limit can be bypassed with a forged header ([security-audit.md](security-audit.md), S-4) | Deployer | — |
| 7 | If the public host name differs from the `Host` / `X-Forwarded-Host` the app sees, that origin added to `experimental.serverActions.allowedOrigins`; otherwise Next.js's CSRF check refuses submissions | Deployer | A test submission is accepted rather than refused |
| 8 | On multi-instance or serverless hosting, the owner accepts that the rate limit is per instance ([Known limitation](#known-limitation)), or moves it to a shared store | Owner | — |
| 9 | The [Go-live checklist](#go-live-checklist) end-to-end test passes on the deployed site | Owner + deployer | The email arrives at info@vineyardttc.co.ke |

Until requirement 9 passes, the form must be described as "built, not yet delivering".

## Sender domain: what the domain owner must do

No sender identity has been chosen and none is invented here. Resend only sends from domains that have been verified. The domain owner (or whoever manages the `vineyardttc.co.ke` DNS zone) must do the following.

1. **Add the domain in Resend.** Create a Resend account and go to Domains → Add domain. Using a subdomain is recommended, so it cannot affect the existing mailboxes; the subdomain name is the owner's choice.
2. **Publish the DNS records that Resend displays.** Their exact names and values are generated per account, so copy them from the Resend dashboard. They are typically:

   | Record | Purpose |
   | --- | --- |
   | `TXT resend._domainkey.<domain>` | DKIM public key, which signs the messages |
   | `MX send.<domain>` and `TXT send.<domain>` (`v=spf1 include:amazonses.com ~all`) | Return path and SPF for bounces |
   | `TXT _dmarc.<domain>` (optional but recommended) | DMARC policy, e.g. `v=DMARC1; p=none; rua=mailto:…`, tightened once mail is verified |

   These records are added alongside the existing ones. **Do not change or remove the domain's existing MX records**, because they deliver mail to info@vineyardttc.co.ke today.
3. **Wait until Resend shows the domain as *Verified*.** Then set `RESEND_FROM_EMAIL` to an address on that domain.
4. **Create a sending-only API key** and set it as `RESEND_API_KEY`.

These steps are DNS and production configuration changes. They were deliberately **not** made as part of this migration (owner instruction: do not change DNS or production configuration).

## Go-live checklist

- [ ] The domain shows as verified in Resend (DKIM and SPF passing).
- [ ] `RESEND_API_KEY`, `RESEND_FROM_EMAIL` and `CONTACT_FORM_SECRET` are set on the server, and `CONTACT_TO_EMAIL` is the intended recipient.
- [ ] **End-to-end test:** submit the live form once and confirm all of the following.
  - [ ] The message arrives at info@vineyardttc.co.ke, and not in spam.
  - [ ] "Reply" goes to the visitor's address.
  - [ ] The Resend dashboard shows the message as delivered.
- [ ] Resubmit the same page; no second email arrives.
- [ ] Only after these pass, record the result in `docs/testing-report.md` and report the form as working.

## Tests

`tests/contact.test.ts` uses a fake mailer and covers:

- schema rules and the original messages;
- header-injection stripping;
- the token (valid, too fast, expired, forged, missing);
- the rate limiter;
- honeypot, invalid input, a valid message sent once, a duplicate key not resent, rate limiting, provider failure (never success when there is no inbox to keep the message), and retry after failure.

`tests-db/inbox.test.ts` (CMS Stage 8) covers the saving path against a real database: the message is saved and its email status recorded (sent, failed with the reason, not configured); the visitor sees success when the message is saved even if the email fails; a repeated submission is stored and emailed once; with the database unavailable the form falls back to email alone; spam and invalid input are not stored.

A browser run against `next start` was also done locally:

- **Validation:** an empty submit and an invalid email each showed the original Joomla messages.
- **Valid submit without Resend configured:** at the time (before the CMS inbox existed) showed the failure message and kept the visitor's text. Since CMS Stage 8 the message is saved and the visitor sees "Thank you for your email." (browser run recorded in [cms-testing-report.md](cms-testing-report.md#stage-8--inbox-and-dashboard)).

No email was sent.

## Stage 6 audit results

Reviewed in code and retested in Chrome, Edge and Firefox against the production build (`next start`, no Resend credentials, temporary `CONTACT_FORM_SECRET` not set).

| Check | How verified | Result |
| --- | --- | --- |
| Empty submission | Browser (3 browsers) and unit tests | All five fields marked (`aria-invalid`), the original Joomla alert shown through `role="alert"`, focus on Name. Nothing sent |
| Invalid email | Browser and unit tests | "This value is not valid"; nothing sent |
| Required fields and lengths, server-side | Unit tests (`contactSchema`) | Enforced on the server even when the browser check is skipped |
| Honeypot | Unit test | Filled honeypot shows the normal success message and sends nothing |
| Minimum completion time (3 s) | Unit tests | A token younger than 3 s is rejected with "Please wait a moment…"; an expired or forged token is rejected |
| Rate limiting | Unit test | The third submission past a limit of 2 is refused; other clients are unaffected. Per-instance only (documented) |
| Duplicate submission | Unit tests | The same idempotency key is not sent twice; after a failure the same key can be retried. The button is disabled while sending |
| Missing environment variables | Browser (production build) and unit test | No `CONTACT_FORM_SECRET`: the page renders, the server logs the problem, and the submission shows the failure message (nothing is saved or sent). No Resend keys (updated for CMS Stage 8): the message is saved in the CMS inbox, marked "Email not configured", and the visitor sees "Thank you for your email."; without a database as well, the failure message is shown |
| Provider failure | Unit test (mock provider returns an error); `tests-db/inbox.test.ts` | Updated for CMS Stage 8: the saved message records the failure and its reason, and the visitor sees success because the message is kept. Without the inbox (database unavailable): failure message, never success, and the key is not remembered as delivered |
| Success handling | Unit tests; `tests-db/inbox.test.ts` | Updated for CMS Stage 8: "Thank you for your email." is shown only once the message is safely kept: saved in the inbox, or (database unavailable) accepted by the provider with a message id (`submit.ts`, steps 6–7) |
| Header injection | Unit test | CR/LF removed from name, email and subject |
| Client bundle | Build inspection and unit test | The browser receives only the field names and validation rules. Spam-check, token and mailer code are `server-only` (before Stage 6 a crypto polyfill was shipped by mistake; fixed) |
| CSP compatibility | DevTools issues on `/contact` | Zod's `new Function` probe violated the new CSP; it now runs with `jitless: true` (fixed in Stage 6) |

**Success is only possible once the message is safely kept** (since CMS Stage 8). `submitContact` returns `success` when:
1. the message was saved in the CMS inbox (whatever happened to the email; its delivery is recorded on the message);
2. the inbox was unavailable and the mailer returned `{ ok: true, id }`;
3. the idempotency key belongs to a message already saved or delivered (it is stored once and emailed once, also
   across server instances: the key is unique in the database).

The honeypot also answers with the success text, but only to bots, and stores and sends nothing.
