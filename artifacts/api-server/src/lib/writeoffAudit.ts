import { unitsDecimal } from "./money";

export function writeoffAuditLines(
  lines: readonly { productId: string; inventoryCondition: string; quantity: bigint }[],
) {
  return lines.map((line) => ({ ...line, quantity: unitsDecimal(line.quantity) }));
}
