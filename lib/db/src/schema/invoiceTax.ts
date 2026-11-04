import { jsonb, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { invoicesTable } from "./invoices";
import { tenantsTable } from "./redbrick";

// Internal-only snapshot. Never included in customer invoice/statement payloads.
export const invoiceTaxSnapshotsTable = pgTable("invoice_tax_snapshots", {
  invoiceId: uuid("invoice_id").primaryKey().references(() => invoicesTable.id),
  tenantId: uuid("tenant_id").notNull().references(() => tenantsTable.id),
  breakdown: jsonb("breakdown").$type<{
    policy: string; currency: string; getfundRate: string; nhilRate: string; vatRate: string;
    inclusiveTotal: number; netAmount: number; getfundAmount: number; nhilAmount: number;
    vatAmount: number; totalTax: number; rounding: string;
  }>().notNull(),
  calculatedAt: timestamp("calculated_at", { withTimezone: true }).notNull().defaultNow(),
});
