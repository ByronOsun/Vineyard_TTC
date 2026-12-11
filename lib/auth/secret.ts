import { createHmac, randomBytes } from "node:crypto";

/**
 * CMS_SECRET (32+ characters) keys the HMAC used to store IP addresses as hashes (login rate limiting and
 * the activity log), so raw IP addresses are never stored. Required in production; development and tests use a
 * per-process random value.
 */
let devSecret: string | undefined;
export function cmsSecret(): string {
  const s = process.env.CMS_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") throw new Error("CMS_SECRET must be set (at least 32 characters) in production.");
  return (devSecret ??= randomBytes(32).toString("hex"));
}

export function hashIp(ip: string | null | undefined): string {
  return createHmac("sha256", cmsSecret())
    .update(ip || "unknown")
    .digest("base64url")
    .slice(0, 32);
}
