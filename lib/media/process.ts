import { createHash, randomBytes } from "node:crypto";
import sharp, { type Metadata, type OutputInfo } from "sharp";

/**
 * Upload checks and preparation (Sharp). The file's real format is read from its content, never from its name or
 * the browser's claimed type. Accepted: JPEG, PNG, WebP and AVIF photos/graphics. SVG is refused (it can carry
 * scripts); GIF, HEIC, TIFF, PDF and everything else are refused too.
 *
 * Every accepted image is decoded and re-encoded: this applies the camera's rotation, removes all metadata (EXIF,
 * including GPS location; XMP; comments) and anything hidden after the image data, so the stored file is a clean
 * image of a known type.
 */

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // Vercel limits a request body to 4.5 MB.
const MAX_PIXELS = 50_000_000; // decompression-bomb guard (e.g. 8000 × 6250)
const MAX_SIDE = 10_000;

const formats = {
  jpeg: { mime: "image/jpeg", ext: "jpg" },
  png: { mime: "image/png", ext: "png" },
  webp: { mime: "image/webp", ext: "webp" },
  avif: { mime: "image/avif", ext: "avif" },
} as const;
type Format = keyof typeof formats;

export class MediaError extends Error {}

export type PreparedImage = { bytes: Buffer; mime: string; ext: string; width: number; height: number; sha256: string; byteSize: number };

/** A safe file name stem: lower-case letters, digits and hyphens. */
export function safeStem(name: string) {
  const stem = name
    .replace(/\.[^.]*$/, "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return stem || "image";
}

/** Validates an uploaded file and returns the cleaned image to store. Throws MediaError with a message for people. */
export async function prepareImage(input: Buffer): Promise<PreparedImage> {
  if (!input.length) throw new MediaError("The file is empty.");
  if (input.length > MAX_UPLOAD_BYTES) throw new MediaError(`The file is too large (${(input.length / 1048576).toFixed(1)} MB). The limit is 4 MB; save it smaller or as a JPEG.`);
  if (/^\s*(<\?xml|<svg|<!DOCTYPE svg)/i.test(input.subarray(0, 512).toString("utf8")))
    throw new MediaError("SVG files are not accepted (they can contain scripts). Save the graphic as PNG instead.");

  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" }).metadata();
  } catch {
    throw new MediaError("This file is not an image that can be read (or it is damaged). Use a JPEG, PNG, WebP or AVIF file.");
  }
  const format = meta.format === ("heif" as string) && meta.compression === "av1" ? "avif" : meta.format;
  if (!format || !(format in formats)) throw new MediaError(`${String(meta.format ?? "This").toUpperCase()} files are not accepted. Use a JPEG, PNG, WebP or AVIF file.`);
  if (!meta.width || !meta.height || meta.width > MAX_SIDE || meta.height > MAX_SIDE) throw new MediaError(`The image is too large (at most ${MAX_SIDE} pixels on each side).`);

  const f = format as Format;
  let pipeline = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" }).rotate();
  pipeline =
    f === "jpeg"
      ? pipeline.jpeg({ quality: 90, mozjpeg: true })
      : f === "png"
        ? pipeline.png({ compressionLevel: 9 })
        : f === "webp"
          ? pipeline.webp({ quality: 90 })
          : pipeline.avif({ quality: 70 });
  let out: { data: Buffer; info: OutputInfo };
  try {
    out = await pipeline.toBuffer({ resolveWithObject: true });
  } catch {
    throw new MediaError("The image could not be processed. Try saving it again as a JPEG or PNG.");
  }
  return {
    bytes: out.data,
    mime: formats[f].mime,
    ext: formats[f].ext,
    width: out.info.width,
    height: out.info.height,
    byteSize: out.data.length,
    sha256: createHash("sha256").update(out.data).digest("hex"),
  };
}

/** Where a new upload is stored: uploads/<year>/<month>/<name>-<random>.<ext> (unguessable, never reused). */
export function storageKeyFor(originalName: string, ext: string, now = new Date()) {
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `uploads/${now.getUTCFullYear()}/${month}/${safeStem(originalName)}-${randomBytes(5).toString("hex")}.${ext}`;
}
