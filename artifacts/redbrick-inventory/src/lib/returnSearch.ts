export type SearchableReturnRecord = {
  id: string;
  number: string;
  invoiceNumber: string;
  customerName: string;
  warehouseName: string;
  returnDate: string;
  reason: string;
  notes: string;
  lines: Array<{ productName: string; disposition: string }>;
};

export function searchReturnRecords<T extends SearchableReturnRecord>(
  records: T[],
  query: string,
  limit = 4,
): Array<{ record: T; matchingItem?: string }> {
  const term = query.trim().toLocaleLowerCase();
  if (term.length < 2) return [];

  return records
    .flatMap((record) => {
      const matchingItem = record.lines.find((line) =>
        line.productName.toLocaleLowerCase().includes(term),
      )?.productName;
      const matches = [
        record.number,
        record.invoiceNumber,
        record.customerName,
        record.warehouseName,
        record.returnDate,
        record.reason,
        record.notes,
        ...record.lines.flatMap((line) => [line.productName, line.disposition]),
      ].some((value) => value.toLocaleLowerCase().includes(term));
      return matches ? [{ record, matchingItem }] : [];
    })
    .slice(0, Math.max(0, limit));
}
