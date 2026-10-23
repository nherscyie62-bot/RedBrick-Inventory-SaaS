import { Router, type IRouter } from "express";
import { and, eq, sql } from "drizzle-orm";
import { GetCustomerStatementQueryParams, GetCustomerStatementResponse } from "@workspace/api-zod";
import {
  creditNoteApplicationsTable,
  creditNotesTable,
  customerReturnsTable,
  customersTable,
  db,
  invoicesTable,
  paymentsTable,
} from "@workspace/db";
import { REDBRICK_CURRENCY, REDBRICK_TENANT_ID } from "../lib/tenant";
import { toUnits, unitsNumber, validCalendarDate } from "../lib/money";

const router: IRouter = Router();

router.get("/customer-statements", async (req, res): Promise<void> => {
  const parsed = GetCustomerStatementQueryParams.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const { customerId, fromDate, toDate } = parsed.data;
  if ((fromDate && !validCalendarDate(fromDate)) || (toDate && !validCalendarDate(toDate)) ||
      (fromDate && toDate && fromDate > toDate)) {
    res.status(400).json({ error: "Choose a valid statement date range" }); return;
  }
  const result = await db.transaction(async (tx) => {
    const [customer] = await tx.select().from(customersTable)
      .where(and(eq(customersTable.id, customerId), eq(customersTable.tenantId, REDBRICK_TENANT_ID))).limit(1);
    if (!customer) return null;
    const invoices = await tx.select().from(invoicesTable).where(and(
      eq(invoicesTable.tenantId, REDBRICK_TENANT_ID), eq(invoicesTable.customerId, customerId),
      sql`${invoicesTable.status} not in ('draft', 'cancelled')`,
    ));
    const payments = await tx.select().from(paymentsTable).where(and(
      eq(paymentsTable.tenantId, REDBRICK_TENANT_ID), eq(paymentsTable.customerId, customerId),
    ));
    const returns = await tx.select({
      id: customerReturnsTable.id, number: customerReturnsTable.number,
      returnDate: customerReturnsTable.returnDate, createdAt: customerReturnsTable.createdAt,
      reason: customerReturnsTable.reason, creditAmount: customerReturnsTable.creditAmount,
    }).from(customerReturnsTable).where(and(
      eq(customerReturnsTable.tenantId, REDBRICK_TENANT_ID),
      eq(customerReturnsTable.customerId, customerId), eq(customerReturnsTable.status, "posted"),
    ));
    const creditNotes = await tx.select({
      id: creditNotesTable.id,
      number: creditNotesTable.number,
      issueDate: creditNotesTable.issueDate,
      createdAt: creditNotesTable.createdAt,
      reason: creditNotesTable.reason,
      applicationType: creditNotesTable.applicationType,
      amount: creditNotesTable.amount,
      status: creditNotesTable.status,
      reversedAt: creditNotesTable.reversedAt,
      reversalReason: creditNotesTable.reversalReason,
    }).from(creditNotesTable).where(and(
      eq(creditNotesTable.tenantId, REDBRICK_TENANT_ID),
      eq(creditNotesTable.customerId, customerId),
    ));
    const creditNoteInvoiceRows = await tx.select({
      creditNoteId: creditNoteApplicationsTable.creditNoteId,
      invoiceId: creditNoteApplicationsTable.invoiceId,
      invoiceNumber: invoicesTable.number,
      amount: creditNoteApplicationsTable.amount,
    }).from(creditNoteApplicationsTable)
      .innerJoin(creditNotesTable, eq(creditNotesTable.id, creditNoteApplicationsTable.creditNoteId))
      .innerJoin(invoicesTable, eq(invoicesTable.id, creditNoteApplicationsTable.invoiceId))
      .where(and(
        eq(creditNotesTable.tenantId, REDBRICK_TENANT_ID),
        eq(creditNotesTable.customerId, customerId),
      ));
    const invoicesByCreditNote = new Map<string, Array<{
      invoiceId: string;
      invoiceNumber: string;
      amount: number;
    }>>();
    for (const row of creditNoteInvoiceRows) {
      const current = invoicesByCreditNote.get(row.creditNoteId) ?? [];
      current.push({
        invoiceId: row.invoiceId,
        invoiceNumber: row.invoiceNumber,
        amount: row.amount,
      });
      invoicesByCreditNote.set(row.creditNoteId, current);
    }
    const ledger = [
      ...invoices.flatMap((row) => {
        const invoiceEntry = {
          id: row.id, type: "invoice" as const, date: row.issueDate, createdAt: row.createdAt,
          reference: row.number, description: `Invoice · ${row.notes || "Goods supplied"}`,
          debit: toUnits(row.subtotal) + toUnits(row.taxAmount), credit: 0n,
        };
        const discount = toUnits(row.discountAmount);
        return discount > 0n
          ? [
              invoiceEntry,
              {
                id: `${row.id}:discount`, type: "invoice_discount" as const,
                date: row.issueDate, createdAt: row.createdAt, reference: row.number,
                description: `Invoice discount · applied to ${row.number}`,
                debit: 0n, credit: discount,
              },
            ]
          : [invoiceEntry];
      }),
      ...payments.map((row) => ({
        id: row.id, type: "payment" as const, date: row.paymentDate, createdAt: row.createdAt,
        reference: row.number, description: `${row.method.replaceAll("_", " ")} payment${row.reference ? ` · ${row.reference}` : ""}`,
        debit: 0n, credit: toUnits(row.amount),
      })),
      ...returns.map((row) => ({
        id: row.id, type: "return" as const, date: row.returnDate, createdAt: row.createdAt,
        reference: row.number, description: `Invoice return credit · ${row.reason.replaceAll("_", " ")}`,
        debit: 0n, credit: toUnits(row.creditAmount),
      })),
      ...creditNotes.flatMap((row) => {
        const allocations = invoicesByCreditNote.get(row.id) ?? [];
        const entries: Array<{
          id: string;
          type: "credit_note" | "credit_note_reversal";
          date: string;
          createdAt: Date;
          reference: string;
          description: string;
          debit: bigint;
          credit: bigint;
        }> = row.applicationType === "invoice" && allocations.length > 0
          ? allocations.map((allocation) => ({
              id: `${row.id}:${allocation.invoiceId}`,
              type: "credit_note" as const,
              date: row.issueDate,
              createdAt: row.createdAt,
              reference: row.number,
              description: `Credit note applied to ${allocation.invoiceNumber} · ${row.reason.replaceAll("_", " ")}`,
              debit: 0n,
              credit: toUnits(allocation.amount),
            }))
          : [{
              id: row.id,
              type: "credit_note" as const,
              date: row.issueDate,
              createdAt: row.createdAt,
              reference: row.number,
              description: `${row.applicationType === "account" ? "Account-level credit" : "Credit note"} · ${row.reason.replaceAll("_", " ")}`,
              debit: 0n,
              credit: toUnits(row.amount),
            }];
        if (row.status === "reversed" && row.reversedAt) {
          if (row.applicationType === "invoice" && allocations.length > 0) {
            entries.push(...allocations.map((allocation) => ({
              id: `${row.id}:${allocation.invoiceId}:reversal`,
              type: "credit_note_reversal" as const,
              date: row.reversedAt!.toISOString().slice(0, 10),
              createdAt: row.reversedAt!,
              reference: `${row.number}-REV`,
              description: `Credit note reversal · ${allocation.invoiceNumber} · ${row.reversalReason}`,
              debit: toUnits(allocation.amount),
              credit: 0n,
            })));
          } else {
            entries.push({
              id: `${row.id}:reversal`,
              type: "credit_note_reversal",
              date: row.reversedAt.toISOString().slice(0, 10),
              createdAt: row.reversedAt,
              reference: `${row.number}-REV`,
              description: `Credit note reversal · ${row.reversalReason}`,
              debit: toUnits(row.amount),
              credit: 0n,
            });
          }
        }
        return entries;
      }),
    ].sort((a, b) => a.date.localeCompare(b.date) ||
      a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
    // Reconcile pre-ledger seeded balances instead of inventing historical receipts.
    const current = toUnits(customer.outstandingBalance);
    const legacy = current - ledger.reduce((sum, entry) => sum + entry.debit - entry.credit, 0n);
    const opening = legacy + ledger.filter((entry) => fromDate && entry.date < fromDate)
      .reduce((sum, entry) => sum + entry.debit - entry.credit, 0n);
    let running = opening;
    let debits = 0n;
    let credits = 0n;
    const entries = ledger.filter((entry) => (!fromDate || entry.date >= fromDate) && (!toDate || entry.date <= toDate))
      .map((entry) => {
        running += entry.debit - entry.credit;
        debits += entry.debit;
        credits += entry.credit;
        return {
          id: entry.id, type: entry.type, date: entry.date, reference: entry.reference,
          description: entry.description, debit: unitsNumber(entry.debit), credit: unitsNumber(entry.credit),
          balance: unitsNumber(running),
        };
      });
    return {
      customerId, customerName: customer.name, customerCode: customer.code,
      phone: customer.phone, email: customer.email, currency: REDBRICK_CURRENCY,
      fromDate: fromDate ?? null, toDate: toDate ?? null, openingBalance: unitsNumber(opening),
      totalDebits: unitsNumber(debits), totalCredits: unitsNumber(credits),
      closingBalance: unitsNumber(running), currentBalance: unitsNumber(current), entries,
    };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  if (!result) { res.status(404).json({ error: "Customer not found" }); return; }
  res.json(GetCustomerStatementResponse.parse(result));
});

export default router;
