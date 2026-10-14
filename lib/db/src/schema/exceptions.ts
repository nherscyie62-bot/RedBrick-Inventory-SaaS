import { sql } from "drizzle-orm";
import { check, date, index, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { customersTable, profilesTable, productsTable, tenantsTable, warehousesTable } from "./redbrick";
import { invoiceLinesTable, invoicesTable } from "./invoices";
import { storageUploadsTable } from "./storageUploads";

export const customerReturnsTable = pgTable("customer_returns", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenantsTable.id),
  invoiceId: uuid("invoice_id").notNull().references(() => invoicesTable.id),
  customerId: uuid("customer_id").notNull().references(() => customersTable.id),
  number: text("number").notNull(),
  returnDate: date("return_date", { mode: "string" }).notNull(),
  reason: text("reason").notNull(),
  notes: text("notes").notNull().default(""),
  subtotal: numeric("subtotal", { precision: 19, scale: 4, mode: "number" }).notNull(),
  creditAmount: numeric("credit_amount", { precision: 19, scale: 4, mode: "number" }).notNull(),
  status: text("status").notNull().default("posted"),
  idempotencyKey: uuid("idempotency_key").notNull(),
  requestFingerprint: text("request_fingerprint").notNull(),
  actorProfileId: uuid("actor_profile_id").references(() => profilesTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tenantNumber: uniqueIndex("customer_returns_tenant_number_unique").on(table.tenantId, table.number),
  tenantRequest: uniqueIndex("customer_returns_tenant_request_unique").on(table.tenantId, table.idempotencyKey),
  customerHistory: index("customer_returns_history_idx").on(table.tenantId, table.customerId, table.returnDate),
  nonnegativeAmounts: check("customer_returns_nonnegative_amounts", sql`${table.subtotal} >= 0 and ${table.creditAmount} >= 0`),
}));

export const customerReturnLinesTable = pgTable("customer_return_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  returnId: uuid("return_id").notNull().references(() => customerReturnsTable.id),
  invoiceLineId: uuid("invoice_line_id").notNull().references(() => invoiceLinesTable.id),
  productId: uuid("product_id").notNull().references(() => productsTable.id),
  quantity: numeric("quantity", { precision: 19, scale: 4, mode: "number" }).notNull(),
  disposition: text("disposition").notNull(),
  unitPrice: numeric("unit_price", { precision: 19, scale: 4, mode: "number" }).notNull(),
  grossAmount: numeric("gross_amount", { precision: 19, scale: 4, mode: "number" }).notNull(),
}, (table) => ({
  returnIndex: index("customer_return_lines_return_idx").on(table.returnId),
  invoiceLineIndex: index("customer_return_lines_invoice_line_idx").on(table.invoiceLineId),
  positiveQuantity: check("customer_return_lines_positive_quantity", sql`${table.quantity} > 0`),
}));

export const defectiveInventoryBalancesTable = pgTable("defective_inventory_balances", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenantsTable.id),
  productId: uuid("product_id").notNull().references(() => productsTable.id),
  warehouseId: uuid("warehouse_id").notNull().references(() => warehousesTable.id),
  quantity: numeric("quantity", { precision: 19, scale: 4, mode: "number" }).notNull().default(0),
  averageCost: numeric("average_cost", { precision: 19, scale: 4, mode: "number" }).notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => ({
  locationProductUnique: uniqueIndex("defective_inventory_location_product_unique").on(table.tenantId, table.productId, table.warehouseId),
  positiveQuantity: check("defective_inventory_nonnegative_quantity", sql`${table.quantity} >= 0`),
}));

export const writeoffsTable = pgTable("writeoffs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenantsTable.id),
  number: text("number").notNull(),
  warehouseId: uuid("warehouse_id").notNull().references(() => warehousesTable.id),
  status: text("status").notNull().default("pending_approval"),
  reason: text("reason").notNull(),
  notes: text("notes").notNull().default(""),
  rejectionReason: text("rejection_reason").notNull().default(""),
  totalCost: numeric("total_cost", { precision: 19, scale: 4, mode: "number" }).notNull().default(0),
  idempotencyKey: uuid("idempotency_key").notNull(),
  requestFingerprint: text("request_fingerprint").notNull(),
  requestedByProfileId: uuid("requested_by_profile_id").notNull().references(() => profilesTable.id),
  approvedByProfileId: uuid("approved_by_profile_id").references(() => profilesTable.id),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  rejectedByProfileId: uuid("rejected_by_profile_id").references(() => profilesTable.id),
  rejectedAt: timestamp("rejected_at", { withTimezone: true }),
  reversalReason: text("reversal_reason").notNull().default(""),
  reversedByProfileId: uuid("reversed_by_profile_id").references(() => profilesTable.id),
  reversedAt: timestamp("reversed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => ({
  tenantNumber: uniqueIndex("writeoffs_tenant_number_unique").on(table.tenantId, table.number),
  tenantRequest: uniqueIndex("writeoffs_tenant_request_unique").on(table.tenantId, table.idempotencyKey),
  tenantStatusHistory: index("writeoffs_tenant_status_history_idx").on(table.tenantId, table.status, table.createdAt),
  validStatus: check("writeoffs_valid_status", sql`${table.status} in ('pending_approval','posted','rejected','reversed')`),
}));

export const writeoffLinesTable = pgTable("writeoff_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  writeoffId: uuid("writeoff_id").notNull().references(() => writeoffsTable.id),
  productId: uuid("product_id").notNull().references(() => productsTable.id),
  inventoryCondition: text("inventory_condition").notNull(),
  quantity: numeric("quantity", { precision: 19, scale: 4, mode: "number" }).notNull(),
  unitCost: numeric("unit_cost", { precision: 19, scale: 4, mode: "number" }).notNull().default(0),
}, (table) => ({
  writeoffIndex: index("writeoff_lines_writeoff_idx").on(table.writeoffId),
  positiveQuantity: check("writeoff_lines_positive_quantity", sql`${table.quantity} > 0`),
  validCondition: check("writeoff_lines_valid_condition", sql`${table.inventoryCondition} in ('sellable','defective')`),
}));

export const writeoffAttachmentsTable = pgTable("writeoff_attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  writeoffId: uuid("writeoff_id").notNull().references(() => writeoffsTable.id),
  uploadId: uuid("upload_id").notNull().references(() => storageUploadsTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  uploadUnique: uniqueIndex("writeoff_attachments_upload_unique").on(table.uploadId),
  writeoffIndex: index("writeoff_attachments_writeoff_idx").on(table.writeoffId),
}));

export const promotionsTable = pgTable("promotions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenantsTable.id),
  number: text("number").notNull(),
  name: text("name").notNull(),
  destination: text("destination").notNull().default(""),
  campaignDate: date("campaign_date", { mode: "string" }).notNull(),
  notes: text("notes").notNull().default(""),
  status: text("status").notNull().default("posted"),
  totalCost: numeric("total_cost", { precision: 19, scale: 4, mode: "number" }).notNull(),
  idempotencyKey: uuid("idempotency_key").notNull(),
  requestFingerprint: text("request_fingerprint").notNull(),
  actorProfileId: uuid("actor_profile_id").references(() => profilesTable.id),
  reversalReason: text("reversal_reason").notNull().default(""),
  reversedByProfileId: uuid("reversed_by_profile_id").references(() => profilesTable.id),
  reversedAt: timestamp("reversed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tenantNumber: uniqueIndex("promotions_tenant_number_unique").on(table.tenantId, table.number),
  tenantRequest: uniqueIndex("promotions_tenant_request_unique").on(table.tenantId, table.idempotencyKey),
  tenantHistory: index("promotions_tenant_history_idx").on(table.tenantId, table.campaignDate),
}));

export const promotionLinesTable = pgTable("promotion_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  promotionId: uuid("promotion_id").notNull().references(() => promotionsTable.id),
  productId: uuid("product_id").notNull().references(() => productsTable.id),
  warehouseId: uuid("warehouse_id").notNull().references(() => warehousesTable.id),
  quantity: numeric("quantity", { precision: 19, scale: 4, mode: "number" }).notNull(),
  unitCost: numeric("unit_cost", { precision: 19, scale: 4, mode: "number" }).notNull(),
  totalCost: numeric("total_cost", { precision: 19, scale: 4, mode: "number" }).notNull(),
}, (table) => ({
  promotionIndex: index("promotion_lines_promotion_idx").on(table.promotionId),
  positiveQuantity: check("promotion_lines_positive_quantity", sql`${table.quantity} > 0`),
}));

export const insertCustomerReturnSchema = createInsertSchema(customerReturnsTable).omit({ id: true, createdAt: true });
export const insertCustomerReturnLineSchema = createInsertSchema(customerReturnLinesTable).omit({ id: true });
export const insertDefectiveInventoryBalanceSchema = createInsertSchema(defectiveInventoryBalancesTable).omit({ id: true, updatedAt: true });
export const insertWriteoffSchema = createInsertSchema(writeoffsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertWriteoffLineSchema = createInsertSchema(writeoffLinesTable).omit({ id: true });
export const insertPromotionSchema = createInsertSchema(promotionsTable).omit({ id: true, createdAt: true });
export const insertPromotionLineSchema = createInsertSchema(promotionLinesTable).omit({ id: true });

export type CustomerReturn = typeof customerReturnsTable.$inferSelect;
export type CustomerReturnLine = typeof customerReturnLinesTable.$inferSelect;
export type DefectiveInventoryBalance = z.infer<typeof insertDefectiveInventoryBalanceSchema>;
export type Writeoff = typeof writeoffsTable.$inferSelect;
export type WriteoffLine = typeof writeoffLinesTable.$inferSelect;
export type Promotion = typeof promotionsTable.$inferSelect;
export type PromotionLine = typeof promotionLinesTable.$inferSelect;
