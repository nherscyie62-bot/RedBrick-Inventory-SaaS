import { Router, type IRouter } from "express";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import {
  GetReportsOverviewQueryParams,
  GetReportsOverviewResponse,
} from "@workspace/api-zod";
import {
  auditLogsTable,
  customerReturnLinesTable,
  customerReturnsTable,
  customersTable,
  creditNotesTable,
  db,
  inventoryBalancesTable,
  inventoryMovementsTable,
  invoiceLinesTable,
  invoicesTable,
  paymentsTable,
  productsTable,
  profilesTable,
  promotionsTable,
  promotionLinesTable,
  warehousesTable,
  writeoffLinesTable,
  writeoffsTable,
} from "@workspace/db";
import { REDBRICK_CURRENCY, REDBRICK_TENANT_ID } from "../lib/tenant";
import { validCalendarDate } from "../lib/money";

const router: IRouter = Router();
const POSTED_INVOICE_STATUSES = ["issued", "partially_paid", "paid", "overdue"];
const LIST_LIMIT = 500;
const AUDIT_LIMIT = 250;
const DAY_MS = 24 * 60 * 60 * 1000;

const numeric = (value: unknown): number => {
  const result = Number(value ?? 0);
  return Number.isFinite(result) ? result : 0;
};

router.get("/reports/overview", async (req, res): Promise<void> => {
  const parsed = GetReportsOverviewQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { fromDate, toDate } = parsed.data;
  const rangeDays = (Date.parse(toDate) - Date.parse(fromDate)) / DAY_MS;
  if (!validCalendarDate(fromDate) || !validCalendarDate(toDate) || fromDate > toDate) {
    res.status(400).json({ error: "Choose a valid report date range" });
    return;
  }
  if (rangeDays > 3660) {
    res.status(400).json({ error: "Report date ranges cannot exceed 10 years" });
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const monthStartDate = monthStart.toISOString().slice(0, 10);
  const fromTimestamp = new Date(`${fromDate}T00:00:00.000Z`);
  const throughTimestamp = new Date(`${toDate}T23:59:59.999Z`);
  const periodSalesWhere = and(
    eq(invoicesTable.tenantId, REDBRICK_TENANT_ID),
    inArray(invoicesTable.status, POSTED_INVOICE_STATUSES),
    gte(invoicesTable.issueDate, fromDate),
    lte(invoicesTable.issueDate, toDate),
  );
  const currentOpenWhere = and(
    eq(invoicesTable.tenantId, REDBRICK_TENANT_ID),
    inArray(invoicesTable.status, ["issued", "partially_paid", "overdue"]),
  );
  const periodReturnsWhere = and(
    eq(customerReturnsTable.tenantId, REDBRICK_TENANT_ID),
    eq(customerReturnsTable.status, "posted"),
    gte(customerReturnsTable.returnDate, fromDate),
    lte(customerReturnsTable.returnDate, toDate),
  );
  const periodWriteoffsWhere = and(
    eq(writeoffsTable.tenantId, REDBRICK_TENANT_ID),
    gte(writeoffsTable.createdAt, fromTimestamp),
    lte(writeoffsTable.createdAt, throughTimestamp),
  );
  const periodPromotionsWhere = and(
    eq(promotionsTable.tenantId, REDBRICK_TENANT_ID),
    gte(promotionsTable.campaignDate, fromDate),
    lte(promotionsTable.campaignDate, toDate),
  );

  const [
    dailySales,
    salesByCustomer,
    salesByWarehouse,
    salesByProduct,
    salesByCategory,
    salesBySalesperson,
    receivablesByStatus,
    openInvoices,
    overdueAmount,
    customerBalances,
    currentProducts,
    inventoryByWarehouse,
    inventoryMovements,
    movementCount,
    returnReasonHeaders,
    returnReasonLines,
    returnsByDisposition,
    returnItems,
    writeoffReasonHeaders,
    writeoffReasonLines,
    writeoffItems,
    writeoffCount,
    promotionsByCampaign,
    promotionsByDestination,
    promotionsByProduct,
    promotionItems,
    promotionCount,
    customerRows,
    customerCount,
    customerReceipts,
    auditRows,
    auditCount,
    currentSales,
    invoiceDiscountTotals,
    creditNoteIssueTotals,
    creditNoteReversalTotals,
  ] = await Promise.all([
    db.select({
      date: invoicesTable.issueDate,
      sales: sql<number>`coalesce(sum(${invoicesTable.total}), 0)::float8`,
      invoiceCount: sql<number>`count(*)::int`,
    }).from(invoicesTable).where(periodSalesWhere)
      .groupBy(invoicesTable.issueDate).orderBy(asc(invoicesTable.issueDate)),

    db.select({
      customerId: customersTable.id,
      customerCode: customersTable.code,
      customerName: customersTable.name,
      sales: sql<number>`coalesce(sum(${invoicesTable.total}), 0)::float8`,
      invoiceCount: sql<number>`count(*)::int`,
    }).from(invoicesTable)
      .innerJoin(customersTable, eq(customersTable.id, invoicesTable.customerId))
      .where(periodSalesWhere)
      .groupBy(customersTable.id, customersTable.code, customersTable.name)
      .orderBy(desc(sql`sum(${invoicesTable.total})`)),

    db.select({
      warehouseId: warehousesTable.id,
      warehouseCode: warehousesTable.code,
      warehouseName: warehousesTable.name,
      sales: sql<number>`coalesce(sum(${invoicesTable.total}), 0)::float8`,
      invoiceCount: sql<number>`count(*)::int`,
    }).from(invoicesTable)
      .innerJoin(warehousesTable, eq(warehousesTable.id, invoicesTable.warehouseId))
      .where(periodSalesWhere)
      .groupBy(warehousesTable.id, warehousesTable.code, warehousesTable.name)
      .orderBy(desc(sql`sum(${invoicesTable.total})`)),

    db.select({
      productId: productsTable.id,
      sku: productsTable.sku,
      productName: productsTable.name,
      category: productsTable.category,
      quantity: sql<number>`coalesce(sum(${invoiceLinesTable.quantity}), 0)::float8`,
      sales: sql<number>`coalesce(sum(case when ${invoicesTable.subtotal} > 0 then ${invoiceLinesTable.lineTotal} * ${invoicesTable.total} / ${invoicesTable.subtotal} else 0 end), 0)::float8`,
      invoiceCount: sql<number>`count(distinct ${invoicesTable.id})::int`,
    }).from(invoiceLinesTable)
      .innerJoin(invoicesTable, eq(invoicesTable.id, invoiceLinesTable.invoiceId))
      .innerJoin(productsTable, eq(productsTable.id, invoiceLinesTable.productId))
      .where(periodSalesWhere)
      .groupBy(productsTable.id, productsTable.sku, productsTable.name, productsTable.category)
      .orderBy(desc(sql`sum(${invoiceLinesTable.lineTotal})`)),

    db.select({
      category: productsTable.category,
      quantity: sql<number>`coalesce(sum(${invoiceLinesTable.quantity}), 0)::float8`,
      sales: sql<number>`coalesce(sum(case when ${invoicesTable.subtotal} > 0 then ${invoiceLinesTable.lineTotal} * ${invoicesTable.total} / ${invoicesTable.subtotal} else 0 end), 0)::float8`,
      invoiceCount: sql<number>`count(distinct ${invoicesTable.id})::int`,
    }).from(invoiceLinesTable)
      .innerJoin(invoicesTable, eq(invoicesTable.id, invoiceLinesTable.invoiceId))
      .innerJoin(productsTable, eq(productsTable.id, invoiceLinesTable.productId))
      .where(periodSalesWhere)
      .groupBy(productsTable.category)
      .orderBy(desc(sql`sum(${invoiceLinesTable.lineTotal})`)),

    db.select({
      salespersonId: profilesTable.id,
      salesperson: sql<string>`coalesce(${profilesTable.name}, 'Unassigned')`,
      sales: sql<number>`coalesce(sum(${invoicesTable.total}), 0)::float8`,
      invoiceCount: sql<number>`count(*)::int`,
    }).from(invoicesTable)
      .leftJoin(profilesTable, eq(profilesTable.id, invoicesTable.createdByProfileId))
      .where(periodSalesWhere)
      .groupBy(profilesTable.id, profilesTable.name)
      .orderBy(desc(sql`sum(${invoicesTable.total})`)),

    db.select({
      status: invoicesTable.status,
      invoiceCount: sql<number>`count(*)::int`,
      balance: sql<number>`coalesce(sum(greatest(${invoicesTable.total} - ${invoicesTable.amountPaid} - ${invoicesTable.creditedAmount}, 0)), 0)::float8`,
    }).from(invoicesTable)
      .where(and(
        eq(invoicesTable.tenantId, REDBRICK_TENANT_ID),
        inArray(invoicesTable.status, POSTED_INVOICE_STATUSES),
      ))
      .groupBy(invoicesTable.status),

    db.select({
      invoiceId: invoicesTable.id,
      number: invoicesTable.number,
      customerCode: customersTable.code,
      customerName: customersTable.name,
      issueDate: invoicesTable.issueDate,
      dueDate: invoicesTable.dueDate,
      status: invoicesTable.status,
      total: invoicesTable.total,
      amountPaid: invoicesTable.amountPaid,
      creditedAmount: invoicesTable.creditedAmount,
      balance: sql<number>`greatest(${invoicesTable.total} - ${invoicesTable.amountPaid} - ${invoicesTable.creditedAmount}, 0)::float8`,
    }).from(invoicesTable)
      .innerJoin(customersTable, eq(customersTable.id, invoicesTable.customerId))
      .where(and(currentOpenWhere, sql`${invoicesTable.total} > ${invoicesTable.amountPaid} + ${invoicesTable.creditedAmount}`))
      .orderBy(asc(invoicesTable.dueDate), asc(invoicesTable.issueDate))
      .limit(LIST_LIMIT),

    db.select({
      total: sql<number>`coalesce(sum(greatest(${invoicesTable.total} - ${invoicesTable.amountPaid} - ${invoicesTable.creditedAmount}, 0)), 0)::float8`,
    }).from(invoicesTable).where(and(
      currentOpenWhere,
      sql`${invoicesTable.dueDate} < ${today}`,
    )),

    db.select({
      total: sql<number>`coalesce(sum(greatest(${customersTable.outstandingBalance}, 0)), 0)::float8`,
    }).from(customersTable).where(eq(customersTable.tenantId, REDBRICK_TENANT_ID)),

    db.select({
      productId: productsTable.id,
      sku: productsTable.sku,
      productName: productsTable.name,
      category: productsTable.category,
      unit: productsTable.unit,
      stockOnHand: productsTable.stockOnHand,
      reorderLevel: productsTable.reorderLevel,
      stockValue: sql<number>`coalesce(sum(${inventoryBalancesTable.quantity} * ${inventoryBalancesTable.averageCost}), 0)::float8`,
    }).from(productsTable)
      .leftJoin(inventoryBalancesTable, and(
        eq(inventoryBalancesTable.productId, productsTable.id),
        eq(inventoryBalancesTable.tenantId, REDBRICK_TENANT_ID),
      ))
      .where(and(
        eq(productsTable.tenantId, REDBRICK_TENANT_ID),
        eq(productsTable.status, "active"),
      ))
      .groupBy(productsTable.id, productsTable.sku, productsTable.name, productsTable.category, productsTable.unit, productsTable.stockOnHand, productsTable.reorderLevel)
      .orderBy(asc(productsTable.name)),

    db.select({
      warehouseId: warehousesTable.id,
      warehouseCode: warehousesTable.code,
      warehouseName: warehousesTable.name,
      productCount: sql<number>`count(distinct ${inventoryBalancesTable.productId}) filter (where ${inventoryBalancesTable.quantity} > 0)::int`,
      quantity: sql<number>`coalesce(sum(${inventoryBalancesTable.quantity}), 0)::float8`,
      stockValue: sql<number>`${warehousesTable.stockValue}::float8`,
    }).from(warehousesTable)
      .leftJoin(inventoryBalancesTable, and(
        eq(inventoryBalancesTable.warehouseId, warehousesTable.id),
        eq(inventoryBalancesTable.tenantId, REDBRICK_TENANT_ID),
      ))
      .where(eq(warehousesTable.tenantId, REDBRICK_TENANT_ID))
      .groupBy(warehousesTable.id, warehousesTable.code, warehousesTable.name, warehousesTable.stockValue)
      .orderBy(asc(warehousesTable.name)),

    db.select({
      id: inventoryMovementsTable.id,
      occurredAt: inventoryMovementsTable.occurredAt,
      movementType: inventoryMovementsTable.movementType,
      productSku: productsTable.sku,
      productName: productsTable.name,
      warehouseName: warehousesTable.name,
      quantity: inventoryMovementsTable.quantity,
      unitCost: inventoryMovementsTable.unitCost,
      reference: inventoryMovementsTable.reference,
      reason: inventoryMovementsTable.reason,
    }).from(inventoryMovementsTable)
      .innerJoin(productsTable, eq(productsTable.id, inventoryMovementsTable.productId))
      .innerJoin(warehousesTable, eq(warehousesTable.id, inventoryMovementsTable.warehouseId))
      .where(and(
        eq(inventoryMovementsTable.tenantId, REDBRICK_TENANT_ID),
        gte(inventoryMovementsTable.occurredAt, fromTimestamp),
        lte(inventoryMovementsTable.occurredAt, throughTimestamp),
      ))
      .orderBy(desc(inventoryMovementsTable.occurredAt))
      .limit(LIST_LIMIT),

    db.select({ total: sql<number>`count(*)::int` }).from(inventoryMovementsTable).where(and(
      eq(inventoryMovementsTable.tenantId, REDBRICK_TENANT_ID),
      gte(inventoryMovementsTable.occurredAt, fromTimestamp),
      lte(inventoryMovementsTable.occurredAt, throughTimestamp),
    )),

    db.select({
      reason: customerReturnsTable.reason,
      returnCount: sql<number>`count(*)::int`,
      creditAmount: sql<number>`coalesce(sum(${customerReturnsTable.creditAmount}), 0)::float8`,
    }).from(customerReturnsTable).where(periodReturnsWhere)
      .groupBy(customerReturnsTable.reason)
      .orderBy(desc(sql`sum(${customerReturnsTable.creditAmount})`)),

    db.select({
      reason: customerReturnsTable.reason,
      quantity: sql<number>`coalesce(sum(${customerReturnLinesTable.quantity}), 0)::float8`,
    }).from(customerReturnLinesTable)
      .innerJoin(customerReturnsTable, eq(customerReturnsTable.id, customerReturnLinesTable.returnId))
      .where(periodReturnsWhere)
      .groupBy(customerReturnsTable.reason),

    db.select({
      disposition: customerReturnLinesTable.disposition,
      lineCount: sql<number>`count(*)::int`,
      quantity: sql<number>`coalesce(sum(${customerReturnLinesTable.quantity}), 0)::float8`,
      returnedValue: sql<number>`coalesce(sum(${customerReturnLinesTable.grossAmount}), 0)::float8`,
    }).from(customerReturnLinesTable)
      .innerJoin(customerReturnsTable, eq(customerReturnsTable.id, customerReturnLinesTable.returnId))
      .where(periodReturnsWhere)
      .groupBy(customerReturnLinesTable.disposition),

    db.select({
      id: customerReturnsTable.id,
      number: customerReturnsTable.number,
      returnDate: customerReturnsTable.returnDate,
      customerName: customersTable.name,
      invoiceNumber: invoicesTable.number,
      reason: customerReturnsTable.reason,
      status: customerReturnsTable.status,
      quantity: sql<number>`coalesce(sum(${customerReturnLinesTable.quantity}), 0)::float8`,
      creditAmount: customerReturnsTable.creditAmount,
    }).from(customerReturnsTable)
      .innerJoin(customersTable, eq(customersTable.id, customerReturnsTable.customerId))
      .innerJoin(invoicesTable, eq(invoicesTable.id, customerReturnsTable.invoiceId))
      .innerJoin(customerReturnLinesTable, eq(customerReturnLinesTable.returnId, customerReturnsTable.id))
      .where(periodReturnsWhere)
      .groupBy(customerReturnsTable.id, customerReturnsTable.number, customerReturnsTable.returnDate, customersTable.name, invoicesTable.number, customerReturnsTable.reason, customerReturnsTable.status, customerReturnsTable.creditAmount)
      .orderBy(desc(customerReturnsTable.returnDate), desc(customerReturnsTable.createdAt))
      .limit(LIST_LIMIT),

    db.select({
      reason: writeoffsTable.reason,
      writeoffCount: sql<number>`count(*)::int`,
      totalCost: sql<number>`coalesce(sum(${writeoffsTable.totalCost}), 0)::float8`,
    }).from(writeoffsTable)
      .where(and(periodWriteoffsWhere, eq(writeoffsTable.status, "posted")))
      .groupBy(writeoffsTable.reason),

    db.select({
      reason: writeoffsTable.reason,
      quantity: sql<number>`coalesce(sum(${writeoffLinesTable.quantity}), 0)::float8`,
    }).from(writeoffLinesTable)
      .innerJoin(writeoffsTable, eq(writeoffsTable.id, writeoffLinesTable.writeoffId))
      .where(and(periodWriteoffsWhere, eq(writeoffsTable.status, "posted")))
      .groupBy(writeoffsTable.reason),

    db.select({
      id: writeoffsTable.id,
      number: writeoffsTable.number,
      createdAt: writeoffsTable.createdAt,
      warehouseName: warehousesTable.name,
      status: writeoffsTable.status,
      reason: writeoffsTable.reason,
      quantity: sql<number>`coalesce((select sum(${writeoffLinesTable.quantity}) from ${writeoffLinesTable} where ${writeoffLinesTable.writeoffId} = ${writeoffsTable.id}), 0)::float8`,
      totalCost: writeoffsTable.totalCost,
      requestedBy: sql<string>`coalesce((select ${profilesTable.name} from ${profilesTable} where ${profilesTable.id} = ${writeoffsTable.requestedByProfileId}), 'Unknown')`,
      approvedBy: sql<string | null>`(select ${profilesTable.name} from ${profilesTable} where ${profilesTable.id} = ${writeoffsTable.approvedByProfileId})`,
    }).from(writeoffsTable)
      .innerJoin(warehousesTable, eq(warehousesTable.id, writeoffsTable.warehouseId))
      .where(periodWriteoffsWhere)
      .orderBy(desc(writeoffsTable.createdAt))
      .limit(LIST_LIMIT),

    db.select({ total: sql<number>`count(*)::int` }).from(writeoffsTable).where(periodWriteoffsWhere),

    db.select({
      campaignName: promotionsTable.name,
      campaignCount: sql<number>`count(distinct ${promotionsTable.id})::int`,
      quantity: sql<number>`coalesce(sum(${promotionLinesTable.quantity}), 0)::float8`,
      totalCost: sql<number>`coalesce(sum(${promotionLinesTable.totalCost}), 0)::float8`,
    }).from(promotionsTable)
      .innerJoin(promotionLinesTable, eq(promotionLinesTable.promotionId, promotionsTable.id))
      .where(and(periodPromotionsWhere, eq(promotionsTable.status, "posted")))
      .groupBy(promotionsTable.name)
      .orderBy(desc(sql`sum(${promotionLinesTable.totalCost})`)),

    db.select({
      destination: promotionsTable.destination,
      distributionCount: sql<number>`count(distinct ${promotionsTable.id})::int`,
      quantity: sql<number>`coalesce(sum(${promotionLinesTable.quantity}), 0)::float8`,
      totalCost: sql<number>`coalesce(sum(${promotionLinesTable.totalCost}), 0)::float8`,
    }).from(promotionsTable)
      .innerJoin(promotionLinesTable, eq(promotionLinesTable.promotionId, promotionsTable.id))
      .where(and(periodPromotionsWhere, eq(promotionsTable.status, "posted")))
      .groupBy(promotionsTable.destination)
      .orderBy(desc(sql`sum(${promotionLinesTable.totalCost})`)),

    db.select({
      productSku: productsTable.sku,
      productName: productsTable.name,
      quantity: sql<number>`coalesce(sum(${promotionLinesTable.quantity}), 0)::float8`,
      totalCost: sql<number>`coalesce(sum(${promotionLinesTable.totalCost}), 0)::float8`,
    }).from(promotionLinesTable)
      .innerJoin(promotionsTable, eq(promotionsTable.id, promotionLinesTable.promotionId))
      .innerJoin(productsTable, eq(productsTable.id, promotionLinesTable.productId))
      .where(and(periodPromotionsWhere, eq(promotionsTable.status, "posted")))
      .groupBy(productsTable.sku, productsTable.name)
      .orderBy(desc(sql`sum(${promotionLinesTable.totalCost})`)),

    db.select({
      id: promotionsTable.id,
      number: promotionsTable.number,
      campaignDate: promotionsTable.campaignDate,
      campaignName: promotionsTable.name,
      destination: promotionsTable.destination,
      status: promotionsTable.status,
      quantity: sql<number>`coalesce((select sum(${promotionLinesTable.quantity}) from ${promotionLinesTable} where ${promotionLinesTable.promotionId} = ${promotionsTable.id}), 0)::float8`,
      totalCost: promotionsTable.totalCost,
    }).from(promotionsTable)
      .where(periodPromotionsWhere)
      .orderBy(desc(promotionsTable.campaignDate), desc(promotionsTable.createdAt))
      .limit(LIST_LIMIT),

    db.select({ total: sql<number>`count(*)::int` }).from(promotionsTable).where(periodPromotionsWhere),

    db.select({
      id: customersTable.id,
      code: customersTable.code,
      name: customersTable.name,
      category: customersTable.category,
      status: customersTable.status,
      currentBalance: customersTable.outstandingBalance,
    }).from(customersTable)
      .where(eq(customersTable.tenantId, REDBRICK_TENANT_ID))
      .orderBy(desc(customersTable.outstandingBalance), asc(customersTable.name))
      .limit(LIST_LIMIT),

    db.select({ total: sql<number>`count(*)::int` }).from(customersTable).where(eq(customersTable.tenantId, REDBRICK_TENANT_ID)),

    db.select({
      customerId: paymentsTable.customerId,
      receivedTotal: sql<number>`coalesce(sum(${paymentsTable.amount}), 0)::float8`,
    }).from(paymentsTable)
      .where(and(
        eq(paymentsTable.tenantId, REDBRICK_TENANT_ID),
        gte(paymentsTable.paymentDate, fromDate),
        lte(paymentsTable.paymentDate, toDate),
      ))
      .groupBy(paymentsTable.customerId),

    db.select({
      id: auditLogsTable.id,
      createdAt: auditLogsTable.createdAt,
      actor: sql<string>`coalesce(${profilesTable.name}, 'System')`,
      action: auditLogsTable.action,
      entityType: auditLogsTable.entityType,
      entityId: auditLogsTable.entityId,
    }).from(auditLogsTable)
      .leftJoin(profilesTable, eq(profilesTable.id, auditLogsTable.actorId))
      .where(and(
        eq(auditLogsTable.tenantId, REDBRICK_TENANT_ID),
        gte(auditLogsTable.createdAt, fromTimestamp),
        lte(auditLogsTable.createdAt, throughTimestamp),
      ))
      .orderBy(desc(auditLogsTable.createdAt))
      .limit(AUDIT_LIMIT),

    db.select({ total: sql<number>`count(*)::int` }).from(auditLogsTable).where(and(
      eq(auditLogsTable.tenantId, REDBRICK_TENANT_ID),
      gte(auditLogsTable.createdAt, fromTimestamp),
      lte(auditLogsTable.createdAt, throughTimestamp),
    )),

    db.select({
      todaySales: sql<number>`coalesce(sum(${invoicesTable.total}) filter (where ${invoicesTable.issueDate} = ${today}), 0)::float8`,
      monthlySales: sql<number>`coalesce(sum(${invoicesTable.total}) filter (where ${invoicesTable.issueDate} >= ${monthStartDate}), 0)::float8`,
    }).from(invoicesTable).where(and(
      eq(invoicesTable.tenantId, REDBRICK_TENANT_ID),
      inArray(invoicesTable.status, POSTED_INVOICE_STATUSES),
    )),

    db.select({
      total: sql<number>`coalesce(sum(${invoicesTable.discountAmount}), 0)::float8`,
    }).from(invoicesTable).where(periodSalesWhere),

    db.select({
      invoiceCredits: sql<number>`coalesce(sum(${creditNotesTable.amount}) filter (where ${creditNotesTable.applicationType} = 'invoice'), 0)::float8`,
      accountCredits: sql<number>`coalesce(sum(${creditNotesTable.amount}) filter (where ${creditNotesTable.applicationType} = 'account'), 0)::float8`,
    }).from(creditNotesTable).where(and(
      eq(creditNotesTable.tenantId, REDBRICK_TENANT_ID),
      gte(creditNotesTable.issueDate, fromDate),
      lte(creditNotesTable.issueDate, toDate),
    )),

    db.select({
      invoiceCredits: sql<number>`coalesce(sum(${creditNotesTable.amount}) filter (where ${creditNotesTable.applicationType} = 'invoice'), 0)::float8`,
      accountCredits: sql<number>`coalesce(sum(${creditNotesTable.amount}) filter (where ${creditNotesTable.applicationType} = 'account'), 0)::float8`,
    }).from(creditNotesTable).where(and(
      eq(creditNotesTable.tenantId, REDBRICK_TENANT_ID),
      eq(creditNotesTable.status, "reversed"),
      gte(creditNotesTable.reversedAt, fromTimestamp),
      lte(creditNotesTable.reversedAt, throughTimestamp),
    )),
  ]);

  const reasonQuantities = new Map(returnReasonLines.map((row) => [row.reason, numeric(row.quantity)]));
  const writeoffQuantities = new Map(writeoffReasonLines.map((row) => [row.reason, numeric(row.quantity)]));
  const salesByCustomerMap = new Map(salesByCustomer.map((row) => [row.customerId, row]));
  const receiptByCustomerMap = new Map(customerReceipts.map((row) => [row.customerId, numeric(row.receivedTotal)]));
  const overdueByCustomer = await db.select({
    customerId: invoicesTable.customerId,
    balance: sql<number>`coalesce(sum(greatest(${invoicesTable.total} - ${invoicesTable.amountPaid} - ${invoicesTable.creditedAmount}, 0)), 0)::float8`,
  }).from(invoicesTable).where(and(
    currentOpenWhere,
    sql`${invoicesTable.dueDate} < ${today}`,
  )).groupBy(invoicesTable.customerId);
  const overdueByCustomerMap = new Map(overdueByCustomer.map((row) => [row.customerId, numeric(row.balance)]));

  const salesTotal = dailySales.reduce((total, row) => total + numeric(row.sales), 0);
  const invoiceCount = dailySales.reduce((total, row) => total + numeric(row.invoiceCount), 0);
  const postedWriteoffCost = writeoffReasonHeaders.reduce((total, row) => total + numeric(row.totalCost), 0);
  const postedPromotionCost = promotionsByCampaign.reduce((total, row) => total + numeric(row.totalCost), 0);
  const returnCredits = returnReasonHeaders.reduce((total, row) => total + numeric(row.creditAmount), 0);
  const invoiceCredits = numeric(creditNoteIssueTotals[0]?.invoiceCredits);
  const accountCredits = numeric(creditNoteIssueTotals[0]?.accountCredits);
  const creditNoteReversals = numeric(creditNoteReversalTotals[0]?.invoiceCredits) + numeric(creditNoteReversalTotals[0]?.accountCredits);
  const inventoryValue = inventoryByWarehouse.reduce((total, row) => total + numeric(row.stockValue), 0);
  const auditTotal = numeric(auditCount[0]?.total);

  const result = {
    currency: REDBRICK_CURRENCY,
    fromDate,
    toDate,
    asOfDate: today,
    kpis: {
      todaySales: numeric(currentSales[0]?.todaySales),
      monthlySales: numeric(currentSales[0]?.monthlySales),
      periodSales: salesTotal,
      invoiceCount,
      outstandingReceivables: numeric(customerBalances[0]?.total),
      overdueReceivables: numeric(overdueAmount[0]?.total),
      inventoryValue,
      lowStockItems: currentProducts.filter((row) => numeric(row.stockOnHand) > 0 && numeric(row.stockOnHand) <= numeric(row.reorderLevel)).length,
      outOfStockItems: currentProducts.filter((row) => numeric(row.stockOnHand) <= 0).length,
      returnCredits,
      postedWriteoffCost,
      postedPromotionCost,
    },
    sales: {
      trend: dailySales.map((row) => ({ date: row.date, sales: numeric(row.sales), invoiceCount: numeric(row.invoiceCount) })),
      byCustomer: salesByCustomer.map((row) => ({
        customerId: row.customerId, customerCode: row.customerCode, customerName: row.customerName,
        sales: numeric(row.sales), invoiceCount: numeric(row.invoiceCount),
      })),
      byProduct: salesByProduct.map((row) => ({
        productId: row.productId, sku: row.sku, productName: row.productName, category: row.category,
        quantity: numeric(row.quantity), sales: numeric(row.sales), invoiceCount: numeric(row.invoiceCount),
      })),
      byWarehouse: salesByWarehouse.map((row) => ({
        warehouseId: row.warehouseId, warehouseCode: row.warehouseCode, warehouseName: row.warehouseName,
        sales: numeric(row.sales), invoiceCount: numeric(row.invoiceCount),
      })),
      byCategory: salesByCategory.map((row) => ({
        category: row.category, quantity: numeric(row.quantity), sales: numeric(row.sales), invoiceCount: numeric(row.invoiceCount),
      })),
      bySalesperson: salesBySalesperson.map((row) => ({
        salespersonId: row.salespersonId, salesperson: row.salesperson,
        sales: numeric(row.sales), invoiceCount: numeric(row.invoiceCount),
      })),
      adjustments: {
        invoiceDiscounts: numeric(invoiceDiscountTotals[0]?.total),
        invoiceCredits,
        accountCredits,
        creditNoteReversals,
        netCreditNotes: invoiceCredits + accountCredits - creditNoteReversals,
      },
    },
    receivables: {
      includesOpeningBalances: true,
      byStatus: receivablesByStatus.map((row) => ({
        status: row.status, invoiceCount: numeric(row.invoiceCount), balance: numeric(row.balance),
      })),
      openInvoices: openInvoices.map((row) => ({
        invoiceId: row.invoiceId, number: row.number, customerCode: row.customerCode, customerName: row.customerName,
        issueDate: row.issueDate, dueDate: row.dueDate, status: row.status,
        total: numeric(row.total), amountPaid: numeric(row.amountPaid), creditedAmount: numeric(row.creditedAmount),
        balance: numeric(row.balance),
      })),
    },
    inventory: {
      products: currentProducts.map((row) => {
        const stockOnHand = numeric(row.stockOnHand);
        const reorderLevel = numeric(row.reorderLevel);
        return {
          productId: row.productId, sku: row.sku, productName: row.productName, category: row.category,
          unit: row.unit, stockOnHand, reorderLevel, stockValue: numeric(row.stockValue),
          lowStock: stockOnHand > 0 && stockOnHand <= reorderLevel, outOfStock: stockOnHand <= 0,
        };
      }),
      byWarehouse: inventoryByWarehouse.map((row) => ({
        warehouseId: row.warehouseId, warehouseCode: row.warehouseCode, warehouseName: row.warehouseName,
        productCount: numeric(row.productCount), quantity: numeric(row.quantity), stockValue: numeric(row.stockValue),
      })),
      movements: inventoryMovements.map((row) => ({
        id: row.id, occurredAt: row.occurredAt.toISOString(), movementType: row.movementType,
        productSku: row.productSku, productName: row.productName, warehouseName: row.warehouseName,
        quantity: numeric(row.quantity), unitCost: numeric(row.unitCost), reference: row.reference, reason: row.reason,
      })),
      movementCount: numeric(movementCount[0]?.total),
    },
    returns: {
      byReason: returnReasonHeaders.map((row) => ({
        reason: row.reason, returnCount: numeric(row.returnCount),
        quantity: reasonQuantities.get(row.reason) ?? 0, creditAmount: numeric(row.creditAmount),
      })),
      byDisposition: returnsByDisposition.map((row) => ({
        disposition: row.disposition, lineCount: numeric(row.lineCount),
        quantity: numeric(row.quantity), returnedValue: numeric(row.returnedValue),
      })),
      items: returnItems.map((row) => ({
        id: row.id, number: row.number, returnDate: row.returnDate,
        customerName: row.customerName, invoiceNumber: row.invoiceNumber, reason: row.reason,
        status: row.status, quantity: numeric(row.quantity), creditAmount: numeric(row.creditAmount),
      })),
      totalCount: returnReasonHeaders.reduce((total, row) => total + numeric(row.returnCount), 0),
    },
    losses: {
      byReason: writeoffReasonHeaders.map((row) => ({
        reason: row.reason, writeoffCount: numeric(row.writeoffCount),
        quantity: writeoffQuantities.get(row.reason) ?? 0, totalCost: numeric(row.totalCost),
      })),
      items: writeoffItems.map((row) => ({
        id: row.id, number: row.number, createdAt: row.createdAt.toISOString(),
        warehouseName: row.warehouseName, status: row.status, reason: row.reason,
        quantity: numeric(row.quantity), totalCost: numeric(row.totalCost),
        requestedBy: row.requestedBy, approvedBy: row.approvedBy,
      })),
      totalCount: numeric(writeoffCount[0]?.total),
    },
    promotions: {
      byCampaign: promotionsByCampaign.map((row) => ({
        campaignName: row.campaignName, campaignCount: numeric(row.campaignCount),
        quantity: numeric(row.quantity), totalCost: numeric(row.totalCost),
      })),
      byDestination: promotionsByDestination.map((row) => ({
        destination: row.destination || "Unspecified", distributionCount: numeric(row.distributionCount),
        quantity: numeric(row.quantity), totalCost: numeric(row.totalCost),
      })),
      byProduct: promotionsByProduct.map((row) => ({
        productSku: row.productSku, productName: row.productName,
        quantity: numeric(row.quantity), totalCost: numeric(row.totalCost),
      })),
      items: promotionItems.map((row) => ({
        id: row.id, number: row.number, campaignDate: row.campaignDate,
        campaignName: row.campaignName, destination: row.destination || "Unspecified",
        status: row.status, quantity: numeric(row.quantity), totalCost: numeric(row.totalCost),
      })),
      totalCount: numeric(promotionCount[0]?.total),
    },
    customers: {
      performance: customerRows.map((row) => {
        const sales = salesByCustomerMap.get(row.id);
        return {
          customerId: row.id, customerCode: row.code, customerName: row.name,
          category: row.category, status: row.status,
          invoiceCount: numeric(sales?.invoiceCount), salesTotal: numeric(sales?.sales),
          receivedTotal: receiptByCustomerMap.get(row.id) ?? 0,
          currentBalance: numeric(row.currentBalance),
          overdueBalance: overdueByCustomerMap.get(row.id) ?? 0,
        };
      }),
      totalCount: numeric(customerCount[0]?.total),
    },
    audit: {
      items: auditRows.map((row) => ({
        id: row.id, createdAt: row.createdAt.toISOString(), actor: row.actor,
        action: row.action, entityType: row.entityType, entityId: row.entityId,
      })),
      totalCount: auditTotal,
      truncated: auditTotal > AUDIT_LIMIT,
    },
  };

  res.json(GetReportsOverviewResponse.parse(result));
});

export default router;
