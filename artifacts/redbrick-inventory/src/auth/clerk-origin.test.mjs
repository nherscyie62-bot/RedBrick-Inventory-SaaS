import test from "node:test";
import assert from "node:assert/strict";
import { getClerkFrontendOrigin } from "./clerk-config.ts";

test("startup hints use the configured external Clerk hostname for live and test keys", () => {
  const encoded = Buffer.from("clerk.auth.example$").toString("base64");
  for (const type of ["live", "test"]) {
    assert.equal(getClerkFrontendOrigin(`pk_${type}_${encoded}`), "https://clerk.auth.example");
  }
  assert.equal(getClerkFrontendOrigin(undefined), undefined);
  assert.equal(getClerkFrontendOrigin("pk_live_invalid"), undefined);
});
