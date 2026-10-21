import { Router, type IRouter } from "express";
import { and, desc, eq, ne } from "drizzle-orm";
import {
  CreateWarehouseBody,
  CreateWarehouseResponse,
  DeleteWarehouseParams,
  DeleteWarehouseResponse,
  ListWarehousesResponse,
  UpdateWarehouseBody,
  UpdateWarehouseParams,
  UpdateWarehouseResponse,
} from "@workspace/api-zod";
import { auditLogsTable, db, tenantSettingsTable, warehousesTable } from "@workspace/db";
import { REDBRICK_TENANT_ID } from "../lib/tenant";

const router: IRouter = Router();

const warehouseOutput = (warehouse: typeof warehousesTable.$inferSelect) => ({
  id: warehouse.id,
  code: warehouse.code,
  name: warehouse.name,
  location: warehouse.location,
  supervisor: warehouse.supervisor,
  stockValue: warehouse.stockValue,
  active: warehouse.active,
  isDefault: warehouse.isDefault,
});

router.get("/warehouses", async (_req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(warehousesTable)
    .where(eq(warehousesTable.tenantId, REDBRICK_TENANT_ID))
    .orderBy(desc(warehousesTable.createdAt));

  res.json(ListWarehousesResponse.parse(rows.map(warehouseOutput)));
});

router.post("/warehouses", async (req, res): Promise<void> => {
  const parsed = CreateWarehouseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const code = parsed.data.code.trim();
  const name = parsed.data.name.trim();
  if (!code || !name) {
    res.status(400).json({ error: "Warehouse code and name are required" });
    return;
  }

  const warehouse = await db.transaction(async (tx) => {
    if (parsed.data.isDefault) {
      await tx.update(warehousesTable)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(warehousesTable.tenantId, REDBRICK_TENANT_ID));
    }
    const [created] = await tx
      .insert(warehousesTable)
      .values({
        tenantId: REDBRICK_TENANT_ID,
        code,
        name,
        location: parsed.data.location.trim(),
        supervisor: parsed.data.supervisor.trim(),
        isDefault: parsed.data.isDefault ?? false,
      })
      .returning();
    if (created.isDefault) {
      await tx.update(tenantSettingsTable)
        .set({ defaultWarehouseId: created.id, updatedAt: new Date() })
        .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID));
    }
    return created;
  });

  res.status(201).json(CreateWarehouseResponse.parse(warehouseOutput(warehouse)));
});

router.patch("/warehouses/:warehouseId", async (req, res): Promise<void> => {
  const params = UpdateWarehouseParams.safeParse(req.params);
  const parsed = UpdateWarehouseBody.safeParse(req.body);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const code = parsed.data.code.trim();
  const name = parsed.data.name.trim();
  if (!code || !name || (!parsed.data.active && parsed.data.isDefault)) {
    res.status(400).json({ error: "Enter a warehouse code and name; inactive warehouses cannot be the default" });
    return;
  }

  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(warehousesTable).where(and(
      eq(warehousesTable.id, params.data.warehouseId),
      eq(warehousesTable.tenantId, REDBRICK_TENANT_ID),
    )).limit(1).for("update");
    if (!existing) return null;

    if (parsed.data.isDefault) {
      await tx.update(warehousesTable)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(warehousesTable.tenantId, REDBRICK_TENANT_ID));
    }

    const [warehouse] = await tx.update(warehousesTable).set({
      code,
      name,
      location: parsed.data.location.trim(),
      supervisor: parsed.data.supervisor.trim(),
      active: parsed.data.active,
      isDefault: parsed.data.isDefault,
      updatedAt: new Date(),
    }).where(and(
      eq(warehousesTable.id, existing.id),
      eq(warehousesTable.tenantId, REDBRICK_TENANT_ID),
    )).returning();
    if (!warehouse) return null;

    const [settings] = await tx.select().from(tenantSettingsTable)
      .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID))
      .limit(1)
      .for("update");
    if (warehouse.isDefault) {
      await tx.update(tenantSettingsTable)
        .set({ defaultWarehouseId: warehouse.id, updatedAt: new Date() })
        .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID));
    } else if (existing.isDefault || settings?.defaultWarehouseId === warehouse.id) {
      const [fallback] = await tx.select({ id: warehousesTable.id }).from(warehousesTable)
        .where(and(
          eq(warehousesTable.tenantId, REDBRICK_TENANT_ID),
          eq(warehousesTable.active, true),
          ne(warehousesTable.id, warehouse.id),
        ))
        .orderBy(desc(warehousesTable.createdAt))
        .limit(1);
      if (fallback) {
        await tx.update(warehousesTable).set({ isDefault: true, updatedAt: new Date() })
          .where(eq(warehousesTable.id, fallback.id));
      }
      await tx.update(tenantSettingsTable)
        .set({ defaultWarehouseId: fallback?.id ?? null, updatedAt: new Date() })
        .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID));
    }

    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID,
      actorId: res.locals.profileId as string | undefined,
      action: "warehouse.updated",
      entityType: "warehouse",
      entityId: warehouse.id,
      beforeValue: {
        code: existing.code, name: existing.name, location: existing.location,
        supervisor: existing.supervisor, active: existing.active, isDefault: existing.isDefault,
      },
      afterValue: {
        code: warehouse.code, name: warehouse.name, location: warehouse.location,
        supervisor: warehouse.supervisor, active: warehouse.active, isDefault: warehouse.isDefault,
      },
    });
    return warehouse;
  });

  if (!updated) {
    res.status(404).json({ error: "Warehouse not found" });
    return;
  }
  res.json(UpdateWarehouseResponse.parse(warehouseOutput(updated)));
});

router.delete("/warehouses/:warehouseId", async (req, res): Promise<void> => {
  const params = DeleteWarehouseParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const archived = await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(warehousesTable).where(and(
      eq(warehousesTable.id, params.data.warehouseId),
      eq(warehousesTable.tenantId, REDBRICK_TENANT_ID),
    )).limit(1).for("update");
    if (!existing) return null;
    if (!existing.active) return existing;

    const [settings] = await tx.select().from(tenantSettingsTable)
      .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID))
      .limit(1)
      .for("update");
    const wasDefault = existing.isDefault || settings?.defaultWarehouseId === existing.id;
    let fallback: { id: string } | undefined;
    if (wasDefault) {
      await tx.update(warehousesTable)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(warehousesTable.tenantId, REDBRICK_TENANT_ID));
      [fallback] = await tx.select({ id: warehousesTable.id }).from(warehousesTable)
        .where(and(
          eq(warehousesTable.tenantId, REDBRICK_TENANT_ID),
          eq(warehousesTable.active, true),
          ne(warehousesTable.id, existing.id),
        ))
        .orderBy(desc(warehousesTable.createdAt))
        .limit(1);
    }

    const [warehouse] = await tx.update(warehousesTable).set({
      active: false,
      isDefault: false,
      updatedAt: new Date(),
    }).where(and(
      eq(warehousesTable.id, existing.id),
      eq(warehousesTable.tenantId, REDBRICK_TENANT_ID),
    )).returning();
    if (!warehouse) return null;

    if (wasDefault) {
      if (fallback) {
        await tx.update(warehousesTable).set({ isDefault: true, updatedAt: new Date() })
          .where(eq(warehousesTable.id, fallback.id));
      }
      await tx.update(tenantSettingsTable)
        .set({ defaultWarehouseId: fallback?.id ?? null, updatedAt: new Date() })
        .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID));
    }

    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID,
      actorId: res.locals.profileId as string | undefined,
      action: "warehouse.archived",
      entityType: "warehouse",
      entityId: warehouse.id,
      beforeValue: { code: existing.code, name: existing.name, active: existing.active, isDefault: existing.isDefault },
      afterValue: { code: warehouse.code, name: warehouse.name, active: warehouse.active, isDefault: warehouse.isDefault },
    });
    return warehouse;
  });

  if (!archived) {
    res.status(404).json({ error: "Warehouse not found" });
    return;
  }
  res.json(DeleteWarehouseResponse.parse(warehouseOutput(archived)));
});

export default router;