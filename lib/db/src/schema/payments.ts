import { sql } from "drizzle-orm";
import { check, date, index, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { customersTable, profilesTable, tenantsTable } from "./redbrick";
import { invoicesTable } from "./invoices";

export const paymentsTable = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenantsTable.id),
  customerId: uuid("customer_id").notNull().references(() => customersTable.id),
  number: text("number").notNull(),
  paymentDate: date("payment_date", { mode: "string" }).notNull(),
  amount: numeric("amount", { precision: 19, scale: 4, mode: "number" }).notNull(),
  method: text("method").notNull(),
  reference: text("reference").notNull().default(""),
  notes: text("notes").notNull().default(""),
  unallocatedAmount: numeric("unallocated_amount", { precision: 19, scale: 4, mode: "number" }).notNull(),
  idempotencyKey: uuid("idempotency_key").notNull(),
  requestFingerprint: text("request_fingerprint").notNull(),
  actorProfileId: uuid("actor_profile_id").references(() => profilesTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tenantNumber: uniqueIndex("payments_tenant_number_unique").on(table.tenantId, table.number),
  tenantRequest: uniqueIndex("payments_tenant_request_unique").on(table.tenantId, table.idempotencyKey),
  history: index("payments_customer_history_idx").on(table.tenantId, table.customerId, table.paymentDate),
  positiveAmount: check("payments_positive_amount", sql`${table.amount} > 0`),
  unallocatedRange: check("payments_unallocated_range", sql`${table.unallocatedAmount} >= 0 and ${table.unallocatedAmount} <= ${table.amount}`),
}));

export const paymentAllocationsTable = pgTable("payment_allocations", {
  id: uuid("id").primaryKey().defaultRandom(),
  paymentId: uuid("payment_id").notNull().references(() => paymentsTable.id),
  invoiceId: uuid("invoice_id").notNull().references(() => invoicesTable.id),
  amount: numeric("amount", { precision: 19, scale: 4, mode: "number" }).notNull(),
}, (table) => ({
  paymentInvoice: uniqueIndex("payment_allocations_payment_invoice_unique").on(table.paymentId, table.invoiceId),
  invoice: index("payment_allocations_invoice_idx").on(table.invoiceId),
  positiveAmount: check("payment_allocations_positive_amount", sql`${table.amount} > 0`),
}));

export const insertPaymentSchema = createInsertSchema(paymentsTable).omit({ id: true, createdAt: true });
export const insertPaymentAllocationSchema = createInsertSchema(paymentAllocationsTable).omit({ id: true });
export type Payment = typeof paymentsTable.$inferSelect;
export type InsertPayment = z.infer<typeof insertPaymentSchema>;
export type PaymentAllocation = typeof paymentAllocationsTable.$inferSelect;
