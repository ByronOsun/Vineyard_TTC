/** The notification email's delivery for a message. */
export function EmailStatus({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    sent: ["Email sent", "bg-emerald-50 text-emerald-900"],
    failed: ["Email failed", "bg-red-50 text-red-800"],
    not_configured: ["Email not configured", "bg-amber-50 text-amber-900"],
    pending: ["Email not sent", "bg-amber-50 text-amber-900"],
  };
  const [text, cls] = map[status] ?? [status, "bg-slate-100 text-slate-700"];
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[12px] font-semibold ${cls}`}>{text}</span>;
}
