import type { Metadata } from "next";

/** Admin area: never indexed, never cached by search engines; its own look, separate from the public layout. */
export const metadata: Metadata = {
  title: { default: "Vineyard CMS", template: "%s · Vineyard CMS" },
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminRootLayout({ children }: LayoutProps<"/admin">) {
  return <div className="min-h-dvh bg-slate-50 text-[15px] leading-normal text-slate-900 antialiased">{children}</div>;
}
