import { draftMode } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { safePreviewPath } from "@/lib/cms/preview-path";

/** Leaves preview (Draft Mode) and returns to the same public page, now showing only published content. */
export async function POST(request: NextRequest) {
  (await draftMode()).disable();
  const form = await request.formData().catch(() => null);
  const path = safePreviewPath(form?.get("path")) ?? "/";
  return NextResponse.redirect(new URL(path, request.url), 303);
}
