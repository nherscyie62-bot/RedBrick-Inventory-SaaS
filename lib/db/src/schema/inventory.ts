import {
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
  profilesTable,
  productsTable,
  tenantsTable,
  warehousesTable,
} from "./redbrick";

export const inventoryBalancesTable = pgTable(
  "inventory_balances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenantsTable.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => productsTable.id, { onDelete: "cascade" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehousesTable.id, { onDelete: "cascade" }),
    quantity: numeric("quantity", {
      precision: 19,
      scale: 4,
      mode: "number",
    })
      .notNull()
      .default(0),
    averageCost: numeric("average_cost", {
      precision: 19,
      scale: 4,
      mode: "number",
    })
      .notNull()
      .default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    tenantProductWarehouseUnique: uniqueIndex(
      "inventory_balances_tenant_product_warehouse_unique",
    ).on(table.tenantId, table.productId, table.warehouseId),
    tenantIndex: index("inventory_balances_tenant_idx").on(table.tenantId),
  }),
);

export const inventoryMovementsTable = pgTable(
  "inventory_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenantsTable.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => productsTable.id),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehousesTable.id),
    movementType: text("movement_type").notNull(),
    quantity: numeric("quantity", {
      precision: 19,
      scale: 4,
      mode: "number",
    }).notNull(),
    unitCost: numeric("unit_cost", {
      precision: 19,
      scale: 4,
      mode: "number",
    })
      .notNull()
      .default(0),
    reference: text("reference").notNull().default(""),
    reason: text("reason").notNull().default(""),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    actorProfileId: uuid("actor_profile_id").references(() => profilesTable.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => ({
    tenantCreatedIndex: index("inventory_movements_tenant_created_idx").on(
      table.tenantId,
      table.createdAt,
    ),
  }),
);

export const insertInventoryBalanceSchema = createInsertSchema(
  inventoryBalancesTable,
).omit({ id: true, updatedAt: true });
export const insertInventoryMovementSchema = createInsertSchema(
  inventoryMovementsTable,
).omit({ id: true, createdAt: true });

export type InventoryBalance = z.infer<typeof insertInventoryBalanceSchema>;
export type InventoryMovement = z.infer<typeof insertInventoryMovementSchema>;