import { Router, type IRouter } from "express";
import { and, eq } from "drizzle-orm";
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
  if (res.locals.isWorkspaceOwner !== true) {
    res.status(403).json({ error: "Only the workspace owner can invite users" });
    return;
  }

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
    res.status(409).json({ error: "This customer already has workspace access" });
    return;
  }

  let invitation: Awaited<
    ReturnType<ReturnType<typeof getClerkClient>["invitations"]["createInvitation"]>
  >;
  try {
    invitation = await getClerkClient().invitations.createInvitation({
      emailAddress: email,
      redirectUrl: redirectUrl.toString(),
      ignoreExisting: false,
      notify: true,
    });
  } catch (error) {
    const clerkError = error as { status?: number; errors?: Array<{ code?: string }> };
    const isConflict = clerkError.errors?.some((item) =>
      ["form_identifier_exists", "invitation_exists", "resource_already_exists"].includes(item.code ?? ""),
    ) ?? false;
    req.log.warn(
      { status: clerkError.status, codes: clerkError.errors?.map((item) => item.code) },
      "Clerk rejected a workspace invitation",
    );
    res.status(isConflict ? 409 : clerkError.status === 422 ? 400 : 502).json({
      error: isConflict
        ? "This email already has a Clerk account or active invitation"
        : "The invitation could not be sent",
    });
    return;
  }

  try {
    await db.transaction(async (tx) => {
      const [linked] = existingProfile
        ? await tx
            .update(profilesTable)
            .set({ authProviderId: null })
            .where(eq(profilesTable.id, existingProfile.id))
            .returning({ id: profilesTable.id })
        : await tx
            .insert(profilesTable)
            .values({
              authProviderId: null,
              name: email.split("@")[0] || "Workspace member",
              email,
              role: "Workspace Member",
              permissions: [
                "dashboard.view",
                "customers.view",
                "customers.create",
                "products.view",
                "products.create",
                "warehouses.view",
                "warehouses.create",
              ],
            })
            .onConflictDoNothing()
            .returning({ id: profilesTable.id });
      const profileId = linked?.id ?? existingProfile?.id;
      if (!profileId) throw new Error("Could not create workspace profile");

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
    });
  } catch (error) {
    try {
      await getClerkClient().invitations.revokeInvitation(invitation.id);
    } catch (revokeError) {
      req.log.error({ err: revokeError }, "Could not revoke an invitation after profile setup failed");
    }
    req.log.error(
      { err: error, clerkInvitationId: invitation.id },
      "Could not prepare the invited account's workspace profile",
    );
    res.status(502).json({ error: "The invitation was sent, but workspace access was not set up. Contact the owner." });
    return;
  }

  res.status(201).json(CreateTenantInvitationResponse.parse({
    id: invitation.id,
    email,
    status: "pending",
  }));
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