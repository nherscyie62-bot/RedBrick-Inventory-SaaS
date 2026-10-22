import { createHash } from "node:crypto";
import { Router, type IRouter } from "express";
import { alias } from "drizzle-orm/pg-core";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  CreateCreditNoteBody,
  CreateCreditNoteResponse,
  ListCreditNotesQueryParams,
  ListCreditNotesResponse,
  ReverseCreditNoteBody,
  ReverseCreditNoteParams,
  ReverseCreditNoteResponse,
} from "@workspace/api-zod";
import {
  activityItemsTable,
  auditLogsTable,
  creditNoteApplicationsTable,
  creditNotesTable,
  customersTable,
  db,
  invoicesTable,
  profilesTable,
  tenantSettingsTable,
} from "@workspace/db";
import { REDBRICK_TENANT_ID } from "../lib/tenant";
import { toUnits, unitsDecimal, unitsNumber, validCalendarDate } from "../lib/money";

const router: IRouter = Router();
const reverserProfile = alias(profilesTable, "credit_note_reverser");

async function creditNoteResponse(id: string) {
  const [note] = await db.select({
    id: creditNotesTable.id,
    number: creditNotesTable.number,
    customerId: creditNotesTable.customerId,
    customerName: customersTable.name,
    issueDate: creditNotesTable.issueDate,
    reason: creditNotesTable.reason,
    notes: creditNotesTable.notes,
    applicationType: creditNotesTable.applicationType,
    amount: creditNotesTable.amount,
    status: creditNotesTable.status,
    actor: profilesTable.name,
    createdAt: creditNotesTable.createdAt,
    reversedAt: creditNotesTable.reversedAt,
    reversalReason: creditNotesTable.reversalReason,
    reversedBy: reverserProfile.name,
  }).from(creditNotesTable)
    .innerJoin(customersTable, eq(customersTable.id, creditNotesTable.customerId))
    .leftJoin(profilesTable, eq(profilesTable.id, creditNotesTable.actorProfileId))
    .leftJoin(reverserProfile, eq(reverserProfile.id, creditNotesTable.reversedByProfileId))
    .where(and(eq(creditNotesTable.id, id), eq(creditNotesTable.tenantId, REDBRICK_TENANT_ID)))
    .limit(1);
  if (!note) return null;

  const allocations = await db.select({
    invoiceId: creditNoteApplicationsTable.invoiceId,
    invoiceNumber: invoicesTable.number,
    amount: creditNoteApplicationsTable.amount,
  }).from(creditNoteApplicationsTable)
    .innerJoin(invoicesTable, eq(invoicesTable.id, creditNoteApplicationsTable.invoiceId))
    .where(eq(creditNoteApplicationsTable.creditNoteId, id))
    .orderBy(invoicesTable.number);

  return {
    ...note,
    actor: note.actor ?? "Workspace member",
    reversedBy: note.reversedBy ?? "",
    reversalReason: note.reversalReason ?? "",
    allocations,
  };
}

function invoiceStatusAfterCredit(invoice: typeof invoicesTable.$inferSelect, creditedUnits: bigint) {
  const openUnits = toUnits(invoice.total) - toUnits(invoice.amountPaid) - creditedUnits;
  if (openUnits <= 0n) return "paid";
  if (invoice.dueDate < new Date().toISOString().slice(0, 10)) return "overdue";
  return toUnits(invoice.amountPaid) + creditedUnits > 0n ? "partially_paid" : "issued";
}

router.get("/credit-notes", async (req, res): Promise<void> => {
  const parsed = ListCreditNotesQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const rows = await db.select({ id: creditNotesTable.id }).from(creditNotesTable)
    .where(and(
      eq(creditNotesTable.tenantId, REDBRICK_TENANT_ID),
      parsed.data.customerId ? eq(creditNotesTable.customerId, parsed.data.customerId) : undefined,
    ))
    .orderBy(desc(creditNotesTable.issueDate), desc(creditNotesTable.createdAt));
  const notes = await Promise.all(rows.map((row) => creditNoteResponse(row.id)));
  res.json(ListCreditNotesResponse.parse(notes.filter(Boolean)));
});

router.post("/credit-notes", async (req, res): Promise<void> => {
  const parsed = CreateCreditNoteBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const input = parsed.data;
  const issueDate = input.issueDate.toISOString().slice(0, 10);
  if (!validCalendarDate(issueDate)) {
    res.status(400).json({ error: "Enter a valid credit note date" });
    return;
  }

  let amount: bigint;
  let allocations: { invoiceId: string; amount: bigint }[];
  try {
    amount = toUnits(input.amount);
    allocations = input.allocations
      .map((row) => ({ invoiceId: row.invoiceId, amount: toUnits(row.amount) }))
      .sort((a, b) => a.invoiceId.localeCompare(b.invoiceId));
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
    return;
  }
  const allocated = allocations.reduce((sum, row) => sum + row.amount, 0n);
  if (
    amount <= 0n ||
    new Set(allocations.map((row) => row.invoiceId)).size !== allocations.length ||
    (input.applicationType === "invoice" && (allocations.length === 0 || allocated !== amount)) ||
    (input.applicationType === "account" && allocations.length > 0)
  ) {
    res.status(400).json({ error: "Invoice credit allocations must equal the note amount; account-level credits cannot include invoice allocations" });
    return;
  }

  const fingerprint = createHash("sha256").update(JSON.stringify({
    customerId: input.customerId,
    issueDate,
    reason: input.reason,
    notes: input.notes.trim(),
    applicationType: input.applicationType,
    amount: unitsDecimal(amount),
    allocations: allocations.map((row) => ({ invoiceId: row.invoiceId, amount: unitsDecimal(row.amount) })),
  })).digest("hex");

  const result = await db.transaction(async (tx) => {
    const [settings] = await tx.select().from(tenantSettingsTable)
      .where(eq(tenantSettingsTable.tenantId, REDBRICK_TENANT_ID))
      .limit(1)
      .for("update");
    if (!settings) return { error: "Tenant configuration is missing", status: 409 as const };

    const [existing] = await tx.select().from(creditNotesTable).where(and(
      eq(creditNotesTable.tenantId, REDBRICK_TENANT_ID),
      eq(creditNotesTable.idempotencyKey, input.idempotencyKey),
    )).limit(1);
    if (existing) {
      return existing.requestFingerprint === fingerprint
        ? { id: existing.id }
        : { error: "This credit note request key was already used for different details", status: 409 as const };
    }

    const lockedInvoices = new Map<string, typeof invoicesTable.$inferSelect>();
    if (input.applicationType === "invoice") {
      for (const allocation of allocations) {
        const [invoice] = await tx.select().from(invoicesTable).where(and(
          eq(invoicesTable.id, allocation.invoiceId),
          eq(invoicesTable.tenantId, REDBRICK_TENANT_ID),
        )).limit(1).for("update");
        if (!invoice || invoice.customerId !== input.customerId) {
          return { error: "An allocated invoice does not belong to this customer", status: 404 as const };
        }
        if (!["issued", "partially_paid", "overdue"].includes(invoice.status)) {
          return { error: `${invoice.number} is not an open posted invoice`, status: 409 as const };
        }
        const remaining = toUnits(invoice.total) - toUnits(invoice.amountPaid) - toUnits(invoice.creditedAmount);
        if (allocation.amount > remaining) {
          return { error: `Credit exceeds the remaining balance on ${invoice.number}`, status: 409 as const };
        }
        lockedInvoices.set(invoice.id, invoice);
      }
    } else {
      const openInvoices = await tx.select().from(invoicesTable).where(and(
        eq(invoicesTable.tenantId, REDBRICK_TENANT_ID),
        eq(invoicesTable.customerId, input.customerId),
        sql`${invoicesTable.status} not in ('draft', 'cancelled')`,
      )).orderBy(invoicesTable.id).for("update");
      for (const invoice of openInvoices) lockedInvoices.set(invoice.id, invoice);
    }

    const [customer] = await tx.select().from(customersTable).where(and(
      eq(customersTable.id, input.customerId),
      eq(customersTable.tenantId, REDBRICK_TENANT_ID),
    )).limit(1).for("update");
    if (!customer) return { error: "Customer not found", status: 404 as const };

    if (input.applicationType === "account") {
      const invoiceBalance = [...lockedInvoices.values()].reduce((sum, invoice) => {
        const open = toUnits(invoice.total) - toUnits(invoice.amountPaid) - toUnits(invoice.creditedAmount);
        return sum + (open > 0n ? open : 0n);
      }, 0n);
      const accountBalance = toUnits(customer.outstandingBalance) - invoiceBalance;
      if (accountBalance <= 0n || amount > accountBalance) {
        return { error: "Account-level credits can only reduce the customer's carried-forward balance. Apply this credit to an open invoice instead.", status: 409 as const };
      }
    }

    const [count] = await tx.select({ value: sql<number>`count(*)::int` }).from(creditNotesTable)
      .where(eq(creditNotesTable.tenantId, REDBRICK_TENANT_ID));
    const number = `CN-${String(count.value + 1).padStart(5, "0")}`;
    const [created] = await tx.insert(creditNotesTable).values({
      tenantId: REDBRICK_TENANT_ID,
      customerId: customer.id,
      number,
      issueDate,
      reason: input.reason,
      notes: input.notes.trim(),
      applicationType: input.applicationType,
      amount: unitsNumber(amount),
      status: "posted",
      idempotencyKey: input.idempotencyKey,
      requestFingerprint: fingerprint,
      actorProfileId: res.locals.profileId as string | undefined,
    }).returning({ id: creditNotesTable.id });

    for (const allocation of allocations) {
      const invoice = lockedInvoices.get(allocation.invoiceId)!;
      await tx.insert(creditNoteApplicationsTable).values({
        creditNoteId: created.id,
        invoiceId: invoice.id,
        amount: unitsNumber(allocation.amount),
      });
      const creditedUnits = toUnits(invoice.creditedAmount) + allocation.amount;
      await tx.update(invoicesTable).set({
        creditedAmount: unitsNumber(creditedUnits),
        status: invoiceStatusAfterCredit(invoice, creditedUnits),
        updatedAt: new Date(),
      }).where(eq(invoicesTable.id, invoice.id));
    }

    await tx.update(customersTable).set({
      outstandingBalance: sql`${customersTable.outstandingBalance} - ${unitsDecimal(amount)}`,
      updatedAt: new Date(),
    }).where(eq(customersTable.id, customer.id));
    await tx.insert(activityItemsTable).values({
      tenantId: REDBRICK_TENANT_ID,
      type: "credit_note",
      title: `${number} posted`,
      description: input.applicationType === "account"
        ? `${customer.name} · account-level credit`
        : `${customer.name} · applied to ${allocations.length} invoice${allocations.length === 1 ? "" : "s"}`,
      amount: unitsNumber(amount),
      actor: "Workspace member",
    });
    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID,
      actorId: res.locals.profileId as string | undefined,
      action: "credit_note.posted",
      entityType: "credit_note",
      entityId: created.id,
      afterValue: {
        number,
        customerId: customer.id,
        issueDate,
        reason: input.reason,
        applicationType: input.applicationType,
        amount: unitsDecimal(amount),
        allocations: allocations.map((row) => ({ invoiceId: row.invoiceId, amount: unitsDecimal(row.amount) })),
      },
    });
    return { id: created.id };
  });

  if ("error" in result) {
    res.status(result.status ?? 500).json({ error: result.error });
    return;
  }
  const response = await creditNoteResponse(result.id);
  res.status(201).json(CreateCreditNoteResponse.parse(response));
});

router.post("/credit-notes/:creditNoteId/reverse", async (req, res): Promise<void> => {
  const params = ReverseCreditNoteParams.safeParse(req.params);
  const parsedBody = ReverseCreditNoteBody.safeParse(req.body);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  if (!parsedBody.success) {
    res.status(400).json({ error: parsedBody.error.message });
    return;
  }
  const reason = parsedBody.data.reason.trim();
  if (reason.length < 3) {
    res.status(400).json({ error: "Enter a clear reason for reversing this credit note" });
    return;
  }

  const result = await db.transaction(async (tx) => {
    const [note] = await tx.select().from(creditNotesTable).where(and(
      eq(creditNotesTable.id, params.data.creditNoteId),
      eq(creditNotesTable.tenantId, REDBRICK_TENANT_ID),
    )).limit(1).for("update");
    if (!note) return { error: "Credit note not found", status: 404 as const };
    if (note.status === "reversed") return { error: "This credit note has already been reversed", status: 409 as const };

    const allocations = await tx.select().from(creditNoteApplicationsTable)
      .where(eq(creditNoteApplicationsTable.creditNoteId, note.id))
      .orderBy(creditNoteApplicationsTable.invoiceId);
    const lockedInvoices = new Map<string, typeof invoicesTable.$inferSelect>();
    for (const allocation of allocations) {
      const [invoice] = await tx.select().from(invoicesTable).where(and(
        eq(invoicesTable.id, allocation.invoiceId),
        eq(invoicesTable.tenantId, REDBRICK_TENANT_ID),
      )).limit(1).for("update");
      if (!invoice || toUnits(invoice.creditedAmount) < toUnits(allocation.amount)) {
        return { error: "The invoice credit history changed; refresh and review before reversing", status: 409 as const };
      }
      lockedInvoices.set(invoice.id, invoice);
    }

    const [customer] = await tx.select().from(customersTable).where(and(
      eq(customersTable.id, note.customerId),
      eq(customersTable.tenantId, REDBRICK_TENANT_ID),
    )).limit(1).for("update");
    if (!customer) return { error: "Customer not found", status: 404 as const };

    for (const allocation of allocations) {
      const invoice = lockedInvoices.get(allocation.invoiceId)!;
      const creditedUnits = toUnits(invoice.creditedAmount) - toUnits(allocation.amount);
      await tx.update(invoicesTable).set({
        creditedAmount: unitsNumber(creditedUnits),
        status: invoiceStatusAfterCredit(invoice, creditedUnits),
        updatedAt: new Date(),
      }).where(eq(invoicesTable.id, invoice.id));
    }
    await tx.update(customersTable).set({
      outstandingBalance: sql`${customersTable.outstandingBalance} + ${note.amount}`,
      updatedAt: new Date(),
    }).where(eq(customersTable.id, customer.id));
    await tx.update(creditNotesTable).set({
      status: "reversed",
      reversedAt: new Date(),
      reversedByProfileId: res.locals.profileId as string | undefined,
      reversalReason: reason,
      updatedAt: new Date(),
    }).where(eq(creditNotesTable.id, note.id));
    await tx.insert(activityItemsTable).values({
      tenantId: REDBRICK_TENANT_ID,
      type: "credit_note.reversal",
      title: `${note.number} reversed`,
      description: `${customer.name} · ${reason}`,
      amount: note.amount,
      actor: "Workspace member",
    });
    await tx.insert(auditLogsTable).values({
      tenantId: REDBRICK_TENANT_ID,
      actorId: res.locals.profileId as string | undefined,
      action: "credit_note.reversed",
      entityType: "credit_note",
      entityId: note.id,
      beforeValue: { status: note.status, amount: note.amount },
      afterValue: { status: "reversed", reason },
    });
    return { id: note.id };
  });

  if ("error" in result) {
    res.status(result.status ?? 500).json({ error: result.error });
    return;
  }
  res.json(ReverseCreditNoteResponse.parse(await creditNoteResponse(result.id)));
});

export default router;
