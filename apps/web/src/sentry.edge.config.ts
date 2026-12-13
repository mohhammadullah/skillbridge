// SEC-02: edge runtime intentionally carries no Sentry SDK — the middleware
// bundle stays lean (DSC-04) and server/client instrumentation covers app
// errors. This file exists only so instrumentation.ts has a stable edge hook.
export {};
