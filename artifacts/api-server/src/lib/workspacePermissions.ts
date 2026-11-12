export const workspaceRoles = [
  "Tenant Owner",
  "Workspace Admin",
  "Workspace Member",
] as const;

export const assignableWorkspaceRoles = [
  "Workspace Admin",
  "Workspace Member",
] as const;

export type WorkspaceRole = (typeof workspaceRoles)[number];
export type AssignableWorkspaceRole = (typeof assignableWorkspaceRoles)[number];

const ownerPermissions = [
  "dashboard.view",
  "customers.view",
  "customers.create",
  "products.view",
  "products.create",
  "warehouses.view",
  "warehouses.create",
  "settings.manage",
  "team.manage",
];

const adminPermissions = ownerPermissions;

const memberPermissions = ownerPermissions.filter(
  (permission) => permission !== "settings.manage" && permission !== "team.manage",
);

export function normalizeWorkspaceRole(role: string): WorkspaceRole {
  return workspaceRoles.includes(role as WorkspaceRole)
    ? (role as WorkspaceRole)
    : "Workspace Member";
}

export function permissionsForWorkspaceRole(role: string): string[] {
  switch (normalizeWorkspaceRole(role)) {
    case "Tenant Owner":
      return [...ownerPermissions];
    case "Workspace Admin":
      return [...adminPermissions];
    case "Workspace Member":
      return [...memberPermissions];
  }
}

export function canManageWorkspaceSettings(role: string): boolean {
  return role === "Tenant Owner" || role === "Workspace Admin";
}

export function canManageWorkspaceTeam(role: string): boolean {
  return role === "Tenant Owner" || role === "Workspace Admin";
}

export function canViewTaxAudit(role: string): boolean {
  return role === "Tenant Owner";
}

export function canAssignWorkspaceRole(
  actorRole: string,
  targetRole: string,
): targetRole is AssignableWorkspaceRole {
  if (!assignableWorkspaceRoles.includes(targetRole as AssignableWorkspaceRole)) {
    return false;
  }
  if (actorRole === "Tenant Owner") return true;
  return actorRole === "Workspace Admin" && targetRole === "Workspace Member";
}

export function canChangeWorkspaceMemberRole(
  actorRole: string,
  targetRole: string,
): targetRole is AssignableWorkspaceRole {
  return actorRole === "Tenant Owner"
    && assignableWorkspaceRoles.includes(targetRole as AssignableWorkspaceRole);
}

export function canInviteWorkspaceAccount(
  actorRole: string,
  targetRole: string,
  actorEmail: string,
  targetEmail: string,
): boolean {
  const normalizedActorEmail = actorEmail.trim().toLowerCase();
  const normalizedTargetEmail = targetEmail.trim().toLowerCase();
  return normalizedActorEmail !== normalizedTargetEmail
    && canManageWorkspaceTeam(actorRole)
    && canAssignWorkspaceRole(actorRole, targetRole);
}
