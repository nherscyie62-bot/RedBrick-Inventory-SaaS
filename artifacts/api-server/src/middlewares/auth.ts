import type { NextFunction, Request, Response } from "express";
import { getAuth } from "@clerk/express";
import { and, eq } from "drizzle-orm";
import {
  db,
  profilesTable,
  tenantMembershipsTable,
} from "@workspace/db";
import {
  REDBRICK_PROFILE_ID,
  REDBRICK_TENANT_ID,
} from "../lib/tenant";

const defaultPermissions = [
  "dashboard.view",
  "customers.view",
  "customers.create",
  "products.view",
  "products.create",
  "warehouses.view",
  "warehouses.create",
  "settings.manage",
];

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const auth = getAuth(req);
  const userId = auth?.userId;

  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const existing = await db
    .select({ profileId: profilesTable.id })
    .from(profilesTable)
    .where(eq(profilesTable.authProviderId, userId))
    .limit(1);

  if (existing[0]) {
    res.locals.profileId = existing[0].profileId;
    res.locals.tenantId = REDBRICK_TENANT_ID;
    next();
    return;
  }

  // The first page issues several authenticated queries at once. Provisioning
  // must tolerate concurrent requests for the same new Clerk identity.
  const profileId = await db.transaction(async (tx) => {
    const [created] = await tx.insert(profilesTable).values({
      authProviderId: userId,
      name: "Workspace member",
      email: `${userId}@clerk.local`,
      role: "Tenant Admin",
      permissions: defaultPermissions,
    }).onConflictDoNothing().returning({ id: profilesTable.id });
    const [found] = created ? [created] : await tx.select({ id: profilesTable.id })
      .from(profilesTable).where(eq(profilesTable.authProviderId, userId)).limit(1);
    if (!found) return undefined;
    await tx.insert(tenantMembershipsTable).values({
      tenantId: REDBRICK_TENANT_ID, profileId: found.id,
    }).onConflictDoNothing();
    return found.id;
  });

  if (!profileId) {
    res.status(500).json({ error: "Could not provision workspace profile" });
    return;
  }

  res.locals.profileId = profileId;
  res.locals.tenantId = REDBRICK_TENANT_ID;
  next();
}