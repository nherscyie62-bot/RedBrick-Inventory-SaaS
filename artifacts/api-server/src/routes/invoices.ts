import { Router, type IRouter } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  CreateInvoiceBody,
  CreateInvoiceResponse,
  ListInvoicesResponse,
  PostInvoiceParams,
  PostInvoiceResponse,
} from "@workspace/api-zod";
import {
  activityItemsTable,
  customersTable,
  db,
  invoiceLinesTable,
  invoicesTable,
  productsTable,
  tenantSettingsTable,
  warehousesTable,
  inventoryMovementsTable,
} from "@workspace/db";
import { REDBRICK_TENANT_ID } from "../lib/tenant";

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
      total: invoicesTable.total,
      amountPaid: invoicesTable.amountPaid,
      notes: invoicesTable.notes,
      createdAt: invoicesTable.createdAt,
    })
    .from(invoicesTable)
    .innerJoin(customersTable, eq(customersTable.id, invoicesTable.customerId))
    .innerJoin(warehousesTable, eq(warehousesTable.id, invoicesTable.warehouseId))
    .where(
      and(
        eq(invoicesTable.id, id),
        eq(invoicesTable.tenantId, REDBRICK_TENANT_ID),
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

  return { ...invoice, lines };
}

router.get("/invoices", async (_req, res): Promise<void> => {
  const rows = await db
    .select({ id: invoicesTable.id })
    .from(invoicesTable)
    .where(eq(invoicesTable.tenantId, REDBRICK_TENANT_ID))
    .orderBy(desc(invoicesTable.createdAt))
    .limit(100);
  const invoices = await Promise.all(rows.map((row) => invoiceResponse(row.id)));
  res.json(ListInvoicesResponse.parse(invoices.filter(Boolean)));
});

router.post("/invoices", async (req, res): Promise<void> => {
  const parsed = CreateInvoiceBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const input = parsed.data;
  const [customer, warehouse, settings] = await Promise.all([
    db
      .select()
      .from(customersTable)
      .where(
        and(
          eq(customersTable.id, input.customerId),
          eq(customersTable.tenantId, REDBRICK_TENANT_ID),
        ),
      )
      .limit(1),
    db
      .select()
      .from(warehousesTable)
      .where(
        and(
          eq(warehousesTable.id, input.warehouseId),
          eq(warehousesTable.tenantId, REDBRICK_TENANT_ID),
        ),
      )
      .limit(1),
    db
      .select()
      .from(tenantSettingsTable)
      .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID))
      .limit(1),
  ]);

  if (!customer[0] || !warehouse[0]) {
    res.status(404).json({ error: "Customer or warehouse not found" });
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
            eq(productsTable.tenantId, REDBRICK_TENANT_ID),
          ),
        )
        .limit(1),
    ),
  );
  if (products.some((product) => !product[0])) {
    res.status(404).json({ error: "One or more products were not found" });
    return;
  }

  const lines = input.lines.map((line, index) => ({
    ...line,
    description: products[index][0]!.name,
    lineTotal: Number(line.quantity) * Number(line.unitPrice),
  }));
  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const count = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(invoicesTable)
    .where(eq(invoicesTable.tenantId, REDBRICK_TENANT_ID));
  const prefix = settings[0]?.invoicePrefix ?? "RBS";
  const number = `${prefix}-${String(Number(count[0]?.count ?? 0) + 1).padStart(5, "0")}`;

  const [invoice] = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(invoicesTable)
      .values({
        tenantId: REDBRICK_TENANT_ID,
        customerId: input.customerId,
        warehouseId: input.warehouseId,
        number,
        status: "draft",
        issueDate: input.issueDate.toISOString().slice(0, 10),
        dueDate: input.dueDate.toISOString().slice(0, 10),
        subtotal,
        total: subtotal,
        notes: input.notes,
        createdByProfileId: res.locals.profileId as string | undefined,
      })
      .returning({ id: invoicesTable.id });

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
          eq(invoicesTable.tenantId, REDBRICK_TENANT_ID),
        ),
      )
      .limit(1);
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
      .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID))
      .limit(1);

    for (const line of lines) {
      const [product] = await tx
        .select()
        .from(productsTable)
        .where(
          and(
            eq(productsTable.id, line.productId),
            eq(productsTable.tenantId, REDBRICK_TENANT_ID),
          ),
        )
        .limit(1);
      if (
        !product ||
        (!settings[0]?.negativeInventoryEnabled &&
          Number(product.stockOnHand) < Number(line.quantity))
      ) {
        return {
          error: `Insufficient stock for ${product?.name ?? "a product"}`,
          status: 409 as const,
        };
      }
      await tx
        .update(productsTable)
        .set({
          stockOnHand: sql`${productsTable.stockOnHand} - ${line.quantity}`,
          updatedAt: new Date(),
        })
        .where(eq(productsTable.id, line.productId));
      await tx.insert(inventoryMovementsTable).values({
        tenantId: REDBRICK_TENANT_ID,
        productId: line.productId,
        warehouseId: invoice.warehouseId,
        movementType: "stock_out",
        quantity: line.quantity,
        unitCost: line.unitPrice,
        reference: invoice.number,
        reason: "Invoice posted",
        actorProfileId: res.locals.profileId as string | undefined,
      });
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
      tenantId: REDBRICK_TENANT_ID,
      type: "invoice",
      title: `${invoice.number} posted`,
      description: "Invoice posted and stock deducted",
      amount: invoice.total,
      actor: "Workspace member",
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