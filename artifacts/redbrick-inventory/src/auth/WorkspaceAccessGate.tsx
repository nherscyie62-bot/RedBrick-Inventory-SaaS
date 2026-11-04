import type { ReactNode } from "react";
import { getGetTenantContextQueryKey, useGetTenantContext } from "@workspace/api-client-react";
import { useMaloAuth } from "./AuthProvider";
import { accessErrorStatus, workspaceAccessProblem } from "./workspace-access";

export function WorkspaceAccessGate({ children }: { children: ReactNode }) {
  const { user, signOut } = useMaloAuth();
  const tenant = useGetTenantContext({
    query: {
      queryKey: getGetTenantContextQueryKey(),
      retry: (count, error) => ![401, 403].includes(accessErrorStatus(error) ?? 0) && count < 2,
    },
  });
  if (tenant.isError) {
    const problem = workspaceAccessProblem(tenant.error);
    return (
      <main className="grid min-h-[100dvh] place-items-center bg-background px-5">
        <section className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-sm"
          role="alert" data-testid="workspace-access-error">
          <h1 className="text-xl font-extrabold">{problem.title}</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">{problem.description}</p>
          {user?.primaryEmailAddress && <p className="mt-3 break-all text-sm">Signed in as {user.primaryEmailAddress.emailAddress}</p>}
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" disabled={tenant.isFetching} onClick={() => void tenant.refetch()}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50">
              {tenant.isFetching ? "Checking…" : "Check access again"}
            </button>
            <button type="button" onClick={() => void signOut()} className="rounded-lg border border-border px-4 py-2 text-sm font-bold">Sign out</button>
          </div>
        </section>
      </main>
    );
  }
  if (!tenant.data) return <main className="grid min-h-[100dvh] place-items-center bg-background px-5" role="status">Checking your workspace access…</main>;
  return <>{children}</>;
}
