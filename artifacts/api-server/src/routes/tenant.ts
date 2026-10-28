import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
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
  tenantSettingsTable,
  tenantsTable,
  warehousesTable,
} from "@workspace/db";
import {
  REDBRICK_PROFILE_ID,
  REDBRICK_CURRENCY,
  REDBRICK_TENANT_ID,
} from "../lib/tenant";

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

  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) {
    req.log.error("Clerk server key is not configured for invitations");
    res.status(503).json({ error: "Invitations are temporarily unavailable" });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  let response: Response;
  try {
    response = await fetch("https://api.clerk.com/v1/invitations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email_address: email,
        redirect_url: redirectUrl.toString(),
        public_metadata: {
          redbrickTenantId: REDBRICK_TENANT_ID,
          redbrickRole: "member",
          redbrickInviteEmail: email,
        },
        notify: true,
      }),
    });
  } catch (error) {
    req.log.error({ err: error }, "Clerk invitation request failed");
    res.status(502).json({ error: "The invitation could not be sent" });
    return;
  }

  const invitation = await response.json().catch(() => null) as
    | { id?: unknown; email_address?: unknown; status?: unknown }
    | null;
  if (!response.ok) {
    req.log.warn({ statusCode: response.status }, "Clerk rejected a workspace invitation");
    const status = [400, 409, 422].includes(response.status) ? 409 : 502;
    res.status(status).json({
      error: status === 409
        ? "This email already has an account or an active invitation"
        : "The invitation could not be sent",
    });
    return;
  }
  if (
    typeof invitation?.id !== "string"
    || typeof invitation.email_address !== "string"
    || typeof invitation.status !== "string"
  ) {
    req.log.error("Clerk returned an incomplete invitation response");
    res.status(502).json({ error: "The invitation could not be confirmed" });
    return;
  }

  res.status(201).json(CreateTenantInvitationResponse.parse({
    id: invitation.id,
    email: invitation.email_address,
    status: invitation.status,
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