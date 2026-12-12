import { draftMode } from "next/headers";
import { ExitPreviewForm } from "./ExitPreviewForm";

/**
 * Shown on public pages while an administrator previews unpublished content (Draft Mode). Rendered inside Suspense
 * by the layouts; visitors never see it (Draft Mode is only switched on through /api/preview after sign-in).
 */
export async function PreviewBanner() {
  if (!(await draftMode()).isEnabled) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-0 z-[100000] flex flex-wrap items-center justify-center gap-3 bg-[#0e1733] px-4 py-3 text-[14px] text-white shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.6)]"
    >
      <span>
        <strong className="text-[#1ba9ca]">Preview</strong> — this page shows unpublished changes. Visitors still see the published version.
      </span>
      <ExitPreviewForm />
    </div>
  );
}
