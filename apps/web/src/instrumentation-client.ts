// SEC-02 (Next 15 instrumentation-client convention): inert unless
// NEXT_PUBLIC_SENTRY_DSN is set. The SDK is imported lazily so environments
// without a DSN pay no client bundle cost (DSC-04). DSNs are public
// project identifiers, not secrets, but remain env-configured per environment.
const dsn = (process.env.NEXT_PUBLIC_SENTRY_DSN ?? "").trim();
if (dsn) {
  void import("@sentry/nextjs").then((Sentry) => {
    Sentry.init({
      dsn,
      environment: (process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? "").trim() || undefined,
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
  });
}
