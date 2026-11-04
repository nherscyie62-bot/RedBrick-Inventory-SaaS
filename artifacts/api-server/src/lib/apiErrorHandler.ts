import { randomUUID } from "node:crypto";
import type { ErrorRequestHandler } from "express";

export const apiErrorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const candidate = error && typeof error === "object" ? error : {};
  const requestedStatus = candidate.status ?? candidate.statusCode;
  const status = Number.isInteger(requestedStatus) && requestedStatus >= 400 && requestedStatus <= 599
    ? requestedStatus : 500;
  const requestId = String(req.id ?? randomUUID());
  const message = status === 400 && candidate.type === "entity.parse.failed"
    ? "Invalid JSON request body"
    : status === 413 ? "Request body is too large"
    : status >= 500 ? "Service temporarily unavailable. Please try again."
    : "The request could not be processed";
  // Do not log raw errors: database errors can contain queries and customer data.
  req.log.error({ requestId, status }, "API request failed");
  res.setHeader("X-Request-Id", requestId);
  res.status(status).json({ error: message, requestId });
};
