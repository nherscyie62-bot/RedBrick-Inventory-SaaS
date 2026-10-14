// All domain arithmetic uses fixed four-decimal units, matching PostgreSQL numeric.
// Number conversion is only for generated API response boundaries.
const SCALE = 10_000n;

export function toUnits(value: number | string): bigint {
  const text = String(value);
  const match = /^(-?)(\d+)(?:\.(\d{1,4}))?$/.exec(text);
  if (!match) throw new Error("Amounts and quantities must have at most four decimal places");
  const units = BigInt(match[2]) * SCALE + BigInt((match[3] ?? "").padEnd(4, "0"));
  return match[1] ? -units : units;
}

export function unitsDecimal(value: bigint): string {
  const absolute = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${absolute / SCALE}.${String(absolute % SCALE).padStart(4, "0")}`;
}

export function unitsNumber(value: bigint): number {
  return Number(unitsDecimal(value));
}

export function lineAmount(quantity: number, unitPrice: number): bigint {
  return (toUnits(quantity) * toUnits(unitPrice) + SCALE / 2n) / SCALE;
}

export function invoiceLineAmount(quantity: number, unitPrice: number): bigint {
  // Round the full eight-decimal product directly to currency cents.
  // Rounding to four decimals first can wrongly turn 4.11495885 into 4.12.
  return ((toUnits(quantity) * toUnits(unitPrice) + 500_000n) / 1_000_000n) * 100n;
}

export function validCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
