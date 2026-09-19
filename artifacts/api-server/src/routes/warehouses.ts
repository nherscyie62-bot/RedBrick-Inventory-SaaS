import { Router, type IRouter } from "express";
import { desc, eq } from "drizzle-orm";
import {
  CreateWarehouseBody,
  CreateWarehouseResponse,
  ListWarehousesResponse,
} from "@workspace/api-zod";
import { db, warehousesTable } from "@workspace/db";
import { REDBRICK_TENANT_ID } from "../lib/tenant";

const router: IRouter = Router();

router.get("/warehouses", async (_req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(warehousesTable)
    .where(eq(warehousesTable.tenantId, REDBRICK_TENANT_ID))
    .orderBy(desc(warehousesTable.createdAt));

  res.json(
    ListWarehousesResponse.parse(
      rows.map((warehouse) => ({
        id: warehouse.id,
        code: warehouse.code,
        name: warehouse.name,
        location: warehouse.location,
        supervisor: warehouse.supervisor,
        stockValue: warehouse.stockValue,
        active: warehouse.active,
        isDefault: warehouse.isDefault,
      })),
    ),
  );
});

router.post("/warehouses", async (req, res): Promise<void> => {
  const parsed = CreateWarehouseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [warehouse] = await db
    .insert(warehousesTable)
    .values({
      tenantId: REDBRICK_TENANT_ID,
      code: parsed.data.code,
      name: parsed.data.name,
      location: parsed.data.location,
      supervisor: parsed.data.supervisor,
      isDefault: parsed.data.isDefault ?? false,
    })
    .returning();

  res.status(201).json(
    CreateWarehouseResponse.parse({
      id: warehouse.id,
      code: warehouse.code,
      name: warehouse.name,
      location: warehouse.location,
      supervisor: warehouse.supervisor,
      stockValue: warehouse.stockValue,
      active: warehouse.active,
      isDefault: warehouse.isDefault,
    }),
  );
});

export default router;