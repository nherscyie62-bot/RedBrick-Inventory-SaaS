import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getListTenantMembersQueryKey } from "@workspace/api-client-react";
import { ModuleAccessPicker } from "./ModuleAccessPicker";
import { WorkspaceMemberRolesPanel } from "./WorkspaceMemberRolesPanel";

function roster(client: QueryClient) {
  return renderToStaticMarkup(<QueryClientProvider client={client}><WorkspaceMemberRolesPanel /></QueryClientProvider>);
}
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, gcTime: 0 } } });

test("module picker renders 12 labeled controls, explicit no-access warning and disabled saving state", () => {
  const html = renderToStaticMarkup(<ModuleAccessPicker value={[]} onChange={() => {}} disabled idPrefix="invite-test" />);
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 12);
  assert.match(html, /No operational modules selected/);
  assert.match(html, /<fieldset[^>]*disabled/);
  assert.match(html, /for="invite-test-invoices"/);
  assert.match(html, /0 of 12 modules/);
});

test("aggregate grants disclose cross-module visibility", () => {
  const html = renderToStaticMarkup(<ModuleAccessPicker value={["dashboard", "reports"]} onChange={() => {}} />);
  assert.match(html, /company-wide totals/);
  assert.equal((html.match(/checked=""/g) ?? []).length, 2);
});

test("team roster renders loading, empty and retryable error states without crashing", () => {
  const loading = client();
  assert.match(roster(loading), /Loading workspace members/);
  loading.clear();
  const empty = client();
  empty.setQueryData(getListTenantMembersQueryKey(), []);
  assert.match(roster(empty), /No workspace members found/);
  empty.clear();
  const failed = client();
  failed.getQueryCache().build(failed, { queryKey: getListTenantMembersQueryKey() }).setState({
    status: "error", fetchStatus: "idle", error: new Error("fixture outage"), errorUpdatedAt: Date.now(),
  });
  const html = roster(failed);
  assert.match(html, /Workspace members could not be loaded/);
  assert.match(html, />\s*Retry</);
  assert.ok(!html.includes("fixture outage"));
  failed.clear();
});

test("roster shows saved pending access and protects owner from editing", () => {
  const loaded = client();
  loaded.setQueryData(getListTenantMembersQueryKey(), [
    { id: "owner", name: "Owner Fixture", email: "owner@example.test", role: "Tenant Owner", status: "active", moduleAccess: [] },
    { id: "member", name: "Member Fixture", email: "member@example.test", role: "Workspace Member", status: "pending", moduleAccess: ["invoices"] },
  ]);
  const html = roster(loaded);
  assert.match(html, /Owner role and modules protected/);
  assert.ok(!html.includes('data-testid="button-edit-member-access-owner"'));
  assert.match(html, /Invitation pending/);
  assert.match(html, /button-edit-member-access-member/);
  assert.match(html, /Invoices/);
  loaded.clear();
});
