import { Router, type IRouter } from "express";
import { desc, eq, sql } from "drizzle-orm";
import {
  CreateProductBody,
  CreateProductResponse,
  ListProductsResponse,
} from "@workspace/api-zod";
import { db, productsTable, tenantsTable } from "@workspace/db";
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