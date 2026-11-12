import { useLocation } from "wouter";
import {
  useGetModuleCustomers, useGetModuleProducts, useGetModuleWarehouses,
  useGetModuleInvoices, useGetModuleBalances, useGetModuleInvoice, useGetInvoice,
  useGetTenantContext, type WorkspaceModule,
  getGetModuleCustomersQueryKey, getGetModuleProductsQueryKey, getGetModuleWarehousesQueryKey,
  getGetModuleInvoicesQueryKey, getGetModuleBalancesQueryKey, getGetModuleInvoiceQueryKey, getGetInvoiceQueryKey,
} from "@workspace/api-client-react";
import { canUseModule, moduleForPage } from "../auth/module-access";

function useWorkflowModule(candidates: WorkspaceModule[]) {
  const [location] = useLocation();
  const tenant = useGetTenantContext();
  const current = moduleForPage(location);
  const allowed = candidates.filter((key) => canUseModule(tenant.data?.currentUser, key));
  const module = current && allowed.includes(current) ? current : allowed[0];
  return { module: module ?? candidates[0], enabled: !!module };
}

export function useWorkflowCustomers() {
  const { module, enabled } = useWorkflowModule(["invoices", "payments", "credit-notes"]);
  return useGetModuleCustomers(module, { query: { queryKey: getGetModuleCustomersQueryKey(module), enabled } });
}
export function useWorkflowProducts() {
  const { module, enabled } = useWorkflowModule(["dashboard", "inventory", "invoices", "writeoffs", "promotions"]);
  return useGetModuleProducts(module, { query: { queryKey: getGetModuleProductsQueryKey(module), enabled } });
}
export function useWorkflowWarehouses() {
  const { module, enabled } = useWorkflowModule(["inventory", "invoices", "writeoffs", "promotions"]);
  return useGetModuleWarehouses(module, { query: { queryKey: getGetModuleWarehousesQueryKey(module), enabled } });
}
export function useWorkflowInvoices() {
  const { module, enabled } = useWorkflowModule(["payments", "credit-notes"]);
  return useGetModuleInvoices(module, { query: { queryKey: getGetModuleInvoicesQueryKey(module), enabled } });
}
export function useWorkflowBalances() {
  const { module, enabled } = useWorkflowModule(["writeoffs", "promotions"]);
  return useGetModuleBalances(module, { query: { queryKey: getGetModuleBalancesQueryKey(module), enabled } });
}
export function useDocumentInvoice(id: string) {
  const tenant = useGetTenantContext();
  const directAllowed = canUseModule(tenant.data?.currentUser, "invoices");
  const { module, enabled } = useWorkflowModule(["payments", "credit-notes"]);
  const direct = useGetInvoice(id, { query: { queryKey: getGetInvoiceQueryKey(id), enabled: directAllowed } });
  const lookup = useGetModuleInvoice(module, id, { query: { queryKey: getGetModuleInvoiceQueryKey(module, id), enabled: !directAllowed && enabled } });
  return directAllowed ? direct : lookup;
}
