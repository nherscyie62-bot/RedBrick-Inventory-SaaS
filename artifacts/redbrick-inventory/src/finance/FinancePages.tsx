import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createPortal } from 'react-dom';
import { useLocation, useSearch } from 'wouter';
import { AlertCircle, ArrowLeft, Printer, ReceiptText, Search, X } from 'lucide-react';
import { BUSINESS_NAME, maloLogo } from '../lib/brand';
import {
  getGetCustomerStatementQueryKey,
  getGetDashboardActivityQueryKey,
  getGetDashboardSummaryQueryKey,
  getGetInvoiceQueryKey,
  getGetInvoiceTaxAuditQueryKey,
  getGetTenantContextQueryKey,
  getGetTenantSettingsQueryKey,
  getListCreditNotesQueryKey,
  getListCustomersQueryKey,
  getListInvoicesQueryKey,
  getListPaymentsQueryKey,
  useCreateCreditNote,
  useCreatePayment,
  useGetCustomerStatement,
  useGetInvoice,
  useGetInvoiceTaxAudit,
  useGetTenantContext,
  useGetTenantSettings,
  useListCreditNotes,
  useListCustomers,
  useListInvoices,
  useListPayments,
  useReverseCreditNote,
  type CreditNote,
  type CreditNoteInput,
  type Customer,
  type CustomerStatement,
  type Invoice,
  type Payment,
  type PaymentInput,
  type TenantContext,
  type TenantSettings,
} from '@workspace/api-client-react';

const money = (amount: number | null | undefined, _currency: string) =>
  new Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount ?? 0);
const dateLabel = (value?: string | null) => value ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const today = () => new Date().toISOString().slice(0, 10);
const inputClass = 'h-10 w-full rounded-lg border border-input bg-background px-3 text-[13px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/10';
const labelClass = 'mb-1.5 block text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground';
const cardClass = 'rounded-xl border border-border bg-card shadow-xs';

function Button({ children, onClick, disabled = false, variant = 'primary', type = 'button', testId }: { children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: 'primary' | 'secondary' | 'ghost'; type?: 'button' | 'submit'; testId?: string }) {
  const style = variant === 'primary' ? 'bg-primary text-primary-foreground hover:bg-primary/90' : variant === 'secondary' ? 'border border-border bg-card hover:bg-muted' : 'text-muted-foreground hover:bg-muted';
  return <button type={type} onClick={onClick} disabled={disabled} data-testid={testId} className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-3.5 text-[11px] font-bold transition-colors disabled:opacity-50 ${style}`}>{children}</button>;
}

function ErrorBox({ error, retry }: { error: unknown; retry?: () => void }) {
  const apiMessage = error && typeof error === 'object' && 'data' in error && error.data && typeof error.data === 'object' && 'error' in error.data && typeof error.data.error === 'string' ? error.data.error : undefined;
  const message = apiMessage ?? (error instanceof Error ? error.message : 'The server could not complete this request.');
  return <div className="flex items-start justify-between gap-3 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-[12px] text-destructive"><div className="flex gap-2"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{message}</span></div>{retry && <button onClick={retry} className="shrink-0 font-bold underline">Retry</button>}</div>;
}

export function InvoiceDocumentModal({ invoiceId, onClose }: { invoiceId: string; onClose: () => void }) {
  const invoiceQuery = useGetInvoice(invoiceId, { query: { queryKey: getGetInvoiceQueryKey(invoiceId) } });
  const tenantQuery = useGetTenantContext({ query: { queryKey: getGetTenantContextQueryKey() } });
  const settingsQuery = useGetTenantSettings({ query: { queryKey: getGetTenantSettingsQueryKey() } });
  const invoice = invoiceQuery.data;
  const customerQuery = useListCustomers({ query: { queryKey: getListCustomersQueryKey() } });
  const customer = customerQuery.data?.find((item) => item.id === invoice?.customerId);
  const currency = 'GHS';
  const printReady = !!invoice && !!tenantQuery.data && !!settingsQuery.data && !!customer &&
    !invoiceQuery.isLoading && !invoiceQuery.isError && !tenantQuery.isLoading && !tenantQuery.isError &&
    !settingsQuery.isLoading && !settingsQuery.isError && !customerQuery.isLoading && !customerQuery.isError;
  return createPortal(<div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/35 p-0 backdrop-blur-sm sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="invoice-dialog-title" onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}>
    <div className="max-h-[94dvh] w-full overflow-y-auto rounded-t-2xl border border-border bg-background shadow-2xl sm:max-w-4xl sm:rounded-2xl">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-background/95 px-5 py-3 print:hidden">
        <div><div className="text-[10px] font-bold uppercase tracking-[.16em] text-primary">Invoice record</div><div id="invoice-dialog-title" className="mt-0.5 text-sm font-extrabold">{invoice?.number ?? 'Loading invoice'}</div></div>
        <div className="flex gap-2"><Button testId="button-print-invoice" variant="secondary" onClick={() => window.print()} disabled={!printReady}><Printer className="h-3.5 w-3.5" /> Print / save PDF</Button><button onClick={onClose} className="rounded-lg p-2 text-muted-foreground hover:bg-muted" aria-label="Close invoice" data-testid="button-close-invoice"><X className="h-4 w-4" /></button></div>
      </div>
      <div className="min-h-[500px] bg-card p-6 sm:p-10">
        {invoiceQuery.isLoading && <div className="space-y-4"><div className="h-10 w-40 animate-pulse rounded bg-muted" /><div className="h-5 w-full animate-pulse rounded bg-muted" /><div className="h-48 animate-pulse rounded bg-muted" /></div>}
        {invoiceQuery.isError && <ErrorBox error={invoiceQuery.error} retry={() => void invoiceQuery.refetch()} />}
        {(tenantQuery.isError || settingsQuery.isError || customerQuery.isError) && <ErrorBox error={tenantQuery.error ?? settingsQuery.error ?? customerQuery.error} />}
        {invoice && <InvoicePrint invoice={invoice} currency={currency} tenant={tenantQuery.data} settings={settingsQuery.data} customer={customer} />}
        {invoice?.taxInclusive && tenantQuery.data?.currentUser.role === 'Tenant Owner' && <InternalTaxAudit invoiceId={invoice.id} />}
        {invoice && !invoice.taxInclusive && <p className="mt-5 text-xs text-muted-foreground print:hidden">Legacy invoice: historical amounts are unchanged. No inclusive-tax snapshot was recorded.</p>}
      </div>
    </div>
    {printReady && invoice && tenantQuery.data && settingsQuery.data && customer
      ? createPortal(<div id="finance-print-root"><InvoicePrint invoice={invoice} currency={currency} tenant={tenantQuery.data} settings={settingsQuery.data} customer={customer} /></div>, document.body)
      : null}
  </div>, document.body);
}

function InternalTaxAudit({ invoiceId }: { invoiceId: string }) {
  const query = useGetInvoiceTaxAudit(invoiceId, { query: { queryKey: getGetInvoiceTaxAuditQueryKey(invoiceId), staleTime: 0, gcTime: 0 } });
  if (query.isLoading) return <p className="mt-5 text-xs text-muted-foreground">Loading internal tax record…</p>;
  if (query.isError) return <div className="mt-5 print:hidden"><ErrorBox error={query.error} retry={() => void query.refetch()} /></div>;
  const audit = query.data;
  if (!audit) return <p className="mt-5 text-xs text-muted-foreground print:hidden">Legacy invoice: no inclusive-tax snapshot was recorded. Historical amounts have not been recalculated.</p>;
  const rows = [['Net taxable value', audit.netAmount], ['GETFund (2.5%)', audit.getfundAmount], ['NHIL (2.5%)', audit.nhilAmount], ['VAT (15%)', audit.vatAmount], ['Total tax included', audit.totalTax], ['Clean total', audit.inclusiveTotal]] as const;
  const download = () => {
    const csv = ['Invoice ID,Policy,Calculated at,Net value,GETFund 2.5%,NHIL 2.5%,VAT 15%,Total tax,Clean total',
      [invoiceId, audit.policy, audit.calculatedAt, audit.netAmount, audit.getfundAmount, audit.nhilAmount, audit.vatAmount, audit.totalTax, audit.inclusiveTotal].join(',')].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a'); link.href = url; link.download = `MALO-tax-audit-${invoiceId}.csv`; link.click(); URL.revokeObjectURL(url);
  };
  return <details className="mt-6 rounded-xl border border-border bg-muted/30 p-4 text-xs print:hidden" data-testid="internal-tax-audit">
    <summary className="cursor-pointer font-bold">Internal tax audit · owner only · excluded from customer print/PDF</summary>
    <div className="mt-4 space-y-2">{rows.map(([label, value]) => <div key={label} className="flex justify-between gap-3"><span>{label}</span><span className="font-mono">GH₵{value.toFixed(4)}</span></div>)}</div>
    <p className="mt-3 text-muted-foreground">{audit.policy} · {new Date(audit.calculatedAt).toLocaleString('en-GH')}<br />{audit.rounding}. Posting locks this record.</p>
    <button type="button" onClick={download} className="mt-3 font-bold text-primary underline">Download tax audit CSV</button>
  </details>;
}

function InvoicePrint({ invoice, currency, tenant, settings, customer }: { invoice: Invoice; currency: string; tenant?: TenantContext; settings?: TenantSettings; customer?: { phone: string; email: string } }) {
  const outstanding = invoice.outstandingAmount;
  const businessName = BUSINESS_NAME;
  const statusLabel = outstanding <= 0 ? 'Paid' : invoice.status.replaceAll('_', ' ');
  const statusTone = invoice.status === 'draft'
    ? 'bg-[#fbf3e7] text-[#926524]'
    : outstanding <= 0
      ? 'bg-[#edf5ef] text-[#397254]'
      : 'bg-[#f7f2e9] text-[#876426]';

  return <article className="mx-auto max-w-[760px] overflow-hidden bg-white text-[#202c39]">
    <div className="h-2 bg-[#b93634]" />
    <header className="flex flex-col justify-between gap-6 border-b border-[#e9e4dc] px-7 pb-7 pt-8 sm:flex-row sm:px-10">
      <div className="min-w-0">
        <img src={maloLogo} alt={`${businessName} logo`} className="h-14 w-[150px] object-contain object-left" />
        <p className="mt-2 text-[10px] font-bold tracking-wide">{BUSINESS_NAME}</p>
        <div className="mt-4 space-y-1 text-[10px] leading-4 text-[#77766f]">
          {settings?.address && <p className="whitespace-pre-line">{settings.address}</p>}
          <p>{[settings?.phone, settings?.email].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      <div className="sm:text-right">
        <div className="font-mono text-[9px] font-medium uppercase tracking-[.24em] text-[#b93634]">Sales invoice</div>
        <div className="mt-2 font-serif text-[29px] leading-none tracking-[-.04em] text-[#1d2936]">{invoice.number}</div>
        <div className={`mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[9px] font-bold uppercase tracking-[.12em] ${statusTone}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-current" />
          {statusLabel}
        </div>
      </div>
    </header>
    <section className="grid gap-3 px-7 py-6 sm:grid-cols-[1.1fr_.9fr] sm:px-10">
      <div className="rounded-xl bg-[#f8f6f2] px-4 py-4">
        <div className="font-mono text-[9px] font-medium uppercase tracking-[.18em] text-[#9a6a62]">Bill to</div>
        <h1 className="mt-2 text-[16px] font-extrabold tracking-[-.025em]">{invoice.customerName}</h1>
        <p className="mt-2 text-[10px] leading-4 text-[#77766f]">{customer?.phone || 'Phone not provided'}</p>
        <p className="text-[10px] leading-4 text-[#77766f]">{customer?.email || 'Email not provided'}</p>
      </div>
      <div className="grid grid-cols-2 gap-x-5 gap-y-4 rounded-xl border border-[#ece8e1] px-4 py-4">
        <div><div className="font-mono text-[8px] uppercase tracking-[.14em] text-[#928d84]">Issued</div><div className="mt-1.5 text-[10px] font-semibold">{dateLabel(invoice.issueDate)}</div></div>
        <div><div className="font-mono text-[8px] uppercase tracking-[.14em] text-[#928d84]">Due date</div><div className="mt-1.5 text-[10px] font-semibold">{dateLabel(invoice.dueDate)}</div></div>
        <div><div className="font-mono text-[8px] uppercase tracking-[.14em] text-[#928d84]">Warehouse</div><div className="mt-1.5 text-[10px] font-semibold">{invoice.warehouseName || '—'}</div></div>
        <div><div className="font-mono text-[8px] uppercase tracking-[.14em] text-[#928d84]">Currency</div><div className="mt-1.5 text-[10px] font-semibold">{currency}</div></div>
      </div>
    </section>
    <section className="px-7 sm:px-10">
      <div className="mb-3 flex items-end justify-between">
        <div><p className="font-mono text-[8px] uppercase tracking-[.2em] text-[#9a6a62]">Order detail</p><h2 className="mt-1 text-[13px] font-extrabold tracking-[-.02em]">Items supplied</h2></div>
        <span className="font-mono text-[9px] text-[#8e8b84]">{invoice.lines.length.toString().padStart(2, '0')} line items</span>
      </div>
      <table className="w-full border-collapse text-left">
        <thead><tr className="border-y border-[#293646] bg-[#293646] font-mono text-[8px] uppercase tracking-[.13em] text-white/75"><th className="py-3 pl-3 pr-2 font-medium">Description</th><th className="px-2 py-3 text-right font-medium">Qty</th><th className="px-2 py-3 text-right font-medium">Unit price</th><th className="py-3 pl-2 pr-3 text-right font-medium">Amount</th></tr></thead>
        <tbody>{invoice.lines.map((line) => <tr key={line.id} className="border-b border-[#eeeae4]">
          <td className="py-3 pl-3 pr-2"><div className="text-[10px] font-bold text-[#253243]">{line.productName}</div>{line.description && line.description !== line.productName && <div className="mt-1 text-[9px] text-[#8b8982]">{line.description}</div>}</td>
          <td className="px-2 py-3 text-right font-mono text-[10px] text-[#5c6268]">{line.quantity}</td>
          <td className="px-2 py-3 text-right font-mono text-[10px] text-[#5c6268]">{money(line.unitPrice, currency)}</td>
          <td className="py-3 pl-2 pr-3 text-right font-mono text-[10px] font-bold text-[#253243]">{money(line.lineTotal, currency)}</td>
        </tr>)}</tbody>
      </table>
    </section>
    <section className="grid gap-7 px-7 py-7 sm:grid-cols-[1fr_260px] sm:px-10">
      <div className="flex flex-col justify-between">
        <div className="rounded-lg border-l-2 border-[#b93634] bg-[#faf8f5] px-4 py-3">
          <div className="font-mono text-[8px] uppercase tracking-[.17em] text-[#8d877f]">Note</div>
          <p className="mt-1.5 text-[10px] leading-4 text-[#5e6265]">{invoice.notes || 'No additional notes.'}</p>
        </div>
        <div className="mt-5 flex items-center gap-3 text-[9px] text-[#827f78]"><span className="h-px w-8 bg-[#b93634]" /><span>Thank you for your continued business.</span></div>
      </div>
      <div className="space-y-2.5">
        <DocumentSummaryLine label="Subtotal" value={invoice.subtotal} currency={currency} subdued />
        <DocumentSummaryLine label="Discount" value={-invoice.discountAmount} currency={currency} subdued />
        {invoice.taxInclusive && <div className="space-y-1 text-[10px] text-[#817c74]" data-testid="invoice-tax-rates">
          <p className="font-bold">Included tax rates</p>
          <p>GETFund: 2.5%</p><p>NHIL: 2.5%</p><p>VAT: 15%</p>
        </div>}
        <div className="border-t border-[#e9e4dc] pt-2.5"><DocumentSummaryLine label={invoice.taxInclusive ? "Clean total (tax inclusive)" : "Invoice total"} value={invoice.total} currency={currency} /></div>
        <DocumentSummaryLine label="Payments received" value={invoice.amountPaid} currency={currency} subdued />
        <div className="mt-3 rounded-xl bg-[#293646] px-4 py-4 text-white">
          <div className="font-mono text-[8px] uppercase tracking-[.18em] text-white/60">Balance due</div>
          <div className="mt-2 flex items-baseline justify-between gap-2"><span className="text-[9px] text-white/65">Outstanding</span><span className="font-mono text-[16px] font-bold tracking-[-.04em]">{money(outstanding, currency)}</span></div>
        </div>
      </div>
    </section>
    <footer className="flex flex-col justify-between gap-2 border-t border-[#e9e4dc] bg-[#faf9f7] px-7 py-4 text-[8px] leading-4 text-[#8b8982] sm:flex-row sm:px-10">
      <span>{businessName}{settings?.address ? ` · ${settings.address.replace(/\n/g, ', ')}` : ''}</span>
      <span className="font-mono uppercase tracking-[.1em]">Invoice {invoice.number}</span>
    </footer>
  </article>;
}

function DocumentSummaryLine({ label, value, currency, subdued = false }: { label: string; value: number; currency: string; subdued?: boolean }) {
  return <div className={`flex items-center justify-between gap-3 text-[12px] ${subdued ? 'text-[#817c74]' : 'text-[#263343]'}`}><span>{label}</span><span className="font-mono font-medium">{money(value, currency)}</span></div>;
}
function MoneyRow({ label, value, currency }: { label: string; value: number; currency: string }) { return <div className="flex justify-between text-muted-foreground"><span>{label}</span><span className="font-mono text-foreground">{money(value, currency)}</span></div>; }

export function PaymentsPage() {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const customerParam = new URLSearchParams(search).get('customerId') ?? '';
  const [customerFilter, setCustomerFilter] = useState(customerParam);
  useEffect(() => {
    setCustomerFilter(customerParam);
  }, [customerParam]);
  const [recordOpen, setRecordOpen] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);
  const customersQuery = useListCustomers({ query: { queryKey: getListCustomersQueryKey() } });
  const tenantQuery = useGetTenantContext({ query: { queryKey: getGetTenantContextQueryKey() } });
  const settingsQuery = useGetTenantSettings({ query: { queryKey: getGetTenantSettingsQueryKey() } });
  const invoicesQuery = useListInvoices({ query: { queryKey: getListInvoicesQueryKey() } });
  const paymentsQuery = useListPayments(customerFilter ? { customerId: customerFilter } : undefined, { query: { queryKey: getListPaymentsQueryKey(customerFilter ? { customerId: customerFilter } : undefined) } });
  const customer = customersQuery.data?.find((item) => item.id === customerFilter);
  const setCustomer = (value: string) => {
    setCustomerFilter(value);
    setLocation(value ? `/payments?customerId=${encodeURIComponent(value)}` : '/payments');
  };
  const choose = (id: string) => setCustomer(id);
  const currency = 'GHS';
  return <div className="rb-enter">
    <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><div className="mb-2 font-mono text-[10px] uppercase tracking-[.2em] text-primary">Operate / receivables</div><h1 className="text-[30px] font-extrabold tracking-[-.055em]">Payments & statements</h1><p className="mt-2 max-w-xl text-[13px] leading-6 text-muted-foreground">Record receipts against posted invoices, keep unallocated credits visible, and print a clear customer ledger.</p></div><Button testId="button-record-payment" onClick={() => setRecordOpen(true)}>Record payment</Button></div>
    <section className={`${cardClass} mb-5 p-4 sm:p-5`}><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"><div><div className="text-sm font-extrabold">Account statement</div><div className="mt-1 text-[11px] text-muted-foreground">Choose a customer to inspect a date-bounded ledger and closing balance.</div></div><label className="relative w-full sm:w-[320px]"><Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" /><select aria-label="Statement customer" value={customerFilter} onChange={(event) => choose(event.target.value)} className={`${inputClass} pl-9`}><option value="">Select customer account</option>{customersQuery.data?.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label></div>
      {customersQuery.isLoading && <div className="mt-4 h-12 animate-pulse rounded-lg bg-muted" />}
      {customersQuery.isError && <div className="mt-4"><ErrorBox error={customersQuery.error} retry={() => void customersQuery.refetch()} /></div>}
      {customerFilter && customer && <StatementPanel customerId={customerFilter} customerName={customer.name} onBack={() => setCustomer('')} />}
      {customerFilter && !customer && !customersQuery.isLoading && <div className="mt-4 rounded-lg bg-muted/50 p-4 text-[12px] text-muted-foreground">This customer account is not available. Choose another account.</div>}
    </section>
    <section className={cardClass}><div className="flex flex-col justify-between gap-3 border-b border-border p-4 sm:flex-row sm:items-center"><div><h2 className="text-sm font-extrabold">Receipt history</h2><p className="mt-1 text-[11px] text-muted-foreground">{paymentsQuery.data?.length ?? 0} recorded payments</p></div><label className="w-full sm:max-w-[280px]"><span className={labelClass}>Filter by customer</span><select value={customerFilter} onChange={(event) => choose(event.target.value)} className={inputClass}><option value="">All customers</option>{customersQuery.data?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
      {paymentsQuery.isError && <div className="p-4"><ErrorBox error={paymentsQuery.error} retry={() => void paymentsQuery.refetch()} /></div>}
       <div className="overflow-x-auto"><table className="w-full min-w-[840px] text-left"><thead><tr className="border-b border-border bg-muted/30 font-mono text-[9px] uppercase tracking-[.14em] text-muted-foreground"><th className="px-5 py-3">Receipt</th><th className="px-4 py-3">Customer</th><th className="px-4 py-3">Date / method</th><th className="px-4 py-3">Reference</th><th className="px-4 py-3 text-right">Amount</th><th className="px-5 py-3 text-right">Unallocated</th><th className="px-5 py-3 text-right">Actions</th></tr></thead>
       <tbody className="divide-y divide-border">{paymentsQuery.isLoading && [1,2,3].map((n) => <tr key={n}><td colSpan={7} className="px-5 py-4"><div className="h-5 animate-pulse rounded bg-muted" /></td></tr>)}
       {!paymentsQuery.isLoading && paymentsQuery.data?.map((payment) => <tr key={payment.id} className="text-[11px] hover:bg-muted/20"><td className="px-5 py-3.5"><div className="font-mono font-bold text-primary">{payment.number}</div>{payment.allocations.length ? <div className="mt-1 space-y-0.5 text-[9px] text-muted-foreground">{payment.allocations.map((allocation) => <div key={allocation.invoiceId}>{allocation.invoiceNumber} · {money(allocation.amount, currency)}</div>)}</div> : <div className="mt-1 text-[9px] text-muted-foreground">On-account receipt</div>}</td><td className="px-4 py-3.5"><button className="text-left font-bold hover:text-primary" onClick={() => choose(payment.customerId)}>{payment.customerName}</button></td><td className="px-4 py-3.5"><div>{dateLabel(payment.paymentDate)}</div><div className="mt-1 text-[10px] capitalize text-muted-foreground">{payment.method.replace('_', ' ')}</div></td><td className="px-4 py-3.5 text-muted-foreground"><div>{payment.reference || '—'}</div>{payment.notes && <div className="mt-1 max-w-[190px] text-[9px] leading-4">{payment.notes}</div>}</td><td className="px-4 py-3.5 text-right font-mono font-bold">{money(payment.amount, currency)}</td><td className="px-5 py-3.5 text-right font-mono">{money(payment.unallocatedAmount, currency)}</td><td className="px-5 py-3.5 text-right"><button type="button" data-testid={`button-print-receipt-${payment.number}`} aria-label={`View and print receipt ${payment.number}`} title="View / print receipt" onClick={() => setReceiptPayment(payment)} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-2 text-[10px] font-bold text-foreground transition-colors hover:border-primary/30 hover:bg-primary/5 hover:text-primary"><Printer className="h-3.5 w-3.5" /><span>Print</span></button></td></tr>)}
       {!paymentsQuery.isLoading && !paymentsQuery.isError && (paymentsQuery.data?.length ?? 0) === 0 && <tr><td colSpan={7} className="px-5 py-14 text-center"><div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-secondary text-secondary-foreground"><ReceiptText className="h-5 w-5" /></div><div className="mt-3 text-sm font-extrabold">No receipts in this view</div><p className="mt-1 text-[11px] text-muted-foreground">Record a staff-received payment to begin the audit trail.</p><button onClick={() => setRecordOpen(true)} className="mt-3 text-[11px] font-bold text-primary">Record payment</button></td></tr>}</tbody></table></div>
    </section>
    {recordOpen && <PaymentForm
      currency={currency}
      customers={customersQuery.data ?? []}
      invoices={invoicesQuery.data ?? []}
      initialCustomerId={customerFilter}
      loading={customersQuery.isLoading || invoicesQuery.isLoading}
      customerError={customersQuery.error}
      invoiceError={invoicesQuery.error}
      retryCustomers={() => void customersQuery.refetch()}
      retryInvoices={() => void invoicesQuery.refetch()}
      onClose={() => setRecordOpen(false)}
      onSuccess={(id) => { setRecordOpen(false); setCustomer(id); }}
      invalidate={() => {
      void queryClient.invalidateQueries({ queryKey: getListPaymentsQueryKey() });
      void queryClient.invalidateQueries({ predicate: (entry) => entry.queryKey[0] === '/api/payments' });
      void queryClient.invalidateQueries({ queryKey: getListInvoicesQueryKey() });
      void queryClient.invalidateQueries({ predicate: (entry) => typeof entry.queryKey[0] === 'string' && String(entry.queryKey[0]).startsWith('/api/invoices/') });
      void queryClient.invalidateQueries({ queryKey: getListCustomersQueryKey() });
      void queryClient.invalidateQueries({ predicate: (entry) => entry.queryKey[0] === '/api/customer-statements' });
      void queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
      void queryClient.invalidateQueries({ queryKey: getGetDashboardActivityQueryKey() });
    }} />}
     {receiptPayment && <PaymentReceiptModal
       payment={receiptPayment}
       customer={customersQuery.data?.find((item) => item.id === receiptPayment.customerId)}
       tenant={tenantQuery.data}
       settings={settingsQuery.data}
       loading={customersQuery.isLoading || tenantQuery.isLoading || settingsQuery.isLoading}
       error={customersQuery.error ?? tenantQuery.error ?? settingsQuery.error}
       retry={() => {
         void customersQuery.refetch();
         void tenantQuery.refetch();
         void settingsQuery.refetch();
       }}
       onClose={() => setReceiptPayment(null)}
     />}
  </div>;
}

type CreditNoteFormState = {
  customerId: string;
  issueDate: string;
  reason: CreditNoteInput["reason"];
  applicationType: CreditNoteInput["applicationType"];
  notes: string;
  amount: string;
};

const centsOf = (value: string | number | null | undefined) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
};

const creditReasonLabel = (reason: CreditNote["reason"]) => ({
  pricing_correction: "Pricing correction",
  agreed_allowance: "Agreed customer allowance",
  invoice_correction: "Invoice correction",
  other: "Other",
}[reason]);

export function CreditNotesPage() {
  const queryClient = useQueryClient();
  const [customerFilter, setCustomerFilter] = useState("");
  const listParams = customerFilter ? { customerId: customerFilter } : undefined;
  const creditNotesQuery = useListCreditNotes(listParams, {
    query: { queryKey: getListCreditNotesQueryKey(listParams) },
  });
  const customersQuery = useListCustomers({ query: { queryKey: getListCustomersQueryKey() } });
  const invoicesQuery = useListInvoices({ query: { queryKey: getListInvoicesQueryKey() } });
  const createCreditNote = useCreateCreditNote();
  const reverseCreditNote = useReverseCreditNote();
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<CreditNoteFormState>({
    customerId: "",
    issueDate: today(),
    reason: "pricing_correction",
    applicationType: "invoice",
    notes: "",
    amount: "",
  });
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  const [printNote, setPrintNote] = useState<CreditNote | null>(null);
  const [reverseTarget, setReverseTarget] = useState<CreditNote | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const requestKeyRef = useRef<{ signature: string; key: string } | null>(null);
  const currency = "GHS";

  const selectedCustomer = customersQuery.data?.find((customer) => customer.id === form.customerId);
  const openInvoices = useMemo(() => (invoicesQuery.data ?? []).filter((invoice) =>
    invoice.customerId === form.customerId &&
    !["draft", "cancelled"].includes(invoice.status) &&
    invoice.outstandingAmount > 0
  ), [invoicesQuery.data, form.customerId]);
  const allocationTotalCents = Object.values(allocations).reduce((sum, value) => sum + centsOf(value), 0);
  const accountInvoiceBalanceCents = openInvoices.reduce((sum, invoice) => sum + centsOf(invoice.outstandingAmount), 0);
  const accountAvailableCents = Math.max(
    0,
    centsOf(selectedCustomer?.outstandingBalance) - accountInvoiceBalanceCents,
  );
  const enteredAmountCents = centsOf(form.amount);
  const noteAmountCents = form.applicationType === "account" ? enteredAmountCents : allocationTotalCents;
  const allocationExceedsInvoice = openInvoices.some((invoice) =>
    centsOf(allocations[invoice.id]) > centsOf(invoice.outstandingAmount)
  );
  const accountAmountInvalid = form.applicationType === "account" &&
    (enteredAmountCents <= 0 || enteredAmountCents > accountAvailableCents);
  const queriesFailed = customersQuery.isError || invoicesQuery.isError;
  const formLocked = createCreditNote.isPending;

  const invalidateCreditNoteLedger = () => {
    void queryClient.invalidateQueries({ predicate: (entry) => {
      const key = String(entry.queryKey[0] ?? "");
      return ["/api/credit-notes", "/api/invoices", "/api/customers", "/api/customer-statements", "/api/dashboard/summary", "/api/dashboard/activity"]
        .some((prefix) => key.startsWith(prefix));
    } });
  };

  const openCreateForm = () => {
    setForm({
      customerId: customerFilter,
      issueDate: today(),
      reason: "pricing_correction",
      applicationType: "invoice",
      notes: "",
      amount: "",
    });
    setAllocations({});
    requestKeyRef.current = null;
    createCreditNote.reset();
    setFormOpen(true);
  };

  const submitCreditNote = (event: FormEvent) => {
    event.preventDefault();
    if (
      createCreditNote.isPending ||
      queriesFailed ||
      !form.customerId ||
      noteAmountCents <= 0 ||
      allocationExceedsInvoice ||
      accountAmountInvalid ||
      (form.applicationType === "invoice" && allocationTotalCents <= 0)
    ) return;
    const request: Omit<CreditNoteInput, "idempotencyKey"> = {
      customerId: form.customerId,
      issueDate: form.issueDate,
      reason: form.reason,
      notes: form.notes.trim(),
      applicationType: form.applicationType,
      amount: noteAmountCents / 100,
      allocations: form.applicationType === "invoice"
        ? Object.entries(allocations)
          .filter(([, value]) => centsOf(value) > 0)
          .map(([invoiceId, value]) => ({ invoiceId, amount: centsOf(value) / 100 }))
        : [],
    };
    const signature = JSON.stringify(request);
    if (!requestKeyRef.current || requestKeyRef.current.signature !== signature) {
      requestKeyRef.current = { signature, key: crypto.randomUUID() };
    }
    createCreditNote.mutate({ data: { ...request, idempotencyKey: requestKeyRef.current.key } }, {
      onSuccess: () => {
        invalidateCreditNoteLedger();
        setFormOpen(false);
        setAllocations({});
      },
    });
  };

  const submitReversal = (event: FormEvent) => {
    event.preventDefault();
    if (!reverseTarget || reverseReason.trim().length < 3 || reverseCreditNote.isPending) return;
    reverseCreditNote.mutate({
      creditNoteId: reverseTarget.id,
      data: { reason: reverseReason.trim() },
    }, {
      onSuccess: () => {
        invalidateCreditNoteLedger();
        setReverseTarget(null);
        setReverseReason("");
      },
    });
  };

  return <>
    <main className="mx-auto max-w-[1500px] px-4 py-7 sm:px-7 lg:px-9">
      <div className="rb-enter mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="font-mono text-[9px] font-bold uppercase tracking-[.2em] text-primary">Invoices · adjustments</div>
          <h1 className="mt-2 text-2xl font-extrabold tracking-[-.04em]">Credit notes</h1>
          <p className="mt-1 max-w-2xl text-[12px] text-muted-foreground">Post an auditable credit to an open invoice or to a customer’s carried-forward account balance. Every credit appears on the customer statement.</p>
        </div>
        <Button testId="button-create-credit-note" onClick={openCreateForm}><ReceiptText className="h-3.5 w-3.5" /> New credit note</Button>
      </div>

      <section className={`${cardClass} mb-5 grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center`}>
        <div className="flex gap-3">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><ReceiptText className="h-4 w-4" /></div>
          <div>
            <div className="text-[12px] font-extrabold">Use a credit note for a post-invoice adjustment</div>
            <p className="mt-1 max-w-3xl text-[10px] leading-4 text-muted-foreground">For a discount agreed before posting, use the invoice discount. Use Returns for goods returned to stock. Credit notes do not record cash or change inventory.</p>
          </div>
        </div>
        <label className="w-full sm:w-[280px]">
          <span className={labelClass}>Filter by customer</span>
          <select value={customerFilter} onChange={(event) => setCustomerFilter(event.target.value)} className={inputClass} data-testid="select-credit-note-customer-filter">
            <option value="">All customers</option>
            {customersQuery.data?.map((customer) => <option key={customer.id} value={customer.id}>{customer.code} · {customer.name}</option>)}
          </select>
        </label>
      </section>

      {creditNotesQuery.isError && <div className="mb-4"><ErrorBox error={creditNotesQuery.error} retry={() => void creditNotesQuery.refetch()} /></div>}
      {(customersQuery.isError || invoicesQuery.isError) && <div className="mb-4"><ErrorBox error={customersQuery.error ?? invoicesQuery.error} retry={() => { void customersQuery.refetch(); void invoicesQuery.refetch(); }} /></div>}

      <section className={cardClass}>
        <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
          <div><h2 className="text-sm font-extrabold">Credit note history</h2><p className="mt-1 text-[10px] text-muted-foreground">{creditNotesQuery.data?.length ?? 0} recorded credits · reversed notes remain in the audit trail</p></div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-[11px]">
            <thead className="bg-muted/30 text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground"><tr>
              <th className="px-4 py-3">Credit note</th><th className="px-4 py-3">Customer</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Applied to</th><th className="px-4 py-3">Reason</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th>
            </tr></thead>
            <tbody className="divide-y divide-border">
              {creditNotesQuery.isLoading && <tr><td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">Loading credit notes…</td></tr>}
              {creditNotesQuery.data?.map((note) => <tr key={note.id} className="transition-colors hover:bg-muted/20">
                <td className="px-4 py-3.5 font-mono font-bold">{note.number}</td>
                <td className="px-4 py-3.5"><div className="font-semibold">{note.customerName}</div><div className="mt-0.5 text-[9px] text-muted-foreground">{note.actor}</div></td>
                <td className="px-4 py-3.5">{dateLabel(note.issueDate)}</td>
                <td className="max-w-[220px] px-4 py-3.5 text-muted-foreground">{note.applicationType === "account" ? "Customer account (no invoice)" : note.allocations.map((allocation) => allocation.invoiceNumber).join(", ")}</td>
                <td className="px-4 py-3.5"><div>{creditReasonLabel(note.reason)}</div>{note.notes && <div className="mt-1 max-w-[180px] truncate text-[9px] text-muted-foreground">{note.notes}</div>}</td>
                <td className="px-4 py-3.5 text-right font-mono font-bold">{money(note.amount, currency)}</td>
                <td className="px-4 py-3.5"><span className={`rounded-full px-2 py-1 text-[9px] font-bold ${note.status === "posted" ? "bg-emerald-500/10 text-emerald-700" : "bg-muted text-muted-foreground"}`}>{note.status === "posted" ? "Posted" : "Reversed"}</span></td>
                <td className="px-4 py-3.5"><div className="flex justify-end gap-1.5">
                  <button type="button" onClick={() => setPrintNote(note)} aria-label={`Print ${note.number}`} title="View / print" className="rounded-lg border border-border p-2 hover:border-primary/30 hover:bg-primary/5 hover:text-primary"><Printer className="h-3.5 w-3.5" /></button>
                  {note.status === "posted" && <button type="button" onClick={() => { reverseCreditNote.reset(); setReverseReason(""); setReverseTarget(note); }} className="rounded-lg border border-border px-2.5 py-2 text-[9px] font-bold text-destructive hover:bg-destructive/5" data-testid={`button-reverse-${note.number}`}>Reverse</button>}
                </div></td>
              </tr>)}
              {!creditNotesQuery.isLoading && !creditNotesQuery.isError && (creditNotesQuery.data?.length ?? 0) === 0 && <tr><td colSpan={8} className="px-5 py-14 text-center"><div className="text-sm font-extrabold">No credit notes yet</div><p className="mt-1 text-[11px] text-muted-foreground">Posted notes will appear here and in the customer account statement.</p><button onClick={openCreateForm} className="mt-3 text-[11px] font-bold text-primary">Create credit note</button></td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </main>

    {formOpen && createPortal(<div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/35 p-0 backdrop-blur-sm sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="credit-note-form-title">
      <div className="max-h-[94dvh] w-full overflow-y-auto rounded-t-2xl border border-border bg-card p-5 shadow-2xl sm:max-w-2xl sm:rounded-2xl sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div><div className="font-mono text-[9px] uppercase tracking-[.18em] text-primary">Receivables adjustment</div><h2 id="credit-note-form-title" className="mt-1 text-lg font-extrabold">New credit note</h2><p className="mt-1 text-[11px] text-muted-foreground">Posting changes the customer balance immediately. It cannot be edited; corrections require a reasoned reversal.</p></div>
          <button type="button" aria-label="Close credit note form" onClick={() => !formLocked && setFormOpen(false)} disabled={formLocked} className="rounded-lg p-2 hover:bg-muted disabled:opacity-40"><X className="h-4 w-4" /></button>
        </div>
        {(customersQuery.isError || invoicesQuery.isError) && <div className="mb-4"><ErrorBox error={customersQuery.error ?? invoicesQuery.error} retry={() => { void customersQuery.refetch(); void invoicesQuery.refetch(); }} /></div>}
        <form onSubmit={submitCreditNote} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label><span className={labelClass}>Customer</span><select required disabled={formLocked || customersQuery.isLoading || customersQuery.isError} className={inputClass} value={form.customerId} onChange={(event) => { setForm((current) => ({ ...current, customerId: event.target.value })); setAllocations({}); requestKeyRef.current = null; }} data-testid="select-credit-note-customer"><option value="">Select customer</option>{customersQuery.data?.map((customer) => <option key={customer.id} value={customer.id}>{customer.code} · {customer.name}</option>)}</select></label>
            <label><span className={labelClass}>Credit note date</span><input required type="date" disabled={formLocked} className={inputClass} value={form.issueDate} onChange={(event) => setForm((current) => ({ ...current, issueDate: event.target.value }))} data-testid="input-credit-note-date" /></label>
            <label><span className={labelClass}>Reason</span><select disabled={formLocked} className={inputClass} value={form.reason} onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value as CreditNoteInput["reason"] }))} data-testid="select-credit-note-reason"><option value="pricing_correction">Pricing correction</option><option value="agreed_allowance">Agreed customer allowance</option><option value="invoice_correction">Invoice correction</option><option value="other">Other</option></select></label>
            <label><span className={labelClass}>Apply credit to</span><select disabled={formLocked} className={inputClass} value={form.applicationType} onChange={(event) => { setForm((current) => ({ ...current, applicationType: event.target.value as CreditNoteInput["applicationType"], amount: "" })); setAllocations({}); requestKeyRef.current = null; }} data-testid="select-credit-note-application"><option value="invoice">Open invoice(s)</option><option value="account">Carried-forward account balance</option></select></label>
          </div>
          <div className="rounded-lg border border-border bg-muted/20 p-3 text-[10px] leading-4 text-muted-foreground">
            {form.applicationType === "invoice"
              ? "Apply this credit to one or more open invoices. Their balances will reduce, and the selected invoices will be shown on the customer statement."
              : "Use this only for an unlinked carried-forward account balance. It will not change an invoice or stock. Available account balance is shown below."}
          </div>
          {form.customerId && form.applicationType === "invoice" && <section className="rounded-lg border border-border">
            <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-2.5"><div><div className="text-[11px] font-extrabold">Apply to open invoices</div><div className="text-[9px] text-muted-foreground">The credit cannot exceed an invoice’s current balance.</div></div><div className="font-mono text-[10px] font-bold">{money(allocationTotalCents / 100, currency)} allocated</div></div>
            <div className="max-h-48 divide-y divide-border overflow-y-auto">
              {openInvoices.map((invoice) => <label key={invoice.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <span className="min-w-0"><span className="block text-[11px] font-bold">{invoice.number}</span><span className="text-[9px] text-muted-foreground">Due {dateLabel(invoice.dueDate)} · open {money(invoice.outstandingAmount, currency)}</span></span>
                <input aria-label={`Apply credit to ${invoice.number}`} type="number" min="0" max={invoice.outstandingAmount} step="0.01" placeholder="0.00" disabled={formLocked} className="h-9 w-28 rounded-lg border border-input bg-background px-2 text-right font-mono text-[11px]" value={allocations[invoice.id] ?? ""} onChange={(event) => { setAllocations((current) => ({ ...current, [invoice.id]: event.target.value })); requestKeyRef.current = null; }} data-testid={`input-credit-allocation-${invoice.number}`} />
              </label>)}
              {openInvoices.length === 0 && <div className="p-4 text-center text-[10px] text-muted-foreground">This customer has no posted invoice with an open balance. Choose the account balance option if the customer has an unlinked balance.</div>}
            </div>
          </section>}
          {form.customerId && form.applicationType === "account" && <section className="rounded-lg border border-border p-3">
            <div className="flex items-center justify-between gap-3"><div><div className="text-[11px] font-extrabold">Available carried-forward balance</div><div className="mt-1 text-[9px] text-muted-foreground">Customer balance less the open balances on posted invoices.</div></div><div className="font-mono text-[12px] font-extrabold">{money(accountAvailableCents / 100, currency)}</div></div>
            <label className="mt-3 block"><span className={labelClass}>Credit amount (GH₵)</span><input type="number" min="0.01" max={accountAvailableCents / 100} step="0.01" required disabled={formLocked} className={inputClass} value={form.amount} onChange={(event) => { setForm((current) => ({ ...current, amount: event.target.value })); requestKeyRef.current = null; }} data-testid="input-credit-note-account-amount" /></label>
            {accountAvailableCents <= 0 && <p className="mt-2 text-[10px] text-destructive">There is no unlinked account balance available for an account-level credit. Apply the credit to an open invoice instead.</p>}
            {enteredAmountCents > accountAvailableCents && <p className="mt-2 text-[10px] text-destructive">Credit cannot exceed the available carried-forward balance.</p>}
          </section>}
          <label><span className={labelClass}>Explanation / internal note</span><textarea rows={2} disabled={formLocked} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-[12px] outline-none focus:border-primary" value={form.notes} onChange={(event) => { setForm((current) => ({ ...current, notes: event.target.value })); requestKeyRef.current = null; }} placeholder="Optional details that should appear in the audit trail" data-testid="textarea-credit-note-notes" /></label>
          <div className="flex items-center justify-between rounded-lg bg-secondary/60 px-3 py-3"><span className="text-[11px] font-bold">Credit note total</span><span className="font-mono text-base font-extrabold">{money(noteAmountCents / 100, currency)}</span></div>
          {allocationExceedsInvoice && <p className="text-[10px] text-destructive">One or more credit amounts exceed the current invoice balance.</p>}
          {createCreditNote.isError && <ErrorBox error={createCreditNote.error} />}
          <div className="flex justify-end gap-2 border-t border-border pt-4"><Button variant="secondary" disabled={formLocked} onClick={() => setFormOpen(false)}>Cancel</Button><Button type="submit" testId="button-submit-credit-note" disabled={formLocked || queriesFailed || customersQuery.isLoading || invoicesQuery.isLoading || !form.customerId || noteAmountCents <= 0 || allocationExceedsInvoice || accountAmountInvalid || (form.applicationType === "invoice" && openInvoices.length === 0)}>{createCreditNote.isPending ? "Posting…" : "Post credit note"}</Button></div>
        </form>
      </div>
    </div>, document.body)}

    {reverseTarget && createPortal(<div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/35 p-0 backdrop-blur-sm sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="reverse-credit-note-title">
      <form onSubmit={submitReversal} className="w-full rounded-t-2xl border border-border bg-card p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6">
        <h2 id="reverse-credit-note-title" className="text-lg font-extrabold">Reverse {reverseTarget.number}?</h2>
        <p className="mt-2 text-[11px] leading-5 text-muted-foreground">This restores GH₵{reverseTarget.amount.toFixed(2)} to {reverseTarget.customerName}’s balance and reverses any invoice allocations. The original credit note stays in history.</p>
        <label className="mt-4 block"><span className={labelClass}>Reason for reversal</span><textarea required minLength={3} rows={3} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-[12px] outline-none focus:border-primary" value={reverseReason} onChange={(event) => setReverseReason(event.target.value)} data-testid="textarea-credit-note-reversal-reason" /></label>
        {reverseCreditNote.isError && <div className="mt-3"><ErrorBox error={reverseCreditNote.error} /></div>}
        <div className="mt-4 flex justify-end gap-2"><Button variant="secondary" disabled={reverseCreditNote.isPending} onClick={() => setReverseTarget(null)}>Cancel</Button><Button type="submit" disabled={reverseCreditNote.isPending || reverseReason.trim().length < 3} testId="button-confirm-credit-note-reversal">{reverseCreditNote.isPending ? "Reversing…" : "Confirm reversal"}</Button></div>
      </form>
    </div>, document.body)}
    {printNote && <CreditNoteDocumentModal note={printNote} onClose={() => setPrintNote(null)} />}
  </>;
}

export function CreditNoteDocumentModal({ note, onClose }: { note: CreditNote; onClose: () => void }) {
  const tenantQuery = useGetTenantContext({ query: { queryKey: getGetTenantContextQueryKey() } });
  const settingsQuery = useGetTenantSettings({ query: { queryKey: getGetTenantSettingsQueryKey() } });
  const businessReady = !!tenantQuery.data && !!settingsQuery.data && !tenantQuery.isError && !settingsQuery.isError && !tenantQuery.isLoading && !settingsQuery.isLoading;
  return createPortal(<div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/35 p-0 backdrop-blur-sm sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="credit-note-document-title" onKeyDown={(event) => { if (event.key === "Escape") onClose(); }}>
    <div className="max-h-[94dvh] w-full overflow-y-auto rounded-t-2xl border border-border bg-background shadow-2xl sm:max-w-4xl sm:rounded-2xl">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-background/95 px-5 py-3 print:hidden">
        <div><div className="text-[10px] font-bold uppercase tracking-[.16em] text-primary">Credit note record</div><div id="credit-note-document-title" className="mt-0.5 text-sm font-extrabold">{note.number}</div></div>
        <div className="flex gap-2"><Button variant="secondary" onClick={() => window.print()} disabled={!businessReady}><Printer className="h-3.5 w-3.5" /> Print / save PDF</Button><button onClick={onClose} className="rounded-lg p-2 text-muted-foreground hover:bg-muted" aria-label="Close credit note"><X className="h-4 w-4" /></button></div>
      </div>
      <div className="min-h-[500px] bg-card p-6 sm:p-10">
        {(tenantQuery.isError || settingsQuery.isError) && <ErrorBox error={tenantQuery.error ?? settingsQuery.error} />}
        {!businessReady && !tenantQuery.isError && !settingsQuery.isError && <div className="text-[12px] text-muted-foreground">Loading business details…</div>}
        {businessReady && <CreditNotePrint note={note} tenant={tenantQuery.data} settings={settingsQuery.data} />}
      </div>
    </div>
    {businessReady && createPortal(<div id="finance-print-root"><CreditNotePrint note={note} tenant={tenantQuery.data} settings={settingsQuery.data} /></div>, document.body)}
  </div>, document.body);
}

function CreditNotePrint({ note, tenant, settings }: { note: CreditNote; tenant?: TenantContext; settings?: TenantSettings }) {
  const businessName = BUSINESS_NAME;
  return <article className="mx-auto max-w-[760px] overflow-hidden bg-white text-[#202c39]">
    <div className="h-2 bg-[#b93634]" />
    <header className="flex flex-col justify-between gap-6 border-b border-[#e9e4dc] px-7 pb-7 pt-8 sm:flex-row sm:px-10">
      <div className="min-w-0"><img src={maloLogo} alt={`${businessName} logo`} className="h-14 w-[150px] object-contain object-left" /><p className="mt-2 text-[10px] font-bold">{BUSINESS_NAME}</p><div className="mt-4 space-y-1 text-[10px] leading-4 text-[#77766f]">{settings?.address && <p className="whitespace-pre-line">{settings.address}</p>}<p>{[settings?.phone, settings?.email].filter(Boolean).join(" · ")}</p></div></div>
      <div className="sm:text-right"><div className="font-mono text-[9px] font-medium uppercase tracking-[.24em] text-[#b93634]">Customer credit note</div><div className="mt-2 font-serif text-[29px] leading-none tracking-[-.04em]">{note.number}</div><div className={`mt-3 inline-flex rounded-full px-3 py-1.5 text-[9px] font-bold uppercase tracking-[.12em] ${note.status === "posted" ? "bg-[#edf5ef] text-[#397254]" : "bg-[#f1eeee] text-[#746b6b]"}`}>{note.status}</div></div>
    </header>
    <section className="grid gap-3 px-7 py-6 sm:grid-cols-2 sm:px-10">
      <div className="rounded-xl bg-[#f8f6f2] px-4 py-4"><div className="font-mono text-[9px] uppercase tracking-[.18em] text-[#9a6a62]">Customer</div><h1 className="mt-2 text-[16px] font-extrabold">{note.customerName}</h1></div>
      <div className="grid grid-cols-2 gap-x-5 gap-y-4 rounded-xl border border-[#ece8e1] px-4 py-4"><div><div className="font-mono text-[8px] uppercase tracking-[.14em] text-[#928d84]">Issue date</div><div className="mt-1.5 text-[10px] font-semibold">{dateLabel(note.issueDate)}</div></div><div><div className="font-mono text-[8px] uppercase tracking-[.14em] text-[#928d84]">Currency</div><div className="mt-1.5 text-[10px] font-semibold">GHS</div></div><div className="col-span-2"><div className="font-mono text-[8px] uppercase tracking-[.14em] text-[#928d84]">Reason</div><div className="mt-1.5 text-[10px] font-semibold">{creditReasonLabel(note.reason)}</div></div></div>
    </section>
    <section className="px-7 sm:px-10"><div className="mb-3"><p className="font-mono text-[8px] uppercase tracking-[.2em] text-[#9a6a62]">Credit application</p><h2 className="mt-1 text-[13px] font-extrabold">Applied to</h2></div>
      <div className="overflow-hidden rounded-xl border border-[#ece8e1]">
        {note.applicationType === "account" ? <div className="flex justify-between gap-3 px-4 py-4 text-[10px]"><span>Customer carried-forward account balance</span><span className="font-mono font-bold">{money(note.amount, "GHS")}</span></div> : note.allocations.map((allocation) => <div key={allocation.invoiceId} className="flex justify-between gap-3 border-b border-[#ece8e1] px-4 py-3 text-[10px] last:border-b-0"><span>Invoice {allocation.invoiceNumber}</span><span className="font-mono font-bold">{money(allocation.amount, "GHS")}</span></div>)}
      </div>
      {note.notes && <div className="mt-4 rounded-xl bg-[#f8f6f2] px-4 py-3"><div className="font-mono text-[8px] uppercase tracking-[.14em] text-[#928d84]">Explanation</div><p className="mt-1.5 whitespace-pre-wrap text-[10px] leading-5">{note.notes}</p></div>}
      {note.status === "reversed" && <div className="mt-4 rounded-xl border border-[#e6d3d3] bg-[#faf3f3] px-4 py-3"><div className="text-[10px] font-bold text-[#a53a37]">Reversed {note.reversedAt ? dateLabel(note.reversedAt) : ""}</div><p className="mt-1 text-[10px] leading-5 text-[#6f5555]">{note.reversalReason}</p></div>}
    </section>
    <section className="px-7 pb-8 pt-5 sm:px-10"><div className="ml-auto max-w-[300px] border-t border-[#e9e4dc] pt-3"><div className="flex justify-between text-[11px] font-extrabold"><span>Total credit</span><span className="font-mono">{money(note.amount, "GHS")}</span></div></div><div className="mt-7 border-t border-[#e9e4dc] pt-4 text-center text-[9px] leading-4 text-[#8e8b84]">This document records an account credit. It is not a cash receipt and does not represent goods returned.</div></section>
  </article>;
}

export function SearchPaymentReceiptModal({ payment, onClose }: { payment: Payment; onClose: () => void }) {
  const customersQuery = useListCustomers({ query: { queryKey: getListCustomersQueryKey() } });
  const tenantQuery = useGetTenantContext({ query: { queryKey: getGetTenantContextQueryKey() } });
  const settingsQuery = useGetTenantSettings({ query: { queryKey: getGetTenantSettingsQueryKey() } });
  return <PaymentReceiptModal
    payment={payment}
    customer={customersQuery.data?.find((item) => item.id === payment.customerId)}
    tenant={tenantQuery.data}
    settings={settingsQuery.data}
    loading={customersQuery.isLoading || tenantQuery.isLoading || settingsQuery.isLoading}
    error={customersQuery.error ?? tenantQuery.error ?? settingsQuery.error}
    retry={() => {
      void customersQuery.refetch();
      void tenantQuery.refetch();
      void settingsQuery.refetch();
    }}
    onClose={onClose}
  />;
}

function PaymentReceiptModal({ payment, customer, tenant, settings, loading, error, retry, onClose }: {
  payment: Payment;
  customer?: Customer;
  tenant?: TenantContext;
  settings?: TenantSettings;
  loading: boolean;
  error: unknown;
  retry: () => void;
  onClose: () => void;
}) {
  const printReady = !!customer && !!tenant && !!settings && !loading && !error;
  const receiptDocument = customer && tenant && settings
    ? <PaymentReceiptDocument payment={payment} customer={customer} tenant={tenant} settings={settings} />
    : null;
  return createPortal(<div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/35 p-0 backdrop-blur-sm sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="receipt-dialog-title" onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}>
    <div className="max-h-[94dvh] w-full overflow-y-auto rounded-t-2xl border border-border bg-background shadow-2xl sm:max-w-3xl sm:rounded-2xl">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-background/95 px-5 py-3 print:hidden">
        <div><div className="text-[10px] font-bold uppercase tracking-[.16em] text-primary">Payment receipt</div><div id="receipt-dialog-title" className="mt-0.5 text-sm font-extrabold">{payment.number}</div></div>
        <div className="flex gap-2"><Button testId="button-print-payment-receipt" variant="secondary" onClick={() => window.print()} disabled={!printReady}><Printer className="h-3.5 w-3.5" /> Print / save PDF</Button><button onClick={onClose} className="rounded-lg p-2 text-muted-foreground hover:bg-muted" aria-label="Close payment receipt" data-testid="button-close-payment-receipt"><X className="h-4 w-4" /></button></div>
      </div>
      <div className="min-h-[360px] bg-card p-6 sm:p-10">
        {loading && <div className="space-y-4"><div className="h-10 w-40 animate-pulse rounded bg-muted" /><div className="h-5 w-full animate-pulse rounded bg-muted" /><div className="h-32 animate-pulse rounded bg-muted" /></div>}
        {!!error && <ErrorBox error={error} retry={retry} />}
        {!loading && !error && !customer && <ErrorBox error={new Error('Customer details for this payment could not be found.')} retry={retry} />}
        {printReady && receiptDocument}
      </div>
    </div>
    {printReady && receiptDocument ? createPortal(<div id="finance-print-root">{receiptDocument}</div>, document.body) : null}
  </div>, document.body);
}

function PaymentReceiptDocument({ payment, customer, tenant, settings }: { payment: Payment; customer: Customer; tenant: TenantContext; settings: TenantSettings }) {
  const currency = 'GHS';
  const appliedAmount = Math.max(0, payment.amount - payment.unallocatedAmount);
  const method = payment.method.replaceAll('_', ' ');
  const businessName = BUSINESS_NAME;
  return <article className="mx-auto max-w-[760px] overflow-hidden bg-white text-[#202c39]">
    <div className="h-2 bg-[#b93634]" />
    <header className="flex flex-col justify-between gap-5 px-7 pb-6 pt-8 sm:flex-row sm:items-start sm:px-10">
      <div>
        <img src={maloLogo} alt={`${businessName} logo`} className="h-14 w-[150px] object-contain object-left" />
        <p className="mt-2 text-[10px] font-bold">{BUSINESS_NAME}</p>
        <div className="mt-4 space-y-1 text-[10px] leading-4 text-[#77766f]">
          {settings.address && <p className="whitespace-pre-line">{settings.address}</p>}
          <p>{[settings.phone, settings.email].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      <div className="flex items-start gap-3 sm:text-right">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#d8e5dc] bg-[#f2f7f3] text-[#3c745d]"><span className="text-base font-bold">✓</span></div>
        <div><div className="font-mono text-[9px] font-medium uppercase tracking-[.22em] text-[#3c745d]">Payment received</div><div className="mt-2 font-serif text-[25px] leading-none tracking-[-.04em]">{payment.number}</div><div className="mt-2 text-[9px] text-[#85827b]">Received {dateLabel(payment.paymentDate)}</div></div>
      </div>
    </header>
    <section className="px-7 pb-6 sm:px-10">
      <div className="rounded-2xl bg-[#293646] px-5 py-5 text-white sm:px-7 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="font-mono text-[8px] uppercase tracking-[.19em] text-white/60">Amount received</p><h1 className="mt-2 font-mono text-[30px] font-bold tracking-[-.055em] sm:text-[36px]">{money(payment.amount, currency)}</h1></div>
          <span className="rounded-full border border-white/20 px-3 py-1.5 font-mono text-[8px] uppercase tracking-[.16em] text-white/80">Customer copy</span>
        </div>
        <div className="mt-5 h-px bg-white/15" />
        <div className="mt-3 flex flex-wrap justify-between gap-2 text-[9px] text-white/65"><span>Recorded to {customer.name}</span><span>Receipt {payment.number}</span></div>
      </div>
    </section>
    <section className="grid gap-3 px-7 sm:grid-cols-2 sm:px-10">
      <div className="rounded-xl bg-[#f8f6f2] px-4 py-4">
        <div className="font-mono text-[8px] uppercase tracking-[.17em] text-[#9a6a62]">Received from</div>
        <h2 className="mt-2 text-[14px] font-extrabold tracking-[-.02em]">{customer.name}</h2>
        <p className="mt-1 text-[9px] text-[#77766f]">Customer account <span className="font-mono text-[#343f4b]">{customer.code}</span></p>
        <p className="mt-3 text-[9px] text-[#77766f]">{customer.phone || 'Phone not provided'}</p>
        <p className="text-[9px] text-[#77766f]">{customer.email || 'Email not provided'}</p>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-xl border border-[#ece8e1] px-4 py-4">
        <div><div className="font-mono text-[8px] uppercase tracking-[.13em] text-[#928d84]">Method</div><div className="mt-1.5 text-[10px] font-semibold capitalize">{method}</div></div>
        <div><div className="font-mono text-[8px] uppercase tracking-[.13em] text-[#928d84]">Currency</div><div className="mt-1.5 text-[10px] font-semibold">{currency}</div></div>
        <div className="col-span-2"><div className="font-mono text-[8px] uppercase tracking-[.13em] text-[#928d84]">Payment reference</div><div className="mt-1.5 break-all font-mono text-[10px] font-medium">{payment.reference || '—'}</div></div>
      </div>
    </section>
    <section className="px-7 pt-7 sm:px-10">
      <div className="mb-3 flex items-end justify-between">
        <div><p className="font-mono text-[8px] uppercase tracking-[.2em] text-[#9a6a62]">Account activity</p><h2 className="mt-1 text-[13px] font-extrabold tracking-[-.02em]">How this payment was applied</h2></div>
        <span className="font-mono text-[8px] uppercase tracking-[.1em] text-[#8e8b84]">{payment.allocations.length} invoices</span>
      </div>
      <table className="w-full border-collapse text-left">
        <thead><tr className="border-y border-[#e9e4dc] font-mono text-[8px] uppercase tracking-[.13em] text-[#88847c]"><th className="py-2.5 pr-2 font-medium">Applied to</th><th className="py-2.5 pl-2 text-right font-medium">Amount</th></tr></thead>
        <tbody>
          {payment.allocations.map((allocation) => <tr key={allocation.invoiceId} className="border-b border-[#eeeae4]"><td className="py-3 pr-2 text-[10px] font-semibold">Invoice <span className="font-mono text-[#6e747a]">{allocation.invoiceNumber}</span></td><td className="py-3 pl-2 text-right font-mono text-[10px] font-bold">{money(allocation.amount, currency)}</td></tr>)}
          {payment.unallocatedAmount > 0 && <tr className="border-b border-[#eeeae4]"><td className="py-3 pr-2 text-[10px] font-semibold">Customer account credit</td><td className="py-3 pl-2 text-right font-mono text-[10px] font-bold">{money(payment.unallocatedAmount, currency)}</td></tr>}
          {payment.allocations.length === 0 && payment.unallocatedAmount === 0 && <tr><td className="py-3 text-[10px] text-[#77766f]">No invoice allocation recorded</td><td className="py-3 text-right font-mono text-[10px]">{money(0, currency)}</td></tr>}
        </tbody>
      </table>
    </section>
    <section className="grid gap-5 px-7 py-6 sm:grid-cols-[1fr_270px] sm:px-10">
      <div className="self-start rounded-lg border-l-2 border-[#b93634] bg-[#faf8f5] px-4 py-3">
        <div className="font-mono text-[8px] uppercase tracking-[.17em] text-[#8d877f]">Receipt note</div>
        <p className="mt-1.5 text-[9px] leading-4 text-[#5e6265]">{payment.notes || 'No additional notes.'}</p>
      </div>
      <div className="space-y-3 rounded-xl bg-[#f8f6f2] px-4 py-4">
        <DocumentSummaryLine label="Applied to invoices" value={appliedAmount} currency={currency} subdued />
        <DocumentSummaryLine label="Account credit" value={payment.unallocatedAmount} currency={currency} subdued />
        <div className="border-t border-[#dfd9d0] pt-3"><DocumentSummaryLine label="Total received" value={payment.amount} currency={currency} /></div>
      </div>
    </section>
    <footer className="flex flex-col justify-between gap-2 border-t border-[#e9e4dc] bg-[#faf9f7] px-7 py-4 text-[8px] leading-4 text-[#8b8982] sm:flex-row sm:px-10">
      <span>Received with thanks by {businessName}.</span>
      <span className="font-mono uppercase tracking-[.1em]">Keep this receipt for your records</span>
    </footer>
  </article>;
}

function StatementPanel({ customerId, customerName, onBack }: { customerId: string; customerName: string; onBack: () => void }) {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [applied, setApplied] = useState({ fromDate: '', toDate: '' });
  const params = useMemo(() => ({ customerId, ...(applied.fromDate ? { fromDate: applied.fromDate } : {}), ...(applied.toDate ? { toDate: applied.toDate } : {}) }), [customerId, applied]);
  const statementQuery = useGetCustomerStatement(params, { query: { queryKey: getGetCustomerStatementQueryKey(params) } });
  const tenantQuery = useGetTenantContext({ query: { queryKey: getGetTenantContextQueryKey() } });
  const settingsQuery = useGetTenantSettings({ query: { queryKey: getGetTenantSettingsQueryKey() } });
  const statement = statementQuery.data;
  const invalidDateRange = !!fromDate && !!toDate && fromDate > toDate;
  const printReady = !!statement && !!tenantQuery.data && !!settingsQuery.data &&
    !statementQuery.isLoading && !statementQuery.isError && !tenantQuery.isLoading && !tenantQuery.isError &&
    !settingsQuery.isLoading && !settingsQuery.isError;
  return <div className="mt-5 border-t border-border pt-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><button aria-label="Close statement" onClick={onBack} className="rounded-lg p-2 hover:bg-muted"><ArrowLeft className="h-4 w-4" /></button><div><div className="text-sm font-extrabold">{customerName} statement</div><div className="text-[10px] text-muted-foreground">Account activity with a traceable running balance</div></div></div>
      <div className="flex flex-wrap items-end gap-2"><label><span className={labelClass}>From</span><input data-testid="input-statement-from-date" aria-label="Statement from date" max={toDate || undefined} className="h-9 rounded-lg border border-input bg-background px-2 text-[11px]" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label><label><span className={labelClass}>To</span><input data-testid="input-statement-to-date" aria-label="Statement to date" min={fromDate || undefined} className="h-9 rounded-lg border border-input bg-background px-2 text-[11px]" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label><Button testId="button-apply-statement-dates" variant="secondary" disabled={invalidDateRange} onClick={() => setApplied({ fromDate, toDate })}>Apply dates</Button><Button testId="button-clear-statement-dates" variant="ghost" onClick={() => { setFromDate(''); setToDate(''); setApplied({ fromDate: '', toDate: '' }); }}>Clear dates</Button><Button testId="button-print-statement" variant="secondary" onClick={() => window.print()} disabled={!printReady}><Printer className="h-3.5 w-3.5" /> Print</Button></div>
    </div>
    {invalidDateRange && <p className="mb-3 text-[11px] text-destructive" role="alert">The start date must be on or before the end date.</p>}
    {statementQuery.isLoading && <div className="space-y-3"><div className="h-20 animate-pulse rounded-lg bg-muted" /><div className="h-40 animate-pulse rounded-lg bg-muted" /></div>}
    {statementQuery.isError && <ErrorBox error={statementQuery.error} retry={() => void statementQuery.refetch()} />}
    {(tenantQuery.isError || settingsQuery.isError) && <ErrorBox error={tenantQuery.error ?? settingsQuery.error} />}
    {statement && tenantQuery.data && settingsQuery.data && <div className="rounded-lg border border-border bg-background p-4 sm:p-5"><StatementDocument statement={statement} tenant={tenantQuery.data} settings={settingsQuery.data} /></div>}
    {printReady && statement && tenantQuery.data && settingsQuery.data
      ? createPortal(<div id="finance-print-root"><StatementDocument statement={statement} tenant={tenantQuery.data} settings={settingsQuery.data} /></div>, document.body)
      : null}
  </div>;
}

function StatementDocument({ statement, tenant, settings }: { statement: CustomerStatement; tenant: TenantContext; settings: TenantSettings }) {
  const dateRange = statement.fromDate || statement.toDate
    ? `${statement.fromDate ? dateLabel(statement.fromDate) : 'Beginning'} — ${statement.toDate ? dateLabel(statement.toDate) : 'Present'}`
    : 'All dates';
  return <article className="mx-auto max-w-[900px] text-foreground">
    <header className="mb-5 flex flex-col justify-between gap-4 border-b-2 border-primary pb-4 sm:flex-row sm:items-start">
      <div className="flex gap-3"><img src={maloLogo} alt={`${BUSINESS_NAME} logo`} className="h-12 w-28 object-contain" />
        <div><div className="text-base font-black">{BUSINESS_NAME}</div><div className="mt-1 whitespace-pre-line text-[10px] leading-4 text-muted-foreground">{settings.address}</div><div className="mt-1 text-[10px] text-muted-foreground">{[settings.phone, settings.email].filter(Boolean).join(' · ')}</div></div>
      </div>
      <div className="sm:text-right"><div className="font-mono text-[9px] font-bold uppercase tracking-[.18em] text-primary">Customer account statement</div><h2 className="mt-1 text-lg font-extrabold">{statement.customerName}</h2><div className="mt-1 text-[10px] text-muted-foreground">{statement.customerCode} · {statement.phone} · {statement.email}</div><div className="mt-1 text-[10px] text-muted-foreground">{dateRange}</div></div>
    </header>
    <div className="grid gap-2 sm:grid-cols-4"><Balance label="Opening balance" amount={statement.openingBalance} currency={statement.currency} /><Balance label="Debits" amount={statement.totalDebits} currency={statement.currency} /><Balance label="Credits" amount={statement.totalCredits} currency={statement.currency} /><Balance label="Closing balance" amount={statement.closingBalance} currency={statement.currency} emphasis /></div>
    <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[680px] border-collapse text-left text-[11px]"><thead><tr className="border-y border-border bg-muted/30 font-mono text-[9px] uppercase tracking-[.12em] text-muted-foreground"><th className="py-2.5 pr-3">Date</th><th className="px-2 py-2.5">Reference</th><th className="px-2 py-2.5">Description</th><th className="px-2 py-2.5 text-right">Debit</th><th className="px-2 py-2.5 text-right">Credit</th><th className="py-2.5 pl-2 text-right">Balance</th></tr></thead><tbody className="divide-y divide-border">{statement.entries.map((entry) => <tr key={entry.id}><td className="whitespace-nowrap py-2.5 pr-3">{dateLabel(entry.date)}</td><td className="px-2 py-2.5 font-mono">{entry.reference}</td><td className="px-2 py-2.5">{entry.description}</td><td className="px-2 py-2.5 text-right font-mono">{entry.debit ? money(entry.debit, statement.currency) : '—'}</td><td className="px-2 py-2.5 text-right font-mono">{entry.credit ? money(entry.credit, statement.currency) : '—'}</td><td className={`py-2.5 pl-2 text-right font-mono font-bold ${entry.balance < 0 ? 'text-accent' : ''}`}>{money(entry.balance, statement.currency)}</td></tr>)}
      {statement.entries.length === 0 && <tr><td colSpan={6} className="py-10 text-center text-muted-foreground">No account entries for this date range.</td></tr>}</tbody></table></div>
    <div className="mt-4 flex justify-between border-t border-border pt-3 text-[10px] text-muted-foreground"><span>Positive balance means amount due. Negative balance is customer credit.</span><span>{statement.entries.length} entries</span></div>
  </article>;
}
function Balance({ label, amount, currency, emphasis = false }: { label: string; amount: number; currency: string; emphasis?: boolean }) { return <div className={`rounded-lg border border-border p-3 ${emphasis ? 'bg-secondary/70' : 'bg-card'}`}><div className="text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground">{label}</div><div className={`mt-2 font-mono text-sm font-extrabold ${amount < 0 ? 'text-accent' : ''}`}>{money(amount, currency)}</div></div>; }

function PaymentForm({ customers, invoices, currency, initialCustomerId, loading, customerError, invoiceError, retryCustomers, retryInvoices, onClose, onSuccess, invalidate }: { customers: { id: string; name: string; code: string }[]; invoices: Invoice[]; currency: string; initialCustomerId: string; loading: boolean; customerError: unknown; invoiceError: unknown; retryCustomers: () => void; retryInvoices: () => void; onClose: () => void; onSuccess: (customerId: string) => void; invalidate: () => void }) {
  const createPayment = useCreatePayment();
  const [form, setForm] = useState({ customerId: initialCustomerId, paymentDate: today(), amount: '', method: 'cash' as PaymentInput['method'], reference: '', notes: '' });
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  const keyRef = useRef<{ signature: string; key: string } | null>(null);
  const posted = useMemo(() => invoices.filter((invoice) => invoice.customerId === form.customerId && !['draft', 'cancelled'].includes(invoice.status) && Math.round(invoice.outstandingAmount * 100) > 0), [invoices, form.customerId]);
  const allocationTotalCents = Object.values(allocations).reduce((sum, value) => sum + Math.round((Number(value) || 0) * 100), 0);
  const allocationTotal = allocationTotalCents / 100;
  const amountCents = Math.round((Number(form.amount) || 0) * 100);
  const amount = amountCents / 100;
  const queryFailed = !!customerError || !!invoiceError;
  const locked = createPayment.isPending;
  const selectedCustomer = customers.find((item) => item.id === form.customerId);
  const patch = (next: typeof form) => { setForm(next); keyRef.current = null; };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (createPayment.isPending || queryFailed || loading || !form.customerId || amountCents <= 0 || allocationTotalCents > amountCents) return;
    const data: Omit<PaymentInput, 'idempotencyKey'> = { customerId: form.customerId, paymentDate: form.paymentDate, amount, method: form.method, reference: form.reference, notes: form.notes, allocations: Object.entries(allocations).filter(([, value]) => Math.round((Number(value) || 0) * 100) > 0).map(([invoiceId, value]) => ({ invoiceId, amount: Math.round(Number(value) * 100) / 100 })) };
    const signature = JSON.stringify(data);
    if (!keyRef.current || keyRef.current.signature !== signature) keyRef.current = { signature, key: crypto.randomUUID() };
    const customerId = form.customerId;
    createPayment.mutate({ data: { ...data, idempotencyKey: keyRef.current.key } }, { onSuccess: () => { invalidate(); onSuccess(customerId); }, onError: () => undefined });
  };
  return createPortal(<div className="fixed inset-0 z-40 flex items-end justify-center bg-foreground/35 p-0 backdrop-blur-sm sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="payment-dialog-title" onKeyDown={(event) => { if (event.key === 'Escape' && !locked) onClose(); }}><div className="max-h-[94dvh] w-full overflow-y-auto rounded-t-2xl border border-border bg-card p-5 shadow-2xl sm:max-w-2xl sm:rounded-2xl sm:p-6">
    <div className="mb-5 flex justify-between"><div><div className="font-mono text-[9px] uppercase tracking-[.18em] text-primary">Receivables ledger</div><h2 id="payment-dialog-title" className="mt-1 text-lg font-extrabold">Record payment</h2><p className="mt-1 text-[11px] text-muted-foreground">Record a receipt received by your team. No payment is processed here.</p></div><button aria-label="Close payment form" disabled={locked} onClick={onClose} className="h-fit rounded-lg p-2 hover:bg-muted disabled:opacity-40" data-testid="button-close-payment"><X className="h-4 w-4" /></button></div>
    {loading ? <div className="space-y-3"><div className="h-10 animate-pulse rounded bg-muted" /><div className="h-32 animate-pulse rounded bg-muted" /></div> : <form onSubmit={submit} className="space-y-4">
      {Boolean(customerError) && <ErrorBox error={customerError} retry={retryCustomers} />}
      {Boolean(invoiceError) && <ErrorBox error={invoiceError} retry={retryInvoices} />}
      <div className="grid gap-4 sm:grid-cols-2"><label><span className={labelClass}>Customer</span><select disabled={locked || queryFailed} data-testid="select-payment-customer" required className={inputClass} value={form.customerId} onChange={(event) => { patch({ ...form, customerId: event.target.value }); setAllocations({}); }}><option value="">Select account</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.code} · {customer.name}</option>)}</select></label><label><span className={labelClass}>Receipt amount ({currency})</span><input disabled={locked || queryFailed} data-testid="input-payment-amount" required min="0.01" step="0.01" type="number" className={inputClass} value={form.amount} onChange={(event) => patch({ ...form, amount: event.target.value })} /></label><label><span className={labelClass}>Payment date</span><input disabled={locked || queryFailed} data-testid="input-payment-date" required type="date" className={inputClass} value={form.paymentDate} onChange={(event) => patch({ ...form, paymentDate: event.target.value })} /></label><label><span className={labelClass}>Method</span><select disabled={locked || queryFailed} data-testid="select-payment-method" className={inputClass} value={form.method} onChange={(event) => patch({ ...form, method: event.target.value as PaymentInput['method'] })}><option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="mobile_money">Mobile money</option><option value="cheque">Cheque</option><option value="other">Other</option></select></label><label className="sm:col-span-2"><span className={labelClass}>Reference</span><input disabled={locked || queryFailed} data-testid="input-payment-reference" className={inputClass} value={form.reference} onChange={(event) => patch({ ...form, reference: event.target.value })} placeholder="Transaction ID, receipt number, or cheque number" /></label></div>
      {!!form.customerId && <section className="rounded-lg border border-border"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-2.5"><div><div className="text-[11px] font-extrabold">Allocate to invoices</div><div className="text-[9px] text-muted-foreground">Only posted invoices with remaining balance are listed.</div></div><div className="font-mono text-[10px] font-bold">{money(allocationTotal, currency)} allocated</div></div><div className="max-h-44 divide-y divide-border overflow-y-auto">{posted.length ? posted.map((invoice) => { const remainingCents = Math.max(0, Math.round(invoice.outstandingAmount * 100)); return <label key={invoice.id} className="flex items-center justify-between gap-3 px-3 py-2.5"><span className="min-w-0"><span className="block text-[11px] font-bold">{invoice.number}</span><span className="text-[9px] text-muted-foreground">Due {dateLabel(invoice.dueDate)} · balance {money(remainingCents / 100, currency)}</span></span><input disabled={locked || queryFailed} aria-label={`Allocate to ${invoice.number}`} type="number" min="0" max={remainingCents / 100} step="0.01" placeholder="0.00" className="h-9 w-28 rounded-lg border border-input bg-background px-2 text-right font-mono text-[11px]" value={allocations[invoice.id] ?? ''} onChange={(event) => { keyRef.current = null; setAllocations({ ...allocations, [invoice.id]: event.target.value }); }} /></label>; }) : <div className="p-4 text-center text-[10px] text-muted-foreground">No posted invoices with a remaining balance. You can record this as on-account credit.</div>}</div></section>}
      {!!form.customerId && <div className="rounded-lg bg-secondary/60 px-3 py-2 text-[10px] text-muted-foreground">Unallocated credit: <strong className="font-mono text-foreground">{money(Math.max(0, amountCents - allocationTotalCents) / 100, currency)}</strong>{selectedCustomer ? ` · ${selectedCustomer.name}` : ''}</div>}
      <label><span className={labelClass}>Internal notes</span><textarea disabled={locked || queryFailed} rows={2} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-[12px] outline-none focus:border-primary" value={form.notes} onChange={(event) => patch({ ...form, notes: event.target.value })} placeholder="Optional receipt details" /></label>
      {allocationTotalCents > amountCents && <p className="text-[11px] font-semibold text-destructive">Invoice allocations cannot exceed the receipt amount.</p>}
      {createPayment.isError && <ErrorBox error={createPayment.error} />}
      <div className="flex justify-end gap-2 border-t border-border pt-4"><Button testId="button-cancel-payment" variant="secondary" disabled={locked} onClick={onClose}>Cancel</Button><Button testId="button-submit-payment" type="submit" disabled={locked || queryFailed || loading || !form.customerId || amountCents <= 0 || allocationTotalCents > amountCents}>{createPayment.isPending ? 'Recording…' : 'Record receipt'}</Button></div>
    </form>}
  </div></div>, document.body);
}
