import type { ReactNode } from "react";
import { Link, Redirect, useLocation } from "wouter";
import { useGetTenantContext } from "@workspace/api-client-react";
import { canOpenPage, moduleOptions } from "./module-access";

export function ModulePageGate({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const tenant = useGetTenantContext();
  const user = tenant.data?.currentUser;
  const available = moduleOptions.filter((module) => canOpenPage(user, module.href));
  const fallback = available[0]?.href ?? (canOpenPage(user, "/settings") ? "/settings" : undefined);
  if (canOpenPage(user, location)) return <>{children}</>;
  // Sign-in always returns to /workspace; land on the first allowed module
  // instead of requiring Overview access for every teammate.
  if (location === "/workspace" && fallback) return <Redirect to={fallback} />;
  return <section className="mx-auto max-w-lg rounded-xl border border-border bg-card p-6" role="alert" data-testid="module-access-denied">
    <h1 className="text-xl font-extrabold">{fallback ? "Module access is not enabled" : "No modules assigned yet"}</h1>
    <p className="mt-3 text-sm leading-6 text-muted-foreground">Ask the workspace owner to update your module access in Team access.</p>
    <button type="button" disabled={tenant.isFetching} onClick={() => void tenant.refetch()} className="mt-5 mr-3 inline-flex rounded-lg border border-border px-4 py-2 text-sm font-bold disabled:opacity-50">{tenant.isFetching ? "Checking…" : "Check access again"}</button>
    {fallback && <Link href={fallback} className="mt-5 inline-flex rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">Open an available module</Link>}
  </section>;
}
