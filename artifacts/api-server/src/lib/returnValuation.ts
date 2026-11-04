import { lineAmount, toUnits } from "./money";

/** Historical stock-out cost used when valuing a customer return. */
export function historicalReturnCostUnits(
  sold: readonly { quantity: number; unitCost: number }[],
): bigint {
  const soldQty = sold.reduce((sum, row) => sum + toUnits(row.quantity), 0n);
  const costValue = sold.reduce((sum, row) => sum + lineAmount(row.quantity, row.unitCost), 0n);
  // Both totals are scaled; restore the money scale before dividing by quantity.
  return soldQty > 0n ? (costValue * toUnits(1) + soldQty / 2n) / soldQty : 0n;
}
