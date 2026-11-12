import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, RefreshCw, Shield, Users } from 'lucide-react';
import {
  getGetTenantContextQueryKey,
  getListTenantMembersQueryKey,
  useListTenantMembers,
  useUpdateTenantMemberRole,
  type TenantMember,
} from '@workspace/api-client-react';

type AssignableRole = 'Workspace Admin' | 'Workspace Member';

function roleName(role: TenantMember['role']) {
  return role === 'Tenant Owner' ? 'Owner' : role === 'Workspace Admin' ? 'Admin' : 'Member';
}

function errorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'data' in error) {
    const data = (error as { data?: unknown }).data;
    if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') return data.error;
  }
  return 'The role could not be updated. Refresh the roster and try again.';
}

export function WorkspaceMemberRolesPanel() {
  const members = useListTenantMembers({ query: { queryKey: getListTenantMembersQueryKey() } });

  return <section className="mt-5 rounded-xl border border-border bg-card p-5 shadow-xs sm:p-6" data-testid="panel-workspace-member-roles">
    <div className="mb-4 flex items-start gap-3">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground"><Users className="h-4 w-4" /></div>
      <div>
        <h2 className="text-sm font-extrabold">Existing teammates</h2>
        <p className="mt-1 max-w-2xl text-[11px] leading-5 text-muted-foreground">Change a teammate between Admin and Member. Only the workspace owner can grant Admin; tax audit access remains owner-only.</p>
      </div>
    </div>

    {members.isLoading && <div className="space-y-2" role="status" aria-label="Loading workspace members">
      {[1, 2, 3].map((row) => <div key={row} className="h-12 animate-pulse rounded-lg bg-muted" />)}
    </div>}
    {members.isError && <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-[11px] text-destructive" role="alert">
      <span>Workspace members could not be loaded.</span>
      <button type="button" onClick={() => void members.refetch()} className="inline-flex items-center gap-1.5 font-bold underline"><RefreshCw className="h-3 w-3" /> Retry</button>
    </div>}
    {!members.isLoading && !members.isError && members.data?.length === 0 && <p className="rounded-lg bg-muted/40 px-4 py-5 text-center text-[11px] text-muted-foreground">No workspace members found.</p>}
    {!members.isLoading && !members.isError && !!members.data?.length && <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[650px] text-left">
        <thead><tr className="border-b border-border bg-muted/30 font-mono text-[9px] uppercase tracking-[.12em] text-muted-foreground">
          <th className="px-4 py-3">Teammate</th><th className="px-3 py-3">Access</th><th className="px-3 py-3">Account</th><th className="px-4 py-3 text-right">Change role</th>
        </tr></thead>
        <tbody className="divide-y divide-border">
          {members.data.map((member) => <MemberRoleRow key={member.id} member={member} />)}
        </tbody>
      </table>
    </div>}
  </section>;
}

function MemberRoleRow({ member }: { member: TenantMember }) {
  const queryClient = useQueryClient();
  const updateRole = useUpdateTenantMemberRole();
  const [draftRole, setDraftRole] = useState<AssignableRole>(member.role === 'Workspace Admin' ? 'Workspace Admin' : 'Workspace Member');
  const [confirming, setConfirming] = useState(false);
  const [saved, setSaved] = useState(false);
  const isOwner = member.role === 'Tenant Owner';
  const changed = !isOwner && draftRole !== member.role;

  useEffect(() => {
    setDraftRole(member.role === 'Workspace Admin' ? 'Workspace Admin' : 'Workspace Member');
    setConfirming(false);
  }, [member.role]);

  const save = () => updateRole.mutate(
    { profileId: member.id, data: { role: draftRole } },
    { onSuccess: async () => {
      setConfirming(false);
      setSaved(true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListTenantMembersQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetTenantContextQueryKey() }),
      ]);
    } },
  );

  return <tr className="align-top text-[11px]">
    <td className="px-4 py-3.5">
      <div className="font-bold">{member.name}</div>
      <div className="mt-1 text-[10px] text-muted-foreground">{member.email}</div>
    </td>
    <td className="px-3 py-3.5">
      <span className={`rounded-full px-2 py-1 text-[9px] font-bold ${isOwner ? 'bg-primary/10 text-primary' : 'bg-secondary text-secondary-foreground'}`}>{roleName(member.role)}</span>
    </td>
    <td className="px-3 py-3.5">
      <span className={`rounded-full px-2 py-1 text-[9px] font-semibold ${member.status === 'active' ? 'bg-accent/10 text-accent' : 'bg-amber-500/10 text-amber-700'}`}>{member.status === 'active' ? 'Active' : 'Invitation pending'}</span>
    </td>
    <td className="px-4 py-3.5 text-right">
      {isOwner ? <span className="text-[10px] text-muted-foreground">Owner role protected</span> : <div className="flex flex-col items-end gap-2">
        <div className="flex items-center gap-2">
          <select aria-label={`Role for ${member.name}`} value={draftRole} onChange={(event) => { updateRole.reset(); setSaved(false); setDraftRole(event.target.value as AssignableRole); setConfirming(false); }} className="h-9 rounded-lg border border-input bg-background px-2 text-[11px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/10" data-testid={`select-member-role-${member.id}`}>
            <option value="Workspace Member">Member</option>
            <option value="Workspace Admin">Admin</option>
          </select>
          <button type="button" disabled={!changed || updateRole.isPending} onClick={() => setConfirming(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-[10px] font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45" data-testid={`button-save-member-role-${member.id}`}>Review</button>
        </div>
        {confirming && <div className="max-w-[300px] rounded-lg border border-amber-400/40 bg-amber-50 p-3 text-left text-[10px] text-amber-950" role="alertdialog" aria-label={`Confirm role change for ${member.name}`}>
          <p>Change {member.name} from {roleName(member.role)} to {roleName(draftRole)}? Their MALO permissions will update immediately.</p>
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setConfirming(false)} disabled={updateRole.isPending} className="rounded-md border border-amber-900/20 px-2.5 py-1.5 font-bold disabled:opacity-50">Cancel</button>
            <button type="button" onClick={save} disabled={updateRole.isPending} className="inline-flex items-center gap-1.5 rounded-md bg-amber-900 px-2.5 py-1.5 font-bold text-white disabled:opacity-50">
              {updateRole.isPending && <LoaderCircle className="h-3 w-3 animate-spin" />}
              {updateRole.isPending ? 'Updating…' : 'Confirm'}
            </button>
          </div>
        </div>}
        {updateRole.isError && <p className="max-w-[300px] text-left text-[10px] text-destructive" role="alert">{errorMessage(updateRole.error)}</p>}
        {saved && <p className="inline-flex items-center gap-1 text-[10px] font-semibold text-accent" role="status"><Shield className="h-3 w-3" /> Role updated.</p>}
      </div>}
    </td>
  </tr>;
}
