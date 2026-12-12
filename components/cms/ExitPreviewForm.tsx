"use client";

import { usePathname } from "next/navigation";

/** "Exit preview": posts the current page so the visitor lands back on it, published version. */
export function ExitPreviewForm() {
  const pathname = usePathname();
  return (
    <form method="post" action="/api/preview/exit">
      <input type="hidden" name="path" value={pathname} />
      <button type="submit" className="rounded-full bg-white px-4 py-1.5 text-[13px] font-semibold text-[#0e1733] hover:bg-[#1ba9ca] hover:text-white">
        Exit preview
      </button>
    </form>
  );
}
