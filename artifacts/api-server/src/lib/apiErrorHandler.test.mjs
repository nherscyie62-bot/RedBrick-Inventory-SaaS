import assert from "node:assert/strict";
import test from "node:test";
import { apiErrorHandler } from "./apiErrorHandler.ts";

function invoke(error, headersSent = false) {
  const state = { forwarded: null, logs: [] };
  const req = { id: "qa-request", log: { error: (...args) => state.logs.push(args) } };
  const res = {
    headersSent,
    setHeader: (key, value) => { state[key] = value; },
    status(code) { state.status = code; return this; },
    json(body) { state.body = body; },
  };
  apiErrorHandler(error, req, res, (value) => { state.forwarded = value; });
  return state;
}

test("API parser errors retain their status and return safe JSON", () => {
  const state = invoke({ status: 400, type: "entity.parse.failed", body: "private input" });
  assert.equal(state.status, 400);
  assert.equal(state.body.error, "Invalid JSON request body");
  assert.equal(state.body.requestId, "qa-request");
  assert.equal(state["X-Request-Id"], "qa-request");
  assert.ok(!JSON.stringify(state).includes("private input"));
});

test("API unexpected failures hide raw error, stack and query details", () => {
  const error = new Error("private database query");
  const state = invoke(error);
  assert.equal(state.status, 500);
  assert.match(state.body.error, /temporarily unavailable/);
  assert.ok(!JSON.stringify(state).includes(error.message));
  assert.equal(invoke({ statusCode: 503 }).status, 503);
  assert.equal(invoke({ status: 200 }).status, 500);
  assert.equal(invoke({ status: 413 }).body.error, "Request body is too large");
});

test("API errors after headers are sent are forwarded without writing twice", () => {
  const error = new Error("connection interrupted");
  const state = invoke(error, true);
  assert.equal(state.forwarded, error);
  assert.equal(state.body, undefined);
  assert.equal(state.logs.length, 0);
});
