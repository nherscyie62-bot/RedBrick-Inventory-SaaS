import assert from "node:assert/strict";
import test from "node:test";
import { historicalReturnCostUnits } from "./returnValuation.ts";
import { unitsNumber } from "./money.ts";

test("a customer return preserves the posted GHS 100 historical unit cost", () => {
  const returnedCost = historicalReturnCostUnits([{ quantity: 2, unitCost: 100 }]);
  assert.equal(unitsNumber(returnedCost), 100);
});

test("missing historical stock-out costs retain the zero-cost fallback", () => {
  assert.equal(historicalReturnCostUnits([]), 0n);
});

test("historical return cost weights fractional quantities, not sale prices", () => {
  assert.equal(unitsNumber(historicalReturnCostUnits([
    { quantity: 0.5, unitCost: 100 },
    { quantity: 1.5, unitCost: 200 },
  ])), 175);
});

test("historical return cost preserves four decimals and rounds half up", () => {
  assert.equal(unitsNumber(historicalReturnCostUnits([
    { quantity: 1, unitCost: 10.1234 },
    { quantity: 1, unitCost: 10.1236 },
  ])), 10.1235);
  assert.equal(unitsNumber(historicalReturnCostUnits([
    { quantity: 1, unitCost: 0.0001 },
    { quantity: 1, unitCost: 0.0002 },
  ])), 0.0002);
});
