/**
 * Access control. Owner decision (2026-12-11): there is ONE role, "Administrator", with full access to the CMS.
 *
 * The permission names are kept so that every admin page and Server Action still states and checks what it needs
 * on the server (signed in, active, password not pending a change). If more roles are ever wanted, they are added
 * here without touching the pages.
 */
export const roles = ["admin"] as const;
export type Role = (typeof roles)[number];

export const roleLabels: Record<Role, string> = {
  admin: "Administrator",
};

export const permissions = [
  "dashboard.view",
  "content.edit",
  "content.publish",
  "content.delete",
  "content.restore",
  "seo.edit",
  "navigation.edit",
  "media.upload",
  "media.delete",
  "settings.edit",
  "enquiries.view",
  "enquiries.manage",
  "admins.manage",
  "activity.view",
] as const;
export type Permission = (typeof permissions)[number];

const matrix: Record<Role, readonly Permission[]> = {
  admin: permissions,
};

export function can(role: Role, permission: Permission): boolean {
  return matrix[role]?.includes(permission) ?? false;
}

export function permissionsOf(role: Role): readonly Permission[] {
  return matrix[role] ?? [];
}

export class ForbiddenError extends Error {
  constructor(public readonly permission: Permission) {
    super(`Not permitted: ${permission}`);
  }
}

export function assertCan(role: Role, permission: Permission) {
  if (!can(role, permission)) throw new ForbiddenError(permission);
}
