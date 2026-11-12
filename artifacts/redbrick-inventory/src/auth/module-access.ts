import type { CurrentUser, WorkspaceModule } from "@workspace/api-client-react";

export const moduleOptions: { key: WorkspaceModule; label: string; href: string }[] = [
  { key: "dashboard", label: "Overview", href: "/workspace" },
  { key: "inventory", label: "Inventory", href: "/inventory" },
  { key: "invoices", label: "Invoices", href: "/invoices" },
  { key: "credit-notes", label: "Credit notes", href: "/credit-notes" },
  { key: "payments", label: "Payments", href: "/payments" },
  { key: "customers", label: "Customers", href: "/customers" },
  { key: "products", label: "Products", href: "/products" },
  { key: "warehouses", label: "Warehouses", href: "/warehouses" },
  { key: "returns", label: "Returns", href: "/returns" },
  { key: "writeoffs", label: "Write-offs", href: "/writeoffs" },
  { key: "promotions", label: "Marketing", href: "/promotions" },
  { key: "reports", label: "Reports", href: "/reports" },
];

export function canUseModule(user: CurrentUser | undefined, key: WorkspaceModule): boolean {
  return !!user && (user.role === "Tenant Owner" || (Array.isArray(user.moduleAccess) && user.moduleAccess.includes(key)));
}

export function moduleForPage(path: string): WorkspaceModule | undefined {
  return moduleOptions.find((module) => module.href === path.split("?")[0])?.key;
}

export function canOpenPage(user: CurrentUser | undefined, path: string): boolean {
  if (!user) return false;
  if (path.split("?")[0] === "/settings") return ["Tenant Owner", "Workspace Admin"].includes(user.role);
  const module = moduleForPage(path);
  return !!module && canUseModule(user, module);
}
