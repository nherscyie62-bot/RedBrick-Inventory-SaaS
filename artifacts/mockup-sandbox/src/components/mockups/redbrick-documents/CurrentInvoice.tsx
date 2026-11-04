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

const tenant = { logoUrl: '', tradingName: 'MALO FOOD INDUSTRIES' };
const settings = {
  tradingName: 'MALO FOOD INDUSTRIES',
  address: '14 Independence Avenue, Accra',
  phone: '+233 30 200 1188',
  email: 'accounts@malo.example',
};
const customer = { phone: '+233 24 555 0184', email: 'accounts@citymart.example' };

function MoneyRow({ label, value }: { label: string; value: number }) {
  return <div className="flex justify-between text-muted-foreground"><span>{label}</span><span className="font-mono text-foreground">{money(value)}</span></div>;
}

function InvoicePrint() {
  const outstanding = invoice.total - invoice.amountPaid;
  return <article className="mx-auto max-w-[760px] overflow-hidden bg-white text-[#252621]">
    <div className="h-1.5 bg-[#df071c]" />
    <header className="flex flex-col justify-between gap-6 border-b border-[#e8e5de] px-7 pb-7 pt-8 sm:flex-row sm:items-start sm:px-10">
      <div className="min-w-0">
        <img src="/__mockup/images/malo-current-invoice-logo.png" alt="MALO logo" className="h-[68px] w-[220px] rounded-sm object-contain object-left" />
        <div className="mt-2 text-[12px] font-black tracking-[.08em]">MALO FOOD INDUSTRIES</div>
        <div className="mt-2 whitespace-pre-line text-[10px] leading-4 text-[#74736e]">{settings.address}</div>
        <div className="mt-1 text-[10px] text-[#74736e]">{[settings.phone, settings.email].filter(Boolean).join(' · ')}</div>
      </div>
      <div className="sm:text-right"><div className="font-mono text-[9px] font-bold uppercase tracking-[.22em] text-[#c20a1c]">Sales invoice</div><div className="mt-2 font-serif text-[29px] tracking-tight">{invoice.number}</div><span className="mt-3 inline-flex rounded-full bg-[#f2eee5] px-3 py-1.5 text-[9px] font-bold uppercase tracking-[.12em] text-[#755c35]">{invoice.status.replace('_', ' ')}</span></div>
    </header>
    <section className="grid gap-6 px-7 py-7 sm:grid-cols-2 sm:px-10">
      <div><div className="font-mono text-[9px] font-bold uppercase tracking-[.15em] text-[#929088]">Bill to</div><div className="mt-2 text-sm font-extrabold">{invoice.customerName}</div><div className="mt-1 text-[11px] text-[#74736e]">{customer.phone || 'Phone not provided'}</div><div className="text-[11px] text-[#74736e]">{customer.email || 'Email not provided'}</div></div>
      <div className="grid grid-cols-2 gap-3 text-[11px]"><div><div className="font-mono text-[9px] font-bold uppercase tracking-[.12em] text-[#929088]">Issue date</div><div className="mt-1 font-semibold">{dateLabel(invoice.issueDate)}</div></div><div><div className="font-mono text-[9px] font-bold uppercase tracking-[.12em] text-[#929088]">Due date</div><div className="mt-1 font-semibold">{dateLabel(invoice.dueDate)}</div></div><div><div className="font-mono text-[9px] font-bold uppercase tracking-[.12em] text-[#929088]">Warehouse</div><div className="mt-1 font-semibold">{invoice.warehouseName || '—'}</div></div><div><div className="font-mono text-[9px] font-bold uppercase tracking-[.12em] text-[#929088]">Currency</div><div className="mt-1 font-semibold">GHS</div></div></div>
    </section>
    <div className="mx-7 overflow-hidden rounded-lg border border-[#e8e5de] sm:mx-10"><table className="w-full border-collapse text-left text-[11px]"><thead><tr className="border-b border-[#e8e5de] bg-[#f7f5f0] font-mono text-[9px] uppercase tracking-[.12em] text-[#77766e]"><th className="py-3 pl-3 pr-2">Description</th><th className="px-2 py-3 text-right">Qty</th><th className="px-2 py-3 text-right">Unit price</th><th className="py-3 pl-2 pr-3 text-right">Amount</th></tr></thead><tbody>{invoice.lines.map((line) => <tr key={line.id} className="border-b border-[#e8e5de] last:border-0"><td className="py-3 pl-3 pr-2"><div className="font-bold">{line.productName}</div>{line.description && line.description !== line.productName && <div className="mt-0.5 text-[10px] text-[#74736e]">{line.description}</div>}</td><td className="px-2 py-3 text-right font-mono">{line.quantity}</td><td className="px-2 py-3 text-right font-mono">{money(line.unitPrice)}</td><td className="py-3 pl-2 pr-3 text-right font-mono font-bold">{money(line.lineTotal)}</td></tr>)}</tbody></table></div>
    <section className="mx-7 mt-6 grid gap-5 rounded-lg bg-[#f7f5f0] p-4 sm:mx-10 sm:grid-cols-[1fr_auto] sm:items-center sm:p-5">
      <div><div className="font-mono text-[9px] font-bold uppercase tracking-[.15em] text-[#74736e]">Included in your price</div><div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-[11px] font-medium"><span>GETFund <strong>2.5%</strong></span><span>NHIL <strong>2.5%</strong></span><span>VAT <strong>15%</strong></span></div></div>
      <div className="border-t border-[#dfdcd5] pt-3 text-right sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0"><div className="font-mono text-[8px] uppercase tracking-[.15em] text-[#74736e]">Clean total · tax inclusive</div><div className="mt-1 font-mono text-xl font-extrabold">{money(invoice.total)}</div></div>
    </section>
    <div className="ml-auto mt-5 w-full max-w-[310px] space-y-2 px-7 text-[11px] sm:px-10"><MoneyRow label="Subtotal" value={invoice.subtotal} /><MoneyRow label="Discount" value={-invoice.discountAmount} /><MoneyRow label="Paid" value={invoice.amountPaid} /><div className="flex justify-between rounded-lg bg-[#232a33] px-3 py-2.5 font-extrabold text-white"><span>Balance due</span><span className="font-mono">{money(outstanding)}</span></div></div>
    <footer className="mx-7 mt-8 border-t border-[#e8e5de] px-0 pt-4 pb-7 text-[10px] leading-5 text-[#74736e] sm:mx-10"><div className="font-bold text-[#252621]">Notes</div><div className="mt-1 whitespace-pre-wrap">{invoice.notes || 'No additional notes.'}</div><div className="mt-5 border-t border-[#e8e5de] pt-3">Thank you for your business. Keep this document for your records.</div><div className="mt-3 font-mono text-[8px] font-bold uppercase tracking-[.14em]">{settings.tradingName} · {invoice.number}</div></footer>
  </article>;
}

export function CurrentInvoice() {
  return <div className="min-h-screen bg-[#e8e5df] px-3 py-5 sm:px-6"><div className="mx-auto max-w-[760px] bg-white p-6 shadow-xl sm:p-10"><InvoicePrint /></div></div>;
}
