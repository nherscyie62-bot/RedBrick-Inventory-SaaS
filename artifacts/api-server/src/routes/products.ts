import { Router, type IRouter } from "express";
import { desc, eq } from "drizzle-orm";
import {
  CreateProductBody,
  CreateProductResponse,
  ListProductsResponse,
} from "@workspace/api-zod";
import { db, productsTable } from "@workspace/db";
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

  const [product] = await db
    .insert(productsTable)
    .values({
      tenantId: REDBRICK_TENANT_ID,
      sku: parsed.data.sku,
      name: parsed.data.name,
      category: parsed.data.category,
      unit: parsed.data.unit,
      sellingPrice: parsed.data.sellingPrice,
      reorderLevel: parsed.data.reorderLevel,
      status: parsed.data.status ?? "active",
    })
    .returning();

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