import { Router, type IRouter } from "express";
import { desc, eq, sql } from "drizzle-orm";
import {
  CreateCustomerBody,
  CreateCustomerResponse,
  ListCustomersResponse,
} from "@workspace/api-zod";
import { customersTable, db, tenantsTable } from "@workspace/db";
import { REDBRICK_TENANT_ID } from "../lib/tenant";

const router: IRouter = Router();

router.get("/customers", async (_req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(customersTable)
    .where(eq(customersTable.tenantId, REDBRICK_TENANT_ID))
    .orderBy(desc(customersTable.createdAt));

  res.json(
    ListCustomersResponse.parse(
      rows.map((customer) => ({
        id: customer.id,
        code: customer.code,
        name: customer.name,
        category: customer.category,
        phone: customer.phone,
        email: customer.email,
        outstandingBalance: customer.outstandingBalance,
        status: customer.status,
        createdAt: customer.createdAt,
      })),
    ),
  );
});

router.post("/customers", async (req, res): Promise<void> => {
  const parsed = CreateCustomerBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const customer = await db.transaction(async (tx) => {
    // Serialize customer creation for this tenant, then allocate the next code
    // from the highest existing CUS-numeric code (including legacy entries).
    const [tenant] = await tx
      .select({ id: tenantsTable.id })
      .from(tenantsTable)
      .where(eq(tenantsTable.id, REDBRICK_TENANT_ID))
      .limit(1)
      .for("update");

    if (!tenant) return null;

    const [lastCode] = await tx
      .select({
        value: sql<string>`coalesce(max(substring(${customersTable.code} from '^CUS-([0-9]+)$')::numeric), 0)::text`,
      })
      .from(customersTable)
      .where(eq(customersTable.tenantId, REDBRICK_TENANT_ID));

    const nextNumber = BigInt(lastCode.value) + 1n;
    const code = `CUS-${nextNumber.toString().padStart(4, "0")}`;

    const [created] = await tx
      .insert(customersTable)
      .values({
        tenantId: REDBRICK_TENANT_ID,
        code,
        name: parsed.data.name,
        category: parsed.data.category,
        phone: parsed.data.phone,
        email: parsed.data.email,
        status: parsed.data.status ?? "active",
      })
      .returning();

    return created ?? null;
  });

  if (!customer) {
    res.status(409).json({ error: "The customer workspace is not available." });
    return;
  }

  res.status(201).json(
    CreateCustomerResponse.parse({
      id: customer.id,
      code: customer.code,
      name: customer.name,
      category: customer.category,
      phone: customer.phone,
      email: customer.email,
      outstandingBalance: customer.outstandingBalance,
      status: customer.status,
      createdAt: customer.createdAt,
    }),
  );
});

export default router;