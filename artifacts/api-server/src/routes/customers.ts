import { Router, type IRouter } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  CreateCustomerBody,
  CreateCustomerResponse,
  ListCustomersResponse,
  UpdateCustomerBody,
  UpdateCustomerParams,
  UpdateCustomerResponse,
} from "@workspace/api-zod";
import { auditLogsTable, customersTable, db, tenantsTable } from "@workspace/db";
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

router.patch("/customers/:customerId", async (req, res): Promise<void> => {
  const parsedParams = UpdateCustomerParams.safeParse(req.params);
  if (!parsedParams.success) {
    res.status(400).json({ error: parsedParams.error.message });
    return;
  }
  const parsedBody = UpdateCustomerBody.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ error: parsedBody.error.message });
    return;
  }

  const input = parsedBody.data;
  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(customersTable)
      .where(
        and(
          eq(customersTable.id, parsedParams.data.customerId),
          eq(customersTable.tenantId, REDBRICK_TENANT_ID),
        ),
      )
      .limit(1)
      .for("update");
    if (!existing) return null;

    const [customer] = await tx
      .update(customersTable)
      .set({
        name: input.name.trim(),
        category: input.category.trim(),
        phone: input.phone.trim(),
        email: input.email.trim(),
        status: input.status,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(customersTable.id, existing.id),
          eq(customersTable.tenantId, REDBRICK_TENANT_ID),
        ),
      )
      .returning();
    if (!customer) return null;

    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID,
      actorId: res.locals.profileId as string | undefined,
      action: "customer.updated",
      entityType: "customer",
      entityId: customer.id,
      beforeValue: {
        code: existing.code,
        name: existing.name,
        category: existing.category,
        phone: existing.phone,
        email: existing.email,
        status: existing.status,
      },
      afterValue: {
        code: customer.code,
        name: customer.name,
        category: customer.category,
        phone: customer.phone,
        email: customer.email,
        status: customer.status,
      },
    });
    return customer;
  });

  if (!updated) {
    res.status(404).json({ error: "Customer not found" });
    return;
  }

  res.json(
    UpdateCustomerResponse.parse({
      id: updated.id,
      code: updated.code,
      name: updated.name,
      category: updated.category,
      phone: updated.phone,
      email: updated.email,
      outstandingBalance: updated.outstandingBalance,
      status: updated.status,
      createdAt: updated.createdAt,
    }),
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