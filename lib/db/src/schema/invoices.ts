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
import {
  customersTable,
  productsTable,
  profilesTable,
  tenantsTable,
  warehousesTable,
} from "./redbrick";

export const invoicesTable = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenantsTable.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customersTable.id),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehousesTable.id),
    number: text("number").notNull(),
    status: text("status").notNull().default("draft"),
    issueDate: date("issue_date", { mode: "string" }).notNull(),
    dueDate: date("due_date", { mode: "string" }).notNull(),
    subtotal: numeric("subtotal", { precision: 19, scale: 4, mode: "number" })
      .notNull()
      .default(0),
    discountAmount: numeric("discount_amount", {
      precision: 19,
      scale: 4,
      mode: "number",
    })
      .notNull()
      .default(0),
    taxAmount: numeric("tax_amount", {
      precision: 19,
      scale: 4,
      mode: "number",
    })
      .notNull()
      .default(0),
    total: numeric("total", { precision: 19, scale: 4, mode: "number" })
      .notNull()
      .default(0),
    amountPaid: numeric("amount_paid", {
      precision: 19,
      scale: 4,
      mode: "number",
    })
      .notNull()
      .default(0),
    creditedAmount: numeric("credited_amount", { precision: 19, scale: 4, mode: "number" }).notNull().default(0),
    notes: text("notes").notNull().default(""),
    createdByProfileId: uuid("created_by_profile_id").references(
      () => profilesTable.id,
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    tenantNumberUnique: uniqueIndex("invoices_tenant_number_unique").on(
      table.tenantId,
      table.number,
    ),
    tenantStatusIndex: index("invoices_tenant_status_idx").on(
      table.tenantId,
      table.status,
    ),
  }),
);

export const invoiceLinesTable = pgTable(
  "invoice_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoicesTable.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => productsTable.id),
    description: text("description").notNull(),
    quantity: numeric("quantity", {
      precision: 19,
      scale: 4,
      mode: "number",
    }).notNull(),
    unitPrice: numeric("unit_price", {
      precision: 19,
      scale: 4,
      mode: "number",
    }).notNull(),
    lineTotal: numeric("line_total", {
      precision: 19,
      scale: 4,
      mode: "number",
    }).notNull(),
  },
  (table) => ({
    invoiceIndex: index("invoice_lines_invoice_idx").on(table.invoiceId),
  }),
);

export const insertInvoiceSchema = createInsertSchema(invoicesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export const insertInvoiceLineSchema = createInsertSchema(
  invoiceLinesTable,
).omit({ id: true });

export type Invoice = z.infer<typeof insertInvoiceSchema>;
export type InvoiceLine = z.infer<typeof insertInvoiceLineSchema>;