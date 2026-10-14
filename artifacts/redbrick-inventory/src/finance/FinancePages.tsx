import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createPortal } from 'react-dom';
import { useLocation, useSearch } from 'wouter';
import { AlertCircle, ArrowLeft, Printer, ReceiptText, Search, X } from 'lucide-react';
import {
  getGetCustomerStatementQueryKey,
  getGetDashboardActivityQueryKey,
  getGetDashboardSummaryQueryKey,
  getGetInvoiceQueryKey,
  getGetTenantContextQueryKey,
  getGetTenantSettingsQueryKey,
  getListCustomersQueryKey,
  getListInvoicesQueryKey,
  getListPaymentsQueryKey,
  useCreatePayment,
  useGetCustomerStatement,
  useGetInvoice,
  useGetTenantContext,
  useGetTenantSettings,
  useListCustomers,
  useListInvoices,
  useListPayments,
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
      </div>
    </div>
    {printReady && invoice && tenantQuery.data && settingsQuery.data && customer
      ? createPortal(<div id="finance-print-root"><InvoicePrint invoice={invoice} currency={currency} tenant={tenantQuery.data} settings={settingsQuery.data} customer={customer} /></div>, document.body)
      : null}
  </div>, document.body);
}

function InvoicePrint({ invoice, currency, tenant, settings, customer }: { invoice: Invoice; currency: string; tenant?: TenantContext; settings?: TenantSettings; customer?: { phone: string; email: string } }) {
  const outstanding = invoice.total - invoice.amountPaid;
  return <article className="mx-auto max-w-[760px] text-foreground">
    <header className="flex flex-col justify-between gap-6 border-b-2 border-primary pb-7 sm:flex-row sm:items-start">
      <div className="flex gap-4">
        {tenant?.logoUrl ? <img src={tenant.logoUrl} alt={`${tenant.tradingName} logo`} className="h-14 w-14 rounded-lg object-contain" /> : <div className="grid h-14 w-14 place-items-center rounded-xl bg-primary text-lg font-black text-primary-foreground">RB</div>}
        <div><div className="text-xl font-black tracking-tight">{settings?.tradingName ?? tenant?.tradingName ?? 'Business'}</div><div className="mt-1 whitespace-pre-line text-[11px] leading-5 text-muted-foreground">{settings?.address}</div><div className="mt-1 text-[11px] text-muted-foreground">{[settings?.phone, settings?.email].filter(Boolean).join(' · ')}</div></div>
      </div>
      <div className="sm:text-right"><div className="font-mono text-[10px] font-bold uppercase tracking-[.2em] text-primary">Sales invoice</div><div className="mt-1 text-2xl font-black tracking-tight">{invoice.number}</div><span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-[9px] font-bold uppercase tracking-[.12em] ${invoice.status === 'draft' ? 'bg-amber-100 text-amber-800' : 'bg-accent/10 text-accent'}`}>{invoice.status.replace('_', ' ')}</span></div>
    </header>
    <section className="grid gap-6 py-7 sm:grid-cols-2">
      <div><div className="text-[9px] font-bold uppercase tracking-[.15em] text-muted-foreground">Bill to</div><div className="mt-2 text-sm font-extrabold">{invoice.customerName}</div><div className="mt-1 text-[11px] text-muted-foreground">{customer?.phone || 'Phone not provided'}</div><div className="text-[11px] text-muted-foreground">{customer?.email || 'Email not provided'}</div></div>
      <div className="grid grid-cols-2 gap-3 text-[11px]"><div><div className="text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground">Issue date</div><div className="mt-1 font-semibold">{dateLabel(invoice.issueDate)}</div></div><div><div className="text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground">Due date</div><div className="mt-1 font-semibold">{dateLabel(invoice.dueDate)}</div></div><div><div className="text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground">Warehouse</div><div className="mt-1 font-semibold">{invoice.warehouseName || '—'}</div></div><div><div className="text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground">Currency</div><div className="mt-1 font-semibold">{currency}</div></div></div>
    </section>
    <table className="w-full border-collapse text-left text-[11px]"><thead><tr className="border-y border-border bg-muted/40 font-mono text-[9px] uppercase tracking-[.12em] text-muted-foreground"><th className="py-3 pr-3">Description</th><th className="px-2 py-3 text-right">Qty</th><th className="px-2 py-3 text-right">Unit price</th><th className="py-3 pl-2 text-right">Amount</th></tr></thead><tbody>{invoice.lines.map((line) => <tr key={line.id} className="border-b border-border/80"><td className="py-3 pr-3"><div className="font-bold">{line.productName}</div>{line.description && line.description !== line.productName && <div className="mt-0.5 text-[10px] text-muted-foreground">{line.description}</div>}</td><td className="px-2 py-3 text-right font-mono">{line.quantity}</td><td className="px-2 py-3 text-right font-mono">{money(line.unitPrice, currency)}</td><td className="py-3 pl-2 text-right font-mono font-bold">{money(line.lineTotal, currency)}</td></tr>)}</tbody></table>
    <div className="ml-auto mt-5 w-full max-w-[310px] space-y-2 text-[11px]"><MoneyRow label="Subtotal" value={invoice.subtotal} currency={currency} /><MoneyRow label="Discount" value={-invoice.discountAmount} currency={currency} /><MoneyRow label="Tax" value={invoice.taxAmount} currency={currency} /><div className="flex justify-between border-t border-border pt-3 text-sm font-extrabold"><span>Total</span><span className="font-mono">{money(invoice.total, currency)}</span></div><MoneyRow label="Paid" value={invoice.amountPaid} currency={currency} /><div className="flex justify-between rounded-lg bg-secondary/70 px-3 py-2.5 font-extrabold"><span>Balance due</span><span className="font-mono">{money(outstanding, currency)}</span></div></div>
    <footer className="mt-9 border-t border-border pt-4 text-[10px] leading-5 text-muted-foreground"><div className="font-bold text-foreground">Notes</div><div className="mt-1 whitespace-pre-wrap">{invoice.notes || 'No additional notes.'}</div><div className="mt-5 border-t border-border pt-3">Thank you for your business. Keep this document for your records.</div></footer>
  </article>;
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
  return <article className="mx-auto max-w-[760px] text-foreground">
    <header className="flex flex-col justify-between gap-6 border-b-2 border-primary pb-7 sm:flex-row sm:items-start">
      <div className="flex gap-4">
        {tenant.logoUrl ? <img src={tenant.logoUrl} alt={`${settings.tradingName} logo`} className="h-14 w-14 rounded-lg object-contain" /> : <div className="grid h-14 w-14 place-items-center rounded-xl bg-primary text-lg font-black text-primary-foreground">RB</div>}
        <div><div className="text-xl font-black tracking-tight">{settings.tradingName || tenant.tradingName}</div><div className="mt-1 whitespace-pre-line text-[11px] leading-5 text-muted-foreground">{settings.address}</div><div className="mt-1 text-[11px] text-muted-foreground">{[settings.phone, settings.email].filter(Boolean).join(' · ')}</div></div>
      </div>
      <div className="sm:text-right"><div className="font-mono text-[10px] font-bold uppercase tracking-[.2em] text-primary">Payment receipt</div><div className="mt-1 text-2xl font-black tracking-tight">{payment.number}</div><div className="mt-2 text-[10px] text-muted-foreground">Received {dateLabel(payment.paymentDate)}</div></div>
    </header>
    <section className="grid gap-6 py-7 sm:grid-cols-2">
      <div><div className="text-[9px] font-bold uppercase tracking-[.15em] text-muted-foreground">Received from</div><div className="mt-2 text-sm font-extrabold">{customer.name}</div><div className="mt-1 text-[11px] text-muted-foreground">Account {customer.code}</div><div className="mt-1 text-[11px] text-muted-foreground">{customer.phone || 'Phone not provided'}</div><div className="text-[11px] text-muted-foreground">{customer.email || 'Email not provided'}</div></div>
      <div className="grid grid-cols-2 gap-3 text-[11px]"><div><div className="text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground">Payment method</div><div className="mt-1 font-semibold capitalize">{method}</div></div><div><div className="text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground">Currency</div><div className="mt-1 font-semibold">{currency}</div></div><div className="col-span-2"><div className="text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground">Reference</div><div className="mt-1 font-semibold">{payment.reference || '—'}</div></div></div>
    </section>
    <div className="rounded-xl border border-border bg-secondary/50 p-5 text-center"><div className="text-[9px] font-bold uppercase tracking-[.16em] text-muted-foreground">Amount received</div><div className="mt-2 font-mono text-3xl font-black tracking-tight">{money(payment.amount, currency)}</div></div>
    <section className="mt-7">
      <h2 className="mb-3 text-[10px] font-bold uppercase tracking-[.14em] text-muted-foreground">Allocation details</h2>
      <table className="w-full border-collapse text-left text-[11px]"><thead><tr className="border-y border-border bg-muted/40 font-mono text-[9px] uppercase tracking-[.12em] text-muted-foreground"><th className="py-3 pr-3">Applied to</th><th className="py-3 pl-2 text-right">Amount</th></tr></thead><tbody>
        {payment.allocations.map((allocation) => <tr key={allocation.invoiceId} className="border-b border-border/80"><td className="py-3 pr-3 font-semibold">Invoice {allocation.invoiceNumber}</td><td className="py-3 pl-2 text-right font-mono font-bold">{money(allocation.amount, currency)}</td></tr>)}
        {payment.unallocatedAmount > 0 && <tr className="border-b border-border/80"><td className="py-3 pr-3 font-semibold">Customer account credit</td><td className="py-3 pl-2 text-right font-mono font-bold">{money(payment.unallocatedAmount, currency)}</td></tr>}
        {payment.allocations.length === 0 && payment.unallocatedAmount === 0 && <tr><td className="py-3 text-muted-foreground">No invoice allocation recorded</td><td className="py-3 text-right font-mono">{money(0, currency)}</td></tr>}
      </tbody></table>
    </section>
    <div className="ml-auto mt-5 w-full max-w-[310px] space-y-2 text-[11px]"><MoneyRow label="Applied to invoices" value={appliedAmount} currency={currency} /><MoneyRow label="Unallocated account credit" value={payment.unallocatedAmount} currency={currency} /><div className="flex justify-between border-t border-border pt-3 text-sm font-extrabold"><span>Total received</span><span className="font-mono">{money(payment.amount, currency)}</span></div></div>
    <footer className="mt-9 border-t border-border pt-4 text-[10px] leading-5 text-muted-foreground"><div className="font-bold text-foreground">Notes</div><div className="mt-1 whitespace-pre-wrap">{payment.notes || 'No additional notes.'}</div><div className="mt-5 border-t border-border pt-3">Payment received by {settings.tradingName || tenant.tradingName}. Please retain this receipt for your records.</div></footer>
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
  const printReady = !!statement && !!tenantQuery.data && !!settingsQuery.data &&
    !statementQuery.isLoading && !statementQuery.isError && !tenantQuery.isLoading && !tenantQuery.isError &&
    !settingsQuery.isLoading && !settingsQuery.isError;
  return <div className="mt-5 border-t border-border pt-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><button aria-label="Close statement" onClick={onBack} className="rounded-lg p-2 hover:bg-muted"><ArrowLeft className="h-4 w-4" /></button><div><div className="text-sm font-extrabold">{customerName} statement</div><div className="text-[10px] text-muted-foreground">Account activity with a traceable running balance</div></div></div>
      <div className="flex flex-wrap items-end gap-2"><label><span className={labelClass}>From</span><input data-testid="input-statement-from-date" aria-label="Statement from date" className="h-9 rounded-lg border border-input bg-background px-2 text-[11px]" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label><label><span className={labelClass}>To</span><input data-testid="input-statement-to-date" aria-label="Statement to date" className="h-9 rounded-lg border border-input bg-background px-2 text-[11px]" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label><Button testId="button-apply-statement-dates" variant="secondary" onClick={() => setApplied({ fromDate, toDate })}>Apply dates</Button><Button testId="button-print-statement" variant="secondary" onClick={() => window.print()} disabled={!printReady}><Printer className="h-3.5 w-3.5" /> Print</Button></div>
    </div>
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
      <div className="flex gap-3">{tenant.logoUrl ? <img src={tenant.logoUrl} alt={`${settings.tradingName} logo`} className="h-12 w-12 rounded-lg object-contain" /> : <div className="grid h-12 w-12 place-items-center rounded-lg bg-primary font-black text-primary-foreground">RB</div>}
        <div><div className="text-base font-black">{settings.tradingName || tenant.tradingName}</div><div className="mt-1 whitespace-pre-line text-[10px] leading-4 text-muted-foreground">{settings.address}</div><div className="mt-1 text-[10px] text-muted-foreground">{[settings.phone, settings.email].filter(Boolean).join(' · ')}</div></div>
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
  const posted = useMemo(() => invoices.filter((invoice) => invoice.customerId === form.customerId && !['draft', 'cancelled'].includes(invoice.status) && Math.round((invoice.total - invoice.amountPaid) * 100) > 0), [invoices, form.customerId]);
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
      {!!form.customerId && <section className="rounded-lg border border-border"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-2.5"><div><div className="text-[11px] font-extrabold">Allocate to invoices</div><div className="text-[9px] text-muted-foreground">Only posted invoices with remaining balance are listed.</div></div><div className="font-mono text-[10px] font-bold">{money(allocationTotal, currency)} allocated</div></div><div className="max-h-44 divide-y divide-border overflow-y-auto">{posted.length ? posted.map((invoice) => { const remainingCents = Math.max(0, Math.round((invoice.total - invoice.amountPaid) * 100)); return <label key={invoice.id} className="flex items-center justify-between gap-3 px-3 py-2.5"><span className="min-w-0"><span className="block text-[11px] font-bold">{invoice.number}</span><span className="text-[9px] text-muted-foreground">Due {dateLabel(invoice.dueDate)} · balance {money(remainingCents / 100, currency)}</span></span><input disabled={locked || queryFailed} aria-label={`Allocate to ${invoice.number}`} type="number" min="0" max={remainingCents / 100} step="0.01" placeholder="0.00" className="h-9 w-28 rounded-lg border border-input bg-background px-2 text-right font-mono text-[11px]" value={allocations[invoice.id] ?? ''} onChange={(event) => { keyRef.current = null; setAllocations({ ...allocations, [invoice.id]: event.target.value }); }} /></label>; }) : <div className="p-4 text-center text-[10px] text-muted-foreground">No posted invoices with a remaining balance. You can record this as on-account credit.</div>}</div></section>}
      {!!form.customerId && <div className="rounded-lg bg-secondary/60 px-3 py-2 text-[10px] text-muted-foreground">Unallocated credit: <strong className="font-mono text-foreground">{money(Math.max(0, amountCents - allocationTotalCents) / 100, currency)}</strong>{selectedCustomer ? ` · ${selectedCustomer.name}` : ''}</div>}
      <label><span className={labelClass}>Internal notes</span><textarea disabled={locked || queryFailed} rows={2} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-[12px] outline-none focus:border-primary" value={form.notes} onChange={(event) => patch({ ...form, notes: event.target.value })} placeholder="Optional receipt details" /></label>
      {allocationTotalCents > amountCents && <p className="text-[11px] font-semibold text-destructive">Invoice allocations cannot exceed the receipt amount.</p>}
      {createPayment.isError && <ErrorBox error={createPayment.error} />}
      <div className="flex justify-end gap-2 border-t border-border pt-4"><Button testId="button-cancel-payment" variant="secondary" disabled={locked} onClick={onClose}>Cancel</Button><Button testId="button-submit-payment" type="submit" disabled={locked || queryFailed || loading || !form.customerId || amountCents <= 0 || allocationTotalCents > amountCents}>{createPayment.isPending ? 'Recording…' : 'Record receipt'}</Button></div>
    </form>}
  </div></div>, document.body);
}
