import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import {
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
        name: profile[0].name,
        email: profile[0].email,
        role: profile[0].role,
        permissions: profile[0].permissions,
      },
    }),
  );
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