import './_group.css';

const money = (amount: number) => new Intl.NumberFormat('en-GH', {
  style: 'currency',
  currency: 'GHS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}).format(amount);

const invoice = {
  number: 'INV-00047',
  customerName: 'City Mart Ltd',
  issueDate: '14 October 2026',
  dueDate: '20 October 2026',
  warehouseName: 'Accra Central',
  lines: [
    { id: '1', productName: 'Milk Powder 1kg', description: 'Full cream milk powder', quantity: 12, unitPrice: 45, lineTotal: 540 },
    { id: '2', productName: 'Cooking Oil 5L', description: 'Sunflower cooking oil', quantity: 6, unitPrice: 120, lineTotal: 720 },
    { id: '3', productName: 'Chocolate Biscuit Box', description: 'Assorted cocoa biscuits', quantity: 24, unitPrice: 18, lineTotal: 432 },
  ],
  subtotal: 1692,
  discountAmount: 42,
  taxAmount: 0,
  total: 1650,
  amountPaid: 500,
  notes: 'Please quote the invoice number with your payment.',
};

const customer = { phone: '+233 24 555 0184', email: 'accounts@citymart.example' };

function SummaryRow({ label, value, subdued = false }: { label: string; value: number; subdued?: boolean }) {
  return <div className={`flex items-center justify-between gap-3 text-[12px] ${subdued ? 'text-[#817c74]' : 'text-[#263343]'}`}><span>{label}</span><span className="font-mono font-medium">{money(value)}</span></div>;
}

export function PremiumInvoice() {
  const balanceDue = invoice.total - invoice.amountPaid;
  return <div className="min-h-screen bg-[#e9e6df] p-3 sm:p-6">
    <article className="mx-auto max-w-[760px] overflow-hidden bg-white text-[#202c39] shadow-[0_18px_55px_-22px_rgba(25,36,49,.28)]">
      <div className="h-2 bg-[#b93634]" />
      <header className="flex flex-col justify-between gap-6 border-b border-[#e9e4dc] px-7 pb-7 pt-8 sm:flex-row sm:px-10 sm:pb-8">
        <div className="min-w-0">
          <img src="/__mockup/images/redbrick-wordmark.png" alt="RedBrick Solutions" className="h-14 w-[150px] object-contain object-left" />
          <div className="mt-4 space-y-1 text-[10px] leading-4 text-[#77766f]">
            <p>14 Independence Avenue, Accra</p>
            <p>+233 30 200 1188 <span className="px-1.5 text-[#c7bfb4]">·</span> hello@redbrick.example</p>
          </div>
        </div>
        <div className="sm:text-right">
          <div className="font-mono text-[9px] font-medium uppercase tracking-[.24em] text-[#b93634]">Sales invoice</div>
          <div className="mt-2 font-serif text-[29px] leading-none tracking-[-.04em] text-[#1d2936]">{invoice.number}</div>
          <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#f7f2e9] px-3 py-1.5 text-[9px] font-bold uppercase tracking-[.12em] text-[#876426]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#c18d31]" />
            Partly settled
          </div>
        </div>
      </header>

      <section className="grid gap-3 px-7 py-6 sm:grid-cols-[1.1fr_.9fr] sm:px-10">
        <div className="rounded-xl bg-[#f8f6f2] px-4 py-4">
          <div className="font-mono text-[9px] font-medium uppercase tracking-[.18em] text-[#9a6a62]">Bill to</div>
          <h1 className="mt-2 text-[16px] font-extrabold tracking-[-.025em]">{invoice.customerName}</h1>
          <p className="mt-2 text-[10px] leading-4 text-[#77766f]">{customer.phone}</p>
          <p className="text-[10px] leading-4 text-[#77766f]">{customer.email}</p>
        </div>
        <div className="grid grid-cols-2 gap-x-5 gap-y-4 rounded-xl border border-[#ece8e1] px-4 py-4">
          <div><div className="font-mono text-[8px] uppercase tracking-[.14em] text-[#928d84]">Issued</div><div className="mt-1.5 text-[10px] font-semibold">{invoice.issueDate}</div></div>
          <div><div className="font-mono text-[8px] uppercase tracking-[.14em] text-[#928d84]">Due date</div><div className="mt-1.5 text-[10px] font-semibold">{invoice.dueDate}</div></div>
          <div><div className="font-mono text-[8px] uppercase tracking-[.14em] text-[#928d84]">Warehouse</div><div className="mt-1.5 text-[10px] font-semibold">{invoice.warehouseName}</div></div>
          <div><div className="font-mono text-[8px] uppercase tracking-[.14em] text-[#928d84]">Currency</div><div className="mt-1.5 text-[10px] font-semibold">GHS</div></div>
        </div>
      </section>

      <section className="px-7 sm:px-10">
        <div className="mb-3 flex items-end justify-between">
          <div><p className="font-mono text-[8px] uppercase tracking-[.2em] text-[#9a6a62]">Order detail</p><h2 className="mt-1 text-[13px] font-extrabold tracking-[-.02em]">Items supplied</h2></div>
          <span className="font-mono text-[9px] text-[#8e8b84]">{invoice.lines.length.toString().padStart(2, '0')} line items</span>
        </div>
        <table className="w-full border-collapse text-left">
          <thead><tr className="border-y border-[#293646] bg-[#293646] font-mono text-[8px] uppercase tracking-[.13em] text-white/75"><th className="py-3 pl-3 pr-2 font-medium">Description</th><th className="px-2 py-3 text-right font-medium">Qty</th><th className="px-2 py-3 text-right font-medium">Unit price</th><th className="py-3 pl-2 pr-3 text-right font-medium">Amount</th></tr></thead>
          <tbody>{invoice.lines.map((line, index) => <tr key={line.id} className="border-b border-[#eeeae4]">
            <td className="py-3 pl-3 pr-2"><div className="text-[10px] font-bold text-[#253243]">{line.productName}</div><div className="mt-1 text-[9px] text-[#8b8982]">{line.description}</div></td>
            <td className="px-2 py-3 text-right font-mono text-[10px] text-[#5c6268]">{line.quantity}</td>
            <td className="px-2 py-3 text-right font-mono text-[10px] text-[#5c6268]">{money(line.unitPrice)}</td>
            <td className="py-3 pl-2 pr-3 text-right font-mono text-[10px] font-bold text-[#253243]">{money(line.lineTotal)}</td>
          </tr>)}</tbody>
        </table>
      </section>

      <section className="grid gap-7 px-7 py-7 sm:grid-cols-[1fr_260px] sm:px-10">
        <div className="flex flex-col justify-between">
          <div className="rounded-lg border-l-2 border-[#b93634] bg-[#faf8f5] px-4 py-3">
            <div className="font-mono text-[8px] uppercase tracking-[.17em] text-[#8d877f]">Note</div>
            <p className="mt-1.5 text-[10px] leading-4 text-[#5e6265]">{invoice.notes}</p>
          </div>
          <div className="mt-5 flex items-center gap-3 text-[9px] text-[#827f78]"><span className="h-px w-8 bg-[#b93634]" /><span>Thank you for your continued business.</span></div>
        </div>
        <div className="space-y-2.5">
          <SummaryRow label="Subtotal" value={invoice.subtotal} subdued />
          <SummaryRow label="Discount" value={-invoice.discountAmount} subdued />
          <SummaryRow label="Tax" value={invoice.taxAmount} subdued />
          <div className="border-t border-[#e9e4dc] pt-2.5"><SummaryRow label="Invoice total" value={invoice.total} /></div>
          <SummaryRow label="Payments received" value={invoice.amountPaid} subdued />
          <div className="mt-3 rounded-xl bg-[#293646] px-4 py-4 text-white">
            <div className="font-mono text-[8px] uppercase tracking-[.18em] text-white/60">Balance due</div>
            <div className="mt-2 flex items-baseline justify-between gap-2"><span className="text-[9px] text-white/65">Outstanding</span><span className="font-mono text-[18px] font-bold tracking-[-.04em]">{money(balanceDue)}</span></div>
          </div>
        </div>
      </section>

      <footer className="flex flex-col justify-between gap-2 border-t border-[#e9e4dc] bg-[#faf9f7] px-7 py-4 text-[8px] leading-4 text-[#8b8982] sm:flex-row sm:px-10">
        <span>RedBrick Solutions <span className="px-1 text-[#c5beb4]">·</span> Accra, Ghana</span>
        <span className="font-mono uppercase tracking-[.1em]">Invoice {invoice.number}</span>
      </footer>
    </article>
  </div>;
}
