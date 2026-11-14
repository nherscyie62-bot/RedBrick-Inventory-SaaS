import { Router, type IRouter } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  CreateInvoiceBody,
  CreateInvoiceResponse,
  DeleteInvoiceDraftResponse,
  GetInvoiceParams,
  GetInvoiceResponse,
  ListInvoicesResponse,
  PostInvoiceParams,
  PostInvoiceResponse,
  UpdateInvoiceDraftBody,
  UpdateInvoiceDraftParams,
  UpdateInvoiceDraftResponse,
} from "@workspace/api-zod";
import {
  activityItemsTable,
  auditLogsTable,
  creditNoteApplicationsTable,
  customerReturnsTable,
  customersTable,
  db,
  inventoryBalancesTable,
  invoiceLinesTable,
  invoicesTable,
  invoiceTaxSnapshotsTable,
  paymentAllocationsTable,
  productsTable,
  tenantSettingsTable,
  warehousesTable,
  inventoryMovementsTable,
} from "@workspace/db";
import { MALO_TENANT_ID } from "../lib/tenant";
import { inclusiveTax } from "../lib/inclusiveTax";
import { invoiceLineAmount, lineAmount, toUnits, unitsDecimal, unitsNumber, validCalendarDate } from "../lib/money";
import { canManageWorkspaceSettings, canViewTaxAudit } from "../lib/workspacePermissions";

const router: IRouter = Router();

async function invoiceResponse(id: string) {
  const [invoice] = await db
    .select({
      id: invoicesTable.id,
      number: invoicesTable.number,
      customerId: invoicesTable.customerId,
      customerName: customersTable.name,
      warehouseId: invoicesTable.warehouseId,
      warehouseName: warehousesTable.name,
      status: invoicesTable.status,
      issueDate: invoicesTable.issueDate,
      dueDate: invoicesTable.dueDate,
      subtotal: invoicesTable.subtotal,
      discountAmount: invoicesTable.discountAmount,
      taxAmount: invoicesTable.taxAmount,
      taxInclusive: sql<boolean>`${invoiceTaxSnapshotsTable.invoiceId} IS NOT NULL`,
      total: invoicesTable.total,
      amountPaid: invoicesTable.amountPaid,
      creditedAmount: invoicesTable.creditedAmount,
      notes: invoicesTable.notes,
      createdAt: invoicesTable.createdAt,
    })
    .from(invoicesTable)
    .leftJoin(invoiceTaxSnapshotsTable, eq(invoiceTaxSnapshotsTable.invoiceId, invoicesTable.id))
    .innerJoin(customersTable, eq(customersTable.id, invoicesTable.customerId))
    .innerJoin(warehousesTable, eq(warehousesTable.id, invoicesTable.warehouseId))
    .where(
      and(
        eq(invoicesTable.id, id),
        eq(invoicesTable.tenantId, MALO_TENANT_ID),
      ),
    )
    .limit(1);

  if (!invoice) return null;

  const lines = await db
    .select({
      id: invoiceLinesTable.id,
      productId: invoiceLinesTable.productId,
      productName: productsTable.name,
      description: invoiceLinesTable.description,
      quantity: invoiceLinesTable.quantity,
      unitPrice: invoiceLinesTable.unitPrice,
      lineTotal: invoiceLinesTable.lineTotal,
    })
    .from(invoiceLinesTable)
    .innerJoin(productsTable, eq(productsTable.id, invoiceLinesTable.productId))
    .where(eq(invoiceLinesTable.invoiceId, id));

  const today = new Date().toISOString().slice(0, 10);
  const openBalance = toUnits(invoice.total) - toUnits(invoice.amountPaid) - toUnits(invoice.creditedAmount);
  const outstandingAmount = unitsNumber(openBalance > 0n ? openBalance : 0n);
  const status = ["draft", "cancelled"].includes(invoice.status) ? invoice.status
    : openBalance <= 0n ? "paid"
      : invoice.dueDate < today ? "overdue"
        : toUnits(invoice.amountPaid) + toUnits(invoice.creditedAmount) > 0n ? "partially_paid" : "issued";

  return { ...invoice, status, outstandingAmount, lines };
}

router.get("/invoices", async (_req, res): Promise<void> => {
  const rows = await db
    .select({ id: invoicesTable.id })
    .from(invoicesTable)
    .where(eq(invoicesTable.tenantId, MALO_TENANT_ID))
    .orderBy(desc(invoicesTable.createdAt));
  const invoices = await Promise.all(rows.map((row) => invoiceResponse(row.id)));
  res.json(ListInvoicesResponse.parse(invoices.filter(Boolean)));
});

router.get("/invoices/:invoiceId", async (req, res): Promise<void> => {
  const parsed = GetInvoiceParams.safeParse(req.params);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const invoice = await invoiceResponse(parsed.data.invoiceId);
  if (!invoice) { res.status(404).json({ error: "Invoice not found" }); return; }
  res.json(GetInvoiceResponse.parse(invoice));
});

// Owner-only internal audit data, deliberately separate from customer documents.
router.get("/invoices/:invoiceId/tax-audit", async (req, res): Promise<void> => {
  if (!canViewTaxAudit(String(res.locals.identityRole ?? ""))) {
    res.status(403).json({ error: "Only the workspace owner can view tax audit records" }); return;
  }
  const parsed = GetInvoiceParams.safeParse(req.params);
  if (!parsed.success) { res.status(400).json({ error: "Invalid invoice ID" }); return; }
  const [snapshot] = await db.select().from(invoiceTaxSnapshotsTable).where(and(
    eq(invoiceTaxSnapshotsTable.invoiceId, parsed.data.invoiceId),
    eq(invoiceTaxSnapshotsTable.tenantId, MALO_TENANT_ID),
  )).limit(1);
  res.setHeader("Cache-Control", "private, no-store");
  if (!snapshot) { res.status(404).json({ error: "No inclusive-tax snapshot exists for this legacy invoice" }); return; }
  res.json({ ...snapshot.breakdown, calculatedAt: snapshot.calculatedAt.toISOString() });
});

router.patch("/invoices/:invoiceId", async (req, res): Promise<void> => {
  const parsedParams = UpdateInvoiceDraftParams.safeParse(req.params);
  if (!parsedParams.success) {
    res.status(400).json({ error: parsedParams.error.message });
    return;
  }
  const parsedBody = UpdateInvoiceDraftBody.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ error: parsedBody.error.message });
    return;
  }

  const input = parsedBody.data;
  const issueDate = req.body.issueDate;
  const dueDate = req.body.dueDate;
  if (
    typeof issueDate !== "string" ||
    typeof dueDate !== "string" ||
    !validCalendarDate(issueDate) ||
    !validCalendarDate(dueDate)
  ) {
    res.status(400).json({ error: "Invoice dates must be valid calendar dates (YYYY-MM-DD)" });
    return;
  }
  if (dueDate < issueDate) {
    res.status(400).json({ error: "Due date cannot be before the issue date" });
    return;
  }

  const [customer, warehouse] = await Promise.all([
    db
      .select()
      .from(customersTable)
      .where(
        and(
          eq(customersTable.id, input.customerId),
          eq(customersTable.tenantId, MALO_TENANT_ID),
        ),
      )
      .limit(1),
    db
      .select()
      .from(warehousesTable)
      .where(
        and(
          eq(warehousesTable.id, input.warehouseId),
          eq(warehousesTable.tenantId, MALO_TENANT_ID),
        ),
      )
      .limit(1),
  ]);
  if (!customer[0] || !warehouse[0]) {
    res.status(404).json({ error: "Customer or warehouse not found" });
    return;
  }
  if (!warehouse[0].active) {
    res.status(409).json({ error: "Choose an active warehouse for the invoice draft" });
    return;
  }

  const products = await Promise.all(
    input.lines.map((line) =>
      db
        .select()
        .from(productsTable)
        .where(
          and(
            eq(productsTable.id, line.productId),
            eq(productsTable.tenantId, MALO_TENANT_ID),
          ),
        )
        .limit(1),
    ),
  );
  if (products.some((product) => !product[0])) {
    res.status(404).json({ error: "One or more products were not found" });
    return;
  }

  let lines: { productId: string; quantity: number; unitPrice: number; description: string; lineTotal: number }[];
  let subtotal: number;
  try {
    lines = input.lines.map((line, index) => ({
      ...line,
      description: products[index][0]!.name,
      lineTotal: unitsNumber(invoiceLineAmount(line.quantity, line.unitPrice)),
    }));
    subtotal = unitsNumber(lines.reduce((sum, line) => sum + toUnits(line.lineTotal), 0n));
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
    return;
  }
  let requestedDiscountUnits: bigint | undefined;
  try {
    if (input.discountAmount !== undefined) requestedDiscountUnits = toUnits(input.discountAmount);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
    return;
  }

  const result = await db.transaction(async (tx) => {
    const [invoice] = await tx
      .select()
      .from(invoicesTable)
      .where(
        and(
          eq(invoicesTable.id, parsedParams.data.invoiceId),
          eq(invoicesTable.tenantId, MALO_TENANT_ID),
        ),
      )
      .limit(1)
      .for("update");
    if (!invoice) return { error: "Invoice not found", status: 404 as const };
    if (invoice.status !== "draft") {
      return { error: "Only draft invoices can be edited. Posted invoices are locked.", status: 409 as const };
    }

    const discountUnits = requestedDiscountUnits ?? toUnits(invoice.discountAmount);
    if (discountUnits > toUnits(subtotal)) {
      return { error: "Invoice discount cannot exceed the updated subtotal", status: 400 as const };
    }
    const discountAmount = unitsNumber(discountUnits);
    if (issueDate < "2026-01-01") {
      return { error: "The current inclusive tax policy applies from 1 January 2026", status: 400 as const };
    }
    const totalUnits = toUnits(subtotal) - discountUnits;
    const total = unitsNumber(totalUnits);
    const taxBreakdown = inclusiveTax(total);
    const previousLines = await tx
      .select({
        productId: invoiceLinesTable.productId,
        quantity: invoiceLinesTable.quantity,
        unitPrice: invoiceLinesTable.unitPrice,
        lineTotal: invoiceLinesTable.lineTotal,
      })
      .from(invoiceLinesTable)
      .where(eq(invoiceLinesTable.invoiceId, invoice.id));
    const previouslySelectedProducts = new Set(previousLines.map((line) => line.productId));
    const newlyAddedInactiveProduct = products.some(
      (product, index) =>
        product[0]!.status !== "active" &&
        !previouslySelectedProducts.has(input.lines[index]!.productId),
    );
    if (newlyAddedInactiveProduct) {
      return { error: "Inactive products cannot be added to an invoice draft", status: 409 as const };
    }

    await tx
      .update(invoicesTable)
      .set({
        customerId: input.customerId,
        warehouseId: input.warehouseId,
        issueDate,
        dueDate,
        subtotal,
        discountAmount,
        // Inclusive tax is already in line prices, never added again.
        taxAmount: 0,
        total,
        notes: input.notes,
        updatedAt: new Date(),
      })
      .where(eq(invoicesTable.id, invoice.id));
    await tx.insert(invoiceTaxSnapshotsTable).values({
      invoiceId: invoice.id, tenantId: MALO_TENANT_ID, breakdown: taxBreakdown,
    }).onConflictDoUpdate({ target: invoiceTaxSnapshotsTable.invoiceId,
      set: { breakdown: taxBreakdown, calculatedAt: new Date() } });
    await tx.delete(invoiceLinesTable).where(eq(invoiceLinesTable.invoiceId, invoice.id));
    await tx.insert(invoiceLinesTable).values(
      lines.map((line) => ({
        invoiceId: invoice.id,
        productId: line.productId,
        description: line.description,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        lineTotal: line.lineTotal,
      })),
    );
    await tx.insert(auditLogsTable).values({
      tenantId: MALO_TENANT_ID,
      actorId: res.locals.profileId as string | undefined,
      action: "invoice.draft.updated",
      entityType: "invoice",
      entityId: invoice.id,
      beforeValue: {
        customerId: invoice.customerId,
        warehouseId: invoice.warehouseId,
        issueDate: invoice.issueDate,
        dueDate: invoice.dueDate,
        subtotal: invoice.subtotal,
        discountAmount: invoice.discountAmount,
        total: invoice.total,
        notes: invoice.notes,
        lines: previousLines,
      },
      afterValue: {
        customerId: input.customerId,
        warehouseId: input.warehouseId,
        issueDate,
        dueDate,
        subtotal,
        discountAmount,
        total,
        notes: input.notes,
        lines: lines.map(({ productId, quantity, unitPrice, lineTotal }) => ({
          productId,
          quantity,
          unitPrice,
          lineTotal,
        })),
        taxBreakdown,
      },
    });
    return { id: invoice.id };
  });

  if ("error" in result) {
    res.status(result.status ?? 500).json({ error: result.error });
    return;
  }
  const response = await invoiceResponse(result.id);
  if (!response) {
    res.status(404).json({ error: "Invoice not found" });
    return;
  }
  res.json(UpdateInvoiceDraftResponse.parse(response));
});

router.delete("/invoices/:invoiceId", async (req, res): Promise<void> => {
  if (!canManageWorkspaceSettings(String(res.locals.identityRole ?? ""))) {
    res.status(403).json({ error: "Only workspace owners and admins may delete invoice drafts" });
    return;
  }
  const parsed = GetInvoiceParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid invoice ID" });
    return;
  }

  const result = await db.transaction(async (tx) => {
    const [invoice] = await tx.select().from(invoicesTable).where(and(
      eq(invoicesTable.id, parsed.data.invoiceId),
      eq(invoicesTable.tenantId, MALO_TENANT_ID),
    )).limit(1).for("update");
    if (!invoice) return { error: "Invoice not found", status: 404 as const };
    if (invoice.status !== "draft") {
      return {
        error: "Only draft invoices can be deleted. Correct a posted invoice with a credit note and replacement invoice.",
        status: 409 as const,
      };
    }

    const [payments, credits, returns, lines, taxSnapshot] = await Promise.all([
      tx.select({ id: paymentAllocationsTable.id }).from(paymentAllocationsTable)
        .where(eq(paymentAllocationsTable.invoiceId, invoice.id)).limit(1),
      tx.select({ id: creditNoteApplicationsTable.id }).from(creditNoteApplicationsTable)
        .where(eq(creditNoteApplicationsTable.invoiceId, invoice.id)).limit(1),
      tx.select({ id: customerReturnsTable.id }).from(customerReturnsTable)
        .where(eq(customerReturnsTable.invoiceId, invoice.id)).limit(1),
      tx.select({
        productId: invoiceLinesTable.productId,
        quantity: invoiceLinesTable.quantity,
        unitPrice: invoiceLinesTable.unitPrice,
        lineTotal: invoiceLinesTable.lineTotal,
      }).from(invoiceLinesTable).where(eq(invoiceLinesTable.invoiceId, invoice.id)),
      tx.select().from(invoiceTaxSnapshotsTable)
        .where(eq(invoiceTaxSnapshotsTable.invoiceId, invoice.id)).limit(1),
    ]);
    if (payments.length || credits.length || returns.length) {
      return {
        error: "This invoice has linked payment, credit, or return history and cannot be deleted.",
        status: 409 as const,
      };
    }

    // Drafts have not moved stock or receivables. Keep an audit record before
    // removing the draft and its internal-only tax snapshot.
    await tx.delete(invoiceTaxSnapshotsTable)
      .where(eq(invoiceTaxSnapshotsTable.invoiceId, invoice.id));
    const [deleted] = await tx.delete(invoicesTable).where(and(
      eq(invoicesTable.id, invoice.id),
      eq(invoicesTable.tenantId, MALO_TENANT_ID),
    )).returning({ id: invoicesTable.id, number: invoicesTable.number });
    if (!deleted) return { error: "Invoice not found", status: 404 as const };

    await tx.insert(auditLogsTable).values({
      tenantId: MALO_TENANT_ID,
      actorId: res.locals.profileId as string | undefined,
      action: "invoice.draft.deleted",
      entityType: "invoice",
      entityId: invoice.id,
      beforeValue: {
        number: invoice.number,
        status: invoice.status,
        customerId: invoice.customerId,
        warehouseId: invoice.warehouseId,
        issueDate: invoice.issueDate,
        dueDate: invoice.dueDate,
        subtotal: invoice.subtotal,
        discountAmount: invoice.discountAmount,
        total: invoice.total,
        notes: invoice.notes,
        lines,
        taxBreakdown: taxSnapshot[0]?.breakdown ?? null,
      },
      afterValue: { deleted: true },
    });
    return deleted;
  });

  if ("error" in result) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json(DeleteInvoiceDraftResponse.parse(result));
});

router.post("/invoices", async (req, res): Promise<void> => {
  const parsed = CreateInvoiceBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const input = parsed.data;
  const issueDate: string = req.body.issueDate;
  const dueDate: string = req.body.dueDate;
  if (typeof issueDate !== "string" || typeof dueDate !== "string" ||
      !validCalendarDate(issueDate) || !validCalendarDate(dueDate)) {
    res.status(400).json({ error: "Invoice dates must be valid calendar dates (YYYY-MM-DD)" });
    return;
  }
  if (dueDate < issueDate) {
    res.status(400).json({ error: "Due date cannot be before the issue date" });
    return;
  }
  if (issueDate < "2026-01-01") {
    res.status(400).json({ error: "The current inclusive tax policy applies from 1 January 2026" });
    return;
  }
  const [customer, warehouse] = await Promise.all([
    db
      .select()
      .from(customersTable)
      .where(
        and(
          eq(customersTable.id, input.customerId),
          eq(customersTable.tenantId, MALO_TENANT_ID),
        ),
      )
      .limit(1),
    db
      .select()
      .from(warehousesTable)
      .where(
        and(
          eq(warehousesTable.id, input.warehouseId),
          eq(warehousesTable.tenantId, MALO_TENANT_ID),
        ),
      )
      .limit(1),
  ]);

  if (!customer[0] || !warehouse[0]) {
    res.status(404).json({ error: "Customer or warehouse not found" });
    return;
  }
  if (!warehouse[0].active) {
    res.status(409).json({ error: "Choose an active warehouse for the invoice" });
    return;
  }

  const products = await Promise.all(
    input.lines.map((line) =>
      db
        .select()
        .from(productsTable)
        .where(
          and(
            eq(productsTable.id, line.productId),
            eq(productsTable.tenantId, MALO_TENANT_ID),
          ),
        )
        .limit(1),
    ),
  );
  if (products.some((product) => !product[0])) {
    res.status(404).json({ error: "One or more products were not found" });
    return;
  }
  if (products.some((product) => product[0]!.status !== "active")) {
    res.status(409).json({ error: "Inactive products cannot be added to an invoice draft" });
    return;
  }

  let lines: { productId: string; quantity: number; unitPrice: number; description: string; lineTotal: number }[];
  let subtotal: number;
  try {
    lines = input.lines.map((line, index) => ({
      ...line, description: products[index][0]!.name,
      lineTotal: unitsNumber(invoiceLineAmount(line.quantity, line.unitPrice)),
    }));
    subtotal = unitsNumber(lines.reduce((sum, line) => sum + toUnits(line.lineTotal), 0n));
  } catch (error) {
    res.status(400).json({ error: (error as Error).message }); return;
  }
  const discountUnits = toUnits(input.discountAmount ?? 0);
  if (discountUnits > toUnits(subtotal)) {
    res.status(400).json({ error: "Invoice discount cannot exceed the subtotal" });
    return;
  }
  const discountAmount = unitsNumber(discountUnits);
  const total = unitsNumber(toUnits(subtotal) - discountUnits);
  const taxBreakdown = inclusiveTax(total);

  const [invoice] = await db.transaction(async (tx) => {
    const [settings] = await tx.select().from(tenantSettingsTable)
      .where(eq(tenantSettingsTable.tenantId, MALO_TENANT_ID)).limit(1).for("update");
    const [count] = await tx.select({ count: sql<number>`count(*)::int` }).from(invoicesTable)
      .where(eq(invoicesTable.tenantId, MALO_TENANT_ID));
    const number = `${settings?.invoicePrefix ?? "MALO"}-${String(count.count + 1).padStart(5, "0")}`;
    const [created] = await tx
      .insert(invoicesTable)
      .values({
        tenantId: MALO_TENANT_ID,
        customerId: input.customerId,
        warehouseId: input.warehouseId,
        number,
        status: "draft",
        issueDate,
        dueDate,
        subtotal,
        discountAmount,
        total,
        notes: input.notes,
        createdByProfileId: res.locals.profileId as string | undefined,
      })
      .returning({ id: invoicesTable.id });
    await tx.insert(invoiceTaxSnapshotsTable).values({
      invoiceId: created.id, tenantId: MALO_TENANT_ID, breakdown: taxBreakdown,
    });

    await tx.insert(invoiceLinesTable).values(
      lines.map((line) => ({
        invoiceId: created.id,
        productId: line.productId,
        description: line.description,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        lineTotal: line.lineTotal,
      })),
    );
    await tx.insert(auditLogsTable).values({
      tenantId: MALO_TENANT_ID,
      actorId: res.locals.profileId as string | undefined,
      action: "invoice.draft.created",
      entityType: "invoice",
      entityId: created.id,
      afterValue: { number, customerId: input.customerId, subtotal, discountAmount, total, taxBreakdown },
    });
    return [created];
  });

  const response = await invoiceResponse(invoice.id);
  res.status(201).json(CreateInvoiceResponse.parse(response));
});

router.post("/invoices/:invoiceId/post", async (req, res): Promise<void> => {
  const parsed = PostInvoiceParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const result = await db.transaction(async (tx) => {
    const [invoice] = await tx
      .select()
      .from(invoicesTable)
      .where(
        and(
          eq(invoicesTable.id, parsed.data.invoiceId),
          eq(invoicesTable.tenantId, MALO_TENANT_ID),
        ),
      )
      .limit(1)
      .for("update");
    if (!invoice) return { error: "Invoice not found", status: 404 as const };
    if (invoice.status !== "draft") {
      return { error: "Only draft invoices can be posted", status: 409 as const };
    }

    const lines = await tx
      .select()
      .from(invoiceLinesTable)
      .where(eq(invoiceLinesTable.invoiceId, invoice.id));
    const settings = await tx
      .select()
      .from(tenantSettingsTable)
      .where(eq(tenantSettingsTable.tenantId, MALO_TENANT_ID))
      .limit(1);
    const [warehouse] = await tx
      .select({ name: warehousesTable.name, active: warehousesTable.active })
      .from(warehousesTable)
      .where(
        and(
          eq(warehousesTable.id, invoice.warehouseId),
          eq(warehousesTable.tenantId, MALO_TENANT_ID),
        ),
      )
      .limit(1);
    if (!warehouse) return { error: "Invoice warehouse not found", status: 409 as const };
    if (!warehouse.active) return { error: "Reactivate the invoice warehouse before posting this draft", status: 409 as const };

    const requiredByProduct = new Map<string, bigint>();
    for (const line of lines) {
      requiredByProduct.set(
        line.productId,
        (requiredByProduct.get(line.productId) ?? 0n) + toUnits(line.quantity),
      );
    }

    const lockedProducts = new Map<
      string,
      { product: (typeof productsTable)["$inferSelect"]; averageCost: number }
    >();
    for (const [productId, requiredQuantity] of [...requiredByProduct].sort(([a], [b]) => a.localeCompare(b))) {
      const [product] = await tx
        .select()
        .from(productsTable)
        .where(
          and(
            eq(productsTable.id, productId),
            eq(productsTable.tenantId, MALO_TENANT_ID),
          ),
        )
        .limit(1)
        .for("update");
      const [balance] = await tx
        .select()
        .from(inventoryBalancesTable)
        .where(
          and(
            eq(inventoryBalancesTable.tenantId, MALO_TENANT_ID),
            eq(inventoryBalancesTable.productId, productId),
            eq(inventoryBalancesTable.warehouseId, invoice.warehouseId),
          ),
        )
        .limit(1)
        .for("update");
      if (
        !product ||
        (!settings[0]?.negativeInventoryEnabled &&
          (toUnits(balance?.quantity ?? 0) < requiredQuantity ||
           toUnits(product.stockOnHand) < requiredQuantity))
      ) {
        return {
          error: `Insufficient stock at ${warehouse?.name ?? "the selected warehouse"} for ${product?.name ?? "a product"}`,
          status: 409 as const,
        };
      }
      lockedProducts.set(productId, {
        product,
        averageCost: Number(balance?.averageCost ?? 0),
      });
    }

    // All stock requirements are checked while the affected product rows are
    // locked, before any balance, invoice, or receivable changes are written.
    for (const [productId, requiredUnits] of requiredByProduct) {
      const requiredQuantity = unitsDecimal(requiredUnits);
      const stock = lockedProducts.get(productId);
      await tx
        .update(productsTable)
        .set({
          stockOnHand: sql`${productsTable.stockOnHand} - ${requiredQuantity}`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(productsTable.id, productId),
            eq(productsTable.tenantId, MALO_TENANT_ID),
          ),
        );
      const [balance] = await tx
        .select()
        .from(inventoryBalancesTable)
        .where(
          and(
            eq(inventoryBalancesTable.tenantId, MALO_TENANT_ID),
            eq(inventoryBalancesTable.productId, productId),
            eq(inventoryBalancesTable.warehouseId, invoice.warehouseId),
          ),
        )
        .limit(1);
      if (balance) {
        await tx
          .update(inventoryBalancesTable)
          .set({
            quantity: sql`${inventoryBalancesTable.quantity} - ${requiredQuantity}`,
            updatedAt: new Date(),
          })
          .where(eq(inventoryBalancesTable.id, balance.id));
      } else {
        await tx.insert(inventoryBalancesTable).values({
          tenantId: MALO_TENANT_ID,
          productId,
          warehouseId: invoice.warehouseId,
          quantity: unitsNumber(-requiredUnits),
          averageCost: 0,
        });
      }
      const valueReduction = lineAmount(unitsNumber(requiredUnits), stock?.averageCost ?? 0);
      if (valueReduction > 0n) {
        await tx
          .update(warehousesTable)
          .set({
            stockValue: sql`${warehousesTable.stockValue} - ${unitsDecimal(valueReduction)}`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(warehousesTable.id, invoice.warehouseId),
              eq(warehousesTable.tenantId, MALO_TENANT_ID),
            ),
          );
      }
    }

    for (const line of lines) {
      const stock = lockedProducts.get(line.productId);
      await tx.insert(inventoryMovementsTable).values({
        tenantId: MALO_TENANT_ID,
        productId: line.productId,
        warehouseId: invoice.warehouseId,
        movementType: "stock_out",
        quantity: line.quantity,
        unitCost: stock?.averageCost ?? 0,
        reference: invoice.number,
        reason: "Invoice posted",
        actorProfileId: res.locals.profileId as string | undefined,
      });
    }

    const [taxSnapshot] = await tx.select().from(invoiceTaxSnapshotsTable)
      .where(eq(invoiceTaxSnapshotsTable.invoiceId, invoice.id)).limit(1);
    if (taxSnapshot && toUnits(taxSnapshot.breakdown.inclusiveTotal) !== toUnits(invoice.total)) {
      throw new Error("Invoice total does not match its tax audit snapshot");
    }

    await tx
      .update(invoicesTable)
      .set({ status: "issued", updatedAt: new Date() })
      .where(eq(invoicesTable.id, invoice.id));
    await tx
      .update(customersTable)
      .set({
        outstandingBalance: sql`${customersTable.outstandingBalance} + ${invoice.total}`,
        updatedAt: new Date(),
      })
      .where(eq(customersTable.id, invoice.customerId));
    await tx.insert(activityItemsTable).values({
      tenantId: MALO_TENANT_ID,
      type: "invoice",
      title: `${invoice.number} posted`,
      description: "Invoice posted and stock deducted",
      amount: invoice.total,
      actor: "Workspace member",
    });
    await tx.insert(auditLogsTable).values({
      tenantId: MALO_TENANT_ID,
      actorId: res.locals.profileId as string | undefined,
      action: "invoice.posted",
      entityType: "invoice",
      entityId: invoice.id,
      beforeValue: { status: invoice.status },
      afterValue: {
        status: "issued",
        number: invoice.number,
        total: Number(invoice.total),
        warehouseId: invoice.warehouseId,
        taxBreakdown: taxSnapshot?.breakdown ?? null,
      },
    });
    return { id: invoice.id };
  });

  if ("error" in result) {
    res.status(result.status ?? 500).json({ error: result.error });
    return;
  }
  const response = await invoiceResponse(result.id);
  res.json(PostInvoiceResponse.parse(response));
});

export default router;