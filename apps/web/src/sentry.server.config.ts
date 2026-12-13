import * as Sentry from "@sentry/nextjs";

// SEC-02: inert unless SENTRY_DSN is set server-side (see docs/ops/ERROR_MONITORING_AND_UPTIME.md).
const dsn = (process.env.SENTRY_DSN ?? "").trim();
if (dsn) {
  Sentry.init({
    dsn,
    environment: (process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? "production").trim() || "production",
    tracesSampleRate: 0,
    beforeSend(event) {
      const sensitive = /password|secret|token|authorization|cookie|api[-_]?key/i;
      const scrub = (value: unknown): unknown => {
        if (Array.isArray(value)) return value.map(scrub);
        if (value && typeof value === "object") {
          const out: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            out[k] = sensitive.test(k) ? "[Filtered]" : scrub(v);
          }
          return out;
        }
        return value;
      };
      if (event.request) {
        if (event.request.headers) {
          for (const key of Object.keys(event.request.headers)) {
            if (sensitive.test(key)) event.request.headers[key] = "[Filtered]";
          }
        }
        if (event.request.data) event.request.data = scrub(event.request.data) as typeof event.request.data;
        event.request.query_string = "";
      }
      if (event.extra) event.extra = scrub(event.extra) as typeof event.extra;
      return event;
    },
  });
}
