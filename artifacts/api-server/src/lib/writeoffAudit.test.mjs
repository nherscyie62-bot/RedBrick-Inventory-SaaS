import assert from "node:assert/strict";
import test from "node:test";
import { writeoffAuditLines } from "./writeoffAudit.ts";

test("write-off audit quantities are JSON-safe and preserve four-decimal precision", () => {
  const lines = [
    { productId: "qa-one", inventoryCondition: "sellable", quantity: 12501n },
    { productId: "qa-two", inventoryCondition: "defective", quantity: 10000n },
  ];
  assert.throws(() => JSON.stringify(lines), /BigInt/);
  const stored = JSON.parse(JSON.stringify(writeoffAuditLines(lines)));
  assert.deepEqual(stored, [
    { productId: "qa-one", inventoryCondition: "sellable", quantity: "1.2501" },
    { productId: "qa-two", inventoryCondition: "defective", quantity: "1.0000" },
  ]);
  assert.equal(lines[0].quantity, 12501n);
});
