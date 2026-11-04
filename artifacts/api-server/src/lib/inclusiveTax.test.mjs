import test from "node:test";
import assert from "node:assert/strict";
import { inclusiveTax } from "./inclusiveTax.ts";
import { toUnits } from "./money.ts";

test("GRA 2026 shared-base example: 1200 includes 1000 net and 200 tax", () => {
  const tax = inclusiveTax(1200);
  assert.equal(tax.netAmount, 1000);
  assert.equal(tax.getfundAmount, 25);
  assert.equal(tax.nhilAmount, 25);
  assert.equal(tax.vatAmount, 150);
  assert.equal(tax.totalTax, 200);
});

test("discount reduces the inclusive total before extracting taxes", () => {
  const tax = inclusiveTax(1200 - 120);
  assert.equal(tax.netAmount, 900);
  assert.equal(tax.getfundAmount, 22.5);
  assert.equal(tax.nhilAmount, 22.5);
  assert.equal(tax.vatAmount, 135);
  assert.equal(tax.inclusiveTotal, 1080);
});

test("small and fractional amounts reconcile exactly at database precision", () => {
  for (const total of [0, 0.0001, 0.01, 0.03, 1, 19.99, 123.4567, 249.99, 999999.99]) {
    const tax = inclusiveTax(total);
    const parts = toUnits(tax.netAmount) + toUnits(tax.getfundAmount) + toUnits(tax.nhilAmount) + toUnits(tax.vatAmount);
    assert.equal(parts, toUnits(total));
    assert.equal(toUnits(tax.totalTax), parts - toUnits(tax.netAmount));
  }
});

test("tax rates are frozen and invalid totals are rejected", () => {
  assert.equal(inclusiveTax(1200).policy, "GH-2026-INCLUSIVE-20");
  assert.throws(() => inclusiveTax(-1));
  assert.throws(() => inclusiveTax(NaN));
  assert.throws(() => inclusiveTax(Infinity));
});

test("component rounding is half-up and the net absorbs the residual", () => {
  const tax = inclusiveTax(0.0125);
  assert.equal(tax.getfundAmount, 0.0003);
  assert.equal(tax.nhilAmount, 0.0003);
  assert.equal(tax.vatAmount, 0.0016);
  assert.equal(tax.netAmount, 0.0103);
});

test("tax snapshots reconcile across a deterministic four-decimal amount range", () => {
  for (let units = 0n; units <= 10000n; units += 17n) {
    const tax = inclusiveTax(Number(units) / 10000);
    assert.equal(
      toUnits(tax.netAmount) + toUnits(tax.getfundAmount) + toUnits(tax.nhilAmount) + toUnits(tax.vatAmount),
      units,
    );
    assert.ok(tax.netAmount >= 0);
    assert.equal(tax.currency, "GHS");
    assert.deepEqual([tax.getfundRate, tax.nhilRate, tax.vatRate], ["2.5", "2.5", "15"]);
  }
});
