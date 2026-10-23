import { Router, type IRouter } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  CreateInventoryMovementBody,
  CreateInventoryMovementResponse,
  GetInventorySummaryResponse,
  ListInventoryBalancesResponse,
  ListInventoryMovementsResponse,
} from "@workspace/api-zod";
import {
  activityItemsTable,
  auditLogsTable,
  db,
  inventoryBalancesTable,
  inventoryMovementsTable,
  productsTable,
  profilesTable,
  tenantSettingsTable,
  warehousesTable,
} from "@workspace/db";
import { REDBRICK_TENANT_ID } from "../lib/tenant";

const router: IRouter = Router();

const movementSign = (movementType: string) =>
  movementType === "stock_out" || movementType === "defective_out" ? -1 : 1;

async function movementResponse(id: string) {
  const [movement] = await db
    .select({
      id: inventoryMovementsTable.id,
      productId: inventoryMovementsTable.productId,
      productName: productsTable.name,
      warehouseId: inventoryMovementsTable.warehouseId,
      warehouseName: warehousesTable.name,
      movementType: inventoryMovementsTable.movementType,
      quantity: inventoryMovementsTable.quantity,
      unitCost: inventoryMovementsTable.unitCost,
      reference: inventoryMovementsTable.reference,
      reason: inventoryMovementsTable.reason,
      occurredAt: inventoryMovementsTable.occurredAt,
      actor: profilesTable.name,
    })
    .from(inventoryMovementsTable)
    .innerJoin(productsTable, eq(productsTable.id, inventoryMovementsTable.productId))
    .innerJoin(warehousesTable, eq(warehousesTable.id, inventoryMovementsTable.warehouseId))
    .leftJoin(profilesTable, eq(profilesTable.id, inventoryMovementsTable.actorProfileId))
    .where(
      and(
        eq(inventoryMovementsTable.id, id),
        eq(inventoryMovementsTable.tenantId, REDBRICK_TENANT_ID),
      ),
    )
    .limit(1);

  return {
    id: movement?.id ?? id,
    productId: movement?.productId ?? "",
    productName: movement?.productName ?? "",
    warehouseId: movement?.warehouseId ?? "",
    warehouseName: movement?.warehouseName ?? "",
    movementType: movement?.movementType ?? "adjustment",
    quantity: movement?.quantity ?? 0,
    unitCost: movement?.unitCost ?? 0,
    reference: movement?.reference ?? "",
    reason: movement?.reason ?? "",
    occurredAt: movement?.occurredAt ?? new Date(),
    actor: movement?.actor ?? "Workspace member",
  };
}

router.get("/inventory/summary", async (_req, res): Promise<void> => {
  const [products, warehouses] = await Promise.all([
    db
      .select({
        id: productsTable.id,
        sku: productsTable.sku,
        name: productsTable.name,
        unit: productsTable.unit,
        stockOnHand: productsTable.stockOnHand,
        reorderLevel: productsTable.reorderLevel,
        sellingPrice: productsTable.sellingPrice,
        status: productsTable.status,
      })
      .from(productsTable)
      .where(eq(productsTable.tenantId, REDBRICK_TENANT_ID))
      .orderBy(productsTable.name),
    db
      .select({
        id: warehousesTable.id,
        code: warehousesTable.code,
        name: warehousesTable.name,
        stockValue: warehousesTable.stockValue,
        active: warehousesTable.active,
      })
      .from(warehousesTable)
      .where(eq(warehousesTable.tenantId, REDBRICK_TENANT_ID))
      .orderBy(warehousesTable.name),
  ]);

  res.json(
    GetInventorySummaryResponse.parse({
      totalItems: products.length,
      lowStockItems: products.filter(
        (product) => product.stockOnHand <= product.reorderLevel,
      ).length,
      stockValue: warehouses.reduce(
        (total, warehouse) => total + Number(warehouse.stockValue ?? 0),
        0,
      ),
      products,
      warehouses,
    }),
  );
});

router.get("/inventory/balances", async (_req, res): Promise<void> => {
  const balances = await db.select({
    productId: productsTable.id, productName: productsTable.name,
    productSku: productsTable.sku, productUnit: productsTable.unit,
    warehouseId: warehousesTable.id, warehouseName: warehousesTable.name,
    quantity: inventoryBalancesTable.quantity, averageCost: inventoryBalancesTable.averageCost,
  }).from(inventoryBalancesTable)
    .innerJoin(productsTable, eq(productsTable.id, inventoryBalancesTable.productId))
    .innerJoin(warehousesTable, eq(warehousesTable.id, inventoryBalancesTable.warehouseId))
    .where(and(
      eq(inventoryBalancesTable.tenantId, REDBRICK_TENANT_ID),
      sql`${inventoryBalancesTable.quantity} > 0`,
    )).orderBy(productsTable.name, warehousesTable.name);
  res.json(ListInventoryBalancesResponse.parse(balances));
});

router.get("/inventory/movements", async (_req, res): Promise<void> => {
  const rows = await db
    .select({ id: inventoryMovementsTable.id })
    .from(inventoryMovementsTable)
    .where(eq(inventoryMovementsTable.tenantId, REDBRICK_TENANT_ID))
    .orderBy(desc(inventoryMovementsTable.createdAt))
    .limit(50);

  const movements = await Promise.all(rows.map((row) => movementResponse(row.id)));
  res.json(ListInventoryMovementsResponse.parse(movements));
});

router.post("/inventory/movements", async (req, res): Promise<void> => {
  const parsed = CreateInventoryMovementBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const input = parsed.data;
  const actorProfileId = res.locals.profileId as string | undefined;
  const result = await db.transaction(async (tx) => {
    const [product] = await tx
      .select()
      .from(productsTable)
      .where(
        and(
          eq(productsTable.id, input.productId),
          eq(productsTable.tenantId, REDBRICK_TENANT_ID),
        ),
      )
      .limit(1)
      .for("update");
    const [warehouse] = await tx
      .select()
      .from(warehousesTable)
      .where(
        and(
          eq(warehousesTable.id, input.warehouseId),
          eq(warehousesTable.tenantId, REDBRICK_TENANT_ID),
        ),
      )
      .limit(1);
    const [settings] = await tx
      .select()
      .from(tenantSettingsTable)
      .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID))
      .limit(1);

    if (!product || !warehouse) {
      return { error: "Product or warehouse not found", status: 404 as const };
    }
    if (!warehouse.active) {
      return { error: "This warehouse is inactive. Reactivate it before recording stock movements.", status: 409 as const };
    }

    const signedQuantity =
      Number(input.quantity) * movementSign(input.movementType);
    const [balance] = await tx
      .select()
      .from(inventoryBalancesTable)
      .where(
        and(
          eq(inventoryBalancesTable.tenantId, REDBRICK_TENANT_ID),
          eq(inventoryBalancesTable.productId, input.productId),
          eq(inventoryBalancesTable.warehouseId, input.warehouseId),
        ),
      )
      .limit(1)
      .for("update");
    const currentAtWarehouse = Number(balance?.quantity ?? 0);
    const currentTotal = Number(product.stockOnHand);

    if (
      signedQuantity < 0 &&
      (currentAtWarehouse + signedQuantity < 0 ||
        currentTotal + signedQuantity < 0) &&
      !settings?.negativeInventoryEnabled
    ) {
      return {
        error: "Movement would take stock below zero at this warehouse",
        status: 409 as const,
      };
    }

    const [created] = await tx
      .insert(inventoryMovementsTable)
      .values({
        tenantId: REDBRICK_TENANT_ID,
        productId: input.productId,
        warehouseId: input.warehouseId,
        movementType: input.movementType,
        quantity: input.quantity,
        unitCost: input.unitCost,
        reference: input.reference,
        reason: input.reason ?? "",
        actorProfileId,
      })
      .returning({ id: inventoryMovementsTable.id });

    await tx
      .update(productsTable)
      .set({
        stockOnHand: sql`${productsTable.stockOnHand} + ${signedQuantity}`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(productsTable.id, input.productId),
          eq(productsTable.tenantId, REDBRICK_TENANT_ID),
        ),
      );

    if (balance) {
      await tx
        .update(inventoryBalancesTable)
        .set({
          quantity: sql`${inventoryBalancesTable.quantity} + ${signedQuantity}`,
          averageCost: input.unitCost || balance.averageCost,
          updatedAt: new Date(),
        })
        .where(eq(inventoryBalancesTable.id, balance.id));
    } else {
      await tx.insert(inventoryBalancesTable).values({
        tenantId: REDBRICK_TENANT_ID,
        productId: input.productId,
        warehouseId: input.warehouseId,
        quantity: signedQuantity,
        averageCost: input.unitCost,
      });
    }

    await tx
      .update(warehousesTable)
      .set({
        stockValue: sql`${warehousesTable.stockValue} + ${signedQuantity * Number(input.unitCost)}`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(warehousesTable.id, input.warehouseId),
          eq(warehousesTable.tenantId, REDBRICK_TENANT_ID),
        ),
      );

    await tx.insert(activityItemsTable).values({
      tenantId: REDBRICK_TENANT_ID,
      type: "stock",
      title: `${product.name} stock ${signedQuantity >= 0 ? "increased" : "reduced"}`,
      description: `${Math.abs(Number(input.quantity))} ${product.unit} · ${warehouse.name}`,
      amount: Number(input.quantity) * Number(input.unitCost),
      actor: "Workspace member",
    });
    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID,
      actorId: actorProfileId,
      action: "inventory.movement.created",
      entityType: "inventory_movement",
      entityId: created.id,
      afterValue: {
        productId: input.productId,
        warehouseId: input.warehouseId,
        movementType: input.movementType,
        quantity: input.quantity,
        signedQuantity,
        reference: input.reference,
        reason: input.reason,
      },
    });

    return { id: created.id };
  });

  if ("error" in result) {
    res.status(result.status ?? 500).json({ error: result.error });
    return;
  }

  res.status(201).json(
    CreateInventoryMovementResponse.parse(await movementResponse(result.id)),
  );
});

export default router;