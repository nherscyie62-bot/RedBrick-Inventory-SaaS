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
  REDBRICK_PROFILE_ID,
  REDBRICK_CURRENCY,
  REDBRICK_TENANT_ID,
} from "../lib/tenant";
import { getSupabaseAdminClient } from "../lib/supabase";

const router: IRouter = Router();

router.get("/tenant/context", async (_req, res): Promise<void> => {
  const profileId = res.locals.profileId ?? REDBRICK_PROFILE_ID;
  const [tenant, profile] = await Promise.all([
    db
      .select()
      .from(tenantsTable)
      .where(eq(tenantsTable.id, REDBRICK_TENANT_ID))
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
      currency: REDBRICK_CURRENCY,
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
  if (
    redirectUrl.host !== req.get("host")
    || !redirectUrl.pathname.endsWith("/sign-up")
  ) {
    res.status(400).json({ error: "Invitation redirect must return to this workspace" });
    return;
  }

  let supabaseAdmin;
  try {
    supabaseAdmin = getSupabaseAdminClient();
  } catch (error) {
    req.log.error({ err: error }, "Supabase admin client is not configured");
    res.status(503).json({ error: "Invitations are temporarily unavailable" });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  if (email === process.env.REDBRICK_OWNER_EMAIL?.trim().toLowerCase()) {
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

  const { data, error } = await supabaseAdmin.auth.admin.inviteUserByEmail(
    email,
    {
      redirectTo: redirectUrl.toString(),
    },
  );
  if (error || !data.user) {
    const message = error?.message.toLowerCase() ?? "";
    const isConflict =
      error?.code === "email_exists" ||
      error?.code === "user_already_exists" ||
      message.includes("already registered") ||
      message.includes("already exists");
    req.log.warn(
      { code: error?.code, status: error?.status },
      "Supabase rejected a workspace invitation",
    );
    const isRedirectError =
      error?.code === "redirect_url_not_allowed" ||
      message.includes("redirect url");
    res.status(isRedirectError ? 400 : isConflict ? 409 : 502).json({
      error: isRedirectError
        ? "Add this app URL to the Supabase Auth redirect allowlist"
        : isConflict
          ? "This email already has an account or an active invitation"
          : "The invitation could not be sent",
    });
    return;
  }

  const { error: metadataError } =
    await supabaseAdmin.auth.admin.updateUserById(data.user.id, {
      app_metadata: {
        ...(data.user.app_metadata ?? {}),
        redbrickTenantId: REDBRICK_TENANT_ID,
        redbrickRole: "member",
      },
    });
  if (metadataError) {
    req.log.error(
      { code: metadataError.code },
      "Could not securely mark the invited Supabase account",
    );
    res.status(502).json({
      error: "The invitation could not be fully set up. Contact the owner.",
    });
    return;
  }

  try {
    await db.transaction(async (tx) => {
      const [linked] = existingProfile
        ? await tx
            .update(profilesTable)
            .set({ authProviderId: data.user.id })
            .where(eq(profilesTable.id, existingProfile.id))
            .returning({ id: profilesTable.id })
        : await tx
            .insert(profilesTable)
            .values({
              authProviderId: data.user!.id,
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
            eq(tenantMembershipsTable.tenantId, REDBRICK_TENANT_ID),
            eq(tenantMembershipsTable.profileId, profileId),
          ),
        )
        .limit(1);
      if (!membership) {
        await tx.insert(tenantMembershipsTable).values({
          tenantId: REDBRICK_TENANT_ID,
          profileId,
        });
      }
    });
  } catch (error) {
    req.log.error(
      { err: error, supabaseUserId: data.user.id },
      "Could not link the invited account to a workspace profile",
    );
    // Trusted app_metadata lets the user be provisioned on their first
    // authenticated API request if the database is temporarily unavailable.
  }

  res.status(201).json(CreateTenantInvitationResponse.parse({
    id: data.user.id,
    email: data.user.email ?? email,
    status: "pending",
  }));
});

router.get("/tenant/settings", async (_req, res): Promise<void> => {
  const [tenant, settings] = await Promise.all([
    db
      .select()
      .from(tenantsTable)
      .where(eq(tenantsTable.id, REDBRICK_TENANT_ID))
      .limit(1),
    db
      .select()
      .from(tenantSettingsTable)
      .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID))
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
      currency: REDBRICK_CURRENCY,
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
    .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID))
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
    .where(eq(tenantsTable.id, REDBRICK_TENANT_ID))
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
       currency: REDBRICK_CURRENCY,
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