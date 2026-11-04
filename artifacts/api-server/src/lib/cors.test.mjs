import test from "node:test";
import assert from "node:assert/strict";
import { allowedCorsOrigins } from "./cors.ts";

test("production requires explicit CORS origins and accepts multiple frontend origins", () => {
  assert.throws(() => allowedCorsOrigins(undefined, true), /required/);
  assert.deepEqual(allowedCorsOrigins("https://malo.example, https://admin.malo.example", true), ["https://malo.example", "https://admin.malo.example"]);
  assert.deepEqual(allowedCorsOrigins(undefined, false), []);
  for (const value of ["*", "https://malo.example/path", "https://malo.example/", "https://user:password@malo.example"]) {
    assert.throws(() => allowedCorsOrigins(value, true));
  }
});
