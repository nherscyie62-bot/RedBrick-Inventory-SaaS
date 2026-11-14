import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, useSearch } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { useWorkflowBalances, useWorkflowProducts, useWorkflowWarehouses } from '../hooks/useWorkflowLookups';
import {
  AlertCircle, ArrowDownLeft, BadgeCheck, Boxes, FileText, ImagePlus, LoaderCircle, Plus, RotateCcw, ShieldAlert,
  Store, Trash2, Undo2, Upload, X,
} from 'lucide-react';
import {
  getGetReturnableInvoicesQueryKey, getGetStoredObjectQueryKey, getListCustomerReturnsQueryKey,
  getListDefectiveStockQueryKey, getListInventoryBalancesQueryKey, getListProductsQueryKey, getListPromotionsQueryKey,
  getListWarehousesQueryKey, getListWriteoffsQueryKey, useApproveWriteoff, useCompleteUpload,
  useCreateCustomerReturn, useCreatePromotion, useCreateWriteoff, useGetReturnableInvoices,
  useGetStoredObject, useListCustomerReturns, useListDefectiveStock,
  useListPromotions, useListWriteoffs, useRejectWriteoff,
  useRequestUploadUrl, useReversePromotion, useReverseWriteoff,
  type CustomerReturnInput, type PromotionInput, type WriteoffInput,
} from '@workspace/api-client-react';

const panel = 'rounded-xl border border-border bg-card shadow-xs';
const input = 'h-10 w-full rounded-lg border border-input bg-background px-3 text-[13px] text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/10';
const label = 'mb-1.5 block text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground';
const money = (n: number, _currency = 'GHS') => new Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const dateLabel = (s?: string | null) => s ? new Date(`${s.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const today = () => new Date().toISOString().slice(0, 10);
const reasons = { wrong_item: 'Wrong item', damaged: 'Damaged', quality_issue: 'Quality issue', customer_changed_mind: 'Customer changed mind', other: 'Other', expired: 'Expired', obsolete: 'Obsolete', missing: 'Missing' };

function Button({ children, onClick, type = 'button', disabled, variant = 'primary', testId }: { children: ReactNode; onClick?: () => void; type?: 'button' | 'submit'; disabled?: boolean; variant?: 'primary' | 'secondary' | 'danger' | 'quiet'; testId?: string }) {
  const style = { primary: 'bg-primary text-primary-foreground hover:bg-primary/90', secondary: 'border border-border bg-card text-foreground hover:bg-muted', danger: 'border border-destructive/25 bg-destructive/5 text-destructive hover:bg-destructive/10', quiet: 'text-muted-foreground hover:bg-muted' }[variant];
  return <button type={type} onClick={onClick} disabled={disabled} data-testid={testId} className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-3.5 text-[11px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${style}`}>{children}</button>;
}
function Field({ title, children }: { title: string; children: ReactNode }) { return <label className="block min-w-0"><span className={label}>{title}</span>{children}</label>; }
function Area({ value, onChange, required = false, placeholder }: { value: string; onChange: (v: string) => void; required?: boolean; placeholder?: string }) { return <textarea value={value} onChange={e => onChange(e.target.value)} required={required} placeholder={placeholder} rows={3} className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2.5 text-[13px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/10" />; }
function ErrorBox({ error, retry }: { error: unknown; retry: () => void }) {
  const message = error && typeof error === 'object' && 'data' in error && error.data && typeof error.data === 'object' && 'error' in error.data && typeof error.data.error === 'string' ? error.data.error : error instanceof Error ? error.message : 'The server could not complete this request.';
  return <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-[12px] text-destructive"><span className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" />{message}</span><button type="button" onClick={retry} className="font-bold underline">Retry</button></div>;
}
function MutationError({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : 'The server could not complete this request.';
  return <div role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-[12px] text-destructive">{message}</div>;
}
function PageHead({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action: ReactNode }) {
  return <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><div className="mb-2 font-mono text-[10px] uppercase tracking-[.2em] text-primary">{eyebrow}</div><h1 className="text-[30px] font-extrabold tracking-[-.055em]">{title}</h1><p className="mt-2 max-w-2xl text-[13px] leading-6 text-muted-foreground">{description}</p></div>{action}</div>;
}
function Modal({ title, description, close, children, wide = false }: { title: string; description: string; close: () => void; children: ReactNode; wide?: boolean }) {
  return <div role="dialog" aria-modal="true" aria-labelledby="exception-dialog-title" onKeyDown={e => { if (e.key === 'Escape') close(); }} className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/35 p-0 backdrop-blur-sm sm:items-center sm:p-5"><div className={`rb-enter max-h-[94dvh] w-full overflow-y-auto rounded-t-2xl border border-border bg-card p-5 shadow-2xl sm:rounded-2xl sm:p-6 ${wide ? 'sm:max-w-3xl' : 'sm:max-w-xl'}`}><div className="mb-5 flex items-start justify-between gap-4"><div><h2 id="exception-dialog-title" className="text-lg font-extrabold tracking-[-.04em]">{title}</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p></div><button onClick={close} aria-label="Close dialog" className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button></div>{children}</div></div>;
}
function Status({ value }: { value: string }) {
  const friendly = value.replaceAll('_', ' ');
  const tone = value === 'posted' ? 'bg-accent/10 text-accent' : value === 'pending_approval' ? 'bg-amber-100 text-amber-800' : value === 'rejected' ? 'bg-destructive/10 text-destructive' : 'bg-secondary text-secondary-foreground';
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[9px] font-bold uppercase tracking-[.1em] ${tone}`}>{friendly}</span>;
}
function SkeletonRows({ count = 3 }: { count?: number }) { return <div className="space-y-3 p-4">{Array.from({ length: count }, (_, i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-muted" />)}</div>; }
function Empty({ icon: Icon, title, description }: { icon: typeof Boxes; title: string; description: string }) { return <div className="px-5 py-14 text-center"><div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-secondary text-secondary-foreground"><Icon className="h-5 w-5" /></div><div className="mt-3 text-sm font-extrabold">{title}</div><p className="mx-auto mt-1 max-w-sm text-[11px] leading-5 text-muted-foreground">{description}</p></div>; }
function invalidateExceptions(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: getListCustomerReturnsQueryKey() });
  void qc.invalidateQueries({ queryKey: getGetReturnableInvoicesQueryKey() });
  void qc.invalidateQueries({ queryKey: getListWriteoffsQueryKey() });
  void qc.invalidateQueries({ queryKey: getListDefectiveStockQueryKey() });
  void qc.invalidateQueries({ queryKey: getListInventoryBalancesQueryKey() });
  void qc.invalidateQueries({ queryKey: getListPromotionsQueryKey() });
  void qc.invalidateQueries({ queryKey: getListProductsQueryKey() });
  void qc.invalidateQueries({ queryKey: getListWarehousesQueryKey() });
}

export function ReturnsPage() {
  const qc = useQueryClient();
  const [location, setLocation] = useLocation();
  const search = useSearch();
  const returns = useListCustomerReturns({ query: { queryKey: getListCustomerReturnsQueryKey() } });
  const invoices = useGetReturnableInvoices({ query: { queryKey: getGetReturnableInvoicesQueryKey() } });
  const create = useCreateCustomerReturn();
  const [open, setOpen] = useState(false);
  const [invoiceId, setInvoiceId] = useState('');
  const [date, setDate] = useState(today());
  const [reason, setReason] = useState<CustomerReturnInput['reason']>('damaged');
  const [notes, setNotes] = useState('');
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [dispositions, setDispositions] = useState<Record<string, 'resellable' | 'defective'>>({});
  const [error, setError] = useState<unknown>();
  const requestedReturnId = new URLSearchParams(search).get('returnId');
  const displayedReturns = requestedReturnId
    ? (returns.data ?? []).filter(record => record.id === requestedReturnId)
    : returns.data ?? [];
  useEffect(() => {
    if (!requestedReturnId || displayedReturns.length === 0) return;
    document.getElementById(`return-${requestedReturnId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [requestedReturnId, displayedReturns.length]);
  const chosen = invoices.data?.find(i => i.id === invoiceId);
  const selectedLines = (chosen?.lines ?? []).filter(line => Number(quantities[line.invoiceLineId]) > 0);
  const credit = selectedLines.reduce((sum, line) => sum + Number(quantities[line.invoiceLineId]) * line.unitPrice, 0);
  const pending = returns.isLoading || invoices.isLoading;
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!chosen || selectedLines.length === 0 || create.isPending) return;
    setError(undefined);
    const data: CustomerReturnInput = { invoiceId, returnDate: date, reason, notes, idempotencyKey: crypto.randomUUID(), lines: selectedLines.map(line => ({ invoiceLineId: line.invoiceLineId, quantity: Number(quantities[line.invoiceLineId]), disposition: dispositions[line.invoiceLineId] ?? 'resellable' })) };
    create.mutate({ data }, { onSuccess: () => { invalidateExceptions(qc); setOpen(false); setInvoiceId(''); setQuantities({}); setNotes(''); }, onError: setError });
  }
  return <div className="rb-enter">
    <PageHead eyebrow="Manage / customer credits" title="Returns" description="Post invoice-linked goods returns with clear stock disposition and the account credit recorded alongside them." action={<Button onClick={() => setOpen(true)} testId="button-create-return"><Plus className="h-3.5 w-3.5" /> Log return</Button>} />
    <div className="mb-5 grid gap-3 sm:grid-cols-3"><div className={`${panel} p-4`}><div className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">Posted returns</div><div className="mt-2 text-2xl font-extrabold tracking-[-.05em]">{returns.data?.length ?? '—'}</div><div className="mt-1 text-[10px] text-muted-foreground">Customer account credits</div></div><div className={`${panel} p-4`}><div className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">Credits issued</div><div className="mt-2 text-2xl font-extrabold tracking-[-.05em]">{returns.data ? money(returns.data.reduce((a, r) => a + r.creditAmount, 0)) : '—'}</div><div className="mt-1 text-[10px] text-muted-foreground">Total value posted</div></div><div className={`${panel} flex items-center gap-3 p-4`}><div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary"><Undo2 className="h-4 w-4" /></div><div><div className="text-[12px] font-extrabold">{invoices.data?.length ?? '—'} invoices available</div><div className="mt-1 text-[10px] text-muted-foreground">Only remaining quantities are selectable</div></div></div></div>
    <section className={panel}><div className="flex items-center justify-between border-b border-border px-4 py-3.5"><div><h2 className="text-[13px] font-extrabold">Return activity</h2><p className="mt-1 text-[10px] text-muted-foreground">Posted customer returns and their account credits</p></div><span className="font-mono text-[10px] text-muted-foreground">{returns.data?.length ?? 0} records</span></div>
      {requestedReturnId && <div className="flex flex-wrap items-center justify-between gap-2 border-b border-primary/15 bg-primary/5 px-4 py-3 text-[11px]" role="status"><span>{displayedReturns.length ? `Showing return ${displayedReturns[0].number} from search.` : returns.isLoading ? 'Finding the selected return…' : 'The selected return could not be found.'}</span><button type="button" onClick={() => setLocation('/returns')} className="font-bold text-primary underline">View all returns</button></div>}
      {returns.isError && <div className="p-4"><ErrorBox error={returns.error} retry={() => void returns.refetch()} /></div>}
      {returns.isLoading ? <SkeletonRows /> : displayedReturns.length ? <div className="divide-y divide-border">{displayedReturns.map(r => <article id={`return-${r.id}`} data-testid={`row-return-${r.id}`} key={r.id} className={`grid gap-3 px-4 py-4 sm:grid-cols-[1.1fr_1.1fr_1fr_auto] sm:items-start ${requestedReturnId ? 'bg-primary/5 ring-1 ring-inset ring-primary/20' : ''}`}><div><div className="font-mono text-[11px] font-bold text-primary">{r.number}</div><div className="mt-1 text-[12px] font-bold">{r.customerName}</div><div className="mt-1 text-[10px] text-muted-foreground">Invoice <a href={`/invoices?invoiceId=${encodeURIComponent(r.invoiceId)}`} className="font-bold text-primary underline">{r.invoiceNumber}</a> · {r.warehouseName}</div></div><div className="text-[11px]"><div className="font-semibold">{dateLabel(r.returnDate)} · {reasons[r.reason]}</div><div className="mt-1 text-[10px] text-muted-foreground">{r.lines.map(l => `${l.productName} · ${l.quantity} (${l.disposition})`).join(' / ')}</div>{r.notes && <div className="mt-1 text-[10px] text-muted-foreground">{r.notes}</div>}</div><div className="text-[10px] text-muted-foreground">Recorded by <span className="font-bold text-foreground">{r.actor}</span><div className="mt-1">{dateLabel(r.createdAt.slice(0, 10))}</div></div><div className="sm:text-right"><Status value={r.status} /><div className="mt-2 font-mono text-[13px] font-extrabold">{money(r.creditAmount)}</div><div className="text-[9px] text-muted-foreground">account credit</div></div></article>)}</div> : requestedReturnId && !returns.isError ? <div className="p-4"><Empty icon={Undo2} title="Return not found" description="This return may have been removed or is no longer available. Return to the full activity list and try another search." /></div> : !returns.isError && <Empty icon={Undo2} title="No returns posted yet" description="When a customer return is posted, its invoice reference, item disposition and account credit will appear here." />}
    </section>
    {open && <Modal title="Post customer return" description="Choose an eligible invoice, then enter returned quantities and how stock should be classified." close={() => !create.isPending && setOpen(false)} wide><form onSubmit={submit} className="space-y-4">
      {invoices.isError && <ErrorBox error={invoices.error} retry={() => void invoices.refetch()} />}
      {invoices.isLoading ? <SkeletonRows count={2} /> : <Field title="Returnable invoice"><select required value={invoiceId} onChange={e => { setInvoiceId(e.target.value); setQuantities({}); }} className={input}><option value="">Choose invoice</option>{invoices.data?.map(i => <option value={i.id} key={i.id}>{i.number} · {i.customerName} · {i.warehouseName} · {dateLabel(i.issueDate)}</option>)}</select></Field>}
      {chosen && <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[660px] text-left text-[11px]"><thead><tr className="border-b bg-muted/30 font-mono text-[9px] uppercase tracking-wider text-muted-foreground"><th className="px-3 py-2">Product</th><th className="px-3 py-2">Returnable</th><th className="px-3 py-2">Unit value</th><th className="px-3 py-2">Quantity</th><th className="px-3 py-2">Disposition</th></tr></thead><tbody className="divide-y">{chosen.lines.map(line => <tr key={line.invoiceLineId}><td className="px-3 py-2.5 font-bold">{line.productName}<div className="text-[9px] font-normal text-muted-foreground">{line.description}</div></td><td className="px-3 py-2.5 font-mono">{line.returnableQuantity} remaining <span className="block text-[9px] text-muted-foreground">{line.returnedQuantity} of {line.quantity} returned</span></td><td className="px-3 py-2.5 font-mono">{money(line.unitPrice)}</td><td className="px-3 py-2.5"><input aria-label={`Return quantity ${line.productName}`} data-testid={`input-return-quantity-${line.invoiceLineId}`} type="number" min="0" max={line.returnableQuantity} step="any" value={quantities[line.invoiceLineId] ?? ''} onChange={e => setQuantities(v => ({ ...v, [line.invoiceLineId]: e.target.value }))} className="h-9 w-24 rounded-md border border-input bg-background px-2" /></td><td className="px-3 py-2.5"><select aria-label={`Disposition ${line.productName}`} value={dispositions[line.invoiceLineId] ?? 'resellable'} onChange={e => setDispositions(v => ({ ...v, [line.invoiceLineId]: e.target.value as 'resellable' | 'defective' }))} className="h-9 rounded-md border border-input bg-background px-2"><option value="resellable">Resellable</option><option value="defective">Defective</option></select></td></tr>)}</tbody></table></div>}
      <div className="grid gap-3 sm:grid-cols-2"><Field title="Return date"><input aria-label="Return date" required type="date" value={date} onChange={e => setDate(e.target.value)} className={input} /></Field><Field title="Reason"><select value={reason} onChange={e => setReason(e.target.value as CustomerReturnInput['reason'])} className={input}>{(['wrong_item','damaged','quality_issue','customer_changed_mind','other'] as const).map(k => <option key={k} value={k}>{reasons[k]}</option>)}</select></Field></div>
      <Field title="Notes"><Area value={notes} onChange={setNotes} placeholder="Condition, conversation or other useful context" /></Field>
       <div className="flex items-center justify-between rounded-lg bg-secondary/60 px-3 py-2.5"><span className="text-[11px] font-bold">Returned merchandise subtotal</span><strong className="font-mono text-sm">{money(credit)}</strong></div><p className="text-[10px] text-muted-foreground">Before invoice-level discount and tax adjustments. Final posted credit is confirmed in the return record.</p>
      <MutationError error={error ?? create.error} /><div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)} disabled={create.isPending}>Cancel</Button><Button type="submit" disabled={create.isPending || invoices.isLoading || invoices.isError || !chosen || !selectedLines.length || selectedLines.some(l => Number(quantities[l.invoiceLineId]) > l.returnableQuantity)}>{create.isPending && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}Post return</Button></div>
    </form></Modal>}
  </div>;
}

type UploadItem = { file: File; status: 'ready' | 'uploading' | 'uploaded' | 'failed'; uploadId?: string; error?: string };
type DraftStockLine = { key: string; productId: string; quantity: string };
const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

function StoredDocument({ objectPath, fileName }: { objectPath: string; fileName: string }) {
  const [requested, setRequested] = useState(false);
  const file = useGetStoredObject(objectPath, { query: { queryKey: getGetStoredObjectQueryKey(objectPath), enabled: requested } });
  useEffect(() => { if (file.data && requested) { const href = URL.createObjectURL(file.data); const anchor = document.createElement('a'); anchor.href = href; anchor.download = fileName; anchor.click(); URL.revokeObjectURL(href); setRequested(false); } }, [file.data, requested, fileName]);
  return <button type="button" disabled={file.isFetching} onClick={() => setRequested(true)} className="inline-flex items-center gap-1.5 text-[10px] font-bold text-primary hover:underline disabled:opacity-50"><FileText className="h-3.5 w-3.5" />{file.isError ? 'Retry download' : file.isFetching ? 'Preparing…' : fileName}</button>;
}

export function WriteoffsPage() {
  const qc = useQueryClient();
  const list = useListWriteoffs({ query: { queryKey: getListWriteoffsQueryKey() } });
  const warehouses = useWorkflowWarehouses();
  const products = useWorkflowProducts();
  const defective = useListDefectiveStock({ query: { queryKey: getListDefectiveStockQueryKey() } });
  const balances = useWorkflowBalances();
  const create = useCreateWriteoff();
  const reqUpload = useRequestUploadUrl();
  const completeUpload = useCompleteUpload();
  const approve = useApproveWriteoff();
  const reject = useRejectWriteoff();
  const reverse = useReverseWriteoff();
  const [open, setOpen] = useState(false);
  const [warehouseId, setWarehouseId] = useState('');
  const [condition, setCondition] = useState<'sellable' | 'defective'>('sellable');
  const [writeoffLines, setWriteoffLines] = useState<DraftStockLine[]>([{ key: crypto.randomUUID(), productId: '', quantity: '' }]);
  const [reason, setReason] = useState<WriteoffInput['reason']>('damaged');
  const [notes, setNotes] = useState('');
  const [files, setFiles] = useState<UploadItem[]>([]);
  const [fileNotice, setFileNotice] = useState('');
  const [error, setError] = useState<unknown>();
  const [workflow, setWorkflow] = useState<{ id: string; action: 'approve' | 'reject' | 'reverse' } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [actionError, setActionError] = useState<unknown>();
  const [confirm, setConfirm] = useState(false);
  const pending = create.isPending || reqUpload.isPending || completeUpload.isPending;
  const requestedForWriteoffLine = (line: DraftStockLine) => writeoffLines.filter(other => other.productId === line.productId).reduce((sum, other) => sum + (Number(other.quantity) || 0), 0);
  const writeoffAvailability = (line: DraftStockLine) => {
    if (condition === 'defective') {
      const stock = defective.data?.find(s => s.productId === line.productId && s.warehouseId === warehouseId);
      return { quantity: stock?.quantity ?? 0, averageCost: stock?.averageCost, unit: products.data?.find(p => p.id === line.productId)?.unit };
    }
    const balance = balances.data?.find(b => b.productId === line.productId && b.warehouseId === warehouseId);
    return { quantity: balance?.quantity ?? 0, averageCost: balance?.averageCost, unit: balance?.productUnit ?? products.data?.find(p => p.id === line.productId)?.unit };
  };
  const writeoffLinesValid = writeoffLines.length > 0 && writeoffLines.every(line => {
    if (!line.productId || Number(line.quantity) <= 0) return false;
    const stock = writeoffAvailability(line);
    return requestedForWriteoffLine(line) <= stock.quantity;
  });
  function addFiles(chosen: FileList | null) {
    if (!chosen) return;
    const incoming = Array.from(chosen);
    const valid = incoming.filter(f => allowedTypes.includes(f.type) && f.size > 0 && f.size <= 10 * 1024 * 1024);
    const invalid = incoming.filter(f => !allowedTypes.includes(f.type) || f.size <= 0 || f.size > 10 * 1024 * 1024);
    setFiles(existing => [...existing, ...valid.slice(0, Math.max(0, 5 - existing.length)).map(file => ({ file, status: 'ready' as const }))]);
    const excess = Math.max(0, valid.length - Math.max(0, 5 - files.length));
    setFileNotice(invalid.length || excess ? `${invalid.length ? `${invalid.length} file${invalid.length === 1 ? '' : 's'} rejected: choose a non-empty PDF, JPEG, PNG or WebP under 10 MB. ` : ''}${excess ? `Only five evidence files can be attached.` : ''}` : '');
  }
  async function uploadEvidence(file: File): Promise<string> {
    const signed = await reqUpload.mutateAsync({ data: { name: file.name, size: file.size, contentType: file.type as 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp' } });
    const response = await fetch(signed.uploadURL, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
    if (!response.ok) throw new Error(`Upload failed for ${file.name} (${response.status}).`);
    const complete = await completeUpload.mutateAsync({ uploadId: signed.uploadId });
    return complete.id;
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!warehouseId || !writeoffLinesValid || files.length < 1 || files.length > 5 || pending) return;
    setError(undefined);
    const uploaded: string[] = [];
    for (let index = 0; index < files.length; index++) {
      const entry = files[index];
      setFiles(current => current.map((f, i) => i === index ? { ...f, status: 'uploading', error: undefined } : f));
      try {
        const uploadId = await uploadEvidence(entry.file);
        uploaded.push(uploadId);
        setFiles(current => current.map((f, i) => i === index ? { ...f, status: 'uploaded', uploadId } : f));
      } catch (cause) {
        setFiles(current => current.map((f, i) => i === index ? { ...f, status: 'failed', error: cause instanceof Error ? cause.message : 'Upload failed.' } : f));
        setError(cause);
        return;
      }
    }
    const data: WriteoffInput = { warehouseId, reason, notes, idempotencyKey: crypto.randomUUID(), lines: writeoffLines.map(line => ({ productId: line.productId, inventoryCondition: condition, quantity: Number(line.quantity) })), uploadIds: uploaded };
    create.mutate({ data }, { onSuccess: () => { invalidateExceptions(qc); setOpen(false); setFiles([]); setWriteoffLines([{ key: crypto.randomUUID(), productId: '', quantity: '' }]); setNotes(''); }, onError: setError });
  }
  function executeWorkflow() {
    if (!workflow || !actionReason.trim()) return;
    setActionError(undefined);
    const opts = { onSuccess: () => { invalidateExceptions(qc); setWorkflow(null); setConfirm(false); setActionReason(''); }, onError: setActionError };
    if (workflow.action === 'approve') approve.mutate({ writeoffId: workflow.id }, opts);
    if (workflow.action === 'reject') reject.mutate({ writeoffId: workflow.id, data: { reason: actionReason.trim() } }, opts);
    if (workflow.action === 'reverse') reverse.mutate({ writeoffId: workflow.id, data: { reason: actionReason.trim() } }, opts);
  }
  const workflowBusy = approve.isPending || reject.isPending || reverse.isPending;
  return <div className="rb-enter">
    <PageHead eyebrow="Manage / inventory control" title="Write-offs" description="Document stock losses with evidence, then route every request through a traceable approval and reversal workflow." action={<Button onClick={() => setOpen(true)} testId="button-create-writeoff"><Plus className="h-3.5 w-3.5" /> Request write-off</Button>} />
    <div className="mb-5 grid gap-3 sm:grid-cols-3"><div className={`${panel} p-4`}><div className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">Awaiting review</div><div className="mt-2 text-2xl font-extrabold">{list.data?.filter(w => w.status === 'pending_approval').length ?? '—'}</div><div className="mt-1 text-[10px] text-muted-foreground">Requests to approve or reject</div></div><div className={`${panel} p-4`}><div className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">Posted write-off value</div><div className="mt-2 text-2xl font-extrabold">{list.data ? money(list.data.filter(w => w.status === 'posted').reduce((a, w) => a + w.totalCost, 0)) : '—'}</div><div className="mt-1 text-[10px] text-muted-foreground">Inventory cost removed</div></div><div className={`${panel} flex items-center gap-3 p-4`}><div className="grid h-9 w-9 place-items-center rounded-lg bg-amber-100 text-amber-800"><ShieldAlert className="h-4 w-4" /></div><div><div className="text-[12px] font-extrabold">Evidence required</div><div className="mt-1 text-[10px] text-muted-foreground">1–5 PDF or image files, up to 10 MB each</div></div></div></div>
    <section className={panel}><div className="flex items-center justify-between border-b border-border px-4 py-3.5"><div><h2 className="text-[13px] font-extrabold">Request history</h2><p className="mt-1 text-[10px] text-muted-foreground">Review decisions, evidence and inventory cost</p></div><span className="font-mono text-[10px] text-muted-foreground">{list.data?.length ?? 0} records</span></div>
      {list.isError && <div className="p-4"><ErrorBox error={list.error} retry={() => void list.refetch()} /></div>}
      {list.isLoading ? <SkeletonRows /> : list.data?.length ? <div className="divide-y divide-border">{list.data.map(w => <article key={w.id} className="px-4 py-4"><div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start"><div><div className="flex flex-wrap items-center gap-2"><span className="font-mono text-[11px] font-bold text-primary">{w.number}</span><Status value={w.status} /></div><div className="mt-2 text-[12px] font-bold">{w.warehouseName} · {reasons[w.reason]}</div><div className="mt-1 text-[10px] text-muted-foreground">{w.lines.map(l => `${l.productName} · ${l.quantity} ${l.inventoryCondition}`).join(' / ')}</div>{w.notes && <div className="mt-1 text-[10px] text-muted-foreground">{w.notes}</div>}</div><div className="sm:text-right"><div className="font-mono text-[13px] font-extrabold">{money(w.totalCost)}</div><div className="mt-1 text-[10px] text-muted-foreground">Requested by {w.requestedBy} · {dateLabel(w.createdAt.slice(0, 10))}</div>{w.approvedBy && <div className="mt-1 text-[10px] text-accent">Approved by {w.approvedBy} · {dateLabel(w.approvedAt?.slice(0, 10))}</div>}{w.status === 'rejected' && <div className="mt-1 text-[10px] text-destructive">Rejected: {w.rejectionReason}</div>}{w.status === 'reversed' && <div className="mt-1 text-[10px] text-muted-foreground">Reversed by {w.reversedBy} · {dateLabel(w.reversedAt?.slice(0, 10))}: {w.reversalReason}</div>}</div></div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap gap-3">{w.attachments.map(file => <StoredDocument key={file.id} objectPath={file.objectPath} fileName={file.fileName} />)}</div><div className="flex gap-2">{w.status === 'pending_approval' && <><Button variant="secondary" onClick={() => { setWorkflow({ id: w.id, action: 'approve' }); setActionReason('Approval reviewed against supporting evidence.'); setConfirm(false); setActionError(undefined); }}><BadgeCheck className="h-3.5 w-3.5" />Approve</Button><Button variant="danger" onClick={() => { setWorkflow({ id: w.id, action: 'reject' }); setActionReason(''); setConfirm(false); setActionError(undefined); }}>Reject</Button></>}{w.status === 'posted' && <Button variant="danger" onClick={() => { setWorkflow({ id: w.id, action: 'reverse' }); setActionReason(''); setConfirm(false); setActionError(undefined); }}><RotateCcw className="h-3.5 w-3.5" />Reverse</Button>}</div></div>
      </article>)}</div> : !list.isError && <Empty icon={ArrowDownLeft} title="No write-off requests" description="New requests and their review decisions will appear here as an inventory audit trail." />}
    </section>
    {open && <Modal title="Request a write-off" description="Select stock, capture the reason and attach supporting evidence before submitting for review." close={() => !pending && setOpen(false)} wide><form onSubmit={submit} className="space-y-4">
      {(warehouses.isError || products.isError || defective.isError || balances.isError) && <ErrorBox error={warehouses.error ?? products.error ?? defective.error ?? balances.error} retry={() => { void warehouses.refetch(); void products.refetch(); void defective.refetch(); void balances.refetch(); }} />}
      <div className="grid gap-3 sm:grid-cols-2"><Field title="Warehouse"><select required value={warehouseId} onChange={e => setWarehouseId(e.target.value)} className={input}><option value="">Choose warehouse</option>{warehouses.data?.filter(w => w.active).map(w => <option key={w.id} value={w.id}>{w.name} · {w.location}</option>)}</select></Field><Field title="Stock condition"><select value={condition} onChange={e => setCondition(e.target.value as 'sellable' | 'defective')} className={input}><option value="sellable">Sellable stock</option><option value="defective">Defective stock</option></select></Field></div>
      <div className="space-y-3">
        <p className="text-[10px] text-muted-foreground">Balances are checked against the selected warehouse; the server performs the authoritative stock validation when the request is posted.</p>
        {writeoffLines.map((line, index) => {
          const product = products.data?.find(p => p.id === line.productId);
          const available = writeoffAvailability(line);
          const aggregate = requestedForWriteoffLine(line);
          const over = !!line.productId && Number(line.quantity) > 0 && aggregate > available.quantity;
          return <div key={line.key} className="rounded-xl border border-border bg-background p-3">
            <div className="mb-3 flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">Product line {index + 1}</span>{writeoffLines.length > 1 && <button type="button" aria-label={`Remove write-off line ${index + 1}`} onClick={() => setWriteoffLines(lines => lines.filter(candidate => candidate.key !== line.key))} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>}</div>
            <div className="grid gap-3 sm:grid-cols-[1fr_150px]"><Field title="Product"><select required value={line.productId} onChange={e => setWriteoffLines(lines => lines.map(candidate => candidate.key === line.key ? { ...candidate, productId: e.target.value } : candidate))} className={input}><option value="">Choose product</option>{products.data?.filter(p => p.status === 'active').map(p => <option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}</select></Field><Field title="Quantity"><input required type="number" min="0.001" step="any" value={line.quantity} onChange={e => setWriteoffLines(lines => lines.map(candidate => candidate.key === line.key ? { ...candidate, quantity: e.target.value } : candidate))} className={input} /></Field></div>
            {line.productId && <div className={`mt-3 rounded-lg px-3 py-2 text-[10px] ${over ? 'bg-destructive/5 text-destructive' : 'bg-secondary/60 text-muted-foreground'}`}>
              {condition === 'defective' ? `Quarantined balance: ${available.quantity} ${available.unit ?? ''} · average cost ${available.averageCost == null ? '—' : money(available.averageCost)}.` : `Sellable balance at this warehouse: ${available.quantity} ${available.unit ?? ''} · average cost ${available.averageCost == null ? '—' : money(available.averageCost)}.`}
              {Number(line.quantity) > 0 && <span className="block mt-1">Requested across this product’s lines: {aggregate} {available.unit ?? ''} of {available.quantity}.</span>}
              {over && <span className="block mt-1 font-bold">Combined request exceeds the available warehouse balance.</span>}
            </div>}
          </div>;
        })}
        <Button variant="secondary" onClick={() => setWriteoffLines(lines => [...lines, { key: crypto.randomUUID(), productId: '', quantity: '' }])} disabled={writeoffLines.length >= 100}><Plus className="h-3.5 w-3.5" />Add product line</Button>
      </div>
      <Field title="Reason"><select value={reason} onChange={e => setReason(e.target.value as WriteoffInput['reason'])} className={input}>{(['damaged','expired','obsolete','missing','other'] as const).map(k => <option key={k} value={k}>{reasons[k]}</option>)}</select></Field>
      <Field title="Notes"><Area value={notes} onChange={setNotes} placeholder="Describe the loss or condition" /></Field>
      <Field title="Evidence files"><div className="rounded-xl border border-dashed border-border bg-background p-4"><div className="flex items-start gap-3"><div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><ImagePlus className="h-4 w-4" /></div><div className="min-w-0 flex-1"><div className="text-[11px] font-bold">Attach 1–5 supporting files</div><div className="mt-1 text-[10px] text-muted-foreground">PDF, JPEG, PNG or WebP · maximum 10 MB per file</div><input aria-label="Evidence files" data-testid="input-writeoff-evidence" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={e => { addFiles(e.target.files); e.currentTarget.value = ''; }} disabled={pending} className="mt-3 block w-full text-[10px] file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-[10px] file:font-bold" /></div></div>
        {!!files.length && <div className="mt-3 space-y-2">{files.map((item, i) => <div key={`${item.file.name}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-[10px]"><span className="min-w-0 truncate font-semibold">{item.file.name} <span className="font-normal text-muted-foreground">· {(item.file.size / 1048576).toFixed(2)} MB</span></span><span className={item.status === 'failed' ? 'text-destructive' : item.status === 'uploaded' ? 'text-accent' : 'text-muted-foreground'}>{item.status === 'uploading' ? 'Uploading…' : item.status === 'uploaded' ? 'Uploaded' : item.error ?? 'Ready'}</span><button type="button" disabled={pending} aria-label={`Remove ${item.file.name}`} onClick={() => setFiles(v => v.filter((_, index) => index !== i))} className="rounded p-1 text-muted-foreground hover:bg-muted"><Trash2 className="h-3.5 w-3.5" /></button></div>)}</div>}
        <div className="mt-2 text-[9px] text-muted-foreground">Invalid type, empty, over-size and excess files are not accepted.</div>{fileNotice && <div role="alert" className="mt-2 text-[10px] text-destructive">{fileNotice}</div>}</div></Field>
      <MutationError error={error ?? create.error ?? reqUpload.error ?? completeUpload.error} /><div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button><Button type="submit" disabled={pending || warehouses.isLoading || products.isLoading || defective.isLoading || balances.isLoading || warehouses.isError || products.isError || defective.isError || balances.isError || !warehouseId || !writeoffLinesValid || files.length < 1 || files.length > 5}>{pending ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}{pending ? 'Submitting…' : 'Submit for approval'}</Button></div>
    </form></Modal>}
    {workflow && <Modal title={`${workflow.action === 'approve' ? 'Approve' : workflow.action === 'reject' ? 'Reject' : 'Reverse'} write-off`} description={workflow.action === 'approve' ? 'This posts the disposal and updates inventory. Confirm only after reviewing the request and evidence.' : 'A reason is required and will be retained in the audit history.'} close={() => !workflowBusy && setWorkflow(null)}><div className="space-y-4"><Field title={workflow.action === 'approve' ? 'Approval record' : workflow.action === 'reject' ? 'Rejection reason' : 'Reversal reason'}>{workflow.action === 'approve' ? <div className="rounded-lg bg-muted/50 px-3 py-3 text-[11px] text-muted-foreground">Confirm this request and post the stock disposal.</div> : <Area value={actionReason} onChange={setActionReason} required placeholder="Enter a clear reason for the audit trail" />}</Field><MutationError error={actionError} />{confirm ? <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-950">Confirm: {workflow.action} this write-off? The result will be recorded in inventory history.</div> : null}<div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setWorkflow(null)} disabled={workflowBusy}>Cancel</Button><Button variant={workflow.action === 'approve' ? 'primary' : 'danger'} disabled={workflowBusy || (workflow.action !== 'approve' && !actionReason.trim())} onClick={() => confirm ? executeWorkflow() : setConfirm(true)}>{workflowBusy && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}{confirm ? `Confirm ${workflow.action}` : `Review ${workflow.action}`}</Button></div></div></Modal>}
  </div>;
}

export function PromotionsPage() {
  const qc = useQueryClient();
  const list = useListPromotions({ query: { queryKey: getListPromotionsQueryKey() } });
  const products = useWorkflowProducts();
  const warehouses = useWorkflowWarehouses();
  const balances = useWorkflowBalances();
  const create = useCreatePromotion();
  const reverse = useReversePromotion();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState('');
  const [promotionLines, setPromotionLines] = useState<(DraftStockLine & { warehouseId: string })[]>([{ key: crypto.randomUUID(), productId: '', warehouseId: '', quantity: '' }]);
  const [error, setError] = useState<unknown>();
  const [workflow, setWorkflow] = useState<{ id: string; name: string } | null>(null);
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [actionError, setActionError] = useState<unknown>();
  const totalQty = list.data?.reduce((sum, p) => sum + p.lines.reduce((a, l) => a + l.quantity, 0), 0) ?? 0;
  const totalCost = list.data?.filter(p => p.status === 'posted').reduce((sum, p) => sum + p.totalCost, 0) ?? 0;
  const requestedForPromotionLine = (line: DraftStockLine & { warehouseId: string }) => promotionLines.filter(other => other.productId === line.productId && other.warehouseId === line.warehouseId).reduce((sum, other) => sum + (Number(other.quantity) || 0), 0);
  const promotionAvailability = (line: DraftStockLine & { warehouseId: string }) => balances.data?.find(balance => balance.productId === line.productId && balance.warehouseId === line.warehouseId);
  const promotionLinesValid = promotionLines.length > 0 && promotionLines.every(line => {
    if (!line.productId || !line.warehouseId || Number(line.quantity) <= 0) return false;
    return requestedForPromotionLine(line) <= (promotionAvailability(line)?.quantity ?? 0);
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !destination.trim() || !promotionLinesValid || create.isPending) return;
    setError(undefined);
    const data: PromotionInput = { name: name.trim(), destination: destination.trim(), campaignDate: date, notes, idempotencyKey: crypto.randomUUID(), lines: promotionLines.map(line => ({ productId: line.productId, warehouseId: line.warehouseId, quantity: Number(line.quantity) })) };
    create.mutate({ data }, { onSuccess: () => { invalidateExceptions(qc); setOpen(false); setName(''); setDestination(''); setNotes(''); setPromotionLines([{ key: crypto.randomUUID(), productId: '', warehouseId: '', quantity: '' }]); }, onError: setError });
  }
  function submitReverse() {
    if (!workflow || !reason.trim()) return;
    setActionError(undefined);
    reverse.mutate({ promotionId: workflow.id, data: { reason: reason.trim() } }, { onSuccess: () => { invalidateExceptions(qc); setWorkflow(null); setConfirm(false); setReason(''); }, onError: setActionError });
  }
  return <div className="rb-enter">
    <PageHead eyebrow="Manage / trade activation" title="Promotions" description="Record stock allocated to a campaign, branch or customer activation. Keep destination, inventory cost and reversals in one audit trail." action={<Button onClick={() => setOpen(true)} testId="button-create-promotion"><Plus className="h-3.5 w-3.5" /> New promotion</Button>} />
    <div className="mb-5 grid gap-3 sm:grid-cols-3"><div className={`${panel} p-4`}><div className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">Campaign records</div><div className="mt-2 text-2xl font-extrabold">{list.data?.length ?? '—'}</div><div className="mt-1 text-[10px] text-muted-foreground">Posted and reversed history</div></div><div className={`${panel} p-4`}><div className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">Units allocated</div><div className="mt-2 text-2xl font-extrabold">{list.data ? totalQty.toLocaleString('en-GH') : '—'}</div><div className="mt-1 text-[10px] text-muted-foreground">Across recorded campaigns</div></div><div className={`${panel} p-4`}><div className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">Posted inventory cost</div><div className="mt-2 text-2xl font-extrabold">{list.data ? money(totalCost) : '—'}</div><div className="mt-1 text-[10px] text-muted-foreground">Current campaigns only</div></div></div>
    <section className={panel}><div className="flex items-center justify-between border-b border-border px-4 py-3.5"><div><h2 className="text-[13px] font-extrabold">Campaign history</h2><p className="mt-1 text-[10px] text-muted-foreground">Stock quantity and inventory cost at posting</p></div><span className="font-mono text-[10px] text-muted-foreground">{list.data?.length ?? 0} records</span></div>
      {list.isError && <div className="p-4"><ErrorBox error={list.error} retry={() => void list.refetch()} /></div>}
      {list.isLoading ? <SkeletonRows /> : list.data?.length ? <div className="divide-y divide-border">{list.data.map(p => <article key={p.id} className="px-4 py-4"><div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start"><div><div className="flex flex-wrap items-center gap-2"><span className="font-mono text-[11px] font-bold text-primary">{p.number}</span><Status value={p.status} /><span className="font-mono text-[9px] text-muted-foreground">{dateLabel(p.campaignDate)}</span></div><h3 className="mt-2 text-[13px] font-extrabold">{p.name}</h3><div className="mt-1 text-[10px] text-muted-foreground">Destination: {p.destination} · Recorded by {p.actor}</div>{p.notes && <div className="mt-1 text-[10px] text-muted-foreground">{p.notes}</div>}</div><div className="sm:text-right"><div className="font-mono text-[13px] font-extrabold">{money(p.totalCost)}</div><div className="mt-1 text-[10px] text-muted-foreground">inventory cost</div>{p.status === 'reversed' && <div className="mt-1 text-[10px] text-muted-foreground">Reversed by {p.reversedBy} · {dateLabel(p.reversedAt?.slice(0, 10))}</div>}</div></div><div className="mt-3 flex flex-col justify-between gap-3 sm:flex-row sm:items-end"><div className="grid gap-2 sm:grid-cols-2">{p.lines.map(line => <div key={line.id} className="rounded-lg bg-muted/40 px-3 py-2 text-[10px]"><div className="font-bold">{line.productName}</div><div className="mt-1 text-muted-foreground">{line.warehouseName} · {line.quantity} units × {money(line.unitCost)} = <strong className="text-foreground">{money(line.totalCost)}</strong></div></div>)}</div>{p.status === 'reversed' ? <div className="max-w-sm text-[10px] text-muted-foreground">Reversal: {p.reversalReason}</div> : <Button variant="danger" onClick={() => { setWorkflow({ id: p.id, name: p.name }); setReason(''); setConfirm(false); setActionError(undefined); }}><RotateCcw className="h-3.5 w-3.5" />Reverse campaign</Button>}</div></article>)}</div> : !list.isError && <Empty icon={Store} title="No campaigns recorded" description="Campaign stock distributions and their recorded inventory value will appear here." />}
    </section>
    {open && <Modal title="Record promotion" description="Record stock assigned to a promotion, trade campaign, branch or customer destination." close={() => !create.isPending && setOpen(false)} wide><form onSubmit={submit} className="space-y-4">
      {(products.isError || warehouses.isError || balances.isError) && <ErrorBox error={products.error ?? warehouses.error ?? balances.error} retry={() => { void products.refetch(); void warehouses.refetch(); void balances.refetch(); }} />}
      <div className="grid gap-3 sm:grid-cols-2"><Field title="Campaign name"><input aria-label="Campaign name" required maxLength={120} value={name} onChange={e => setName(e.target.value)} className={input} placeholder="e.g. Accra market launch" /></Field><Field title="Destination"><input aria-label="Campaign destination" required value={destination} onChange={e => setDestination(e.target.value)} className={input} placeholder="Branch, event or customer" /></Field></div>
      <Field title="Campaign date"><input aria-label="Campaign date" required type="date" value={date} onChange={e => setDate(e.target.value)} className={input} /></Field>
      <div className="space-y-3">
        <p className="text-[10px] text-muted-foreground">Live balances are checked per warehouse; the server remains authoritative at posting time.</p>
        {promotionLines.map((line, index) => {
          const product = products.data?.find(p => p.id === line.productId);
          const balance = promotionAvailability(line);
          const available = balance?.quantity ?? 0;
          const aggregate = requestedForPromotionLine(line);
          const over = !!line.productId && !!line.warehouseId && Number(line.quantity) > 0 && aggregate > available;
          return <div key={line.key} className="rounded-xl border border-border bg-background p-3">
            <div className="mb-3 flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">Campaign product {index + 1}</span>{promotionLines.length > 1 && <button type="button" aria-label={`Remove promotion line ${index + 1}`} onClick={() => setPromotionLines(lines => lines.filter(candidate => candidate.key !== line.key))} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>}</div>
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_135px]"><Field title="Product"><select required value={line.productId} onChange={e => setPromotionLines(lines => lines.map(candidate => candidate.key === line.key ? { ...candidate, productId: e.target.value } : candidate))} className={input}><option value="">Choose product</option>{products.data?.filter(p => p.status === 'active').map(p => <option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}</select></Field><Field title="Warehouse"><select required value={line.warehouseId} onChange={e => setPromotionLines(lines => lines.map(candidate => candidate.key === line.key ? { ...candidate, warehouseId: e.target.value } : candidate))} className={input}><option value="">Choose warehouse</option>{warehouses.data?.filter(w => w.active).map(w => <option key={w.id} value={w.id}>{w.name} · {w.location}</option>)}</select></Field><Field title="Quantity"><input aria-label={`Promotion quantity line ${index + 1}`} type="number" required min="0.001" step="any" value={line.quantity} onChange={e => setPromotionLines(lines => lines.map(candidate => candidate.key === line.key ? { ...candidate, quantity: e.target.value } : candidate))} className={input} /></Field></div>
            {product && line.warehouseId && <div className={`mt-3 rounded-lg px-3 py-2 text-[10px] ${over ? 'bg-destructive/5 text-destructive' : 'bg-secondary/60 text-muted-foreground'}`}><div>{product.name} · exact sellable balance at selected warehouse: {available} {balance?.productUnit ?? product.unit} · average cost {balance ? money(balance.averageCost) : '—'}.</div>{Number(line.quantity) > 0 && <div className="mt-1">Requested across this product/warehouse: {aggregate} of {available} {balance?.productUnit ?? product.unit}.</div>}{over && <div className="mt-1 font-bold">Combined campaign quantity exceeds the available warehouse balance.</div>}</div>}
          </div>;
        })}
        <Button variant="secondary" onClick={() => setPromotionLines(lines => [...lines, { key: crypto.randomUUID(), productId: '', warehouseId: '', quantity: '' }])} disabled={promotionLines.length >= 100}><Plus className="h-3.5 w-3.5" />Add product line</Button>
      </div>
      <Field title="Notes"><Area value={notes} onChange={setNotes} placeholder="Purpose, offer context or distribution details" /></Field>
      <MutationError error={error ?? create.error} /><div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)} disabled={create.isPending}>Cancel</Button><Button type="submit" disabled={create.isPending || products.isLoading || warehouses.isLoading || balances.isLoading || products.isError || warehouses.isError || balances.isError || !promotionLinesValid}>{create.isPending && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}Post campaign</Button></div>
    </form></Modal>}
    {workflow && <Modal title="Reverse promotion" description={`Reverse “${workflow.name}”. This reason will be included in campaign history.`} close={() => !reverse.isPending && setWorkflow(null)}><div className="space-y-4"><Field title="Reversal reason"><Area value={reason} onChange={setReason} required placeholder="Why is this campaign being reversed?" /></Field><MutationError error={actionError} />{confirm && <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-950">Confirm reversal of this campaign and its stock movement?</div>}<div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setWorkflow(null)} disabled={reverse.isPending}>Cancel</Button><Button variant="danger" disabled={reverse.isPending || !reason.trim()} onClick={() => confirm ? submitReverse() : setConfirm(true)}>{reverse.isPending && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}{confirm ? 'Confirm reversal' : 'Review reversal'}</Button></div></div></Modal>}
  </div>;
}
