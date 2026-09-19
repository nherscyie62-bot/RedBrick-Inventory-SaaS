import { Router, type IRouter } from "express";
import { desc, eq } from "drizzle-orm";
import {
  CreateCustomerBody,
  CreateCustomerResponse,
  ListCustomersResponse,
} from "@workspace/api-zod";
import { customersTable, db } from "@workspace/db";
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

  const [customer] = await db
    .insert(customersTable)
    .values({
      tenantId: REDBRICK_TENANT_ID,
      code: parsed.data.code,
      name: parsed.data.name,
      category: parsed.data.category,
      phone: parsed.data.phone,
      email: parsed.data.email,
      status: parsed.data.status ?? "active",
    })
    .returning();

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