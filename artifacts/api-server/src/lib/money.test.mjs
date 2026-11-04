import assert from "node:assert/strict";
import test from "node:test";
import { invoiceLineAmount, lineAmount, toUnits, unitsDecimal, unitsNumber, validCalendarDate } from "./money.ts";
import { invoiceDraftTotal } from "../../../redbrick-inventory/src/finance/money.ts";

test("adds decimal receipts without floating-point drift", () => {
  assert.equal(unitsDecimal(toUnits(0.1) + toUnits(0.2)), "0.3000");
  assert.equal(unitsNumber(toUnits("249.9900")), 249.99);
});

test("calculates invoice lines with four-decimal rounding", () => {
  assert.equal(lineAmount(0.1, 0.2), 200n);
  assert.equal(lineAmount(1.2345, 3.3333), 41150n);
  assert.equal(lineAmount(3, 19.99), 599700n);
});

test("preserves account credits and rejects unsupported precision", () => {
  assert.equal(unitsDecimal(toUnits("-125.50")), "-125.5000");
  for (const value of [0.00001, Infinity, NaN, "not-money"]) {
    assert.throws(() => toUnits(value));
  }
});

test("invoice currency totals settle to cents, while stock costs retain four decimals", () => {
  assert.equal(unitsDecimal(invoiceLineAmount(1.2345, 3.3333)), "4.1100");
  assert.equal(unitsDecimal(invoiceLineAmount(19.995, 1)), "20.0000");
});

test("draft preview matches server line rounding instead of rounding only the subtotal", () => {
  const lines = [{ quantity: "0.01", unitPrice: "0.5" }, { quantity: "0.01", unitPrice: "0.5" }];
  assert.equal(invoiceDraftTotal(lines), 0.02);
  assert.equal(invoiceDraftTotal([{ quantity: "1.2345", unitPrice: "3.3333" }]), 4.11);
  assert.equal(invoiceDraftTotal([{ quantity: "2", unitPrice: "25.55" }]), 51.10);
  assert.equal(invoiceDraftTotal([{ quantity: "", unitPrice: "" }]), 0);
  assert.equal(unitsNumber(lines.reduce((sum, line) => sum + invoiceLineAmount(Number(line.quantity), Number(line.unitPrice)), 0n)), invoiceDraftTotal(lines));
});

test("calendar dates do not normalize invalid days", () => {
  assert.equal(validCalendarDate("2024-02-29"), true);
  for (const value of ["2026-02-29", "2026-02-31", "2026-13-01", "2026-10-14T00:00:00Z"]) {
    assert.equal(validCalendarDate(value), false);
  }
});

test("cent rounding handles the half-cent boundary without double rounding", () => {
  assert.equal(unitsDecimal(invoiceLineAmount(1, 0.0049)), "0.0000");
  assert.equal(unitsDecimal(invoiceLineAmount(1, 0.005)), "0.0100");
  assert.equal(unitsDecimal(invoiceLineAmount(1.2345, 3.3333)), "4.1100");
});

test("frontend draft and backend totals agree across deterministic fractional inputs", () => {
  const lines = Array.from({ length: 150 }, (_, index) => ({
    quantity: ((index + 1) / 100).toFixed(2),
    unitPrice: ((index + 101) / 100).toFixed(2),
  }));
  const backend = unitsNumber(lines.reduce((sum, line) =>
    sum + invoiceLineAmount(Number(line.quantity), Number(line.unitPrice)), 0n));
  assert.equal(invoiceDraftTotal(lines), backend);
});

test("calendar validation follows leap-century and month-length rules", () => {
  for (const value of ["2000-02-29", "2026-01-31", "2026-04-30"]) {
    assert.equal(validCalendarDate(value), true);
  }
  for (const value of ["1900-02-29", "2026-04-31", "2026-00-10", "2026-01-00"]) {
    assert.equal(validCalendarDate(value), false);
  }
});
