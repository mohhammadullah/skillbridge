import { Catch, type ArgumentsHost, type ExceptionFilter, HttpException } from "@nestjs/common";
import type { Request, Response } from "express";
import * as Sentry from "@sentry/node";

/**
 * SEC-02 (code-ready, inert by default): Sentry is initialized ONLY when
 * SENTRY_DSN is present in the server environment. Scrubbing removes
 * credentials/PII-shaped fields before anything leaves the process.
 * The operator still has to create a (free) Sentry project and set the DSN
 * per environment — see docs/ops/ERROR_MONITORING_AND_UPTIME.md.
 */

const SENSITIVE_KEY = /password|passwd|secret|token|authorization|cookie|api[-_]?key/i;

function scrubValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrubValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY.test(k) ? "[Filtered]" : scrubValue(v);
    }
    return out;
  }
  return value;
}

export function initSentryFromEnv(): boolean {
  const dsn = (process.env.SENTRY_DSN ?? "").trim();
  if (!dsn) return false;
  Sentry.init({
    dsn,
    environment: (process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? "production").trim() || "production",
    tracesSampleRate: 0,
    beforeSend(event) {
      if (event.request) {
        if (event.request.headers) {
          for (const key of Object.keys(event.request.headers)) {
            if (SENSITIVE_KEY.test(key)) event.request.headers[key] = "[Filtered]";
          }
        }
        if (event.request.data) event.request.data = scrubValue(event.request.data) as typeof event.request.data;
        if (event.request.query_string) event.request.query_string = "";
      }
      if (event.extra) event.extra = scrubValue(event.extra) as typeof event.extra;
      return event;
    },
  });
  return true;
}

export function sentryEnabled(): boolean {
  return Sentry.isInitialized();
}

/**
 * Reports only 5xx/unhandled failures to Sentry while preserving Nest's
 * default JSON error shapes. Registered only when a DSN is configured.
 */
@Catch()
export class SentryGlobalFilter implements ExceptionFilter {
  public catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    if (status >= 500) {
      try {
        Sentry.captureException(exception instanceof Error ? exception : new Error(String(exception)), {
          tags: { path: request?.url?.split("?")[0] ?? "unknown" },
        });
      } catch {
        /* never let telemetry break error responses */
      }
    }
    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      response.status(status).json(typeof body === "string" ? { statusCode: status, message: body } : body);
      return;
    }
    response.status(500).json({ statusCode: 500, message: "Internal server error" });
  }
}
