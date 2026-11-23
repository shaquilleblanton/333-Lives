import type { NextFunction, Request, Response } from "express";
import * as Sentry from "@sentry/node";

import { logger } from "../lib/logger";
import { HttpError } from "../lib/params";
import { redactTelemetry } from "../lib/telemetry";

/**
 * Global Express error handler — must be registered last (4-arg signature).
 *
 * Guarantees every unhandled error reaches the client as JSON regardless of
 * what the route threw. Without this, Express falls back to its built-in HTML
 * error page which the mobile JSON client cannot parse.
 */
export function globalErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
): void {
  if (res.headersSent) return;

  const parserStatus = (err as { status?: unknown })?.status;
  const status = err instanceof HttpError ? err.status :
    typeof parserStatus === "number" && parserStatus >= 400 && parserStatus < 500 ? parserStatus : 500;
  const message =
    status >= 500 ? "Something went wrong. Please try again." :
    err instanceof Error ? err.message : "Invalid request";

  if (status >= 500) {
    Sentry.captureException(err, (scope) => {
      scope.addEventProcessor((event) => {
        if (event.request) event.request = { ...event.request, url: event.request.url?.split("?")[0], query_string: undefined };
        return redactTelemetry(event);
      });
      return scope;
    });
    logger.error(
      { err, method: req.method, url: req.url.split("?")[0] },
      "Unhandled server error",
    );
  } else {
    logger.warn(
      { err, method: req.method, url: req.url.split("?")[0] },
      "Client error",
    );
  }

  res.status(status).json({ error: message });
}
