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
