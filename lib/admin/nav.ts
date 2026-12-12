import type { Permission } from "@/lib/auth/permissions";

/**
 * Admin sidebar. Each section is shown only to roles with its permission, and only once it is built (`ready`):
 * there are no links to unfinished pages. The order follows the CMS brief.
 */
export type AdminNavItem = { label: string; href: string; permission: Permission; ready: boolean; stage: number };

export const adminNav: readonly AdminNavItem[] = [
  { label: "Dashboard", href: "/admin/dashboard", permission: "dashboard.view", ready: true, stage: 2 },
  { label: "Unpublished changes", href: "/admin/unpublished", permission: "content.edit", ready: true, stage: 4 },
  { label: "Homepage", href: "/admin/homepage", permission: "content.edit", ready: false, stage: 5 },
  { label: "Pages", href: "/admin/pages", permission: "content.edit", ready: false, stage: 5 },
  { label: "Services", href: "/admin/services", permission: "content.edit", ready: false, stage: 6 },
  { label: "Team Members", href: "/admin/team", permission: "content.edit", ready: false, stage: 6 },
  { label: "Vineyard Insights", href: "/admin/insights", permission: "content.edit", ready: false, stage: 6 },
  { label: "Publications", href: "/admin/publications", permission: "content.edit", ready: false, stage: 6 },
  { label: "Media Library", href: "/admin/media", permission: "media.upload", ready: false, stage: 7 },
  { label: "Navigation", href: "/admin/navigation", permission: "navigation.edit", ready: false, stage: 5 },
  { label: "Contact Information", href: "/admin/contact", permission: "settings.edit", ready: false, stage: 5 },
  { label: "Contact Enquiries", href: "/admin/enquiries", permission: "enquiries.view", ready: false, stage: 8 },
  { label: "SEO Settings", href: "/admin/seo", permission: "seo.edit", ready: false, stage: 5 },
  { label: "Administrators", href: "/admin/users", permission: "admins.manage", ready: true, stage: 2 },
  { label: "Activity Logs", href: "/admin/activity", permission: "activity.view", ready: true, stage: 2 },
  { label: "General Settings", href: "/admin/settings", permission: "settings.edit", ready: false, stage: 5 },
];
