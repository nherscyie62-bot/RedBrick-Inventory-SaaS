import type { RequestHandler } from "express";
import { hasModuleAccess, isWorkspaceModule, type WorkspaceModule } from "../lib/workspacePermissions";

// These are supporting, read-only datasets, not access to the source module's
// pages or mutations. Invoices must still work without catalogue-management access.
export const workflowLookups: Partial<Record<WorkspaceModule, readonly string[]>> = {
  dashboard: ["products"],
  inventory: ["products", "warehouses"],
  invoices: ["customers", "products", "warehouses"],
  "credit-notes": ["customers", "invoices"],
  payments: ["customers", "invoices"],
  writeoffs: ["products", "warehouses", "balances"],
  promotions: ["products", "warehouses", "balances"],
};

export function moduleForApiRequest(path: string, method: string): WorkspaceModule | null {
  const lookup = /^\/module-lookups\/([^/]+)\/([^/]+)(?:\/([^/]+))?\/?$/.exec(path);
  if (lookup) {
    const [, module, resource, id] = lookup;
    if (method !== "GET" || !isWorkspaceModule(module) || !workflowLookups[module]?.includes(resource)) return null;
    if (id && (resource !== "invoices" || !/^[0-9a-f-]{36}$/i.test(id))) return null;
    return module;
  }
  const first = path.split("/")[1];
  if (first === "customer-statements") return "payments";
  if (first === "storage") return "writeoffs";
  return isWorkspaceModule(first) ? first : null;
}

export const requireModuleAccess: RequestHandler = (req, res, next) => {
  // Tenant context and read-only settings are needed by all documents; their
  // write/team endpoints retain their separate owner/admin checks.
  if (req.path === "/tenant" || req.path.startsWith("/tenant/")) { next(); return; }
  const module = moduleForApiRequest(req.path, req.method);
  if (!module || !hasModuleAccess(
    String(res.locals.identityRole ?? ""),
    res.locals.identityPermissions ?? [],
    module,
  )) {
    res.status(403).json({ error: "You do not have access to this module", code: "MODULE_ACCESS_DENIED" });
    return;
  }
  next();
};
