/**
 * Role-based access control. The three roles and what each may do are fixed here (reviewed in code, not editable
 * in the database). Every Server Action and admin page checks a permission on the server; hiding a menu item is
 * never the protection.
 */
export const roles = ["super_admin", "content_admin", "editor"] as const;
export type Role = (typeof roles)[number];

export const roleLabels: Record<Role, string> = {
  super_admin: "Super Administrator",
  content_admin: "Content Administrator",
  editor: "Editor",
};

export const permissions = [
  "dashboard.view",
  /** Create and edit drafts of any content. */
  "content.edit",
  /** Submit drafts for approval (editors). */
  "content.submit",
  /** Publish, unpublish and approve submitted drafts. */
  "content.publish",
  /** Permanently delete content. */
  "content.delete",
  /** Restore an earlier version. */
  "content.restore",
  "seo.edit",
  "navigation.edit",
  "media.upload",
  /** Delete unused images. */
  "media.delete",
  /** Organisation, contact, social, footer and general settings. */
  "settings.edit",
  "enquiries.view",
  "enquiries.manage",
  "admins.manage",
  "activity.view",
] as const;
export type Permission = (typeof permissions)[number];

const matrix: Record<Role, readonly Permission[]> = {
  // Full access, including administrators, permissions, website settings, publishing and deletion.
  super_admin: permissions,
  // Pages, home sections, services, team, articles, images and SEO; publishes content. No deletion of content,
  // no administrators, no website settings (brief §5).
  content_admin: [
    "dashboard.view",
    "content.edit",
    "content.submit",
    "content.publish",
    "content.restore",
    "seo.edit",
    "navigation.edit",
    "media.upload",
    "enquiries.view",
    "enquiries.manage",
  ],
  // Creates and edits content, uploads media, saves drafts and submits them for approval.
  editor: ["dashboard.view", "content.edit", "content.submit", "media.upload"],
};

export function can(role: Role, permission: Permission): boolean {
  return matrix[role].includes(permission);
}

export function permissionsOf(role: Role): readonly Permission[] {
  return matrix[role];
}

export class ForbiddenError extends Error {
  constructor(public readonly permission: Permission) {
    super(`Not permitted: ${permission}`);
  }
}

export function assertCan(role: Role, permission: Permission) {
  if (!can(role, permission)) throw new ForbiddenError(permission);
}
