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
  });
}
