import './_group.css';

const money = (amount: number) => new Intl.NumberFormat('en-GH', {
  style: 'currency',
  currency: 'GHS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}).format(amount);

const payment = {
  number: 'PAY-00068',
  paymentDate: '14 October 2026',
  method: 'Bank transfer',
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

function TotalLine({ label, value, strong = false }: { label: string; value: number; strong?: boolean }) {
  return <div className={`flex items-center justify-between gap-3 ${strong ? 'text-[12px] font-extrabold text-[#202c39]' : 'text-[10px] text-[#77766f]'}`}><span>{label}</span><span className="font-mono">{money(value)}</span></div>;
}

export function PremiumReceipt() {
  const appliedAmount = Math.max(0, payment.amount - payment.unallocatedAmount);
  return <div className="min-h-screen bg-[#e9e6df] p-3 sm:p-6">
    <article className="mx-auto max-w-[760px] overflow-hidden bg-white text-[#202c39] shadow-[0_18px_55px_-22px_rgba(25,36,49,.28)]">
      <div className="h-2 bg-[#b93634]" />
      <header className="flex flex-col justify-between gap-5 px-7 pb-6 pt-8 sm:flex-row sm:items-start sm:px-10">
        <div>
          <img src="/__mockup/images/redbrick-wordmark.png" alt="RedBrick Solutions" className="h-14 w-[150px] object-contain object-left" />
          <div className="mt-4 space-y-1 text-[10px] leading-4 text-[#77766f]"><p>14 Independence Avenue, Accra</p><p>+233 30 200 1188 <span className="px-1.5 text-[#c7bfb4]">·</span> hello@redbrick.example</p></div>
        </div>
        <div className="flex items-start gap-3 sm:text-right">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#d8e5dc] bg-[#f2f7f3] text-[#3c745d]"><span className="text-base font-bold">✓</span></div>
          <div><div className="font-mono text-[9px] font-medium uppercase tracking-[.22em] text-[#3c745d]">Payment received</div><div className="mt-2 font-serif text-[25px] leading-none tracking-[-.04em]">{payment.number}</div><div className="mt-2 text-[9px] text-[#85827b]">{payment.paymentDate}</div></div>
        </div>
      </header>

      <section className="px-7 pb-6 sm:px-10">
        <div className="rounded-2xl bg-[#293646] px-5 py-5 text-white sm:px-7 sm:py-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="font-mono text-[8px] uppercase tracking-[.19em] text-white/60">Amount received</p><h1 className="mt-2 font-mono text-[30px] font-bold tracking-[-.055em] sm:text-[36px]">{money(payment.amount)}</h1></div>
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
          <p className="mt-3 text-[9px] text-[#77766f]">{customer.phone}</p>
          <p className="text-[9px] text-[#77766f]">{customer.email}</p>
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-xl border border-[#ece8e1] px-4 py-4">
          <div><div className="font-mono text-[8px] uppercase tracking-[.13em] text-[#928d84]">Method</div><div className="mt-1.5 text-[10px] font-semibold">{payment.method}</div></div>
          <div><div className="font-mono text-[8px] uppercase tracking-[.13em] text-[#928d84]">Currency</div><div className="mt-1.5 text-[10px] font-semibold">GHS</div></div>
          <div className="col-span-2"><div className="font-mono text-[8px] uppercase tracking-[.13em] text-[#928d84]">Payment reference</div><div className="mt-1.5 break-all font-mono text-[10px] font-medium">{payment.reference}</div></div>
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
            {payment.allocations.map((allocation) => <tr key={allocation.invoiceId} className="border-b border-[#eeeae4]"><td className="py-3 pr-2 text-[10px] font-semibold">Invoice <span className="font-mono text-[#6e747a]">{allocation.invoiceNumber}</span></td><td className="py-3 pl-2 text-right font-mono text-[10px] font-bold">{money(allocation.amount)}</td></tr>)}
            {payment.unallocatedAmount > 0 && <tr className="border-b border-[#eeeae4]"><td className="py-3 pr-2 text-[10px] font-semibold">Customer account credit</td><td className="py-3 pl-2 text-right font-mono text-[10px] font-bold">{money(payment.unallocatedAmount)}</td></tr>}
          </tbody>
        </table>
      </section>

      <section className="grid gap-5 px-7 py-6 sm:grid-cols-[1fr_270px] sm:px-10">
        <div className="rounded-lg border-l-2 border-[#b93634] bg-[#faf8f5] px-4 py-3 self-start">
          <div className="font-mono text-[8px] uppercase tracking-[.17em] text-[#8d877f]">Receipt note</div>
          <p className="mt-1.5 text-[9px] leading-4 text-[#5e6265]">{payment.notes}</p>
        </div>
        <div className="space-y-3 rounded-xl bg-[#f8f6f2] px-4 py-4">
          <TotalLine label="Applied to invoices" value={appliedAmount} />
          <TotalLine label="Account credit" value={payment.unallocatedAmount} />
          <div className="border-t border-[#dfd9d0] pt-3"><TotalLine label="Total received" value={payment.amount} strong /></div>
        </div>
      </section>

      <footer className="flex flex-col justify-between gap-2 border-t border-[#e9e4dc] bg-[#faf9f7] px-7 py-4 text-[8px] leading-4 text-[#8b8982] sm:flex-row sm:px-10">
        <span>Received with thanks by RedBrick Solutions.</span>
        <span className="font-mono uppercase tracking-[.1em]">Keep this receipt for your records</span>
      </footer>
    </article>
  </div>;
}
