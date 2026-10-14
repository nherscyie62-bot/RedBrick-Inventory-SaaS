import { createHash } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  CreatePaymentBody, CreatePaymentResponse, ListPaymentsQueryParams, ListPaymentsResponse,
} from "@workspace/api-zod";
import {
  activityItemsTable, auditLogsTable, customersTable, db, invoicesTable,
  paymentAllocationsTable, paymentsTable, tenantSettingsTable,
} from "@workspace/db";
import { REDBRICK_TENANT_ID } from "../lib/tenant";
import { toUnits, unitsDecimal, unitsNumber, validCalendarDate } from "../lib/money";

const router: IRouter = Router();

async function paymentResponse(id: string) {
  const [payment] = await db.select({
    id: paymentsTable.id, number: paymentsTable.number, customerId: paymentsTable.customerId,
    customerName: customersTable.name, paymentDate: paymentsTable.paymentDate,
    amount: paymentsTable.amount, method: paymentsTable.method, reference: paymentsTable.reference,
    notes: paymentsTable.notes, unallocatedAmount: paymentsTable.unallocatedAmount, createdAt: paymentsTable.createdAt,
  }).from(paymentsTable)
    .innerJoin(customersTable, eq(customersTable.id, paymentsTable.customerId))
    .where(and(eq(paymentsTable.id, id), eq(paymentsTable.tenantId, REDBRICK_TENANT_ID))).limit(1);
  if (!payment) return null;
  const allocations = await db.select({
    invoiceId: paymentAllocationsTable.invoiceId, invoiceNumber: invoicesTable.number,
    amount: paymentAllocationsTable.amount,
  }).from(paymentAllocationsTable)
    .innerJoin(invoicesTable, eq(invoicesTable.id, paymentAllocationsTable.invoiceId))
    .where(eq(paymentAllocationsTable.paymentId, id)).orderBy(invoicesTable.number);
  return { ...payment, allocations };
}

router.get("/payments", async (req, res): Promise<void> => {
  const parsed = ListPaymentsQueryParams.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const rows = await db.select({ id: paymentsTable.id }).from(paymentsTable)
    .where(and(
      eq(paymentsTable.tenantId, REDBRICK_TENANT_ID),
      parsed.data.customerId ? eq(paymentsTable.customerId, parsed.data.customerId) : undefined,
    )).orderBy(desc(paymentsTable.paymentDate), desc(paymentsTable.createdAt));
  const payments = await Promise.all(rows.map((row) => paymentResponse(row.id)));
  res.json(ListPaymentsResponse.parse(payments.filter(Boolean)));
});

router.post("/payments", async (req, res): Promise<void> => {
  const parsed = CreatePaymentBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const input = parsed.data;
  if (!validCalendarDate(input.paymentDate)) {
    res.status(400).json({ error: "Enter a valid payment date" }); return;
  }
  let amount: bigint;
  let allocations: { invoiceId: string; amount: bigint }[];
  try {
    amount = toUnits(input.amount);
    allocations = input.allocations.map((row) => ({ invoiceId: row.invoiceId, amount: toUnits(row.amount) }))
      .sort((a, b) => a.invoiceId.localeCompare(b.invoiceId));
  } catch (error) {
    res.status(400).json({ error: (error as Error).message }); return;
  }
  const allocated = allocations.reduce((sum, row) => sum + row.amount, 0n);
  if (allocated > amount || new Set(allocations.map((row) => row.invoiceId)).size !== allocations.length) {
    res.status(400).json({ error: "Allocations cannot exceed the payment or repeat an invoice" }); return;
  }
  const fingerprint = createHash("sha256").update(JSON.stringify({
    customerId: input.customerId, paymentDate: input.paymentDate, amount: unitsDecimal(amount),
    method: input.method, reference: input.reference.trim(), notes: input.notes.trim(),
    allocations: allocations.map((row) => ({ invoiceId: row.invoiceId, amount: unitsDecimal(row.amount) })),
  })).digest("hex");

  const result = await db.transaction(async (tx) => {
    // This per-tenant document lock also serializes numbering and retry detection.
    const [settings] = await tx.select().from(tenantSettingsTable)
      .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID)).limit(1).for("update");
    if (!settings) return { error: "Tenant configuration is missing", status: 409 };
    const [existing] = await tx.select().from(paymentsTable)
      .where(and(eq(paymentsTable.tenantId, REDBRICK_TENANT_ID), eq(paymentsTable.idempotencyKey, input.idempotencyKey))).limit(1);
    if (existing) {
      return existing.requestFingerprint === fingerprint
        ? { id: existing.id }
        : { error: "This receipt request was already used for a different payment", status: 409 };
    }

    const invoices = new Map<string, typeof invoicesTable.$inferSelect>();
    // Lock invoices in stable order before the customer, matching invoice posting.
    for (const allocation of allocations) {
      const [invoice] = await tx.select().from(invoicesTable)
        .where(and(eq(invoicesTable.id, allocation.invoiceId), eq(invoicesTable.tenantId, REDBRICK_TENANT_ID)))
        .limit(1).for("update");
      if (!invoice || invoice.customerId !== input.customerId) {
        return { error: "An allocated invoice does not belong to this customer", status: 400 };
      }
      if (!["issued", "partially_paid", "overdue"].includes(invoice.status)) {
        return { error: `${invoice.number} is not an open posted invoice`, status: 409 };
      }
      if (allocation.amount > toUnits(invoice.total) - toUnits(invoice.amountPaid) - toUnits(invoice.creditedAmount)) {
        return { error: `Allocation exceeds the outstanding balance on ${invoice.number}`, status: 409 };
      }
      invoices.set(invoice.id, invoice);
    }
    const [customer] = await tx.select().from(customersTable)
      .where(and(eq(customersTable.id, input.customerId), eq(customersTable.tenantId, REDBRICK_TENANT_ID)))
      .limit(1).for("update");
    if (!customer) return { error: "Customer not found", status: 404 };

    const [count] = await tx.select({ value: sql<number>`count(*)::int` }).from(paymentsTable)
      .where(eq(paymentsTable.tenantId, REDBRICK_TENANT_ID));
    const number = `PAY-${String(count.value + 1).padStart(5, "0")}`;
    const [payment] = await tx.insert(paymentsTable).values({
      tenantId: REDBRICK_TENANT_ID, customerId: input.customerId, number,
      paymentDate: input.paymentDate, amount: unitsNumber(amount), method: input.method,
      reference: input.reference.trim(), notes: input.notes.trim(),
      unallocatedAmount: unitsNumber(amount - allocated), idempotencyKey: input.idempotencyKey,
      requestFingerprint: fingerprint, actorProfileId: res.locals.profileId as string | undefined,
    }).returning({ id: paymentsTable.id });
    for (const allocation of allocations) {
      const invoice = invoices.get(allocation.invoiceId)!;
      const paid = toUnits(invoice.amountPaid) + allocation.amount + toUnits(invoice.creditedAmount);
      await tx.insert(paymentAllocationsTable).values({
        paymentId: payment.id, invoiceId: allocation.invoiceId, amount: unitsNumber(allocation.amount),
      });
      await tx.update(invoicesTable).set({
        amountPaid: sql`${invoicesTable.amountPaid} + ${unitsDecimal(allocation.amount)}`,
        status: paid === toUnits(invoice.total) ? "paid" : "partially_paid",
        updatedAt: new Date(),
      }).where(and(eq(invoicesTable.id, invoice.id), eq(invoicesTable.tenantId, REDBRICK_TENANT_ID)));
    }
    await tx.update(customersTable).set({
      outstandingBalance: sql`${customersTable.outstandingBalance} - ${unitsDecimal(amount)}`,
      updatedAt: new Date(),
    }).where(and(eq(customersTable.id, customer.id), eq(customersTable.tenantId, REDBRICK_TENANT_ID)));
    await tx.insert(activityItemsTable).values({
      tenantId: REDBRICK_TENANT_ID, type: "payment", title: `${number} payment received`,
      description: `${customer.name} · ${input.method.replaceAll("_", " ")}`,
      amount: unitsNumber(amount), actor: "Workspace member",
    });
    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID, actorId: res.locals.profileId as string | undefined,
      action: "payment.recorded", entityType: "payment", entityId: payment.id,
      afterValue: { number, customerId: customer.id, amount: unitsDecimal(amount), allocations: input.allocations },
    });
    return { id: payment.id };
  });
  if ("error" in result) { res.status(result.status ?? 500).json({ error: result.error }); return; }
  res.status(201).json(CreatePaymentResponse.parse(await paymentResponse(result.id)));
});

export default router;
