/**
 * Server and edge error monitoring (Sentry). On only when SENTRY_DSN is set; without it
 * the SDK is never loaded and onRequestError does nothing (normal in dev and tests).
 * No personal data collected, no session replay (no replay integration is added), 10% of requests traced.
 */
type SentryModule = typeof import("@sentry/nextjs");

let sentry: SentryModule | null = null;

export async function register() {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  const [Sentry, { scrubEvent }] = await Promise.all([import("@sentry/nextjs"), import("./instrumentation-scrub")]);
  Sentry.init({
    dsn,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    // Sentry v11's replacement for sendDefaultPii: false. Collect no user, cookies, headers,
    // query strings or bodies.
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, urlQueryParams: false, httpBodies: [] },
    tracesSampleRate: 0.1,
    beforeSend: (event) => scrubEvent(event),
    beforeSendTransaction: (event) => scrubEvent(event),
    beforeBreadcrumb: (crumb) => scrubEvent(crumb),
  });
  sentry = Sentry;
}

/** Errors thrown while rendering pages, route handlers, server actions and the proxy. */
export async function onRequestError(...args: Parameters<SentryModule["captureRequestError"]>) {
  await sentry?.captureRequestError(...args);
}
