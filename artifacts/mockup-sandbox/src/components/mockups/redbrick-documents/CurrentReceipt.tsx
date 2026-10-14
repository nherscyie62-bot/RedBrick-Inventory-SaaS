import './_group.css';

const money = (amount: number) => new Intl.NumberFormat('en-GH', {
  style: 'currency',
  currency: 'GHS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}).format(amount);

const dateLabel = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString('en-GH', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const payment = {
  number: 'PAY-00068',
  paymentDate: '2026-10-14',
  method: 'bank_transfer',
  reference: 'GTB-TRX-841092',
  amount: 1200,
  unallocatedAmount: 200,
  allocations: [
    { invoiceId: '1', invoiceNumber: 'INV-00045', amount: 800 },
    { invoiceId: '2', invoiceNumber: 'INV-00047', amount: 200 },
  ],
  notes: 'Received by bank transfer.',
};

const customer = {
  name: 'City Mart Ltd',
  code: 'CUS-00218',
  phone: '+233 24 555 0184',
  email: 'accounts@citymart.example',
};
const tenant = { logoUrl: '', tradingName: 'RedBrick Solutions' };
const settings = {
  tradingName: 'RedBrick Solutions',
  address: '14 Independence Avenue, Accra',
  phone: '+233 30 200 1188',
  email: 'hello@redbrick.example',
};

function MoneyRow({ label, value }: { label: string; value: number }) {
  return <div className="flex justify-between text-muted-foreground"><span>{label}</span><span className="font-mono text-foreground">{money(value)}</span></div>;
}

function PaymentReceiptDocument() {
  const appliedAmount = Math.max(0, payment.amount - payment.unallocatedAmount);
  const method = payment.method.replaceAll('_', ' ');
  return <article className="mx-auto max-w-[760px] text-foreground">
    <header className="flex flex-col justify-between gap-6 border-b-2 border-primary pb-7 sm:flex-row sm:items-start">
      <div className="flex gap-4">
        <img src={tenant.logoUrl || '/__mockup/images/redbrick-wordmark.png'} alt="RedBrick Solutions logo" className="h-14 w-[138px] shrink-0 object-contain object-left" />
        <div><div className="text-xl font-black tracking-tight">{settings.tradingName || tenant.tradingName}</div><div className="mt-1 whitespace-pre-line text-[11px] leading-5 text-muted-foreground">{settings.address}</div><div className="mt-1 text-[11px] text-muted-foreground">{[settings.phone, settings.email].filter(Boolean).join(' · ')}</div></div>
      </div>
      <div className="sm:text-right"><div className="font-mono text-[10px] font-bold uppercase tracking-[.2em] text-primary">Payment receipt</div><div className="mt-1 text-2xl font-black tracking-tight">{payment.number}</div><div className="mt-2 text-[10px] text-muted-foreground">Received {dateLabel(payment.paymentDate)}</div></div>
    </header>
    <section className="grid gap-6 py-7 sm:grid-cols-2">
      <div><div className="text-[9px] font-bold uppercase tracking-[.15em] text-muted-foreground">Received from</div><div className="mt-2 text-sm font-extrabold">{customer.name}</div><div className="mt-1 text-[11px] text-muted-foreground">Account {customer.code}</div><div className="mt-1 text-[11px] text-muted-foreground">{customer.phone || 'Phone not provided'}</div><div className="text-[11px] text-muted-foreground">{customer.email || 'Email not provided'}</div></div>
      <div className="grid grid-cols-2 gap-3 text-[11px]"><div><div className="text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground">Payment method</div><div className="mt-1 font-semibold capitalize">{method}</div></div><div><div className="text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground">Currency</div><div className="mt-1 font-semibold">GHS</div></div><div className="col-span-2"><div className="text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground">Reference</div><div className="mt-1 font-semibold">{payment.reference || '—'}</div></div></div>
    </section>
    <div className="rounded-xl border border-border bg-secondary/50 p-5 text-center"><div className="text-[9px] font-bold uppercase tracking-[.16em] text-muted-foreground">Amount received</div><div className="mt-2 font-mono text-3xl font-black tracking-tight">{money(payment.amount)}</div></div>
    <section className="mt-7">
      <h2 className="mb-3 text-[10px] font-bold uppercase tracking-[.14em] text-muted-foreground">Allocation details</h2>
      <table className="w-full border-collapse text-left text-[11px]"><thead><tr className="border-y border-border bg-muted/40 font-mono text-[9px] uppercase tracking-[.12em] text-muted-foreground"><th className="py-3 pr-3">Applied to</th><th className="py-3 pl-2 text-right">Amount</th></tr></thead><tbody>
        {payment.allocations.map((allocation) => <tr key={allocation.invoiceId} className="border-b border-border/80"><td className="py-3 pr-3 font-semibold">Invoice {allocation.invoiceNumber}</td><td className="py-3 pl-2 text-right font-mono font-bold">{money(allocation.amount)}</td></tr>)}
        {payment.unallocatedAmount > 0 && <tr className="border-b border-border/80"><td className="py-3 pr-3 font-semibold">Customer account credit</td><td className="py-3 pl-2 text-right font-mono font-bold">{money(payment.unallocatedAmount)}</td></tr>}
      </tbody></table>
    </section>
    <div className="ml-auto mt-5 w-full max-w-[310px] space-y-2 text-[11px]"><MoneyRow label="Applied to invoices" value={appliedAmount} /><MoneyRow label="Unallocated account credit" value={payment.unallocatedAmount} /><div className="flex justify-between border-t border-border pt-3 text-sm font-extrabold"><span>Total received</span><span className="font-mono">{money(payment.amount)}</span></div></div>
    <footer className="mt-9 border-t border-border pt-4 text-[10px] leading-5 text-muted-foreground"><div className="font-bold text-foreground">Notes</div><div className="mt-1 whitespace-pre-wrap">{payment.notes || 'No additional notes.'}</div><div className="mt-5 border-t border-border pt-3">Payment received by {settings.tradingName || tenant.tradingName}. Please retain this receipt for your records.</div></footer>
  </article>;
}

export function CurrentReceipt() {
  return <div className="min-h-screen bg-[#e8e5df] px-3 py-5 sm:px-6"><div className="mx-auto max-w-[760px] bg-white p-6 shadow-xl sm:p-10"><PaymentReceiptDocument /></div></div>;
}
