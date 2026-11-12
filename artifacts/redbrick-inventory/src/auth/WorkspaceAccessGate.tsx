import { useEffect, useRef, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getGetTenantContextQueryKey, useGetTenantContext } from "@workspace/api-client-react";
import { useMaloAuth } from "./AuthProvider";
import { accessErrorStatus, workspaceAccessProblem } from "./workspace-access";
import { AppLoadingScreen } from "@/components/AppLoadingScreen";

export function WorkspaceAccessGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const previousAccess = useRef<string | undefined>(undefined);
  const { user, signOut } = useMaloAuth();
  const tenant = useGetTenantContext({
    query: {
      queryKey: getGetTenantContextQueryKey(),
      staleTime: 0,
      refetchOnMount: "always",
      refetchOnWindowFocus: true,
      refetchInterval: 30_000,
      retry: (count, error) => ![401, 403].includes(accessErrorStatus(error) ?? 0) && count < 2,
    },
  });
  const access = tenant.data ? JSON.stringify([tenant.data.currentUser.role, tenant.data.currentUser.moduleAccess]) : undefined;
  useEffect(() => {
    if (!access) return;
    if (previousAccess.current && previousAccess.current !== access) {
      const filters = { predicate: (query: { queryKey: readonly unknown[] }) =>
        JSON.stringify(query.queryKey) !== JSON.stringify(getGetTenantContextQueryKey()) };
      void queryClient.cancelQueries(filters).then(() => queryClient.resetQueries(filters));
    }
    previousAccess.current = access;
  }, [access, queryClient]);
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
  if (!tenant.data) return <AppLoadingScreen message="Checking your workspace access…" />;
  return <>{children}</>;
}
