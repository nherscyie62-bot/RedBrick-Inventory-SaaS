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

const invoice = {
  number: 'INV-00047',
  status: 'partially_paid',
  customerName: 'City Mart Ltd',
  issueDate: '2026-10-14',
  dueDate: '2026-10-20',
  warehouseName: 'Accra Central',
  lines: [
    { id: '1', productName: 'Milk Powder 1kg', description: '', quantity: 12, unitPrice: 45, lineTotal: 540 },
    { id: '2', productName: 'Cooking Oil 5L', description: 'Sunflower cooking oil', quantity: 6, unitPrice: 120, lineTotal: 720 },
    { id: '3', productName: 'Chocolate Biscuit Box', description: '', quantity: 24, unitPrice: 18, lineTotal: 432 },
  ],
  subtotal: 1692,
  discountAmount: 42,
  taxAmount: 0,
  total: 1650,
  amountPaid: 500,
  notes: 'Please quote invoice number with your payment.',
};

const tenant = { logoUrl: '', tradingName: 'RedBrick Solutions' };
const settings = {
  tradingName: 'RedBrick Solutions',
  address: '14 Independence Avenue, Accra',
  phone: '+233 30 200 1188',
  email: 'hello@redbrick.example',
};
const customer = { phone: '+233 24 555 0184', email: 'accounts@citymart.example' };

function MoneyRow({ label, value }: { label: string; value: number }) {
  return <div className="flex justify-between text-muted-foreground"><span>{label}</span><span className="font-mono text-foreground">{money(value)}</span></div>;
}

function InvoicePrint() {
  const outstanding = invoice.total - invoice.amountPaid;
  return <article className="mx-auto max-w-[760px] text-foreground">
    <header className="flex flex-col justify-between gap-6 border-b-2 border-primary pb-7 sm:flex-row sm:items-start">
      <div className="flex gap-4">
        <img src={tenant.logoUrl || '/__mockup/images/redbrick-wordmark.png'} alt="RedBrick Solutions logo" className="h-14 w-[138px] shrink-0 object-contain object-left" />
        <div><div className="text-xl font-black tracking-tight">{settings.tradingName || tenant.tradingName}</div><div className="mt-1 whitespace-pre-line text-[11px] leading-5 text-muted-foreground">{settings.address}</div><div className="mt-1 text-[11px] text-muted-foreground">{[settings.phone, settings.email].filter(Boolean).join(' · ')}</div></div>
      </div>
      <div className="sm:text-right"><div className="font-mono text-[10px] font-bold uppercase tracking-[.2em] text-primary">Sales invoice</div><div className="mt-1 text-2xl font-black tracking-tight">{invoice.number}</div><span className="mt-2 inline-flex rounded-full bg-accent/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[.12em] text-accent">{invoice.status.replace('_', ' ')}</span></div>
    </header>
    <section className="grid gap-6 py-7 sm:grid-cols-2">
      <div><div className="text-[9px] font-bold uppercase tracking-[.15em] text-muted-foreground">Bill to</div><div className="mt-2 text-sm font-extrabold">{invoice.customerName}</div><div className="mt-1 text-[11px] text-muted-foreground">{customer.phone || 'Phone not provided'}</div><div className="text-[11px] text-muted-foreground">{customer.email || 'Email not provided'}</div></div>
      <div className="grid grid-cols-2 gap-3 text-[11px]"><div><div className="text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground">Issue date</div><div className="mt-1 font-semibold">{dateLabel(invoice.issueDate)}</div></div><div><div className="text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground">Due date</div><div className="mt-1 font-semibold">{dateLabel(invoice.dueDate)}</div></div><div><div className="text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground">Warehouse</div><div className="mt-1 font-semibold">{invoice.warehouseName || '—'}</div></div><div><div className="text-[9px] font-bold uppercase tracking-[.12em] text-muted-foreground">Currency</div><div className="mt-1 font-semibold">GHS</div></div></div>
    </section>
    <table className="w-full border-collapse text-left text-[11px]"><thead><tr className="border-y border-border bg-muted/40 font-mono text-[9px] uppercase tracking-[.12em] text-muted-foreground"><th className="py-3 pr-3">Description</th><th className="px-2 py-3 text-right">Qty</th><th className="px-2 py-3 text-right">Unit price</th><th className="py-3 pl-2 text-right">Amount</th></tr></thead><tbody>{invoice.lines.map((line) => <tr key={line.id} className="border-b border-border/80"><td className="py-3 pr-3"><div className="font-bold">{line.productName}</div>{line.description && line.description !== line.productName && <div className="mt-0.5 text-[10px] text-muted-foreground">{line.description}</div>}</td><td className="px-2 py-3 text-right font-mono">{line.quantity}</td><td className="px-2 py-3 text-right font-mono">{money(line.unitPrice)}</td><td className="py-3 pl-2 text-right font-mono font-bold">{money(line.lineTotal)}</td></tr>)}</tbody></table>
    <div className="ml-auto mt-5 w-full max-w-[310px] space-y-2 text-[11px]"><MoneyRow label="Subtotal" value={invoice.subtotal} /><MoneyRow label="Discount" value={-invoice.discountAmount} /><MoneyRow label="Tax" value={invoice.taxAmount} /><div className="flex justify-between border-t border-border pt-3 text-sm font-extrabold"><span>Total</span><span className="font-mono">{money(invoice.total)}</span></div><MoneyRow label="Paid" value={invoice.amountPaid} /><div className="flex justify-between rounded-lg bg-secondary/70 px-3 py-2.5 font-extrabold"><span>Balance due</span><span className="font-mono">{money(outstanding)}</span></div></div>
    <footer className="mt-9 border-t border-border pt-4 text-[10px] leading-5 text-muted-foreground"><div className="font-bold text-foreground">Notes</div><div className="mt-1 whitespace-pre-wrap">{invoice.notes || 'No additional notes.'}</div><div className="mt-5 border-t border-border pt-3">Thank you for your business. Keep this document for your records.</div></footer>
  </article>;
}

export function CurrentInvoice() {
  return <div className="min-h-screen bg-[#e8e5df] px-3 py-5 sm:px-6"><div className="mx-auto max-w-[760px] bg-white p-6 shadow-xl sm:p-10"><InvoicePrint /></div></div>;
}
