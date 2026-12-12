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
| `local` (development) | the project's `.media/` folder (gitignored; `MEDIA_LOCAL_DIR` can point elsewhere, e.g. in tests) | [`app/media/[...path]/route.ts`](../app/media/[...path]/route.ts): only keys of the form above, image types only, `nosniff`, a sandboxing Content-Security-Policy; 404 for anything else, including `..` |
| `blob` (production) | Vercel Blob, public read, no overwriting, using `BLOB_READ_WRITE_TOKEN` | Vercel Blob (`https://*.public.blob.vercel-storage.com/uploads/…`), allowed in `next.config.ts` for optimised images and in the CSP |

- The token is read on the server only. It is never shown in the CMS, sent to the browser or stored in the database.
  Without it, uploads are refused with a clear message.
- With `local` storage on Vercel, uploads are refused (the server's disk is read-only).
- **The 29 original images stay in `public/`** at their original paths (`storage = static`). They are never copied
  or uploaded anywhere, and never deleted from disk.
- If storing the file succeeds but saving its record fails, the stored file is removed again (no orphans).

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

`tests-db/media.test.ts` (9) and `tests/media-route.test.ts` (2); details in
[cms-testing-report.md](cms-testing-report.md#stage-7--media-library).
