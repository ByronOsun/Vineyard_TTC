# CMS authentication and roles

The CMS has its own sign-in at **`/admin/login`** and dashboard at **`/admin/dashboard`**. There is no registration
page and no default account.

## Creating the first administrator (bootstrap)

```bash
npm run db:up && npm run db:migrate        # once
npm run cms:create-admin                    # in an interactive terminal
```

The command asks for a name, email address and password (typed, not echoed, never passed as an argument or logged).

- It creates a **Super Administrator**, and works only while no active Super Administrator exists.
- After that, administrators are created in the CMS (**Administrators** page) by a Super Administrator.
- It refuses a remote (production) database unless run with `--production` and
  `CMS_CONFIRM_PRODUCTION_ADMIN=<database name>`. Creating the production administrator is a separate, approved step
  ([cms-deployment.md](cms-deployment.md)).

## Roles

Defined in [`lib/auth/permissions.ts`](../lib/auth/permissions.ts) (fixed in code, reviewed like any other code).

| Permission | Super Administrator | Content Administrator | Editor |
|---|:---:|:---:|:---:|
| View the dashboard | ✓ | ✓ | ✓ |
| Create and edit drafts (`content.edit`) | ✓ | ✓ | ✓ |
| Submit drafts for approval (`content.submit`) | ✓ | ✓ | ✓ |
| Publish, unpublish, approve (`content.publish`) | ✓ | ✓ | |
| Restore earlier versions (`content.restore`) | ✓ | ✓ | |
| Permanently delete content (`content.delete`) | ✓ | | |
| SEO (`seo.edit`) and navigation (`navigation.edit`) | ✓ | ✓ | |
| Upload images (`media.upload`) | ✓ | ✓ | ✓ |
| Delete unused images (`media.delete`) | ✓ | | |
| Website settings: organisation, contact, social, footer (`settings.edit`) | ✓ | | |
| Contact enquiries and book orders (`enquiries.view`, `enquiries.manage`) | ✓ | ✓ | |
| Administrators (`admins.manage`) | ✓ | | |
| Activity logs (`activity.view`) | ✓ | | |

The sidebar shows only the sections a role may use. That is a convenience; the protection is on the server:
every admin page checks the session and permission (`requireSession`, `can`), and every Server Action checks them
again itself (`authorise` in [`lib/auth/actions.ts`](../lib/auth/actions.ts)). Denied attempts are logged
(`access.denied`).

Safeguards: an administrator cannot change their own role or deactivate themselves; the last active Super
Administrator cannot be demoted or deactivated. Accounts are deactivated, not deleted, so the activity log keeps its
history.

## Passwords

- **Hashing:** scrypt (Node's built-in, memory-hard), N = 2¹⁷, r = 8, p = 1, 16-byte random salt, 64-byte key
  (OWASP parameters). Parameters are stored with each hash so they can be raised later.
- **Rules:** 12–128 characters; not a single repeated character; not containing the email name; common words only
  in long passphrases.
- **Temporary passwords:** a Super Administrator can create an account or reset a password with a temporary password.
  The account is signed out everywhere and must choose its own password before using the CMS.
- **Changing a password** (My account) requires the current password and ends every session of the account; the
  browser that made the change is signed in again with a fresh session.

## Sessions

| Property | Value |
|---|---|
| Token | 32 random bytes (base64url) in a cookie; the database stores only its SHA-256 |
| Cookie | `__Host-vtc_admin` in production (`vtc_admin` in development): `HttpOnly`, `Secure` (production), `SameSite=Strict`, `Path=/` |
| Idle timeout | 30 minutes without activity |
| Absolute lifetime | 8 hours after sign-in |
| Ends when | signing out, the password changes, the account is deactivated or its role changes |

Sessions are checked on the server on every admin request (`lib/auth/dal.ts`). The proxy only redirects visitors
without any session cookie to the login page early; it is never the protection.

## Sign-in protection

- **Same answer for every failure:** unknown email, wrong password and deactivated account all show "The email
  address or password is not correct." An unknown email is checked against a dummy hash so the timing is similar.
- **Rate limits** (stored in `login_attempts`, so they hold across server instances):
  5 failed attempts per email address in 15 minutes (applies to unknown addresses too, so it does not reveal which
  accounts exist; the account is also locked for 15 minutes), and 20 failed attempts per IP address in 15 minutes.
- **No raw IP addresses** are stored: they are HMAC-SHA256 hashed with `CMS_SECRET`.
- **Open redirects** are prevented: after sign-in the visitor returns only to an `/admin/…` path.
- **CSRF:** all changes go through Server Actions (POST, with Next.js's same-origin check) and the session cookie is
  `SameSite=Strict`.
- **Fail closed:** if the database or `CMS_SECRET` is unavailable, sign-in shows "temporarily unavailable" and logs
  the reason; nothing is revealed to the visitor.

## Privacy and search engines

`/admin` sends `X-Robots-Tag: noindex, nofollow, noarchive` and `Cache-Control: private, no-store`, has
`robots: noindex` metadata, and is disallowed in `robots.txt`.

## Activity log

Records sign-in, sign-out, failed and blocked sign-ins (without an actor; the email is named), denied actions,
administrator creation and changes, temporary passwords and password changes. Later stages add content, publishing
and media events. Summaries never contain passwords, tokens or keys (enforced by `assertNoSecrets`).

## Configuration

| Variable | Purpose |
|---|---|
| `CMS_SECRET` | 32+ random characters; keys the IP-address hashes. Required in production (sign-in refuses to work without it) |
| `CMS_CONFIRM_PRODUCTION_ADMIN` | Only for creating the first administrator in a remote database (with `--production`) |
