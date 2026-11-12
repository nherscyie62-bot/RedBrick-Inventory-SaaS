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

export const workspaceModules = [
  "dashboard", "inventory", "invoices", "credit-notes", "payments", "customers",
  "products", "warehouses", "returns", "writeoffs", "promotions", "reports",
] as const;
export type WorkspaceModule = (typeof workspaceModules)[number];
const moduleMarker = "modules.configured";

export function isWorkspaceModule(value: string): value is WorkspaceModule {
  return workspaceModules.includes(value as WorkspaceModule);
}

// An explicit marker distinguishes no access from old profiles, whose existing
// operational access is preserved until the owner configures an allowlist.
export function modulesForProfile(role: string, permissions: readonly string[]): WorkspaceModule[] {
  if (role === "Tenant Owner" || !permissions.includes(moduleMarker)) return [...workspaceModules];
  return workspaceModules.filter((key) => permissions.includes(`module.${key}`));
}

export function effectivePermissions(role: string, saved: readonly string[], modules?: readonly WorkspaceModule[]): string[] {
  const grants = modules ?? modulesForProfile(role, saved);
  return [
    ...permissionsForWorkspaceRole(role),
    moduleMarker,
    ...workspaceModules.filter((key) => grants.includes(key)).map((key) => `module.${key}`),
  ];
}

export function hasModuleAccess(role: string, permissions: readonly string[], module: WorkspaceModule): boolean {
  return workspaceRoles.includes(role as WorkspaceRole) && modulesForProfile(role, permissions).includes(module);
}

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
