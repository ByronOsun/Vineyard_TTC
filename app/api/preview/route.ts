import { draftMode } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { getSession, requestMeta } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import { logActivity } from "@/lib/cms/activity";
import { safePreviewPath } from "@/lib/cms/preview-path";
import { getDatabase } from "@/lib/db";

/**
 * Preview: switches on Draft Mode for a signed-in administrator and opens a public page, which then shows
 * unpublished content and saved drafts through the real public components. Everyone else gets 401.
 * The Draft Mode cookie is HttpOnly and unique to the build; it is switched off at sign-out and by "Exit preview".
 */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session || session.admin.mustChangePassword || !can(session.admin.role, "content.edit")) {
    return new NextResponse("Sign in to the CMS to preview unpublished content.", { status: 401 });
  }
  const path = safePreviewPath(request.nextUrl.searchParams.get("path")) ?? "/";
  (await draftMode()).enable();
  const { ipHash } = await requestMeta();
  await logActivity(getDatabase(), { actorId: session.admin.id, action: "preview.start", summary: `${session.admin.name} previewed ${path}`, ipHash });
  redirect(path);
}
