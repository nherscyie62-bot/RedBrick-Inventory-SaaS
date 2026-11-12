import { Router, type IRouter } from "express";
import { and, eq, isNull, ne } from "drizzle-orm";
import {
  CreateTenantInvitationBody,
  CreateTenantInvitationResponse,
  GetTenantContextResponse,
  GetTenantSettingsResponse,
  UpdateTenantSettingsBody,
  UpdateTenantSettingsResponse,
} from "@workspace/api-zod";
import {
  db,
  profilesTable,
  tenantMembershipsTable,
  tenantSettingsTable,
  tenantsTable,
  warehousesTable,
} from "@workspace/db";
import {
  MALO_PROFILE_ID,
  MALO_CURRENCY,
  MALO_TENANT_ID,
} from "../lib/tenant";
import { getClerkClient } from "../lib/clerk";
import { allowedCorsOrigins } from "../lib/cors";
import { inviteWorkspaceAccount, WorkspaceInvitationError } from "../lib/workspaceInvitation";
import {
  canInviteWorkspaceAccount,
  canManageWorkspaceSettings,
  permissionsForWorkspaceRole,
  type AssignableWorkspaceRole,
} from "../lib/workspacePermissions";

const router: IRouter = Router();

router.get("/tenant/context", async (_req, res): Promise<void> => {
  const profileId = res.locals.profileId ?? MALO_PROFILE_ID;
  const [tenant, profile] = await Promise.all([
    db
      .select()
      .from(tenantsTable)
      .where(eq(tenantsTable.id, MALO_TENANT_ID))
      .limit(1),
    db
      .select()
      .from(profilesTable)
      .where(eq(profilesTable.id, profileId))
      .limit(1),
  ]);

  if (!tenant[0] || !profile[0]) {
    res.status(404).json({ error: "Tenant context not found" });
    return;
  }

  res.json(
    GetTenantContextResponse.parse({
      id: tenant[0].id,
      legalName: tenant[0].legalName,
      tradingName: tenant[0].tradingName,
      shortCode: tenant[0].shortCode,
      currency: MALO_CURRENCY,
      timezone: tenant[0].timezone,
      logoUrl: tenant[0].logoUrl,
      primaryColor: tenant[0].primaryColor,
      activeModules: tenant[0].activeModules,
      currentUser: {
        id: profile[0].id,
        name: res.locals.identityName ?? profile[0].name,
        email: res.locals.identityEmail ?? profile[0].email,
        role: res.locals.identityRole ?? profile[0].role,
        permissions: res.locals.identityPermissions ?? profile[0].permissions,
      },
    }),
  );
});

router.post("/tenant/invitations", async (req, res): Promise<void> => {
  const parsed = CreateTenantInvitationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  let redirectUrl: URL;
  try {
    redirectUrl = new URL(parsed.data.redirectUrl);
  } catch {
    res.status(400).json({ error: "Invitation redirect must be a valid URL" });
    return;
  }
  const allowedOrigins = allowedCorsOrigins(
    process.env.CORS_ORIGINS,
    process.env.NODE_ENV === "production",
  );
  const isSameHost = redirectUrl.host === req.get("host");
  if (
    (!isSameHost && !allowedOrigins.includes(redirectUrl.origin))
    || (process.env.NODE_ENV === "production" && redirectUrl.protocol !== "https:")
    || !redirectUrl.pathname.endsWith("/sign-up")
  ) {
    res.status(400).json({ error: "Invitation redirect must return to this workspace" });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const actorEmail = String(res.locals.identityEmail ?? "");
  const actorRole = String(res.locals.identityRole ?? "");
  const role = (parsed.data.role ?? "Workspace Member") as AssignableWorkspaceRole;
  if (!canInviteWorkspaceAccount(actorRole, role, actorEmail, email)) {
    const isSelfInvite = email === actorEmail.trim().toLowerCase();
    const error = isSelfInvite
      ? "You cannot invite your own account"
      : role === "Workspace Admin" && actorRole !== "Tenant Owner"
        ? "Only the workspace owner can grant Admin access"
        : "Only workspace Owners and Admins can add users";
    res.status(isSelfInvite ? 409 : 403).json({ error });
    return;
  }
  if (email === process.env.MALO_OWNER_EMAIL?.trim().toLowerCase()) {
    res.status(409).json({ error: "The workspace owner already has access" });
    return;
  }

  const [existingProfile] = await db
    .select({
      id: profilesTable.id,
      authProviderId: profilesTable.authProviderId,
      role: profilesTable.role,
      name: profilesTable.name,
      permissions: profilesTable.permissions,
    })
    .from(profilesTable)
    .where(eq(profilesTable.email, email))
    .limit(1);
  if (existingProfile?.role === "Tenant Owner") {
    res.status(409).json({ error: "The workspace owner already has access" });
    return;
  }
  if (existingProfile?.authProviderId) {
    res.status(409).json({ error: "This account already has workspace access. Ask them to select Check access again." });
    return;
  }

  const clerk = getClerkClient();
  try {
    const result = await inviteWorkspaceAccount({
      actorRole,
      actorEmail,
      role,
      email,
      createInvitation: () => clerk.invitations.createInvitation({
        emailAddress: email,
        redirectUrl: redirectUrl.toString(),
        ignoreExisting: false,
        notify: true,
      }),
      findUsers: async (address) => (await clerk.users.getUserList({
        emailAddress: [address],
        limit: 2,
      })).data,
      revokeInvitation: (id) => clerk.invitations.revokeInvitation(id),
      onRevokeFailure: (error) => req.log.error({ err: error }, "Could not revoke an invitation after profile setup failed"),
      saveProfile: (authProviderId, requestedRole) => db.transaction(async (tx) => {
        const [linked] = existingProfile
          ? await tx
              .update(profilesTable)
              .set({
                authProviderId,
                role: requestedRole,
                permissions: permissionsForWorkspaceRole(requestedRole),
              })
              .where(and(
                eq(profilesTable.id, existingProfile.id),
                isNull(profilesTable.authProviderId),
                ne(profilesTable.role, "Tenant Owner"),
              ))
              .returning({ id: profilesTable.id })
          : await tx
              .insert(profilesTable)
              .values({
                authProviderId,
                name: email.split("@")[0] || "Workspace member",
                email,
                role: requestedRole,
                permissions: permissionsForWorkspaceRole(requestedRole),
              })
              .onConflictDoNothing()
              .returning({ id: profilesTable.id });
        const profileId = linked?.id;
        if (!profileId) throw new WorkspaceInvitationError(409, "This account's access changed. Refresh the page before retrying.");

        const [membership] = await tx
          .select({ id: tenantMembershipsTable.id })
          .from(tenantMembershipsTable)
          .where(
            and(
              eq(tenantMembershipsTable.tenantId, MALO_TENANT_ID),
              eq(tenantMembershipsTable.profileId, profileId),
            ),
          )
          .limit(1);
        if (!membership) {
          await tx.insert(tenantMembershipsTable).values({
            tenantId: MALO_TENANT_ID,
            profileId,
          });
        }
        return profileId;
      }),
    });
    res.status(201).json(CreateTenantInvitationResponse.parse(result));
  } catch (error) {
    const known = error instanceof WorkspaceInvitationError;
    req.log.warn({
      status: known ? error.status : 503,
      reason: known ? error.message : "Unexpected workspace setup failure",
    }, "Workspace access could not be prepared");
    res.status(known ? error.status : 503).json({
      error: known ? error.message : "Workspace access could not be saved. Please try again.",
    });
  }
});

router.get("/tenant/settings", async (_req, res): Promise<void> => {
  const [tenant, settings] = await Promise.all([
    db
      .select()
      .from(tenantsTable)
      .where(eq(tenantsTable.id, MALO_TENANT_ID))
      .limit(1),
    db
      .select()
      .from(tenantSettingsTable)
      .where(eq(tenantSettingsTable.tenantId, MALO_TENANT_ID))
      .limit(1),
  ]);

  if (!tenant[0] || !settings[0]) {
    res.status(404).json({ error: "Tenant settings not found" });
    return;
  }

  res.json(
    GetTenantSettingsResponse.parse({
      id: settings[0].id,
      tenantId: settings[0].tenantId,
      legalName: tenant[0].legalName,
      tradingName: tenant[0].tradingName,
      address: settings[0].address,
      phone: settings[0].phone,
      email: settings[0].email,
      currency: MALO_CURRENCY,
      timezone: tenant[0].timezone,
      invoicePrefix: settings[0].invoicePrefix,
      defaultPaymentTerms: settings[0].defaultPaymentTerms,
      defaultWarehouseId: settings[0].defaultWarehouseId,
      primaryColor: tenant[0].primaryColor,
      secondaryColor: tenant[0].secondaryColor,
      negativeInventoryEnabled: settings[0].negativeInventoryEnabled,
    }),
  );
});

router.patch("/tenant/settings", async (req, res): Promise<void> => {
  if (!canManageWorkspaceSettings(String(res.locals.identityRole ?? ""))) {
    res.status(403).json({ error: "Only the owner and workspace admins can edit settings" });
    return;
  }
  const parsed = UpdateTenantSettingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { tradingName, address, phone, email, invoicePrefix,
    defaultPaymentTerms, primaryColor, secondaryColor,
    negativeInventoryEnabled } = parsed.data;

  const [updatedSettings] = await db
    .update(tenantSettingsTable)
    .set({
      ...(address !== undefined ? { address } : {}),
      ...(phone !== undefined ? { phone } : {}),
      ...(email !== undefined ? { email } : {}),
      ...(invoicePrefix !== undefined ? { invoicePrefix } : {}),
      ...(defaultPaymentTerms !== undefined ? { defaultPaymentTerms } : {}),
      ...(negativeInventoryEnabled !== undefined
        ? { negativeInventoryEnabled }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(tenantSettingsTable.tenantId, MALO_TENANT_ID))
    .returning();

  if (!updatedSettings) {
    res.status(404).json({ error: "Tenant settings not found" });
    return;
  }

  const [updatedTenant] = await db
    .update(tenantsTable)
    .set({
      ...(tradingName !== undefined ? { tradingName } : {}),
      ...(primaryColor !== undefined ? { primaryColor } : {}),
      ...(secondaryColor !== undefined ? { secondaryColor } : {}),
      updatedAt: new Date(),
    })
    .where(eq(tenantsTable.id, MALO_TENANT_ID))
    .returning();

  if (!updatedTenant) {
    res.status(404).json({ error: "Tenant not found" });
    return;
  }

  res.json(
    UpdateTenantSettingsResponse.parse({
      id: updatedSettings.id,
      tenantId: updatedSettings.tenantId,
      legalName: updatedTenant.legalName,
      tradingName: updatedTenant.tradingName,
      address: updatedSettings.address,
      phone: updatedSettings.phone,
      email: updatedSettings.email,
       currency: MALO_CURRENCY,
      timezone: updatedTenant.timezone,
      invoicePrefix: updatedSettings.invoicePrefix,
      defaultPaymentTerms: updatedSettings.defaultPaymentTerms,
      defaultWarehouseId: updatedSettings.defaultWarehouseId,
      primaryColor: updatedTenant.primaryColor,
      secondaryColor: updatedTenant.secondaryColor,
      negativeInventoryEnabled: updatedSettings.negativeInventoryEnabled,
    }),
  );
});

export default router;