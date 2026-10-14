import { Router, type IRouter } from "express";
import { and, eq, sql } from "drizzle-orm";
import { GetCustomerStatementQueryParams, GetCustomerStatementResponse } from "@workspace/api-zod";
import { customerReturnsTable, customersTable, db, invoicesTable, paymentsTable, tenantsTable } from "@workspace/db";
import { REDBRICK_TENANT_ID } from "../lib/tenant";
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
    const [tenant] = await tx.select({ currency: tenantsTable.currency }).from(tenantsTable)
      .where(eq(tenantsTable.id, REDBRICK_TENANT_ID)).limit(1);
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
    const ledger = [
      ...invoices.map((row) => ({
        id: row.id, type: "invoice" as const, date: row.issueDate, createdAt: row.createdAt,
        reference: row.number, description: `Invoice · ${row.notes || "Goods supplied"}`,
        debit: toUnits(row.total), credit: 0n,
      })),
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
      phone: customer.phone, email: customer.email, currency: tenant.currency,
      fromDate: fromDate ?? null, toDate: toDate ?? null, openingBalance: unitsNumber(opening),
      totalDebits: unitsNumber(debits), totalCredits: unitsNumber(credits),
      closingBalance: unitsNumber(running), currentBalance: unitsNumber(current), entries,
    };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  if (!result) { res.status(404).json({ error: "Customer not found" }); return; }
  res.json(GetCustomerStatementResponse.parse(result));
});

export default router;
