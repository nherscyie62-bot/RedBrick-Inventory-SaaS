import assert from "node:assert/strict";
import { test } from "node:test";
import { searchReturnRecords } from "../lib/returnSearch.ts";

const records = [
  {
    id: "return-1", number: "RET-001", invoiceNumber: "INV-101",
    customerName: "North Market", warehouseName: "Accra", returnDate: "2026-11-12",
    reason: "damaged", notes: "Seal was open",
    lines: [{ productName: "Frozen Chicken Wings", disposition: "defective" }],
  },
  {
    id: "return-2", number: "RET-002", invoiceNumber: "INV-102",
    customerName: "Coastal Foods", warehouseName: "Tema", returnDate: "2026-11-13",
    reason: "wrong_item", notes: "",
    lines: [{ productName: "Tilapia", disposition: "resellable" }],
  },
];

test("return search matches references, customers, reasons, notes and returned items", () => {
  for (const query of ["ret-001", "INV-102", "north market", "damaged", "open", "chicken wings", "defective"]) {
    assert.equal(searchReturnRecords(records, query).length, 1, query);
  }
  assert.equal(searchReturnRecords(records, "Chicken")[0].matchingItem, "Frozen Chicken Wings");
});

test("return search trims and ignores case and rejects short or blank queries", () => {
  assert.equal(searchReturnRecords(records, "  RET-001  ")[0].record.id, "return-1");
  assert.deepEqual(searchReturnRecords(records, "r"), []);
  assert.deepEqual(searchReturnRecords(records, "   "), []);
});

test("return search caps results and never mutates source records", () => {
  const snapshot = structuredClone(records);
  assert.equal(searchReturnRecords(records, "ret", 1).length, 1);
  assert.deepEqual(records, snapshot);
});
