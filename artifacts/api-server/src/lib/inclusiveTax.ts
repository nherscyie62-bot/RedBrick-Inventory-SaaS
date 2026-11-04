import { toUnits, unitsNumber } from "./money";

export const TAX_POLICY = "GH-2026-INCLUSIVE-20" as const;

/** Act 1151: all three taxes share the same base, not a cascading VAT base.
 * Four-decimal, half-up tax amounts; the net absorbs any rounding residual.
 * This guarantees net + components = the exact discounted inclusive total.
 */
export function inclusiveTax(total: number) {
  const gross = toUnits(total);
  if (gross < 0n) throw new Error("Tax-inclusive total cannot be negative");
  const getfund = (gross * 25n + 600n) / 1200n;
  const nhil = getfund;
  const vat = (gross * 150n + 600n) / 1200n;
  const tax = getfund + nhil + vat;
  return {
    policy: TAX_POLICY,
    currency: "GHS",
    getfundRate: "2.5",
    nhilRate: "2.5",
    vatRate: "15",
    inclusiveTotal: unitsNumber(gross),
    netAmount: unitsNumber(gross - tax),
    getfundAmount: unitsNumber(getfund),
    nhilAmount: unitsNumber(nhil),
    vatAmount: unitsNumber(vat),
    totalTax: unitsNumber(tax),
    rounding: "4 decimal places, half-up; net is the reconciliation residual",
  };
}
