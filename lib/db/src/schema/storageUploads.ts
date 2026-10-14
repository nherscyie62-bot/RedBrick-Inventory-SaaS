import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uuid, bigint } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { tenantsTable, profilesTable } from "./redbrick";

export const storageUploadsTable = pgTable("storage_uploads", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenantsTable.id),
  objectPath: text("object_path").notNull().unique(),
  fileName: text("file_name").notNull(),
  contentType: text("content_type").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  status: text("status").notNull().default("pending"),
  uploadedByProfileId: uuid("uploaded_by_profile_id").notNull().references(() => profilesTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tenantHistory: index("storage_uploads_tenant_history_idx").on(table.tenantId, table.createdAt),
  validState: check("storage_uploads_valid_status", sql`${table.status} in ('pending','ready','used')`),
  validSize: check("storage_uploads_valid_size", sql`${table.sizeBytes} > 0`),
}));

export const insertStorageUploadSchema = createInsertSchema(storageUploadsTable).omit({ id: true, createdAt: true });
export type StorageUpload = typeof storageUploadsTable.$inferSelect;
