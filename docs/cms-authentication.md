# CMS authentication and roles

The CMS has its own sign-in at **`/admin/login`** and dashboard at **`/admin/dashboard`**. There is no registration
page and no default account.

## Creating the first administrator (bootstrap)

```bash
npm run db:up && npm run db:migrate        # once
npm run cms:create-admin                    # in an interactive terminal
```

The command asks for a name, email address and password (typed, not echoed, never passed as an argument or logged).

- It creates the first **Administrator**, and works only while no active administrator exists.
- After that, administrators are created in the CMS (**Administrators** page) by an administrator.
- It refuses a remote (production) database unless run with `--production` and
  `CMS_CONFIRM_PRODUCTION_ADMIN=<database name>`. Creating the production administrator is a separate, approved step
  ([cms-deployment.md](cms-deployment.md)).

## Access: one role

Owner decision (11 December 2026): there is **one role, Administrator**, with full access to the CMS. The Content
Administrator and Editor roles of the original brief were removed, and with them the approval step for editors.

The permission names in [`lib/auth/permissions.ts`](../lib/auth/permissions.ts) are kept, so every admin page and
Server Action still states what it needs and checks it on the server (`requireSession` and `can` in [`lib/auth/dal.ts`](../lib/auth/dal.ts) and
[`lib/auth/permissions.ts`](../lib/auth/permissions.ts), and `authorise` in
[`lib/auth/authorise.ts`](../lib/auth/authorise.ts), which every Server Action calls first). An administrator is refused when:

- there is no valid session (signed out, expired, revoked);
- the account is deactivated (its sessions end immediately);
- the account still has a temporary password (only the My account page works until it is changed).

Refused attempts are logged (`access.denied`).

Safeguards: an administrator cannot deactivate themselves; the last active administrator cannot be deactivated.
Accounts are deactivated, not deleted, so the activity log keeps its history.

## Passwords

- **Hashing:** scrypt (Node's built-in, memory-hard), N = 2¹⁷, r = 8, p = 1, 16-byte random salt, 64-byte key
  (OWASP parameters). Parameters are stored with each hash so they can be raised later.
- **Rules:** 12–128 characters; not a single repeated character; not containing the email name; common words only
  in long passphrases.
- **Temporary passwords:** an administrator can create an account or reset a password with a temporary password.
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
| Ends when | signing out, the password changes, or the account is deactivated |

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
administrator creation and changes, temporary passwords and password changes; also content (drafts, publishing,
versions, deletions), SEO, media and inbox events. Inbox entries name the action and the record, not the sender's
personal details. Summaries never contain passwords, tokens or keys (enforced by `assertNoSecrets`).

## Configuration

| Variable | Purpose |
|---|---|
| `CMS_SECRET` | 32+ random characters; keys the IP-address hashes. Required in production (sign-in refuses to work without it) |
| `CMS_CONFIRM_PRODUCTION_ADMIN` | Only for creating the first administrator in a remote database (with `--production`) |
