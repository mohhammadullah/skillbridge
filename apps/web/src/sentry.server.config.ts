import * as Sentry from "@sentry/nextjs";

// SEC-02: inert unless SENTRY_DSN is set server-side (see docs/ops/ERROR_MONITORING_AND_UPTIME.md).
const dsn = (process.env.SENTRY_DSN ?? "").trim();
if (dsn) {
  Sentry.init({
    dsn,
    environment: (process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? "production").trim() || "production",
    tracesSampleRate: 0,
    beforeSend(event) {
      if (event.request?.headers) {
        for (const key of Object.keys(event.request.headers)) {
          if (/password|secret|token|authorization|cookie|api[-_]?key/i.test(key)) {
            event.request.headers[key] = "[Filtered]";
          }
        }
      }
      return event;
    },
  });
}
