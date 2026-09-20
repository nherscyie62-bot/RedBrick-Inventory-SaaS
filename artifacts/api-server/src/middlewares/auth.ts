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

  const [profile] = await db
    .insert(profilesTable)
    .values({
      authProviderId: userId,
      name: "Workspace member",
      email: `${userId}@clerk.local`,
      role: "Tenant Admin",
      permissions: defaultPermissions,
    })
    .returning({ id: profilesTable.id });

  if (!profile) {
    res.status(500).json({ error: "Could not provision workspace profile" });
    return;
  }

  await db
    .insert(tenantMembershipsTable)
    .values({
      tenantId: REDBRICK_TENANT_ID,
      profileId: profile.id,
    })
    .onConflictDoNothing();

  res.locals.profileId = profile.id;
  res.locals.tenantId = REDBRICK_TENANT_ID;
  next();
}