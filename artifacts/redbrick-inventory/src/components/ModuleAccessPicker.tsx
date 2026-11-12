import type { WorkspaceModule } from '@workspace/api-client-react';
import { moduleOptions } from '@/auth/module-access';

export interface ModuleAccessPickerProps {
  value: WorkspaceModule[];
  onChange: (value: WorkspaceModule[]) => void;
  disabled?: boolean;
  idPrefix?: string;
}

const aggregate: WorkspaceModule[] = ['dashboard', 'reports'];

export function ModuleAccessPicker({ value, onChange, disabled = false, idPrefix = 'module-access' }: ModuleAccessPickerProps) {
  const selected = new Set(value);
  const toggle = (key: WorkspaceModule) => {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key); else next.add(key);
    onChange(moduleOptions.map((m) => m.key).filter((k) => next.has(k)));
  };
  const all = selected.size === moduleOptions.length;
  const statusId = `${idPrefix}-status`;

  return <fieldset className="min-w-0" disabled={disabled} aria-describedby={statusId} data-testid={`${idPrefix}-picker`}>
    <legend className="sr-only">Module access</legend>
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <p id={statusId} className="font-mono text-[9px] uppercase tracking-[.12em] text-muted-foreground" aria-live="polite">
        {selected.size} of {moduleOptions.length} modules
      </p>
      <div className="flex gap-1.5">
        <button type="button" onClick={() => onChange(moduleOptions.map((m) => m.key))} disabled={disabled || all} className="rounded-md border border-border px-2 py-1 text-[10px] font-bold transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40" data-testid={`${idPrefix}-select-all`}>Select all</button>
        <button type="button" onClick={() => onChange([])} disabled={disabled || selected.size === 0} className="rounded-md border border-border px-2 py-1 text-[10px] font-bold transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40" data-testid={`${idPrefix}-clear`}>Clear</button>
      </div>
    </div>
    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
      {moduleOptions.map((m) => {
        const id = `${idPrefix}-${m.key}`;
        const on = selected.has(m.key);
        return <label key={m.key} htmlFor={id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/30 ${on ? 'border-accent/40 bg-accent/[.07] font-semibold' : 'border-border bg-background hover:bg-muted/50'} ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}>
          <input id={id} type="checkbox" checked={on} onChange={() => toggle(m.key)} disabled={disabled} className="h-3.5 w-3.5 accent-[hsl(var(--accent))]" data-testid={`checkbox-${id}`} />
          <span className="min-w-0 flex-1 truncate">{m.label}</span>
          {aggregate.includes(m.key) && <span className="rounded bg-amber-500/10 px-1 font-mono text-[8px] uppercase tracking-wider text-amber-800" title="Shows cross-module totals">Aggregate</span>}
        </label>;
      })}
    </div>
    {selected.size === 0 && <p className="mt-2 rounded-md border border-amber-400/40 bg-amber-50 px-2.5 py-2 text-[10px] text-amber-950" role="status" data-testid={`${idPrefix}-empty-warning`}>No operational modules selected. Members will see a no-access screen; Admins still retain company settings and team invitations.</p>}
    {selected.size > 0 && aggregate.some((k) => selected.has(k)) && <p className="mt-2 text-[10px] leading-4 text-muted-foreground">Overview and Reports show company-wide totals drawn from every module, even ones not granted here.</p>}
  </fieldset>;
}
