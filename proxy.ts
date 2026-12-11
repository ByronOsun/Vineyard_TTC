import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/cookie";
import { books } from "@/lib/content/books";
import { articles } from "@/lib/content/insights";
import { legacyRedirect } from "@/lib/legacy-redirects";

const articleSlugs = new Set(articles.map((a) => a.slug));
const bookSlugs = new Set(books.map((b) => b.slug));
/** A path no route matches, so the app's not-found page renders with a real 404 status. */
const NOT_FOUND_PATH = "/__not-found";

/**
 * 1. 301-redirects URLs of the original Joomla site to the new routes (docs/route-mapping.md).
 * 2. Returns a real 404 for unknown article and book slugs. With Cache Components the page shell streams first,
 *    so notFound() inside the page could only produce a 200 with noindex; this check runs before streaming.
 */
export function proxy(request: NextRequest) {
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

  const article = /^\/vineyard-insights\/([^/]+)\/?$/.exec(pathname);
  if (article) {
    if (articleSlugs.has(safeDecode(article[1]) ?? "")) return NextResponse.next();
    return NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url));
  }

  const book = /^\/publications\/([^/]+)\/?$/.exec(pathname);
  if (book) {
    if (bookSlugs.has(safeDecode(book[1]) ?? "")) return NextResponse.next();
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
