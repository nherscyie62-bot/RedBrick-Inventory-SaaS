import {
  date,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { invoicesTable } from "./invoices";
import { customersTable, profilesTable, tenantsTable } from "./redbrick";

export const creditNotesTable = pgTable(
  "credit_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenantsTable.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customersTable.id),
    number: text("number").notNull(),
    issueDate: date("issue_date", { mode: "string" }).notNull(),
    reason: text("reason").notNull(),
    notes: text("notes").notNull().default(""),
    applicationType: text("application_type").notNull(),
    amount: numeric("amount", { precision: 19, scale: 4, mode: "number" }).notNull(),
    status: text("status").notNull().default("posted"),
    idempotencyKey: uuid("idempotency_key").notNull(),
    requestFingerprint: text("request_fingerprint").notNull(),
    actorProfileId: uuid("actor_profile_id").references(() => profilesTable.id),
    reversedAt: timestamp("reversed_at", { withTimezone: true }),
    reversedByProfileId: uuid("reversed_by_profile_id").references(() => profilesTable.id),
    reversalReason: text("reversal_reason").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    tenantNumberUnique: uniqueIndex("credit_notes_tenant_number_unique").on(table.tenantId, table.number),
    tenantIdempotencyUnique: uniqueIndex("credit_notes_tenant_idempotency_unique").on(table.tenantId, table.idempotencyKey),
    tenantCustomerDateIndex: index("credit_notes_tenant_customer_date_idx").on(table.tenantId, table.customerId, table.issueDate),
  }),
);

export const creditNoteApplicationsTable = pgTable(
  "credit_note_applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    creditNoteId: uuid("credit_note_id")
      .notNull()
      .references(() => creditNotesTable.id, { onDelete: "cascade" }),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoicesTable.id),
    amount: numeric("amount", { precision: 19, scale: 4, mode: "number" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    noteInvoiceUnique: uniqueIndex("credit_note_applications_note_invoice_unique").on(table.creditNoteId, table.invoiceId),
    invoiceIndex: index("credit_note_applications_invoice_idx").on(table.invoiceId),
  }),
);

export const insertCreditNoteSchema = createInsertSchema(creditNotesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export const insertCreditNoteApplicationSchema = createInsertSchema(creditNoteApplicationsTable).omit({
  id: true,
  createdAt: true,
});

export type InsertCreditNote = z.infer<typeof insertCreditNoteSchema>;
export type CreditNote = typeof creditNotesTable.$inferSelect;
export type InsertCreditNoteApplication = z.infer<typeof insertCreditNoteApplicationSchema>;
export type CreditNoteApplication = typeof creditNoteApplicationsTable.$inferSelect;
