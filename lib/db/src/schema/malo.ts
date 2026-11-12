import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

const auditColumns = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const tenantsTable = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  legalName: text("legal_name").notNull(),
  tradingName: text("trading_name").notNull(),
  shortCode: text("short_code").notNull().unique(),
  currency: text("currency").notNull().default("GHS"),
  timezone: text("timezone").notNull().default("Africa/Accra"),
  logoUrl: text("logo_url"),
  primaryColor: text("primary_color").notNull().default("#B8402D"),
  secondaryColor: text("secondary_color").notNull().default("#F2E7DF"),
  activeModules: jsonb("active_modules")
    .$type<string[]>()
    .notNull()
    .default([
      "dashboard",
      "customers",
      "products",
      "inventory",
      "warehouses",
      "invoicing",
      "payments",
      "returns",
      "writeoffs",
      "promotions",
      "reports",
    ]),
  ...auditColumns,
});

export const tenantSettingsTable = pgTable("tenant_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenantsTable.id, { onDelete: "cascade" })
    .unique(),
  address: text("address").notNull().default(""),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull().default(""),
  invoicePrefix: text("invoice_prefix").notNull().default("MALO"),
  defaultPaymentTerms: numeric("default_payment_terms", {
    precision: 4,
    scale: 0,
    mode: "number",
  })
    .notNull()
    .default(30),
  defaultWarehouseId: uuid("default_warehouse_id"),
  negativeInventoryEnabled: boolean("negative_inventory_enabled")
    .notNull()
    .default(false),
  ...auditColumns,
});

export const profilesTable = pgTable("profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  authProviderId: text("auth_provider_id").unique(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  role: text("role").notNull().default("Workspace Member"),
  permissions: jsonb("permissions")
    .$type<string[]>()
    .notNull()
    .default([
      "dashboard.view",
      "customers.view",
      "customers.create",
      "products.view",
      "products.create",
      "warehouses.view",
      "warehouses.create",
      "settings.manage",
    ]),
  ...auditColumns,
});

export const tenantMembershipsTable = pgTable("tenant_memberships", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenantsTable.id, { onDelete: "cascade" }),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profilesTable.id, { onDelete: "cascade" }),
  accessStatus: text("access_status").notNull().default("active"),
  ...auditColumns,
}, (table) => ({
  validAccessStatus: check(
    "tenant_memberships_access_status_check",
    sql`${table.accessStatus} in ('pending', 'active', 'revoked')`,
  ),
}));

export const customersTable = pgTable("customers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenantsTable.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  name: text("name").notNull(),
  category: text("category").notNull().default("General"),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull().default(""),
  outstandingBalance: numeric("outstanding_balance", {
    precision: 19,
    scale: 4,
    mode: "number",
  })
    .notNull()
    .default(0),
  status: text("status").notNull().default("active"),
  ...auditColumns,
});

export const productsTable = pgTable("products", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenantsTable.id, { onDelete: "cascade" }),
  sku: text("sku").notNull(),
  name: text("name").notNull(),
  category: text("category").notNull().default("General"),
  unit: text("unit").notNull().default("unit"),
  sellingPrice: numeric("selling_price", {
    precision: 19,
    scale: 4,
    mode: "number",
  })
    .notNull()
    .default(0),
  stockOnHand: numeric("stock_on_hand", {
    precision: 19,
    scale: 4,
    mode: "number",
  })
    .notNull()
    .default(0),
  reorderLevel: numeric("reorder_level", {
    precision: 19,
    scale: 4,
    mode: "number",
  })
    .notNull()
    .default(0),
  status: text("status").notNull().default("active"),
  ...auditColumns,
});

export const warehousesTable = pgTable("warehouses", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenantsTable.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  name: text("name").notNull(),
  location: text("location").notNull().default(""),
  supervisor: text("supervisor").notNull().default(""),
  stockValue: numeric("stock_value", {
    precision: 19,
    scale: 4,
    mode: "number",
  })
    .notNull()
    .default(0),
  active: boolean("active").notNull().default(true),
  isDefault: boolean("is_default").notNull().default(false),
  ...auditColumns,
});

export const activityItemsTable = pgTable("activity_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenantsTable.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 19, scale: 4, mode: "number" }),
  occurredAt: timestamp("occurred_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  actor: text("actor").notNull(),
});

export const auditLogsTable = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenantsTable.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id"),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id"),
  beforeValue: jsonb("before_value"),
  afterValue: jsonb("after_value"),
  ...auditColumns,
});

export const idempotencyKeysTable = pgTable("idempotency_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenantsTable.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  operation: text("operation").notNull(),
  result: jsonb("result"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const insertTenantSchema = createInsertSchema(tenantsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export const insertTenantSettingsSchema = createInsertSchema(
  tenantSettingsTable,
).omit({ id: true, createdAt: true, updatedAt: true });
export const insertProfileSchema = createInsertSchema(profilesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export const insertCustomerSchema = createInsertSchema(customersTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export const insertProductSchema = createInsertSchema(productsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export const insertWarehouseSchema = createInsertSchema(warehousesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export const insertActivityItemSchema = createInsertSchema(
  activityItemsTable,
).omit({ id: true });

export type Tenant = z.infer<typeof insertTenantSchema>;
export type TenantSettings = z.infer<typeof insertTenantSettingsSchema>;
export type Profile = z.infer<typeof insertProfileSchema>;
export type Customer = z.infer<typeof insertCustomerSchema>;
export type Product = z.infer<typeof insertProductSchema>;
export type Warehouse = z.infer<typeof insertWarehouseSchema>;