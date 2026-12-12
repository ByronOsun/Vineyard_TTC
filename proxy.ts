import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/cookie";
import { publishedSlugs } from "@/lib/cms/slugs";
import { legacyRedirect } from "@/lib/legacy-redirects";

/** A path no route matches, so the app's not-found page renders with a real 404 status. */
const NOT_FOUND_PATH = "/__not-found";

/**
 * 1. 301-redirects URLs of the original Joomla site to the new routes (docs/route-mapping.md).
 * 2. Returns a real 404 for article and book slugs that are not published in the CMS (lib/cms/slugs.ts). With Cache Components the page shell streams first,
 *    so notFound() inside the page could only produce a 200 with noindex; this check runs before streaming.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Admin area: an optimistic check only (is there a session cookie at all?), to send signed-out visitors to the
  // login page early. The real check (valid, unexpired session and role) happens on the server in every admin page
  // and Server Action (lib/auth/dal.ts); this proxy is never the protection.
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    if (pathname !== "/admin/login" && !request.cookies.has(SESSION_COOKIE)) {
      const login = new URL("/admin/login", request.url);
      if (pathname !== "/admin") login.searchParams.set("next", pathname);
      return NextResponse.redirect(login);
    }
    return NextResponse.next();
  }

  // Administrators previewing (Draft Mode) may open unpublished articles and books; the page itself still answers
  // "not found" for slugs that do not exist at all.
  const previewing = request.cookies.has("__prerender_bypass");

  const article = /^\/vineyard-insights\/([^/]+)\/?$/.exec(pathname);
  if (article) {
    if (previewing || (await publishedSlugs()).articles.has(safeDecode(article[1]) ?? "")) return NextResponse.next();
    return NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url));
  }

  const book = /^\/publications\/([^/]+)\/?$/.exec(pathname);
  if (book) {
    if (previewing || (await publishedSlugs()).books.has(safeDecode(book[1]) ?? "")) return NextResponse.next();
    return NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url));
  }

  const target = legacyRedirect(pathname, search);
  if (!target) return NextResponse.next();
  return NextResponse.redirect(new URL(target, request.url), 301);
}

/** decodeURIComponent throws on malformed escapes such as "%E0%A4%A"; such a slug is simply unknown (404, not 500). */
function safeDecode(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

export const config = {
  // Only legacy URL shapes, article and book URLs and the admin area reach the proxy; other pages and assets are untouched.
  matcher: ["/index.php", "/index.php/:path*", "/administrator", "/administrator/:path*", "/", "/vineyard-insights/:slug", "/publications/:slug", "/admin", "/admin/:path*"],
};
