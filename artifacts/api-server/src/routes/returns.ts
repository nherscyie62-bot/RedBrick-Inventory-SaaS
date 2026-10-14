import { createHash } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  CreateCustomerReturnBody, CreateCustomerReturnResponse,
  GetReturnableInvoicesResponse, ListCustomerReturnsResponse,
} from "@workspace/api-zod";
import {
  activityItemsTable, auditLogsTable, customerReturnLinesTable, customerReturnsTable,
  customersTable, db, defectiveInventoryBalancesTable, inventoryBalancesTable,
  inventoryMovementsTable, invoiceLinesTable, invoicesTable, productsTable,
  profilesTable, tenantSettingsTable, warehousesTable,
} from "@workspace/db";
import { REDBRICK_TENANT_ID } from "../lib/tenant";
import { invoiceLineAmount, lineAmount, toUnits, unitsDecimal, unitsNumber, validCalendarDate } from "../lib/money";

const router: IRouter = Router();
const reasons = new Set(["wrong_item", "damaged", "quality_issue", "customer_changed_mind", "other"]);
const roundRatio = (value: bigint, part: bigint, whole: bigint) =>
  whole <= 0n ? 0n : (value * part + whole / 2n) / whole;

async function returnResponse(id: string) {
  const [entry] = await db.select({
    id: customerReturnsTable.id, number: customerReturnsTable.number,
    invoiceId: customerReturnsTable.invoiceId, invoiceNumber: invoicesTable.number,
    customerId: customerReturnsTable.customerId, customerName: customersTable.name,
    warehouseName: warehousesTable.name, returnDate: customerReturnsTable.returnDate,
    reason: customerReturnsTable.reason, notes: customerReturnsTable.notes,
    subtotal: customerReturnsTable.subtotal, creditAmount: customerReturnsTable.creditAmount,
    status: customerReturnsTable.status, actor: profilesTable.name, createdAt: customerReturnsTable.createdAt,
  }).from(customerReturnsTable)
    .innerJoin(invoicesTable, eq(invoicesTable.id, customerReturnsTable.invoiceId))
    .innerJoin(customersTable, eq(customersTable.id, customerReturnsTable.customerId))
    .innerJoin(warehousesTable, eq(warehousesTable.id, invoicesTable.warehouseId))
    .leftJoin(profilesTable, eq(profilesTable.id, customerReturnsTable.actorProfileId))
    .where(and(eq(customerReturnsTable.id, id), eq(customerReturnsTable.tenantId, REDBRICK_TENANT_ID))).limit(1);
  if (!entry) return null;
  const lines = await db.select({
    id: customerReturnLinesTable.id, invoiceLineId: customerReturnLinesTable.invoiceLineId,
    productId: customerReturnLinesTable.productId, productName: productsTable.name,
    description: invoiceLinesTable.description, quantity: customerReturnLinesTable.quantity,
    disposition: customerReturnLinesTable.disposition, unitPrice: customerReturnLinesTable.unitPrice,
    grossAmount: customerReturnLinesTable.grossAmount,
  }).from(customerReturnLinesTable)
    .innerJoin(invoiceLinesTable, eq(invoiceLinesTable.id, customerReturnLinesTable.invoiceLineId))
    .innerJoin(productsTable, eq(productsTable.id, customerReturnLinesTable.productId))
    .where(eq(customerReturnLinesTable.returnId, id));
  return { ...entry, actor: entry.actor ?? "Workspace member", lines };
}

router.get("/returns/eligible-invoices", async (_req, res): Promise<void> => {
  const invoices = await db.select({
    id: invoicesTable.id, number: invoicesTable.number, customerId: invoicesTable.customerId,
    customerName: customersTable.name, warehouseName: warehousesTable.name,
    issueDate: invoicesTable.issueDate, total: invoicesTable.total,
  }).from(invoicesTable)
    .innerJoin(customersTable, eq(customersTable.id, invoicesTable.customerId))
    .innerJoin(warehousesTable, eq(warehousesTable.id, invoicesTable.warehouseId))
    .where(and(eq(invoicesTable.tenantId, REDBRICK_TENANT_ID), inArray(invoicesTable.status, ["issued", "partially_paid", "paid", "overdue"])))
    .orderBy(desc(invoicesTable.issueDate));
  const invoiceIds = invoices.map((invoice) => invoice.id);
  if (invoiceIds.length === 0) { res.json([]); return; }
  const [lines, previous] = await Promise.all([
    db.select({
      id: invoiceLinesTable.id, invoiceId: invoiceLinesTable.invoiceId,
      productId: invoiceLinesTable.productId, productName: productsTable.name,
      description: invoiceLinesTable.description, quantity: invoiceLinesTable.quantity,
      unitPrice: invoiceLinesTable.unitPrice,
    }).from(invoiceLinesTable).innerJoin(productsTable, eq(productsTable.id, invoiceLinesTable.productId))
      .where(inArray(invoiceLinesTable.invoiceId, invoiceIds)),
    db.select({
      invoiceId: customerReturnsTable.invoiceId, invoiceLineId: customerReturnLinesTable.invoiceLineId,
      quantity: customerReturnLinesTable.quantity,
    }).from(customerReturnLinesTable).innerJoin(customerReturnsTable, eq(customerReturnsTable.id, customerReturnLinesTable.returnId))
      .where(and(eq(customerReturnsTable.tenantId, REDBRICK_TENANT_ID), eq(customerReturnsTable.status, "posted"))),
  ]);
  const returnedByLine = new Map<string, bigint>();
  for (const row of previous) returnedByLine.set(row.invoiceLineId, (returnedByLine.get(row.invoiceLineId) ?? 0n) + toUnits(row.quantity));
  const linesByInvoice = new Map<string, typeof lines>();
  for (const line of lines) {
    const returned = returnedByLine.get(line.id) ?? 0n;
    const remain = toUnits(line.quantity) - returned;
    if (remain <= 0n) continue;
    const collection = linesByInvoice.get(line.invoiceId) ?? [];
    collection.push(line);
    linesByInvoice.set(line.invoiceId, collection);
  }
  res.json(GetReturnableInvoicesResponse.parse(invoices.flatMap((invoice) => {
    const eligibleLines = (linesByInvoice.get(invoice.id) ?? []).map((line) => ({
      invoiceLineId: line.id, productId: line.productId, productName: line.productName,
      description: line.description, quantity: line.quantity,
      returnedQuantity: unitsNumber(returnedByLine.get(line.id) ?? 0n),
      returnableQuantity: unitsNumber(toUnits(line.quantity) - (returnedByLine.get(line.id) ?? 0n)),
      unitPrice: line.unitPrice,
    }));
    return eligibleLines.length ? [{ ...invoice, lines: eligibleLines }] : [];
  })));
});

router.get("/returns", async (_req, res): Promise<void> => {
  const rows = await db.select({ id: customerReturnsTable.id }).from(customerReturnsTable)
    .where(eq(customerReturnsTable.tenantId, REDBRICK_TENANT_ID))
    .orderBy(desc(customerReturnsTable.returnDate), desc(customerReturnsTable.createdAt));
  const items = await Promise.all(rows.map((row) => returnResponse(row.id)));
  res.json(ListCustomerReturnsResponse.parse(items.filter(Boolean)));
});

router.post("/returns", async (req, res): Promise<void> => {
  const parsed = CreateCustomerReturnBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const input = parsed.data;
  if (!validCalendarDate(input.returnDate) || !reasons.has(input.reason)) {
    res.status(400).json({ error: "Choose a valid return date and reason" }); return;
  }
  if (new Set(input.lines.map((line) => line.invoiceLineId)).size !== input.lines.length) {
    res.status(400).json({ error: "Return an invoice line once per return and choose one stock disposition" }); return;
  }
  let returnLines: { invoiceLineId: string; quantity: bigint; disposition: string }[];
  try {
    returnLines = input.lines.map((line) => ({
      invoiceLineId: line.invoiceLineId, quantity: toUnits(line.quantity), disposition: line.disposition,
    })).sort((a, b) => a.invoiceLineId.localeCompare(b.invoiceLineId));
  } catch (error) {
    res.status(400).json({ error: (error as Error).message }); return;
  }
  const fingerprint = createHash("sha256").update(JSON.stringify({
    invoiceId: input.invoiceId, returnDate: input.returnDate, reason: input.reason,
    notes: input.notes.trim(), lines: returnLines.map((line) => ({
      invoiceLineId: line.invoiceLineId, quantity: unitsDecimal(line.quantity), disposition: line.disposition,
    })),
  })).digest("hex");

  const result = await db.transaction(async (tx) => {
    const [settings] = await tx.select().from(tenantSettingsTable)
      .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID)).limit(1).for("update");
    if (!settings) return { error: "Tenant configuration is missing", status: 409 };
    const [existing] = await tx.select().from(customerReturnsTable).where(and(
      eq(customerReturnsTable.tenantId, REDBRICK_TENANT_ID), eq(customerReturnsTable.idempotencyKey, input.idempotencyKey),
    )).limit(1);
    if (existing) return existing.requestFingerprint === fingerprint
      ? { id: existing.id }
      : { error: "This idempotency key was already used for a different return", status: 409 };

    const [invoice] = await tx.select().from(invoicesTable).where(and(
      eq(invoicesTable.id, input.invoiceId), eq(invoicesTable.tenantId, REDBRICK_TENANT_ID),
    )).limit(1).for("update");
    if (!invoice || !["issued", "partially_paid", "paid", "overdue"].includes(invoice.status)) {
      return { error: "Returns must reference an issued invoice", status: 409 };
    }
    const invoiceLines = await tx.select().from(invoiceLinesTable).where(eq(invoiceLinesTable.invoiceId, invoice.id))
      .orderBy(invoiceLinesTable.id).for("update");
    const invoiceLineById = new Map(invoiceLines.map((line) => [line.id, line]));
    const requestedIds = returnLines.map((line) => line.invoiceLineId);
    const prior = await tx.select({
      invoiceLineId: customerReturnLinesTable.invoiceLineId, quantity: customerReturnLinesTable.quantity,
      grossAmount: customerReturnLinesTable.grossAmount,
    }).from(customerReturnLinesTable).innerJoin(customerReturnsTable, eq(customerReturnsTable.id, customerReturnLinesTable.returnId))
      .where(and(eq(customerReturnsTable.tenantId, REDBRICK_TENANT_ID), eq(customerReturnsTable.invoiceId, invoice.id), eq(customerReturnsTable.status, "posted")));
    const returnedQty = new Map<string, bigint>();
    const returnedGross = new Map<string, bigint>();
    for (const row of prior) {
      returnedQty.set(row.invoiceLineId, (returnedQty.get(row.invoiceLineId) ?? 0n) + toUnits(row.quantity));
      returnedGross.set(row.invoiceLineId, (returnedGross.get(row.invoiceLineId) ?? 0n) + toUnits(row.grossAmount));
    }
    const postedLines: {
      source: typeof invoiceLines[number];
      quantity: bigint;
      disposition: string;
      grossAmount: bigint;
    }[] = [];
    for (const line of returnLines) {
      const source = invoiceLineById.get(line.invoiceLineId);
      if (!source) return { error: "A return line is not part of this invoice", status: 400 };
      const previouslyReturned = returnedQty.get(source.id) ?? 0n;
      const remainingQty = toUnits(source.quantity) - previouslyReturned;
      if (line.quantity > remainingQty) return { error: `Return quantity exceeds the remaining quantity for ${source.description}`, status: 409 };
      const remainingGross = toUnits(source.lineTotal) - (returnedGross.get(source.id) ?? 0n);
      const gross = line.quantity === remainingQty
        ? remainingGross
        : invoiceLineAmount(unitsNumber(line.quantity), source.unitPrice);
      if (gross > remainingGross) return { error: "Return value exceeds the invoice line value", status: 409 };
      postedLines.push({ source, quantity: line.quantity, disposition: line.disposition, grossAmount: gross });
    }

    const grossUnits = postedLines.reduce((sum, line) => sum + line.grossAmount, 0n);
    const originalSubtotal = toUnits(invoice.subtotal);
    const originalDiscount = toUnits(invoice.discountAmount);
    const originalTax = toUnits(invoice.taxAmount);
    const returnedDiscount = roundRatio(originalDiscount, grossUnits, originalSubtotal);
    const discountedBase = originalSubtotal - originalDiscount;
    const returnNet = grossUnits - returnedDiscount;
    const returnedTax = roundRatio(originalTax, returnNet, discountedBase);
    let creditUnits = returnNet + returnedTax;
    const allReturned = invoiceLines.every((source) =>
      (returnedQty.get(source.id) ?? 0n) + (postedLines.find((line) => line.source.id === source.id)?.quantity ?? 0n) >= toUnits(source.quantity));
    const remainingInvoiceCredit = toUnits(invoice.total) - toUnits(invoice.creditedAmount);
    if (allReturned) creditUnits = remainingInvoiceCredit;
    if (creditUnits < 0n || creditUnits > remainingInvoiceCredit) {
      return { error: "The credit exceeds the remaining invoice value", status: 409 };
    }
    const productIds = [...new Set(postedLines.map((line) => line.source.productId))].sort();
    const costs = new Map<string, bigint>();
    for (const productId of productIds) {
      await tx.select({ id: productsTable.id }).from(productsTable).where(and(
        eq(productsTable.id, productId), eq(productsTable.tenantId, REDBRICK_TENANT_ID),
      )).limit(1).for("update");
      const sold = await tx.select({
        quantity: inventoryMovementsTable.quantity, unitCost: inventoryMovementsTable.unitCost,
      }).from(inventoryMovementsTable).where(and(
        eq(inventoryMovementsTable.tenantId, REDBRICK_TENANT_ID),
        eq(inventoryMovementsTable.productId, productId),
        eq(inventoryMovementsTable.warehouseId, invoice.warehouseId),
        eq(inventoryMovementsTable.reference, invoice.number),
        eq(inventoryMovementsTable.movementType, "stock_out"),
      ));
      const soldQty = sold.reduce((sum, row) => sum + toUnits(row.quantity), 0n);
      const costValue = sold.reduce((sum, row) => sum + lineAmount(row.quantity, row.unitCost), 0n);
      costs.set(productId, soldQty > 0n ? (costValue + soldQty / 2n) / soldQty : 0n);
    }
    const [warehouse] = await tx.select().from(warehousesTable).where(and(
      eq(warehousesTable.id, invoice.warehouseId), eq(warehousesTable.tenantId, REDBRICK_TENANT_ID),
    )).limit(1).for("update");
    if (!warehouse) return { error: "The invoice warehouse no longer exists", status: 409 };
    const [customer] = await tx.select().from(customersTable).where(and(
      eq(customersTable.id, invoice.customerId), eq(customersTable.tenantId, REDBRICK_TENANT_ID),
    )).limit(1).for("update");
    if (!customer) return { error: "The invoice customer no longer exists", status: 409 };

    const [count] = await tx.select({ value: sql<number>`count(*)::int` }).from(customerReturnsTable)
      .where(eq(customerReturnsTable.tenantId, REDBRICK_TENANT_ID));
    const number = `RET-${String(count.value + 1).padStart(5, "0")}`;
    const [created] = await tx.insert(customerReturnsTable).values({
      tenantId: REDBRICK_TENANT_ID, invoiceId: invoice.id, customerId: invoice.customerId,
      number, returnDate: input.returnDate, reason: input.reason, notes: input.notes.trim(),
      subtotal: unitsNumber(grossUnits), creditAmount: unitsNumber(creditUnits), status: "posted",
      idempotencyKey: input.idempotencyKey, requestFingerprint: fingerprint,
      actorProfileId: res.locals.profileId as string,
    }).returning({ id: customerReturnsTable.id });
    for (const line of postedLines) {
      await tx.insert(customerReturnLinesTable).values({
        returnId: created.id, invoiceLineId: line.source.id, productId: line.source.productId,
        quantity: unitsNumber(line.quantity), disposition: line.disposition,
        unitPrice: line.source.unitPrice, grossAmount: unitsNumber(line.grossAmount),
      });
    }
    for (const productId of productIds) {
      const items = postedLines.filter((line) => line.source.productId === productId);
      const cost = costs.get(productId) ?? 0n;
      const sellableQty = items.filter((line) => line.disposition === "resellable").reduce((sum, line) => sum + line.quantity, 0n);
      const defectiveQty = items.filter((line) => line.disposition === "defective").reduce((sum, line) => sum + line.quantity, 0n);
      if (sellableQty > 0n) {
        const [balance] = await tx.select().from(inventoryBalancesTable).where(and(
          eq(inventoryBalancesTable.tenantId, REDBRICK_TENANT_ID),
          eq(inventoryBalancesTable.productId, productId), eq(inventoryBalancesTable.warehouseId, invoice.warehouseId),
        )).limit(1).for("update");
        const oldQty = toUnits(balance?.quantity ?? 0);
        const oldCost = toUnits(balance?.averageCost ?? 0);
        const nextAvgCost = (oldQty * oldCost + sellableQty * cost + (oldQty + sellableQty) / 2n) / (oldQty + sellableQty);
        await tx.update(productsTable).set({ stockOnHand: sql`${productsTable.stockOnHand} + ${unitsDecimal(sellableQty)}`, updatedAt: new Date() })
          .where(and(eq(productsTable.id, productId), eq(productsTable.tenantId, REDBRICK_TENANT_ID)));
        if (balance) {
          await tx.update(inventoryBalancesTable).set({
            quantity: sql`${inventoryBalancesTable.quantity} + ${unitsDecimal(sellableQty)}`,
            averageCost: unitsNumber(nextAvgCost), updatedAt: new Date(),
          }).where(eq(inventoryBalancesTable.id, balance.id));
        } else {
          await tx.insert(inventoryBalancesTable).values({
            tenantId: REDBRICK_TENANT_ID, productId, warehouseId: invoice.warehouseId,
            quantity: unitsNumber(sellableQty), averageCost: unitsNumber(cost),
          });
        }
        await tx.insert(inventoryMovementsTable).values({
          tenantId: REDBRICK_TENANT_ID, productId, warehouseId: invoice.warehouseId,
          movementType: "stock_in", quantity: unitsNumber(sellableQty), unitCost: unitsNumber(cost),
          reference: number, reason: "Resellable customer return", actorProfileId: res.locals.profileId as string,
        });
      }
      if (defectiveQty > 0n) {
        const [balance] = await tx.select().from(defectiveInventoryBalancesTable).where(and(
          eq(defectiveInventoryBalancesTable.tenantId, REDBRICK_TENANT_ID),
          eq(defectiveInventoryBalancesTable.productId, productId), eq(defectiveInventoryBalancesTable.warehouseId, invoice.warehouseId),
        )).limit(1).for("update");
        const oldQty = toUnits(balance?.quantity ?? 0);
        const oldCost = toUnits(balance?.averageCost ?? 0);
        const nextAvgCost = (oldQty * oldCost + defectiveQty * cost + (oldQty + defectiveQty) / 2n) / (oldQty + defectiveQty);
        if (balance) {
          await tx.update(defectiveInventoryBalancesTable).set({
            quantity: sql`${defectiveInventoryBalancesTable.quantity} + ${unitsDecimal(defectiveQty)}`,
            averageCost: unitsNumber(nextAvgCost), updatedAt: new Date(),
          }).where(eq(defectiveInventoryBalancesTable.id, balance.id));
        } else {
          await tx.insert(defectiveInventoryBalancesTable).values({
            tenantId: REDBRICK_TENANT_ID, productId, warehouseId: invoice.warehouseId,
            quantity: unitsNumber(defectiveQty), averageCost: unitsNumber(cost),
          });
        }
        await tx.insert(inventoryMovementsTable).values({
          tenantId: REDBRICK_TENANT_ID, productId, warehouseId: invoice.warehouseId,
          movementType: "defective_in", quantity: unitsNumber(defectiveQty), unitCost: unitsNumber(cost),
          reference: number, reason: "Quarantined defective customer return", actorProfileId: res.locals.profileId as string,
        });
      }
      const returnedValue = lineAmount(unitsNumber(sellableQty + defectiveQty), unitsNumber(cost));
      if (returnedValue > 0n) {
        await tx.update(warehousesTable).set({
          stockValue: sql`${warehousesTable.stockValue} + ${unitsDecimal(returnedValue)}`, updatedAt: new Date(),
        }).where(eq(warehousesTable.id, invoice.warehouseId));
      }
    }
    const credited = toUnits(invoice.creditedAmount) + creditUnits;
    const openUnits = toUnits(invoice.total) - toUnits(invoice.amountPaid) - credited;
    const invoiceStatus = openUnits <= 0n ? "paid" :
      (toUnits(invoice.amountPaid) + credited > 0n ? "partially_paid" : "issued");
    await tx.update(invoicesTable).set({
      creditedAmount: unitsNumber(credited), status: invoiceStatus, updatedAt: new Date(),
    }).where(eq(invoicesTable.id, invoice.id));
    await tx.update(customersTable).set({
      outstandingBalance: sql`${customersTable.outstandingBalance} - ${unitsDecimal(creditUnits)}`,
      updatedAt: new Date(),
    }).where(eq(customersTable.id, customer.id));
    await tx.insert(activityItemsTable).values({
      tenantId: REDBRICK_TENANT_ID, type: "return", title: `${number} posted`,
      description: `${customer.name} · ${invoice.number}`, amount: unitsNumber(creditUnits), actor: "Workspace member",
    });
    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID, actorId: res.locals.profileId as string,
      action: "return.posted", entityType: "customer_return", entityId: created.id,
      afterValue: { invoiceId: invoice.id, invoiceNumber: invoice.number, creditAmount: unitsDecimal(creditUnits), lines: postedLines.map((line) => ({
        invoiceLineId: line.source.id, quantity: unitsDecimal(line.quantity), disposition: line.disposition,
      })) },
    });
    return { id: created.id };
  });
  if ("error" in result) { res.status(result.status ?? 400).json({ error: result.error }); return; }
  res.status(201).json(CreateCustomerReturnResponse.parse(await returnResponse(result.id)));
});

export default router;
