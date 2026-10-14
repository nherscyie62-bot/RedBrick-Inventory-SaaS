function draftUnits(value: string): bigint {
  const match = /^(\d+)(?:\.(\d{0,4}))?$/.exec(value.startsWith(".") ? `0${value}` : value);
  if (!match) return 0n;
  return BigInt(match[1]) * 10_000n + BigInt((match[2] ?? "").padEnd(4, "0"));
}

export function invoiceDraftTotal(lines: { quantity: string; unitPrice: string }[]): number {
  const cents = lines.reduce((sum, line) =>
    sum + (draftUnits(line.quantity) * draftUnits(line.unitPrice) + 500_000n) / 1_000_000n, 0n);
  return Number(cents) / 100;
}
