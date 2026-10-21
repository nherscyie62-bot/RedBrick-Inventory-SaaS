import { Router, type IRouter } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  CreateProductBody,
  CreateProductResponse,
  DeleteProductParams,
  DeleteProductResponse,
  ListProductsResponse,
  UpdateProductBody,
  UpdateProductParams,
  UpdateProductResponse,
} from "@workspace/api-zod";
import { auditLogsTable, db, productsTable, tenantsTable } from "@workspace/db";
import { REDBRICK_TENANT_ID } from "../lib/tenant";

const router: IRouter = Router();

router.get("/products", async (_req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(productsTable)
    .where(eq(productsTable.tenantId, REDBRICK_TENANT_ID))
    .orderBy(desc(productsTable.createdAt));

  res.json(
    ListProductsResponse.parse(
      rows.map((product) => ({
        id: product.id,
        sku: product.sku,
        name: product.name,
        category: product.category,
        unit: product.unit,
        sellingPrice: product.sellingPrice,
        stockOnHand: product.stockOnHand,
        reorderLevel: product.reorderLevel,
        status: product.status,
      })),
    ),
  );
});

router.patch("/products/:productId", async (req, res): Promise<void> => {
  const parsedParams = UpdateProductParams.safeParse(req.params);
  if (!parsedParams.success) {
    res.status(400).json({ error: parsedParams.error.message });
    return;
  }
  const parsedBody = UpdateProductBody.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ error: parsedBody.error.message });
    return;
  }

  const input = parsedBody.data;
  if (!input.name.trim() || !input.unit.trim()) {
    res.status(400).json({ error: "Product name and unit cannot be blank" });
    return;
  }

  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(productsTable)
      .where(
        and(
          eq(productsTable.id, parsedParams.data.productId),
          eq(productsTable.tenantId, REDBRICK_TENANT_ID),
        ),
      )
      .limit(1)
      .for("update");
    if (!existing) return null;

    const [product] = await tx
      .update(productsTable)
      .set({
        name: input.name.trim(),
        category: input.category.trim(),
        unit: input.unit.trim(),
        sellingPrice: input.sellingPrice,
        reorderLevel: input.reorderLevel,
        status: input.status,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(productsTable.id, existing.id),
          eq(productsTable.tenantId, REDBRICK_TENANT_ID),
        ),
      )
      .returning();
    if (!product) return null;

    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID,
      actorId: res.locals.profileId as string | undefined,
      action: "product.updated",
      entityType: "product",
      entityId: product.id,
      beforeValue: {
        sku: existing.sku,
        name: existing.name,
        category: existing.category,
        unit: existing.unit,
        sellingPrice: existing.sellingPrice,
        reorderLevel: existing.reorderLevel,
        status: existing.status,
      },
      afterValue: {
        sku: product.sku,
        name: product.name,
        category: product.category,
        unit: product.unit,
        sellingPrice: product.sellingPrice,
        reorderLevel: product.reorderLevel,
        status: product.status,
      },
    });
    return product;
  });

  if (!updated) {
    res.status(404).json({ error: "Product not found" });
    return;
  }

  res.json(
    UpdateProductResponse.parse({
      id: updated.id,
      sku: updated.sku,
      name: updated.name,
      category: updated.category,
      unit: updated.unit,
      sellingPrice: updated.sellingPrice,
      stockOnHand: updated.stockOnHand,
      reorderLevel: updated.reorderLevel,
      status: updated.status,
    }),
  );
});

router.delete("/products/:productId", async (req, res): Promise<void> => {
  const parsedParams = DeleteProductParams.safeParse(req.params);
  if (!parsedParams.success) {
    res.status(400).json({ error: parsedParams.error.message });
    return;
  }

  const archived = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(productsTable)
      .where(
        and(
          eq(productsTable.id, parsedParams.data.productId),
          eq(productsTable.tenantId, REDBRICK_TENANT_ID),
        ),
      )
      .limit(1)
      .for("update");
    if (!existing) return null;
    if (existing.status === "inactive") return existing;

    const [product] = await tx
      .update(productsTable)
      .set({ status: "inactive", updatedAt: new Date() })
      .where(
        and(
          eq(productsTable.id, existing.id),
          eq(productsTable.tenantId, REDBRICK_TENANT_ID),
        ),
      )
      .returning();
    if (!product) return null;

    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID,
      actorId: res.locals.profileId as string | undefined,
      action: "product.archived",
      entityType: "product",
      entityId: product.id,
      beforeValue: { sku: existing.sku, name: existing.name, status: existing.status },
      afterValue: { sku: product.sku, name: product.name, status: product.status },
    });
    return product;
  });

  if (!archived) {
    res.status(404).json({ error: "Product not found" });
    return;
  }

  res.json(
    DeleteProductResponse.parse({
      id: archived.id,
      sku: archived.sku,
      name: archived.name,
      category: archived.category,
      unit: archived.unit,
      sellingPrice: archived.sellingPrice,
      stockOnHand: archived.stockOnHand,
      reorderLevel: archived.reorderLevel,
      status: archived.status,
    }),
  );
});

router.post("/products", async (req, res): Promise<void> => {
  const parsed = CreateProductBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const product = await db.transaction(async (tx) => {
    // Serialize product creation for this tenant so concurrent requests cannot
    // receive the same SKU. Existing non-SKU-prefixed codes are left untouched.
    const [tenant] = await tx
      .select({ id: tenantsTable.id })
      .from(tenantsTable)
      .where(eq(tenantsTable.id, REDBRICK_TENANT_ID))
      .limit(1)
      .for("update");

    if (!tenant) return null;

    const [lastSku] = await tx
      .select({
        value: sql<string>`coalesce(max(substring(${productsTable.sku} from '^SKU-([0-9]+)$')::numeric), 0)::text`,
      })
      .from(productsTable)
      .where(eq(productsTable.tenantId, REDBRICK_TENANT_ID));

    const nextNumber = BigInt(lastSku.value) + 1n;
    const sku = `SKU-${nextNumber.toString().padStart(4, "0")}`;

    const [created] = await tx
      .insert(productsTable)
      .values({
        tenantId: REDBRICK_TENANT_ID,
        sku,
        name: parsed.data.name,
        category: parsed.data.category,
        unit: parsed.data.unit,
        sellingPrice: parsed.data.sellingPrice,
        reorderLevel: parsed.data.reorderLevel,
        status: parsed.data.status ?? "active",
      })
      .returning();

    return created ?? null;
  });

  if (!product) {
    res.status(409).json({ error: "The product workspace is not available." });
    return;
  }

  res.status(201).json(
    CreateProductResponse.parse({
      id: product.id,
      sku: product.sku,
      name: product.name,
      category: product.category,
      unit: product.unit,
      sellingPrice: product.sellingPrice,
      stockOnHand: product.stockOnHand,
      reorderLevel: product.reorderLevel,
      status: product.status,
    }),
  );
});

export default router;