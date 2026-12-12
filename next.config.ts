import type { NextConfig } from "next";
import { supabasePublicConfig } from "./lib/media/supabase-config";

const isDev = process.env.NODE_ENV === "development";

/**
 * Images uploaded in the CMS are served from the Supabase Storage bucket in production (MEDIA_STORAGE=supabase). Only
 * that project's host, and only the bucket's public uploads/ path, is allowed; nothing is allowed when SUPABASE_URL
 * and SUPABASE_STORAGE_BUCKET are not set (local uploads are served from this site under /media/).
 */
const supabase = supabasePublicConfig();

/**
 * Content Security Policy without nonces (Next.js guide "content-security-policy", section "Without Nonces"):
 * nonces would force every page to render dynamically and are incompatible with the prerendered shells this
 * site uses, so inline scripts stay allowed. Everything else is locked to this origin: the site loads no
 * third-party scripts, styles, fonts, frames or images. form-action 'self' keeps the contact form posting here.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Uploaded images come from the Supabase Storage bucket in production (article texts show them directly).
  `img-src 'self' blob: data:${supabase ? ` ${supabase.origin}` : ""}`,
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** Security headers sent with every response (Stage 6 security audit, docs/security-audit.md). */
const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  // Browsers ignore HSTS on plain-HTTP responses (local testing); it takes effect once served over HTTPS.
  // No includeSubDomains: other vineyardttc.co.ke subdomains (mail, cPanel) are outside this project.
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The CMS is private: never indexed, never stored by shared caches.
      {
        source: "/admin/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      { source: "/admin", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }] },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  // Do not advertise the framework in response headers.
  poweredByHeader: false,
  images: {
    // Next 16 requires an explicit allowlist. 90 is used for photographs so originals are not visibly recompressed.
    qualities: [75, 90],
    formats: ["image/avif", "image/webp"],
    // Images uploaded in the CMS: the Supabase Storage bucket in production; /media/uploads/ with local storage.
    remotePatterns: supabase ? [{ protocol: "https", hostname: supabase.hostname, port: supabase.port, pathname: `${supabase.publicPrefix}**`, search: "" }] : [],
  },
  experimental: {
    // Media uploads go through a Server Action: up to 4 MB images (Vercel's request limit is 4.5 MB).
    serverActions: { bodySizeLimit: "4.5mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
