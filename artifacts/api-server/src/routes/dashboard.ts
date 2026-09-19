import { Router, type IRouter } from "express";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import {
  GetDashboardActivityResponse,
  GetDashboardSummaryResponse,
} from "@workspace/api-zod";
import {
  activityItemsTable,
  customersTable,
  productsTable,
  warehousesTable,
  db,
} from "@workspace/db";
import { REDBRICK_TENANT_ID } from "../lib/tenant";

const router: IRouter = Router();

router.get("/dashboard/summary", async (_req, res): Promise<void> => {
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  const [customers, products, warehouses, monthlySales] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(customersTable)
      .where(
        and(
          eq(customersTable.tenantId, REDBRICK_TENANT_ID),
          eq(customersTable.status, "active"),
        ),
      ),
    db
      .select({
        lowStock: sql<number>`count(*) filter (where ${productsTable.stockOnHand} <= ${productsTable.reorderLevel})::int`,
      })
      .from(productsTable)
      .where(eq(productsTable.tenantId, REDBRICK_TENANT_ID)),
    db
      .select({ inventoryValue: sql<number>`coalesce(sum(${warehousesTable.stockValue}), 0)::numeric` })
      .from(warehousesTable)
      .where(eq(warehousesTable.tenantId, REDBRICK_TENANT_ID)),
    db
      .select({ total: sql<number>`coalesce(sum(${activityItemsTable.amount}), 0)::numeric` })
      .from(activityItemsTable)
      .where(
        and(
          eq(activityItemsTable.tenantId, REDBRICK_TENANT_ID),
          eq(activityItemsTable.type, "invoice"),
          gte(activityItemsTable.occurredAt, monthStart),
        ),
      ),
  ]);

  const monthlyTotal = Number(monthlySales[0]?.total ?? 0);
  res.json(
    GetDashboardSummaryResponse.parse({
      todaySales: monthlyTotal,
      monthlySales: monthlyTotal,
      outstandingReceivables: 25880,
      overdueReceivables: 7640,
      inventoryValue: Number(warehouses[0]?.inventoryValue ?? 0),
      lowStockItems: Number(products[0]?.lowStock ?? 0),
      topProduct: "Premium Storage Box",
      activeCustomers: Number(customers[0]?.count ?? 0),
    }),
  );
});

router.get("/dashboard/activity", async (_req, res): Promise<void> => {
  const activity = await db
    .select()
    .from(activityItemsTable)
    .where(eq(activityItemsTable.tenantId, REDBRICK_TENANT_ID))
    .orderBy(desc(activityItemsTable.occurredAt))
    .limit(12);

  res.json(
    GetDashboardActivityResponse.parse(
      activity.map((item) => ({
        id: item.id,
        type: item.type,
        title: item.title,
        description: item.description,
        amount: item.amount,
        occurredAt: item.occurredAt,
        actor: item.actor,
      })),
    ),
  );
});

export default router;