# CMS media library

Every image of the website, managed at **`/admin/media`**: the 29 original images imported from the site, and
images uploaded in the CMS. Code: [`lib/media/`](../lib/media/), screens in
[`app/admin/(panel)/media/`](../app/admin/(panel)/media/).

## Using it

- **Find:** search by file name or description; filter by folder.
- **Open an image** for its size, address, storage, uploader and date, **where it is used** (with links), its
  description and folder, **Replace** and **Delete**.
- **Upload** on the library page, or straight from any image picker in the editors ("Upload a new image"): the new
  image is selected at once, then saved with the draft as usual.
- **Description (alternative text)** is required. It is what screen readers announce wherever the image appears;
  changing it applies to the website at once.

## What is accepted

| | |
|---|---|
| Formats | JPEG, PNG, WebP, AVIF. The format is read from the file's content (Sharp), never from its name or the browser's claim |
| Refused | SVG (it can contain scripts), GIF, HEIC, TIFF, PDF and anything that is not a readable image; exact duplicates of an image already in the library |
| Size | Up to 4 MB per file (Vercel limits a request to 4.5 MB), at most 10,000 pixels a side and 50 megapixels (decompression-bomb guard) |
| Cleaning | Every image is decoded and re-encoded: the camera rotation is applied; all metadata is removed (EXIF including **GPS location**, XMP, comments) and anything hidden after the image data |
| Name | `uploads/<year>/<month>/<name>-<random>.<ext>`: lower-case, unguessable, never reused (files at an address never change, so they can be cached for a year) |

The browser warns about a wrong type or an oversized file before uploading; the server checks everything again.

## Storage

| `MEDIA_STORAGE` | Where uploads go | Served by |
|---|---|---|
| `local` (development; also when unset) | the project's `.media/` folder (gitignored; `MEDIA_LOCAL_DIR` can point elsewhere, e.g. in tests) | [`app/media/[...path]/route.ts`](../app/media/[...path]/route.ts): only keys of the form above, image types only, `nosniff`, a sandboxing Content-Security-Policy; 404 for anything else, including `..` |
| `supabase` (production) | a **public Supabase Storage bucket** (`SUPABASE_STORAGE_BUCKET`), written by this server only ([`lib/media/supabase.ts`](../lib/media/supabase.ts)) | Supabase's public URLs (`<SUPABASE_URL>/storage/v1/object/public/<bucket>/uploads/…`); `next.config.ts` allows exactly that host and path for optimised images and in the Content-Security-Policy |
| anything else (including the retired `blob`) | nowhere: uploads are refused with "Uploads are not configured on this server" | — |

Supabase provides **object storage only**; the database stays Neon PostgreSQL (Drizzle).

### Supabase Storage in detail

- **Settings** (production environment): `SUPABASE_URL` (the project URL, `https://<project-ref>.supabase.co`, no
  path), `SUPABASE_STORAGE_BUCKET` (the bucket name) and `SUPABASE_SERVICE_ROLE_KEY` (secret: a new `sb_secret_…` key,
  sent on the `apikey` header only, or a legacy `service_role` JWT `eyJ…`, sent on `apikey` and
  `Authorization: Bearer`; any other format, including a publishable key, is refused). If any is missing or
  invalid, uploads are refused with a plain message, and the server log names the missing setting (never a value).
- **The bucket's allowed MIME types**, if restricted, must include all four formats the CMS accepts (`image/jpeg`,
  `image/png`, `image/webp`, `image/avif`); otherwise Supabase refuses those uploads.
- **The bucket is created by hand** in the Supabase dashboard and must be **public** (images are shown to every
  visitor). Public means *readable* by anyone; nobody can write to it except with the service-role key, which only
  this server holds. No write policies for the `anon` or `authenticated` roles are needed or wanted. Setup steps:
  [cms-deployment.md](cms-deployment.md), step 3.
- **The service-role key is used only on the server**, in one server-only file
  ([`lib/media/supabase.ts`](../lib/media/supabase.ts)): never in a `NEXT_PUBLIC_` variable, never sent to the
  browser, never stored in the database, never in an error message, log or response (provider errors are logged
  with the key redacted). A test checks that no other source file reads it and that no client component imports the
  adapter, and the build is checked for the key's name in browser bundles.
- **Uploads** go only through the CMS: the upload, replace and delete actions check the administrator's session on
  the server (as for every action), then Sharp validates and re-encodes the image as before, and the adapter stores
  it at its generated key with its content type, a one-year cache (`cacheControl: 31536000`) and **no overwriting**
  (`upsert: false`). The record stores `storage = supabase`, the object path and the public URL. The public URL must
  start with the configured project and bucket path, or the upload is removed and refused.
- **Keys** are only the ones the CMS generates (`uploads/yyyy/mm/name-random.ext`); any other path (for example with
  `..`) is refused before Supabase is contacted.
- **Deleting** an image removes the object from the bucket after its record. **Replacing** stores the new object,
  updates the record, then removes the old object (unless an earlier version still refers to its address). If
  Supabase refuses a removal, the change in the CMS still completes and the failure is logged
  (`[media] file not removed: Supabase delete failed: …`); the leftover object can be deleted in the Supabase
  dashboard.
- **Failures** never leave a half-made record: if Supabase refuses an upload, nothing is saved; if saving the record
  fails after an upload, the object is removed again.

### General

- With `local` storage on Vercel, uploads are refused (the server's disk is read-only).
- **The 29 original images stay in `public/`** at their original paths (`storage = static`). They are never copied
  or uploaded anywhere (not to Supabase either), and never deleted from disk.
- Vercel Blob, used during development before any production use, is retired: no record uses it, and
  `media_storage` keeps its `blob` value only so that the migration adding `supabase` is purely additive.

## Where used, delete and replace

- **Where used** ([`references.ts`](../lib/media/references.ts)) covers every image column (slides, counters,
  services, team, articles, books, SEO sharing images), section and setting data, the site logo, saved **drafts**,
  images inside **article texts** (by address), and the published usage records kept by publishing.
- **Delete** is offered only when nothing uses the image, and never for original images (they can be replaced).
  The stored file is removed with its record.
- **Replace** swaps the file everywhere at once. The record keeps its id, so pages, drafts and versions follow.
  Article texts and drafts containing the old address are updated. The old file is removed unless an earlier
  version of some content refers to its address, so restoring an old version never shows a broken image. Replacing
  an original image leaves its file in `public/` untouched.
- Every upload, change, replacement and deletion is in the activity log; caches are refreshed so the site shows
  the change at once.

## Limitations

- Restoring an old version that used an image deleted since cannot be published until another image is chosen.
- No cropping or editing in the CMS; Next.js serves suitably sized versions automatically.
- 4 MB per upload.

## Tests

`tests-db/media.test.ts` (13), `tests/media-route.test.ts` (2) and `tests/supabase-storage.test.ts` (18; Supabase
is always mocked); details in [cms-testing-report.md](cms-testing-report.md#stage-7--media-library) and
[the storage change](cms-testing-report.md#storage-change-vercel-blob--supabase-storage).
