import { Router, type IRouter } from "express";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import {
  GetDashboardActivityResponse,
  GetDashboardSalesTrendQueryParams,
  GetDashboardSalesTrendResponse,
  GetDashboardSummaryResponse,
} from "@workspace/api-zod";
import {
  activityItemsTable,
  customersTable,
  invoicesTable,
  paymentAllocationsTable,
  paymentsTable,
  productsTable,
  warehousesTable,
  db,
} from "@workspace/db";
import { REDBRICK_TENANT_ID } from "../lib/tenant";
import { validCalendarDate } from "../lib/money";

const router: IRouter = Router();

router.get("/dashboard/summary", async (_req, res): Promise<void> => {
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const monthStartDate = monthStart.toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);

  const [customers, products, warehouses, sales, paidInvoices] = await Promise.all([
    db
      .select({
        count: sql<number>`count(*) filter (where ${customersTable.status} = 'active')::int`,
        outstanding: sql<number>`coalesce(sum(greatest(${customersTable.outstandingBalance}, 0)), 0)::numeric`,
      })
      .from(customersTable)
      .where(eq(customersTable.tenantId, REDBRICK_TENANT_ID)),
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
      .select({
        todaySales: sql<number>`coalesce(sum(${invoicesTable.total}) filter (where ${invoicesTable.issueDate} = ${today}), 0)::numeric`,
        monthlySales: sql<number>`coalesce(sum(${invoicesTable.total}) filter (where ${invoicesTable.issueDate} >= ${monthStartDate}), 0)::numeric`,
        outstanding: sql<number>`coalesce(sum(greatest(${invoicesTable.total} - ${invoicesTable.amountPaid} - ${invoicesTable.creditedAmount}, 0)) filter (where ${invoicesTable.status} in ('issued', 'partially_paid', 'overdue')), 0)::numeric`,
        overdue: sql<number>`coalesce(sum(greatest(${invoicesTable.total} - ${invoicesTable.amountPaid} - ${invoicesTable.creditedAmount}, 0)) filter (where ${invoicesTable.status} in ('issued', 'partially_paid', 'overdue') and ${invoicesTable.dueDate} < ${today}), 0)::numeric`,
      })
      .from(invoicesTable)
      .where(
        and(
          eq(invoicesTable.tenantId, REDBRICK_TENANT_ID),
          sql`${invoicesTable.status} in ('issued', 'partially_paid', 'paid', 'overdue')`,
        ),
      ),
    db
      .select({
        count: sql<number>`count(distinct ${paymentAllocationsTable.invoiceId})::int`,
      })
      .from(paymentAllocationsTable)
      .innerJoin(paymentsTable, eq(paymentsTable.id, paymentAllocationsTable.paymentId))
      .innerJoin(invoicesTable, eq(invoicesTable.id, paymentAllocationsTable.invoiceId))
      .where(
        and(
          eq(paymentsTable.tenantId, REDBRICK_TENANT_ID),
          eq(invoicesTable.tenantId, REDBRICK_TENANT_ID),
          eq(invoicesTable.status, "paid"),
          gte(paymentsTable.paymentDate, monthStartDate),
          lte(paymentsTable.paymentDate, today),
        ),
      ),
  ]);

  const totals = sales[0];
  res.json(
    GetDashboardSummaryResponse.parse({
      todaySales: Number(totals?.todaySales ?? 0),
      monthlySales: Number(totals?.monthlySales ?? 0),
      outstandingReceivables: Number(customers[0]?.outstanding ?? 0),
      overdueReceivables: Number(totals?.overdue ?? 0),
      inventoryValue: Number(warehouses[0]?.inventoryValue ?? 0),
      lowStockItems: Number(products[0]?.lowStock ?? 0),
      topProduct: "Premium Storage Box",
      activeCustomers: Number(customers[0]?.count ?? 0),
      paidInvoicesThisMonth: Number(paidInvoices[0]?.count ?? 0),
    }),
  );
});

router.get("/dashboard/sales-trend", async (req, res): Promise<void> => {
  const parsed = GetDashboardSalesTrendQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { fromDate, toDate } = parsed.data;
  if (!validCalendarDate(fromDate) || !validCalendarDate(toDate) || fromDate > toDate) {
    res.status(400).json({ error: "Choose a valid sales date range" });
    return;
  }

  const rows = await db.select({
    date: invoicesTable.issueDate,
    sales: sql<number>`coalesce(sum(${invoicesTable.total}), 0)::float8`,
    invoiceCount: sql<number>`count(*)::int`,
  }).from(invoicesTable).where(and(
    eq(invoicesTable.tenantId, REDBRICK_TENANT_ID),
    sql`${invoicesTable.status} in ('issued', 'partially_paid', 'paid', 'overdue')`,
    gte(invoicesTable.issueDate, fromDate),
    lte(invoicesTable.issueDate, toDate),
  )).groupBy(invoicesTable.issueDate).orderBy(invoicesTable.issueDate);

  res.json(GetDashboardSalesTrendResponse.parse(rows));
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