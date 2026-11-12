import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, RefreshCw, Shield, Users } from 'lucide-react';
import {
  getGetTenantContextQueryKey,
  getGetTenantTeamQueryKey,
  getListTenantMembersQueryKey,
  useListTenantMembers,
  useUpdateTenantMemberRole,
  type TenantMember,
  type WorkspaceModule,
} from '@workspace/api-client-react';
import { moduleOptions } from '@/auth/module-access';
import { ModuleAccessPicker } from './ModuleAccessPicker';

type AssignableRole = 'Workspace Admin' | 'Workspace Member';

function roleName(role: TenantMember['role']) {
  return role === 'Tenant Owner' ? 'Owner' : role === 'Workspace Admin' ? 'Admin' : 'Member';
}

function labelFor(key: WorkspaceModule) {
  return moduleOptions.find((m) => m.key === key)?.label ?? key;
}

function errorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'data' in error) {
    const data = (error as { data?: unknown }).data;
    if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') return data.error;
  }
  return 'Access could not be updated. Refresh the roster and try again.';
}

export function WorkspaceMemberRolesPanel() {
  const members = useListTenantMembers({ query: { queryKey: getListTenantMembersQueryKey() } });

  return <section className="mt-5 rounded-xl border border-border bg-card p-5 shadow-xs sm:p-6" data-testid="panel-workspace-member-roles">
    <div className="mb-4 flex items-start gap-3">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground"><Users className="h-4 w-4" /></div>
      <div>
        <h2 className="text-sm font-extrabold">Existing teammates</h2>
        <p className="mt-1 max-w-2xl text-[11px] leading-5 text-muted-foreground">Change a teammate between Admin and Member and choose which operational modules they can open. Only the workspace owner can grant Admin; tax audit access remains owner-only.</p>
      </div>
    </div>

    <div className="mb-4 grid gap-2 text-[10px] leading-4 text-muted-foreground sm:grid-cols-2">
      <div className="rounded-lg border border-border bg-muted/30 p-3"><span className="font-bold text-foreground">Role authority is separate.</span> Admins manage company settings and team invitations whatever modules they hold. Tax audit stays with the Owner. Module grants never add these powers.</div>
      <div className="rounded-lg border border-border bg-muted/30 p-3"><span className="font-bold text-foreground">Module grants open pages.</span> Granted workflows may read supporting lookups (customers, products, warehouses, invoices) read-only. Overview and Reports show cross-module aggregate totals. Existing teammates keep prior access until edited; new invitations may start with none.</div>
    </div>

    {members.isLoading && <div className="space-y-2" role="status" aria-label="Loading workspace members">
      {[1, 2, 3].map((row) => <div key={row} className="h-12 animate-pulse rounded-lg bg-muted" />)}
    </div>}
    {members.isError && <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-[11px] text-destructive" role="alert">
      <span>Workspace members could not be loaded.</span>
      <button type="button" onClick={() => void members.refetch()} className="inline-flex items-center gap-1.5 font-bold underline"><RefreshCw className="h-3 w-3" /> Retry</button>
    </div>}
    {!members.isLoading && !members.isError && members.data?.length === 0 && <p className="rounded-lg bg-muted/40 px-4 py-5 text-center text-[11px] text-muted-foreground">No workspace members found.</p>}
    {!members.isLoading && !members.isError && !!members.data?.length && <ul className="divide-y divide-border rounded-lg border border-border">
      {members.data.map((member) => <MemberRoleRow key={member.id} member={member} />)}
    </ul>}
  </section>;
}

function MemberRoleRow({ member }: { member: TenantMember }) {
  const queryClient = useQueryClient();
  const updateRole = useUpdateTenantMemberRole();
  const isOwner = member.role === 'Tenant Owner';
  const serverRole: AssignableRole = member.role === 'Workspace Admin' ? 'Workspace Admin' : 'Workspace Member';
  const serverModules = member.moduleAccess;
  const [editing, setEditing] = useState(false);
  const [draftRole, setDraftRole] = useState<AssignableRole>(serverRole);
  const [draftModules, setDraftModules] = useState<WorkspaceModule[]>(serverModules);
  const [confirming, setConfirming] = useState(false);
  const [saved, setSaved] = useState(false);
  const pending = updateRole.isPending;

  useEffect(() => {
    if (editing) return;
    setDraftRole(serverRole);
    setDraftModules(member.moduleAccess);
    setConfirming(false);
  }, [editing, serverRole, member.moduleAccess]);

  const added = draftModules.filter((k) => !serverModules.includes(k));
  const removed = serverModules.filter((k) => !draftModules.includes(k));
  const roleChanged = draftRole !== serverRole;
  const changed = !isOwner && (roleChanged || added.length > 0 || removed.length > 0);

  const touch = () => { updateRole.reset(); setSaved(false); setConfirming(false); };
  const cancel = () => { updateRole.reset(); setDraftRole(serverRole); setDraftModules(serverModules); setConfirming(false); setEditing(false); };

  const save = () => updateRole.mutate(
    { profileId: member.id, data: { role: draftRole, moduleAccess: draftModules } },
    { onSuccess: async () => {
      setConfirming(false);
      setEditing(false);
      setSaved(true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListTenantMembersQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetTenantContextQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetTenantTeamQueryKey() }),
      ]);
    } },
  );

  const summary = isOwner ? 'All modules' : serverModules.length === 0 ? 'No modules' : serverModules.length === moduleOptions.length ? 'All 12 modules' : serverModules.map(labelFor).join(', ');

  return <li className="p-4 text-[11px]" data-testid={`row-member-${member.id}`}>
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold">{member.name}</span>
          <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${isOwner ? 'bg-primary/10 text-primary' : 'bg-secondary text-secondary-foreground'}`}>{roleName(member.role)}</span>
          <span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold ${member.status === 'active' ? 'bg-accent/10 text-accent' : 'bg-amber-500/10 text-amber-700'}`}>{member.status === 'active' ? 'Active' : 'Invitation pending'}</span>
        </div>
        <div className="mt-1 text-[10px] text-muted-foreground">{member.email}</div>
        <div className="mt-1.5 text-[10px] text-muted-foreground" data-testid={`text-member-modules-${member.id}`}><span className="font-mono uppercase tracking-[.1em]">Modules:</span> <span className={!isOwner && serverModules.length === 0 ? 'font-semibold text-amber-700' : ''}>{summary}</span></div>
      </div>
      <div className="flex shrink-0 flex-col items-start gap-1.5 sm:items-end">
        {isOwner ? <span className="text-[10px] text-muted-foreground">Owner role and modules protected</span>
          : !editing && <button type="button" onClick={() => { touch(); setEditing(true); }} className="inline-flex h-9 items-center rounded-lg border border-border px-3 text-[10px] font-bold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30" data-testid={`button-edit-member-access-${member.id}`}>Edit access</button>}
        {saved && !editing && <p className="inline-flex items-center gap-1 text-[10px] font-semibold text-accent" role="status"><Shield className="h-3 w-3" /> Access updated.</p>}
      </div>
    </div>

    {!isOwner && editing && <div className="rb-enter mt-3 rounded-lg border border-border bg-muted/20 p-3 sm:p-4" aria-label={`Edit access for ${member.name}`} role="group">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label htmlFor={`role-${member.id}`} className="font-mono text-[9px] uppercase tracking-[.12em] text-muted-foreground">Role</label>
        <select id={`role-${member.id}`} aria-label={`Role for ${member.name}`} value={draftRole} disabled={pending} onChange={(e) => { touch(); setDraftRole(e.target.value as AssignableRole); }} className="h-9 rounded-lg border border-input bg-background px-2 text-[11px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 disabled:opacity-50" data-testid={`select-member-role-${member.id}`}>
          <option value="Workspace Member">Member</option>
          <option value="Workspace Admin">Admin</option>
        </select>
        {draftRole === 'Workspace Admin' && <span className="text-[10px] text-muted-foreground">Admin adds company settings and team invitations.</span>}
      </div>
      <ModuleAccessPicker value={draftModules} onChange={(v) => { touch(); setDraftModules(v); }} disabled={pending} idPrefix={`member-${member.id}-modules`} />

      {confirming && <div className="mt-3 rounded-lg border border-amber-400/40 bg-amber-50 p-3 text-[10px] text-amber-950" role="alertdialog" aria-label={`Confirm access change for ${member.name}`}>
        <p className="font-bold">Update {member.name}'s access? Their MALO permissions change immediately.</p>
        <ul className="mt-2 space-y-1">
          {roleChanged && <li>Role: {roleName(member.role)} to {roleName(draftRole)}</li>}
          {added.length > 0 && <li><span className="font-bold text-accent">Added:</span> {added.map(labelFor).join(', ')}</li>}
          {removed.length > 0 && <li><span className="font-bold text-destructive">Removed:</span> {removed.map(labelFor).join(', ')}</li>}
          {draftModules.length === 0 && <li className="font-semibold">They will have no module access.</li>}
        </ul>
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" onClick={() => setConfirming(false)} disabled={pending} className="rounded-md border border-amber-900/20 px-2.5 py-1.5 font-bold disabled:opacity-50" data-testid={`button-back-member-access-${member.id}`}>Back</button>
          <button type="button" onClick={save} disabled={pending} className="inline-flex items-center gap-1.5 rounded-md bg-amber-900 px-2.5 py-1.5 font-bold text-white disabled:opacity-50" data-testid={`button-confirm-member-access-${member.id}`}>
            {pending && <LoaderCircle className="h-3 w-3 animate-spin" />}
            {pending ? 'Updating...' : 'Confirm'}
          </button>
        </div>
      </div>}
      {updateRole.isError && <p className="mt-2 text-[10px] text-destructive" role="alert">{errorMessage(updateRole.error)}</p>}
      {!confirming && <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={cancel} disabled={pending} className="h-9 rounded-lg border border-border px-3 text-[10px] font-bold hover:bg-muted disabled:opacity-45" data-testid={`button-cancel-member-access-${member.id}`}>Cancel</button>
        <button type="button" disabled={!changed || pending} onClick={() => setConfirming(true)} className="h-9 rounded-lg bg-primary px-3 text-[10px] font-bold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45" data-testid={`button-save-member-role-${member.id}`}>Review changes</button>
      </div>}
    </div>}
  </li>;
}
