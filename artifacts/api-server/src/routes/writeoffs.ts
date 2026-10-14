import { createHash } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  ApproveWriteoffParams, ApproveWriteoffResponse, CreateWriteoffBody,
  CreateWriteoffResponse, ListDefectiveStockResponse, ListWriteoffsResponse,
  RejectWriteoffBody, RejectWriteoffParams, RejectWriteoffResponse,
  ReverseWriteoffBody, ReverseWriteoffParams, ReverseWriteoffResponse,
} from "@workspace/api-zod";
import {
  activityItemsTable, auditLogsTable, db, defectiveInventoryBalancesTable,
  inventoryBalancesTable, inventoryMovementsTable, productsTable, profilesTable,
  storageUploadsTable, tenantSettingsTable, warehousesTable, writeoffAttachmentsTable,
  writeoffLinesTable, writeoffsTable,
} from "@workspace/db";
import { REDBRICK_TENANT_ID } from "../lib/tenant";
import { lineAmount, toUnits, unitsDecimal, unitsNumber, validCalendarDate } from "../lib/money";

const router: IRouter = Router();
const reasons = new Set(["damaged", "expired", "obsolete", "missing", "other"]);
const approverProfile = alias(profilesTable, "writeoff_approver");
const rejectorProfile = alias(profilesTable, "writeoff_rejector");
const reverserProfile = alias(profilesTable, "writeoff_reverser");

async function writeoffResponse(id: string) {
  const [entry] = await db.select({
    id: writeoffsTable.id, number: writeoffsTable.number, warehouseId: writeoffsTable.warehouseId,
    warehouseName: warehousesTable.name, status: writeoffsTable.status, reason: writeoffsTable.reason,
    notes: writeoffsTable.notes, rejectionReason: writeoffsTable.rejectionReason,
    totalCost: writeoffsTable.totalCost, requestedBy: profilesTable.name,
    approvedBy: approverProfile.name, approvedAt: writeoffsTable.approvedAt,
    rejectedBy: rejectorProfile.name, rejectedAt: writeoffsTable.rejectedAt,
    reversalReason: writeoffsTable.reversalReason, reversedBy: reverserProfile.name,
    reversedAt: writeoffsTable.reversedAt, createdAt: writeoffsTable.createdAt,
  }).from(writeoffsTable).innerJoin(warehousesTable, eq(warehousesTable.id, writeoffsTable.warehouseId))
    .innerJoin(profilesTable, eq(profilesTable.id, writeoffsTable.requestedByProfileId))
    .leftJoin(approverProfile, eq(approverProfile.id, writeoffsTable.approvedByProfileId))
    .leftJoin(rejectorProfile, eq(rejectorProfile.id, writeoffsTable.rejectedByProfileId))
    .leftJoin(reverserProfile, eq(reverserProfile.id, writeoffsTable.reversedByProfileId))
    .where(and(eq(writeoffsTable.id, id), eq(writeoffsTable.tenantId, REDBRICK_TENANT_ID))).limit(1);
  if (!entry) return null;
  const lines = await db.select({
    id: writeoffLinesTable.id, productId: writeoffLinesTable.productId,
    productName: productsTable.name, inventoryCondition: writeoffLinesTable.inventoryCondition,
    quantity: writeoffLinesTable.quantity, unitCost: writeoffLinesTable.unitCost,
  }).from(writeoffLinesTable).innerJoin(productsTable, eq(productsTable.id, writeoffLinesTable.productId))
    .where(eq(writeoffLinesTable.writeoffId, id));
  const attachments = await db.select({
    id: writeoffAttachmentsTable.id, uploadId: storageUploadsTable.id,
    fileName: storageUploadsTable.fileName, contentType: storageUploadsTable.contentType,
    sizeBytes: storageUploadsTable.sizeBytes, objectPath: storageUploadsTable.objectPath,
  }).from(writeoffAttachmentsTable)
    .innerJoin(storageUploadsTable, eq(storageUploadsTable.id, writeoffAttachmentsTable.uploadId))
    .where(eq(writeoffAttachmentsTable.writeoffId, id));
  return {
    ...entry, approvedBy: entry.approvedBy ?? null, rejectedBy: entry.rejectedBy ?? null,
    reversedBy: entry.reversedBy ?? null,
    approvedAt: entry.approvedAt?.toISOString() ?? null,
    rejectedAt: entry.rejectedAt?.toISOString() ?? null,
    reversedAt: entry.reversedAt?.toISOString() ?? null,
    createdAt: entry.createdAt.toISOString(), lines, attachments,
  };
}

router.get("/writeoffs/defective-stock", async (_req, res): Promise<void> => {
  const rows = await db.select({
    productId: productsTable.id, productName: productsTable.name,
    warehouseId: warehousesTable.id, warehouseName: warehousesTable.name,
    quantity: defectiveInventoryBalancesTable.quantity, averageCost: defectiveInventoryBalancesTable.averageCost,
  }).from(defectiveInventoryBalancesTable)
    .innerJoin(productsTable, eq(productsTable.id, defectiveInventoryBalancesTable.productId))
    .innerJoin(warehousesTable, eq(warehousesTable.id, defectiveInventoryBalancesTable.warehouseId))
    .where(and(
      eq(defectiveInventoryBalancesTable.tenantId, REDBRICK_TENANT_ID),
      sql`${defectiveInventoryBalancesTable.quantity} > 0`,
    )).orderBy(productsTable.name, warehousesTable.name);
  res.json(ListDefectiveStockResponse.parse(rows));
});

router.get("/writeoffs", async (_req, res): Promise<void> => {
  const rows = await db.select({ id: writeoffsTable.id }).from(writeoffsTable)
    .where(eq(writeoffsTable.tenantId, REDBRICK_TENANT_ID))
    .orderBy(desc(writeoffsTable.createdAt));
  const items = await Promise.all(rows.map((row) => writeoffResponse(row.id)));
  res.json(ListWriteoffsResponse.parse(items.filter(Boolean)));
});

router.post("/writeoffs", async (req, res): Promise<void> => {
  const parsed = CreateWriteoffBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const input = parsed.data;
  if (!reasons.has(input.reason) || new Set(input.uploadIds).size !== input.uploadIds.length) {
    res.status(400).json({ error: "Choose a valid reason and attach each evidence file once" }); return;
  }
  const grouped = new Map<string, { productId: string; inventoryCondition: string; quantity: bigint }>();
  try {
    for (const line of input.lines) {
      if (line.inventoryCondition !== "sellable" && line.inventoryCondition !== "defective") {
        res.status(400).json({ error: "Choose sellable or defective stock for every line" }); return;
      }
      const key = `${line.productId}:${line.inventoryCondition}`;
      const current = grouped.get(key) ?? { productId: line.productId, inventoryCondition: line.inventoryCondition, quantity: 0n };
      current.quantity += toUnits(line.quantity);
      grouped.set(key, current);
    }
  } catch (error) {
    res.status(400).json({ error: (error as Error).message }); return;
  }
  const lines = [...grouped.values()].sort((a, b) =>
    a.productId.localeCompare(b.productId) || a.inventoryCondition.localeCompare(b.inventoryCondition));
  const fingerprint = createHash("sha256").update(JSON.stringify({
    warehouseId: input.warehouseId, reason: input.reason, notes: input.notes.trim(),
    lines: lines.map((line) => ({ ...line, quantity: unitsDecimal(line.quantity) })),
    uploadIds: [...input.uploadIds].sort(),
  })).digest("hex");
  const result = await db.transaction(async (tx) => {
    const [settings] = await tx.select().from(tenantSettingsTable)
      .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID)).limit(1).for("update");
    if (!settings) return { error: "Tenant configuration is missing", status: 409 };
    const [existing] = await tx.select().from(writeoffsTable).where(and(
      eq(writeoffsTable.tenantId, REDBRICK_TENANT_ID), eq(writeoffsTable.idempotencyKey, input.idempotencyKey),
    )).limit(1);
    if (existing) return existing.requestFingerprint === fingerprint
      ? { id: existing.id }
      : { error: "This idempotency key was already used for another request", status: 409 };
    const [warehouse] = await tx.select().from(warehousesTable).where(and(
      eq(warehousesTable.id, input.warehouseId), eq(warehousesTable.tenantId, REDBRICK_TENANT_ID),
      eq(warehousesTable.active, true),
    )).limit(1);
    if (!warehouse) return { error: "Choose an active warehouse", status: 400 };
    const uploadIds = [...input.uploadIds].sort();
    const uploads = await tx.select().from(storageUploadsTable).where(and(
      eq(storageUploadsTable.tenantId, REDBRICK_TENANT_ID),
      eq(storageUploadsTable.uploadedByProfileId, res.locals.profileId as string),
      eq(storageUploadsTable.status, "ready"),
      inArray(storageUploadsTable.id, uploadIds),
    )).orderBy(storageUploadsTable.id).for("update");
    if (uploads.length !== uploadIds.length || uploads.length < 1 || uploads.length > 5) {
      return { error: "Attach 1–5 verified documents that you uploaded", status: 400 };
    }
    const productIds = [...new Set(lines.map((line) => line.productId))].sort();
    const products = await tx.select().from(productsTable).where(and(
      eq(productsTable.tenantId, REDBRICK_TENANT_ID), inArray(productsTable.id, productIds),
    )).orderBy(productsTable.id).for("update");
    if (products.length !== productIds.length) return { error: "A selected product no longer exists", status: 409 };
    for (const line of lines) {
      const [balance] = line.inventoryCondition === "sellable"
        ? await tx.select().from(inventoryBalancesTable).where(and(
          eq(inventoryBalancesTable.tenantId, REDBRICK_TENANT_ID), eq(inventoryBalancesTable.productId, line.productId),
          eq(inventoryBalancesTable.warehouseId, input.warehouseId),
        )).limit(1).for("update")
        : await tx.select().from(defectiveInventoryBalancesTable).where(and(
          eq(defectiveInventoryBalancesTable.tenantId, REDBRICK_TENANT_ID), eq(defectiveInventoryBalancesTable.productId, line.productId),
          eq(defectiveInventoryBalancesTable.warehouseId, input.warehouseId),
        )).limit(1).for("update");
      if (line.quantity > toUnits(balance?.quantity ?? 0)) {
        return { error: `Insufficient ${line.inventoryCondition} stock to submit this write-off`, status: 409 };
      }
    }
    const [count] = await tx.select({ value: sql<number>`count(*)::int` }).from(writeoffsTable)
      .where(eq(writeoffsTable.tenantId, REDBRICK_TENANT_ID));
    const [created] = await tx.insert(writeoffsTable).values({
      tenantId: REDBRICK_TENANT_ID, number: `WOF-${String(count.value + 1).padStart(5, "0")}`,
      warehouseId: input.warehouseId, reason: input.reason, notes: input.notes.trim(),
      idempotencyKey: input.idempotencyKey, requestFingerprint: fingerprint,
      requestedByProfileId: res.locals.profileId as string,
    }).returning({ id: writeoffsTable.id });
    for (const line of lines) await tx.insert(writeoffLinesTable).values({
      writeoffId: created.id, productId: line.productId,
      inventoryCondition: line.inventoryCondition, quantity: unitsNumber(line.quantity),
    });
    for (const upload of uploads) {
      await tx.insert(writeoffAttachmentsTable).values({ writeoffId: created.id, uploadId: upload.id });
      await tx.update(storageUploadsTable).set({ status: "used" }).where(eq(storageUploadsTable.id, upload.id));
    }
    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID, actorId: res.locals.profileId as string,
      action: "writeoff.requested", entityType: "writeoff", entityId: created.id,
      afterValue: { number: `WOF-${String(count.value + 1).padStart(5, "0")}`, reason: input.reason, lines },
    });
    return { id: created.id };
  });
  if ("error" in result) { res.status(result.status ?? 400).json({ error: result.error }); return; }
  res.status(201).json(CreateWriteoffResponse.parse(await writeoffResponse(result.id)));
});

router.post("/writeoffs/:writeoffId/approve", async (req, res): Promise<void> => {
  const parsed = ApproveWriteoffParams.safeParse(req.params);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const result = await db.transaction(async (tx) => {
    const [writeoff] = await tx.select().from(writeoffsTable).where(and(
      eq(writeoffsTable.id, parsed.data.writeoffId), eq(writeoffsTable.tenantId, REDBRICK_TENANT_ID),
    )).limit(1).for("update");
    if (!writeoff) return { error: "Write-off not found", status: 404 };
    if (writeoff.status === "posted") return { id: writeoff.id };
    if (writeoff.status !== "pending_approval") return { error: "Only pending write-offs can be approved", status: 409 };
    const lines = await tx.select().from(writeoffLinesTable).where(eq(writeoffLinesTable.writeoffId, writeoff.id))
      .orderBy(writeoffLinesTable.productId, writeoffLinesTable.inventoryCondition).for("update");
    const productIds = [...new Set(lines.map((line) => line.productId))].sort();
    const products = await tx.select().from(productsTable).where(and(
      eq(productsTable.tenantId, REDBRICK_TENANT_ID), inArray(productsTable.id, productIds),
    )).orderBy(productsTable.id).for("update");
    if (products.length !== productIds.length) return { error: "A selected product no longer exists", status: 409 };
    const sellable = await tx.select().from(inventoryBalancesTable).where(and(
      eq(inventoryBalancesTable.tenantId, REDBRICK_TENANT_ID),
      eq(inventoryBalancesTable.warehouseId, writeoff.warehouseId), inArray(inventoryBalancesTable.productId, productIds),
    )).orderBy(inventoryBalancesTable.productId).for("update");
    const defective = await tx.select().from(defectiveInventoryBalancesTable).where(and(
      eq(defectiveInventoryBalancesTable.tenantId, REDBRICK_TENANT_ID),
      eq(defectiveInventoryBalancesTable.warehouseId, writeoff.warehouseId), inArray(defectiveInventoryBalancesTable.productId, productIds),
    )).orderBy(defectiveInventoryBalancesTable.productId).for("update");
    const sellableByProduct = new Map(sellable.map((balance) => [balance.productId, balance]));
    const defectiveByProduct = new Map(defective.map((balance) => [balance.productId, balance]));
    for (const line of lines) {
      const balance = line.inventoryCondition === "sellable" ? sellableByProduct.get(line.productId) : defectiveByProduct.get(line.productId);
      if (!balance || toUnits(line.quantity) > toUnits(balance.quantity)) {
        return { error: `Insufficient ${line.inventoryCondition} stock for ${line.productId}; no stock was changed`, status: 409 };
      }
    }
    const [warehouse] = await tx.select().from(warehousesTable).where(and(
      eq(warehousesTable.id, writeoff.warehouseId), eq(warehousesTable.tenantId, REDBRICK_TENANT_ID),
    )).limit(1).for("update");
    if (!warehouse) return { error: "The selected warehouse no longer exists", status: 409 };
    const productById = new Map(products.map((product) => [product.id, product]));
    const profileResult = await tx.select({ name: profilesTable.name }).from(profilesTable)
      .where(eq(profilesTable.id, res.locals.profileId as string)).limit(1);
    const actorName = profileResult[0]?.name ?? "Workspace member";
    let totalCost = 0n;
    const movements: { lineId: string; cost: bigint; value: bigint }[] = [];
    for (const line of lines) {
      const balance = line.inventoryCondition === "sellable" ? sellableByProduct.get(line.productId)! : defectiveByProduct.get(line.productId)!;
      const quantity = toUnits(line.quantity);
      const cost = toUnits(balance.averageCost);
      const value = lineAmount(unitsNumber(quantity), unitsNumber(cost));
      totalCost += value;
      movements.push({ lineId: line.id, cost, value });
      if (line.inventoryCondition === "sellable") {
        await tx.update(inventoryBalancesTable).set({
          quantity: sql`${inventoryBalancesTable.quantity} - ${unitsDecimal(quantity)}`, updatedAt: new Date(),
        }).where(eq(inventoryBalancesTable.id, balance.id));
        await tx.update(productsTable).set({
          stockOnHand: sql`${productsTable.stockOnHand} - ${unitsDecimal(quantity)}`, updatedAt: new Date(),
        }).where(eq(productsTable.id, line.productId));
      } else {
        await tx.update(defectiveInventoryBalancesTable).set({
          quantity: sql`${defectiveInventoryBalancesTable.quantity} - ${unitsDecimal(quantity)}`, updatedAt: new Date(),
        }).where(eq(defectiveInventoryBalancesTable.id, balance.id));
      }
      await tx.update(writeoffLinesTable).set({ unitCost: unitsNumber(cost) }).where(eq(writeoffLinesTable.id, line.id));
      await tx.insert(inventoryMovementsTable).values({
        tenantId: REDBRICK_TENANT_ID, productId: line.productId, warehouseId: writeoff.warehouseId,
        movementType: line.inventoryCondition === "sellable" ? "stock_out" : "defective_out",
        quantity: unitsNumber(quantity), unitCost: unitsNumber(cost), reference: writeoff.number,
        reason: `Write-off approved: ${writeoff.reason}`, actorProfileId: res.locals.profileId as string,
      });
    }
    await tx.update(warehousesTable).set({
      stockValue: sql`${warehousesTable.stockValue} - ${unitsDecimal(totalCost)}`, updatedAt: new Date(),
    }).where(eq(warehousesTable.id, warehouse.id));
    await tx.update(writeoffsTable).set({
      status: "posted", totalCost: unitsNumber(totalCost),
      approvedByProfileId: res.locals.profileId as string, approvedAt: new Date(), updatedAt: new Date(),
    }).where(eq(writeoffsTable.id, writeoff.id));
    await tx.insert(activityItemsTable).values({
      tenantId: REDBRICK_TENANT_ID, type: "writeoff", title: `${writeoff.number} approved`,
      description: `${warehouse.name} · ${writeoff.reason}`, amount: unitsNumber(totalCost), actor: actorName,
    });
    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID, actorId: res.locals.profileId as string,
      action: "writeoff.approved", entityType: "writeoff", entityId: writeoff.id,
      beforeValue: { status: "pending_approval" },
      afterValue: { status: "posted", totalCost: unitsDecimal(totalCost), lines: lines.map((line, index) => ({
        lineId: line.id, productId: line.productId, quantity: unitsDecimal(toUnits(line.quantity)),
        inventoryCondition: line.inventoryCondition, unitCost: unitsDecimal(movements[index].cost),
      })) },
    });
    return { id: writeoff.id };
  });
  if ("error" in result) { res.status(result.status ?? 400).json({ error: result.error }); return; }
  res.json(ApproveWriteoffResponse.parse(await writeoffResponse(result.id)));
});

router.post("/writeoffs/:writeoffId/reject", async (req, res): Promise<void> => {
  const params = RejectWriteoffParams.safeParse(req.params);
  const body = RejectWriteoffBody.safeParse(req.body);
  if (!params.success || !body.success || !body.data.reason.trim()) {
    res.status(400).json({ error: "Enter a reason for rejecting this write-off" }); return;
  }
  const result = await db.transaction(async (tx) => {
    const [writeoff] = await tx.select().from(writeoffsTable).where(and(
      eq(writeoffsTable.id, params.data.writeoffId), eq(writeoffsTable.tenantId, REDBRICK_TENANT_ID),
    )).limit(1).for("update");
    if (!writeoff) return { error: "Write-off not found", status: 404 };
    if (writeoff.status === "rejected") return { id: writeoff.id };
    if (writeoff.status !== "pending_approval") return { error: "Only pending write-offs can be rejected", status: 409 };
    const now = new Date();
    const reason = body.data.reason.trim();
    await tx.update(writeoffsTable).set({
      status: "rejected", rejectionReason: reason,
      rejectedByProfileId: res.locals.profileId as string, rejectedAt: now, updatedAt: now,
    }).where(eq(writeoffsTable.id, writeoff.id));
    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID, actorId: res.locals.profileId as string,
      action: "writeoff.rejected", entityType: "writeoff", entityId: writeoff.id,
      beforeValue: { status: "pending_approval" }, afterValue: { status: "rejected", reason },
    });
    const actor = (await tx.select({ name: profilesTable.name }).from(profilesTable)
      .where(eq(profilesTable.id, res.locals.profileId as string)).limit(1))[0]?.name ?? "Workspace member";
    await tx.insert(activityItemsTable).values({
      tenantId: REDBRICK_TENANT_ID, type: "writeoff", title: `${writeoff.number} rejected`,
      description: reason, actor,
    });
    return { id: writeoff.id };
  });
  if ("error" in result) { res.status(result.status ?? 400).json({ error: result.error }); return; }
  res.json(RejectWriteoffResponse.parse(await writeoffResponse(result.id)));
});

router.post("/writeoffs/:writeoffId/reverse", async (req, res): Promise<void> => {
  const params = ReverseWriteoffParams.safeParse(req.params);
  const body = ReverseWriteoffBody.safeParse(req.body);
  if (!params.success || !body.success || !body.data.reason.trim()) {
    res.status(400).json({ error: "Enter a reason for reversing this write-off" }); return;
  }
  const result = await db.transaction(async (tx) => {
    const [writeoff] = await tx.select().from(writeoffsTable).where(and(
      eq(writeoffsTable.id, params.data.writeoffId), eq(writeoffsTable.tenantId, REDBRICK_TENANT_ID),
    )).limit(1).for("update");
    if (!writeoff) return { error: "Write-off not found", status: 404 };
    if (writeoff.status === "reversed") return { id: writeoff.id };
    if (writeoff.status !== "posted") return { error: "Only posted write-offs can be reversed", status: 409 };
    const lines = await tx.select().from(writeoffLinesTable).where(eq(writeoffLinesTable.writeoffId, writeoff.id))
      .orderBy(writeoffLinesTable.productId, writeoffLinesTable.inventoryCondition).for("update");
    const productIds = [...new Set(lines.map((line) => line.productId))].sort();
    const products = await tx.select().from(productsTable).where(and(
      eq(productsTable.tenantId, REDBRICK_TENANT_ID), inArray(productsTable.id, productIds),
    )).orderBy(productsTable.id).for("update");
    if (products.length !== productIds.length) return { error: "A product no longer exists", status: 409 };
    const sellable = await tx.select().from(inventoryBalancesTable).where(and(
      eq(inventoryBalancesTable.tenantId, REDBRICK_TENANT_ID),
      eq(inventoryBalancesTable.warehouseId, writeoff.warehouseId), inArray(inventoryBalancesTable.productId, productIds),
    )).orderBy(inventoryBalancesTable.productId).for("update");
    const defective = await tx.select().from(defectiveInventoryBalancesTable).where(and(
      eq(defectiveInventoryBalancesTable.tenantId, REDBRICK_TENANT_ID),
      eq(defectiveInventoryBalancesTable.warehouseId, writeoff.warehouseId), inArray(defectiveInventoryBalancesTable.productId, productIds),
    )).orderBy(defectiveInventoryBalancesTable.productId).for("update");
    const sellableByProduct = new Map(sellable.map((balance) => [balance.productId, balance]));
    const defectiveByProduct = new Map(defective.map((balance) => [balance.productId, balance]));
    const [warehouse] = await tx.select().from(warehousesTable).where(and(
      eq(warehousesTable.id, writeoff.warehouseId), eq(warehousesTable.tenantId, REDBRICK_TENANT_ID),
    )).limit(1).for("update");
    if (!warehouse) return { error: "The write-off warehouse no longer exists", status: 409 };
    let totalCost = 0n;
    const sellableByProductQty = new Map<string, bigint>();
    for (const line of lines) {
      const quantity = toUnits(line.quantity);
      const unitCost = toUnits(line.unitCost);
      const value = lineAmount(unitsNumber(quantity), unitsNumber(unitCost));
      totalCost += value;
      if (line.inventoryCondition === "sellable") {
        const balance = sellableByProduct.get(line.productId);
        if (balance) {
          const oldQty = toUnits(balance.quantity);
          const oldCost = toUnits(balance.averageCost);
          const newQty = oldQty + quantity;
          const newCost = oldQty >= 0n
            ? (oldQty * oldCost + quantity * unitCost + newQty / 2n) / newQty : unitCost;
          await tx.update(inventoryBalancesTable).set({
            quantity: sql`${inventoryBalancesTable.quantity} + ${unitsDecimal(quantity)}`,
            averageCost: unitsNumber(newCost), updatedAt: new Date(),
          }).where(eq(inventoryBalancesTable.id, balance.id));
        } else {
          await tx.insert(inventoryBalancesTable).values({
            tenantId: REDBRICK_TENANT_ID, productId: line.productId, warehouseId: writeoff.warehouseId,
            quantity: unitsNumber(quantity), averageCost: unitsNumber(unitCost),
          });
        }
        sellableByProductQty.set(line.productId, (sellableByProductQty.get(line.productId) ?? 0n) + quantity);
      } else {
        const balance = defectiveByProduct.get(line.productId);
        if (balance) {
          const oldQty = toUnits(balance.quantity);
          const oldCost = toUnits(balance.averageCost);
          const newQty = oldQty + quantity;
          const newCost = (oldQty * oldCost + quantity * unitCost + newQty / 2n) / newQty;
          await tx.update(defectiveInventoryBalancesTable).set({
            quantity: sql`${defectiveInventoryBalancesTable.quantity} + ${unitsDecimal(quantity)}`,
            averageCost: unitsNumber(newCost), updatedAt: new Date(),
          }).where(eq(defectiveInventoryBalancesTable.id, balance.id));
        } else {
          await tx.insert(defectiveInventoryBalancesTable).values({
            tenantId: REDBRICK_TENANT_ID, productId: line.productId, warehouseId: writeoff.warehouseId,
            quantity: unitsNumber(quantity), averageCost: unitsNumber(unitCost),
          });
        }
      }
      await tx.insert(inventoryMovementsTable).values({
        tenantId: REDBRICK_TENANT_ID, productId: line.productId, warehouseId: writeoff.warehouseId,
        movementType: line.inventoryCondition === "sellable" ? "stock_in" : "defective_in",
        quantity: unitsNumber(quantity), unitCost: unitsNumber(unitCost),
        reference: `${writeoff.number}-REV`, reason: `Write-off reversal: ${body.data.reason.trim()}`,
        actorProfileId: res.locals.profileId as string,
      });
    }
    for (const [productId, quantity] of sellableByProductQty) {
      await tx.update(productsTable).set({
        stockOnHand: sql`${productsTable.stockOnHand} + ${unitsDecimal(quantity)}`, updatedAt: new Date(),
      }).where(eq(productsTable.id, productId));
    }
    await tx.update(warehousesTable).set({
      stockValue: sql`${warehousesTable.stockValue} + ${unitsDecimal(totalCost)}`, updatedAt: new Date(),
    }).where(eq(warehousesTable.id, warehouse.id));
    const reason = body.data.reason.trim();
    const now = new Date();
    await tx.update(writeoffsTable).set({
      status: "reversed", reversalReason: reason,
      reversedByProfileId: res.locals.profileId as string, reversedAt: now, updatedAt: now,
    }).where(eq(writeoffsTable.id, writeoff.id));
    await tx.insert(activityItemsTable).values({
      tenantId: REDBRICK_TENANT_ID, type: "writeoff.reversal", title: `${writeoff.number} reversed`,
      description: reason, amount: unitsNumber(totalCost), actor: "Workspace member",
    });
    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID, actorId: res.locals.profileId as string,
      action: "writeoff.reversed", entityType: "writeoff", entityId: writeoff.id,
      beforeValue: { status: "posted" }, afterValue: { status: "reversed", reason },
    });
    return { id: writeoff.id };
  });
  if ("error" in result) { res.status(result.status ?? 400).json({ error: result.error }); return; }
  res.json(ReverseWriteoffResponse.parse(await writeoffResponse(result.id)));
});

export default router;
