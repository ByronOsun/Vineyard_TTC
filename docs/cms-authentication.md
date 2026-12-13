# CMS authentication and roles

The CMS has its own sign-in at **`/admin/login`** and dashboard at **`/admin/dashboard`**. There is no registration
page and no default account.

## Creating the first administrator (bootstrap)

```bash
npm run db:up && npm run db:migrate        # once
npm run cms:create-admin                    # in an interactive terminal
```

The command asks for a name, email address and sign-in PIN (typed, not echoed, never passed as an argument or logged).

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
- the account still has a temporary PIN (only the My account page works until it is changed).

Refused attempts are logged (`access.denied`).

Safeguards: an administrator cannot deactivate themselves; the last active administrator cannot be deactivated.
Accounts are deactivated, not deleted, so the activity log keeps its history.

## Sign-in with a PIN

Administrators sign in with a **PIN only** (owner decision, 13 December 2026; before that, email and password). The
PIN alone identifies the account; the email address is a contact label.

- **Rules:** 8–12 digits; no dates, sequences or repeated patterns; no two administrators may have the same PIN (the
  refusal reads like any other unsuitable PIN, so it does not reveal a colleague's).
- **Hashing:** scrypt (Node's built-in, memory-hard), N = 2¹⁷, r = 8, p = 1, 16-byte random salt, 64-byte key
  (OWASP parameters), in `admin_users.pin_hash`. Parameters are stored with each hash so they can be raised later.
- **Changing a PIN** (My account) requires the current PIN and ends every session of the account; the browser that
  made the change is signed in again with a fresh session.
- **Temporary PINs:** an administrator can create an account, or reset someone else's PIN, with a temporary PIN. The
  account is signed out everywhere and must choose its own PIN before using the CMS.
- **Forgotten PIN:** another administrator issues a temporary one, or run `npm run cms:set-pin` (below).

A PIN is easier to guess than a good password: 8 random digits have 100 million combinations. The limits below are what
make it safe enough, so do not loosen them. A random PIN of 10–12 digits is better still.

### Accounts from before PIN sign-in

Migration `0006` adds the empty `pin_hash` and changes nothing else. Such an account keeps its email address, name, role
and password hash, but **cannot sign in until it has a PIN**. Its owner sets it in a terminal:

```bash
npm run cms:set-pin         # asks for the email address and the PIN (typed, not echoed, never logged)
```

Remote databases need `--production` and `CMS_CONFIRM_PRODUCTION_ADMIN=<database name>`, as for the first administrator.
Someone still signed in when the new version goes live can instead set it under My account, confirming with their
password. The old password is never accepted at sign-in again; its hash stays so that going back to the previous version
still works.

## Sessions

| Property | Value |
|---|---|
| Token | 32 random bytes (base64url) in a cookie; the database stores only its SHA-256 |
| Cookie | `__Host-vtc_admin` in production (`vtc_admin` in development): `HttpOnly`, `Secure` (production), `SameSite=Strict`, `Path=/` |
| Idle timeout | 30 minutes without activity |
| Absolute lifetime | 8 hours after sign-in |
| Ends when | signing out, the PIN changes, or the account is deactivated |

Sessions are checked on the server on every admin request (`lib/auth/dal.ts`). The proxy only redirects visitors
without any session cookie to the login page early; it is never the protection.

## Sign-in protection

- **Same answer for every failure:** a wrong PIN, a deactivated account and an account without a PIN all show "That PIN
  is not correct." The PIN is always checked against every active account, so the time taken gives nothing away.
- **Limits on wrong PINs** (stored in `login_attempts`, so they hold across server instances). An attempt names no
  account, so they count per network (IP address) and for the whole site:
  - 5 in 15 minutes, and 20 in 24 hours, per network; then even the right PIN is refused from there until they expire;
  - 50 in an hour from all networks together. Networks that signed in successfully in the last 30 days are exempt from
    this one, so an attack from many addresses does not lock the administrators out of their usual places.
- **Simultaneous guesses** count against each other: an attempt is recorded before the PIN is checked.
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

Records sign-in, sign-out, failed and blocked sign-ins (without an actor), denied actions,
administrator creation and changes, temporary PINs and PIN changes; also content (drafts, publishing,
versions, deletions), SEO, media and inbox events. Inbox entries name the action and the record, not the sender's
personal details. Summaries never contain PINs, passwords, tokens or keys (enforced by `assertNoSecrets`).

## Configuration

| Variable | Purpose |
|---|---|
| `CMS_SECRET` | 32+ random characters; keys the IP-address hashes. Required in production (sign-in refuses to work without it) |
| `CMS_CONFIRM_PRODUCTION_ADMIN` | Only for creating the first administrator, or setting a PIN, in a remote database (with `--production`) |
