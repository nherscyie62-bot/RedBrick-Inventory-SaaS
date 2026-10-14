import { createHash } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  CreatePromotionBody, CreatePromotionResponse, ListPromotionsResponse,
  ReversePromotionBody, ReversePromotionParams, ReversePromotionResponse,
} from "@workspace/api-zod";
import {
  activityItemsTable, auditLogsTable, db, inventoryBalancesTable,
  inventoryMovementsTable, productsTable, profilesTable, promotionLinesTable,
  promotionsTable, tenantSettingsTable, warehousesTable,
} from "@workspace/db";
import { REDBRICK_TENANT_ID } from "../lib/tenant";
import { lineAmount, toUnits, unitsDecimal, unitsNumber, validCalendarDate } from "../lib/money";

const router: IRouter = Router();
const reverserProfile = alias(profilesTable, "promotion_reverser");

async function promotionResponse(id: string) {
  const [entry] = await db.select({
    id: promotionsTable.id, number: promotionsTable.number, name: promotionsTable.name,
    destination: promotionsTable.destination, campaignDate: promotionsTable.campaignDate,
    notes: promotionsTable.notes, status: promotionsTable.status, totalCost: promotionsTable.totalCost,
    actor: profilesTable.name, createdAt: promotionsTable.createdAt,
    reversalReason: promotionsTable.reversalReason, reversedBy: reverserProfile.name,
    reversedAt: promotionsTable.reversedAt,
  }).from(promotionsTable).leftJoin(profilesTable, eq(profilesTable.id, promotionsTable.actorProfileId))
    .leftJoin(reverserProfile, eq(reverserProfile.id, promotionsTable.reversedByProfileId))
    .where(and(eq(promotionsTable.id, id), eq(promotionsTable.tenantId, REDBRICK_TENANT_ID))).limit(1);
  if (!entry) return null;
  const lines = await db.select({
    id: promotionLinesTable.id, productId: promotionLinesTable.productId,
    productName: productsTable.name, warehouseId: promotionLinesTable.warehouseId,
    warehouseName: warehousesTable.name, quantity: promotionLinesTable.quantity,
    unitCost: promotionLinesTable.unitCost, totalCost: promotionLinesTable.totalCost,
  }).from(promotionLinesTable).innerJoin(productsTable, eq(productsTable.id, promotionLinesTable.productId))
    .innerJoin(warehousesTable, eq(warehousesTable.id, promotionLinesTable.warehouseId))
    .where(eq(promotionLinesTable.promotionId, id));
  return {
    ...entry, actor: entry.actor ?? "Workspace member", reversedBy: entry.reversedBy ?? null,
    reversedAt: entry.reversedAt?.toISOString() ?? null,
    createdAt: entry.createdAt.toISOString(), lines,
  };
}

router.get("/promotions", async (_req, res): Promise<void> => {
  const rows = await db.select({ id: promotionsTable.id }).from(promotionsTable)
    .where(eq(promotionsTable.tenantId, REDBRICK_TENANT_ID))
    .orderBy(desc(promotionsTable.campaignDate), desc(promotionsTable.createdAt));
  const items = await Promise.all(rows.map((row) => promotionResponse(row.id)));
  res.json(ListPromotionsResponse.parse(items.filter(Boolean)));
});

router.post("/promotions", async (req, res): Promise<void> => {
  const parsed = CreatePromotionBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const input = parsed.data;
  if (!input.name.trim() || !validCalendarDate(input.campaignDate)) {
    res.status(400).json({ error: "Enter a campaign name and valid date" }); return;
  }
  let groups: { productId: string; warehouseId: string; quantity: bigint }[];
  try {
    const grouped = new Map<string, { productId: string; warehouseId: string; quantity: bigint }>();
    for (const line of input.lines) {
      const key = `${line.productId}:${line.warehouseId}`;
      const current = grouped.get(key) ?? { productId: line.productId, warehouseId: line.warehouseId, quantity: 0n };
      current.quantity += toUnits(line.quantity);
      grouped.set(key, current);
    }
    groups = [...grouped.values()].sort((a, b) =>
      a.productId.localeCompare(b.productId) || a.warehouseId.localeCompare(b.warehouseId));
  } catch (error) {
    res.status(400).json({ error: (error as Error).message }); return;
  }
  const fingerprint = createHash("sha256").update(JSON.stringify({
    name: input.name.trim(), destination: input.destination.trim(), campaignDate: input.campaignDate,
    notes: input.notes.trim(), lines: groups.map((line) => ({ ...line, quantity: unitsDecimal(line.quantity) })),
  })).digest("hex");
  const result = await db.transaction(async (tx) => {
    const [settings] = await tx.select().from(tenantSettingsTable)
      .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID)).limit(1).for("update");
    if (!settings) return { error: "Tenant configuration is missing", status: 409 };
    const [existing] = await tx.select().from(promotionsTable).where(and(
      eq(promotionsTable.tenantId, REDBRICK_TENANT_ID), eq(promotionsTable.idempotencyKey, input.idempotencyKey),
    )).limit(1);
    if (existing) return existing.requestFingerprint === fingerprint
      ? { id: existing.id }
      : { error: "This idempotency key was already used for another campaign", status: 409 };
    const productIds = [...new Set(groups.map((line) => line.productId))].sort();
    const warehouseIds = [...new Set(groups.map((line) => line.warehouseId))].sort();
    const products = await tx.select().from(productsTable).where(and(
      eq(productsTable.tenantId, REDBRICK_TENANT_ID), inArray(productsTable.id, productIds),
      eq(productsTable.status, "active"),
    )).orderBy(productsTable.id).for("update");
    if (products.length !== productIds.length) return { error: "Choose active products in this workspace", status: 400 };
    const warehouses = await tx.select().from(warehousesTable).where(and(
      eq(warehousesTable.tenantId, REDBRICK_TENANT_ID), inArray(warehousesTable.id, warehouseIds),
      eq(warehousesTable.active, true),
    )).orderBy(warehousesTable.id);
    if (warehouses.length !== warehouseIds.length) return { error: "Choose active warehouses in this workspace", status: 400 };
    const balances = await tx.select().from(inventoryBalancesTable).where(and(
      eq(inventoryBalancesTable.tenantId, REDBRICK_TENANT_ID),
      inArray(inventoryBalancesTable.productId, productIds), inArray(inventoryBalancesTable.warehouseId, warehouseIds),
    )).orderBy(inventoryBalancesTable.productId, inventoryBalancesTable.warehouseId).for("update");
    const balanceByLocation = new Map(balances.map((balance) => [`${balance.productId}:${balance.warehouseId}`, balance]));
    for (const line of groups) {
      const balance = balanceByLocation.get(`${line.productId}:${line.warehouseId}`);
      if (!balance || line.quantity > toUnits(balance.quantity)) {
        const product = products.find((item) => item.id === line.productId);
        return { error: `Insufficient stock for ${product?.name ?? "a selected product"}`, status: 409 };
      }
    }
    const lockedWarehouses = await tx.select().from(warehousesTable).where(and(
      eq(warehousesTable.tenantId, REDBRICK_TENANT_ID), inArray(warehousesTable.id, warehouseIds),
    )).orderBy(warehousesTable.id).for("update");
    const warehouseById = new Map(lockedWarehouses.map((warehouse) => [warehouse.id, warehouse]));
    const productById = new Map(products.map((product) => [product.id, product]));
    const costByLine = new Map<string, bigint>();
    let totalCost = 0n;
    for (const line of groups) {
      const balance = balanceByLocation.get(`${line.productId}:${line.warehouseId}`)!;
      const unitCost = toUnits(balance.averageCost);
      const cost = lineAmount(unitsNumber(line.quantity), unitsNumber(unitCost));
      costByLine.set(`${line.productId}:${line.warehouseId}`, unitCost);
      totalCost += cost;
    }
    const [count] = await tx.select({ value: sql<number>`count(*)::int` }).from(promotionsTable)
      .where(eq(promotionsTable.tenantId, REDBRICK_TENANT_ID));
    const number = `PRM-${String(count.value + 1).padStart(5, "0")}`;
    const [created] = await tx.insert(promotionsTable).values({
      tenantId: REDBRICK_TENANT_ID, number, name: input.name.trim(),
      destination: input.destination.trim(), campaignDate: input.campaignDate,
      notes: input.notes.trim(), totalCost: unitsNumber(totalCost),
      idempotencyKey: input.idempotencyKey, requestFingerprint: fingerprint,
      actorProfileId: res.locals.profileId as string,
    }).returning({ id: promotionsTable.id });
    const stockByProduct = new Map<string, bigint>();
    const costByWarehouse = new Map<string, bigint>();
    for (const line of groups) {
      const unitCost = costByLine.get(`${line.productId}:${line.warehouseId}`)!;
      const balance = balanceByLocation.get(`${line.productId}:${line.warehouseId}`)!;
      const lineCost = lineAmount(unitsNumber(line.quantity), unitsNumber(unitCost));
      stockByProduct.set(line.productId, (stockByProduct.get(line.productId) ?? 0n) + line.quantity);
      costByWarehouse.set(line.warehouseId, (costByWarehouse.get(line.warehouseId) ?? 0n) + lineCost);
      await tx.update(inventoryBalancesTable).set({
        quantity: sql`${inventoryBalancesTable.quantity} - ${unitsDecimal(line.quantity)}`,
        updatedAt: new Date(),
      }).where(eq(inventoryBalancesTable.id, balance.id));
      await tx.insert(promotionLinesTable).values({
        promotionId: created.id, productId: line.productId, warehouseId: line.warehouseId,
        quantity: unitsNumber(line.quantity), unitCost: unitsNumber(unitCost), totalCost: unitsNumber(lineCost),
      });
      await tx.insert(inventoryMovementsTable).values({
        tenantId: REDBRICK_TENANT_ID, productId: line.productId, warehouseId: line.warehouseId,
        movementType: "stock_out", quantity: unitsNumber(line.quantity), unitCost: unitsNumber(unitCost),
        reference: number, reason: `Promotional distribution: ${input.name.trim()}`,
        actorProfileId: res.locals.profileId as string,
      });
    }
    for (const [productId, quantity] of stockByProduct) {
      await tx.update(productsTable).set({
        stockOnHand: sql`${productsTable.stockOnHand} - ${unitsDecimal(quantity)}`, updatedAt: new Date(),
      }).where(eq(productsTable.id, productId));
    }
    for (const [warehouseId, value] of costByWarehouse) {
      await tx.update(warehousesTable).set({
        stockValue: sql`${warehousesTable.stockValue} - ${unitsDecimal(value)}`, updatedAt: new Date(),
      }).where(eq(warehousesTable.id, warehouseId));
    }
    const actor = (await tx.select({ name: profilesTable.name }).from(profilesTable)
      .where(eq(profilesTable.id, res.locals.profileId as string)).limit(1))[0]?.name ?? "Workspace member";
    await tx.insert(activityItemsTable).values({
      tenantId: REDBRICK_TENANT_ID, type: "promotion", title: `${number} posted`,
      description: `${input.name.trim()} · ${input.destination.trim()}`,
      amount: unitsNumber(totalCost), actor,
    });
    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID, actorId: res.locals.profileId as string,
      action: "promotion.posted", entityType: "promotion", entityId: created.id,
      afterValue: { number, name: input.name.trim(), destination: input.destination.trim(), totalCost: unitsDecimal(totalCost), lines: groups },
    });
    return { id: created.id };
  });
  if ("error" in result) { res.status(result.status ?? 400).json({ error: result.error }); return; }
  res.status(201).json(CreatePromotionResponse.parse(await promotionResponse(result.id)));
});

router.post("/promotions/:promotionId/reverse", async (req, res): Promise<void> => {
  const params = ReversePromotionParams.safeParse(req.params);
  const body = ReversePromotionBody.safeParse(req.body);
  if (!params.success || !body.success || !body.data.reason.trim()) {
    res.status(400).json({ error: "Enter a reason for reversing this promotion" }); return;
  }
  const result = await db.transaction(async (tx) => {
    const [promotion] = await tx.select().from(promotionsTable).where(and(
      eq(promotionsTable.id, params.data.promotionId), eq(promotionsTable.tenantId, REDBRICK_TENANT_ID),
    )).limit(1).for("update");
    if (!promotion) return { error: "Promotion not found", status: 404 };
    if (promotion.status === "reversed") return { id: promotion.id };
    if (promotion.status !== "posted") return { error: "Only posted promotions can be reversed", status: 409 };
    const lines = await tx.select().from(promotionLinesTable).where(eq(promotionLinesTable.promotionId, promotion.id))
      .orderBy(promotionLinesTable.productId, promotionLinesTable.warehouseId).for("update");
    const productIds = [...new Set(lines.map((line) => line.productId))].sort();
    const warehouseIds = [...new Set(lines.map((line) => line.warehouseId))].sort();
    const products = await tx.select().from(productsTable).where(and(
      eq(productsTable.tenantId, REDBRICK_TENANT_ID), inArray(productsTable.id, productIds),
    )).orderBy(productsTable.id).for("update");
    if (products.length !== productIds.length) return { error: "A product no longer exists", status: 409 };
    const balances = await tx.select().from(inventoryBalancesTable).where(and(
      eq(inventoryBalancesTable.tenantId, REDBRICK_TENANT_ID),
      inArray(inventoryBalancesTable.productId, productIds), inArray(inventoryBalancesTable.warehouseId, warehouseIds),
    )).orderBy(inventoryBalancesTable.productId, inventoryBalancesTable.warehouseId).for("update");
    const balanceByLocation = new Map(balances.map((balance) => [`${balance.productId}:${balance.warehouseId}`, balance]));
    const warehouses = await tx.select().from(warehousesTable).where(and(
      eq(warehousesTable.tenantId, REDBRICK_TENANT_ID), inArray(warehousesTable.id, warehouseIds),
    )).orderBy(warehousesTable.id).for("update");
    if (warehouses.length !== warehouseIds.length) return { error: "A warehouse no longer exists", status: 409 };
    const qtyByProduct = new Map<string, bigint>();
    const valueByWarehouse = new Map<string, bigint>();
    for (const line of lines) {
      const key = `${line.productId}:${line.warehouseId}`;
      const quantity = toUnits(line.quantity);
      const unitCost = toUnits(line.unitCost);
      const balance = balanceByLocation.get(key);
      if (balance) {
        const oldQty = toUnits(balance.quantity);
        const oldCost = toUnits(balance.averageCost);
        const newQty = oldQty + quantity;
        const newCost = newQty > 0n
          ? (oldQty * oldCost + quantity * unitCost + newQty / 2n) / newQty : unitCost;
        await tx.update(inventoryBalancesTable).set({
          quantity: sql`${inventoryBalancesTable.quantity} + ${unitsDecimal(quantity)}`,
          averageCost: unitsNumber(newCost), updatedAt: new Date(),
        }).where(eq(inventoryBalancesTable.id, balance.id));
      } else {
        await tx.insert(inventoryBalancesTable).values({
          tenantId: REDBRICK_TENANT_ID, productId: line.productId, warehouseId: line.warehouseId,
          quantity: unitsNumber(quantity), averageCost: unitsNumber(unitCost),
        });
      }
      qtyByProduct.set(line.productId, (qtyByProduct.get(line.productId) ?? 0n) + quantity);
      const value = lineAmount(unitsNumber(quantity), unitsNumber(unitCost));
      valueByWarehouse.set(line.warehouseId, (valueByWarehouse.get(line.warehouseId) ?? 0n) + value);
      await tx.insert(inventoryMovementsTable).values({
        tenantId: REDBRICK_TENANT_ID, productId: line.productId, warehouseId: line.warehouseId,
        movementType: "stock_in", quantity: unitsNumber(quantity), unitCost: unitsNumber(unitCost),
        reference: `${promotion.number}-REV`, reason: `Promotion reversal: ${body.data.reason.trim()}`,
        actorProfileId: res.locals.profileId as string,
      });
    }
    for (const [productId, quantity] of qtyByProduct) {
      await tx.update(productsTable).set({
        stockOnHand: sql`${productsTable.stockOnHand} + ${unitsDecimal(quantity)}`, updatedAt: new Date(),
      }).where(eq(productsTable.id, productId));
    }
    for (const [warehouseId, value] of valueByWarehouse) {
      await tx.update(warehousesTable).set({
        stockValue: sql`${warehousesTable.stockValue} + ${unitsDecimal(value)}`, updatedAt: new Date(),
      }).where(eq(warehousesTable.id, warehouseId));
    }
    const reason = body.data.reason.trim();
    const now = new Date();
    await tx.update(promotionsTable).set({
      status: "reversed", reversalReason: reason,
      reversedByProfileId: res.locals.profileId as string, reversedAt: now,
    }).where(eq(promotionsTable.id, promotion.id));
    await tx.insert(activityItemsTable).values({
      tenantId: REDBRICK_TENANT_ID, type: "promotion.reversal", title: `${promotion.number} reversed`,
      description: reason, amount: promotion.totalCost, actor: "Workspace member",
    });
    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID, actorId: res.locals.profileId as string,
      action: "promotion.reversed", entityType: "promotion", entityId: promotion.id,
      beforeValue: { status: "posted" }, afterValue: { status: "reversed", reason },
    });
    return { id: promotion.id };
  });
  if ("error" in result) { res.status(result.status ?? 400).json({ error: result.error }); return; }
  res.json(ReversePromotionResponse.parse(await promotionResponse(result.id)));
});

export default router;
