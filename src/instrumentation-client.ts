/**
 * Browser error monitoring (Sentry). On only when NEXT_PUBLIC_SENTRY_DSN is set at build
 * time; without it the SDK is never downloaded. No personal data collected, no session replay (no replay integration is added),
 * 10% of navigations traced.
 */
type SentryModule = typeof import("@sentry/nextjs");

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
let sentry: SentryModule | null = null;

if (dsn) {
  void Promise.all([import("@sentry/nextjs"), import("./instrumentation-scrub")]).then(([Sentry, { scrubEvent }]) => {
    Sentry.init({
      dsn,
      environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
      // Sentry v11's replacement for sendDefaultPii: false. Collect no user, cookies, headers,
      // query strings or bodies.
      dataCollection: { userInfo: false, cookies: false, httpHeaders: false, urlQueryParams: false, httpBodies: [] },
      tracesSampleRate: 0.1,
      beforeSend: (event) => scrubEvent(event),
      beforeSendTransaction: (event) => scrubEvent(event),
      beforeBreadcrumb: (crumb) => scrubEvent(crumb),
    });
    sentry = Sentry;
  });
}

export function onRouterTransitionStart(url: string, navigationType: "push" | "replace" | "traverse") {
  sentry?.captureRouterTransitionStart(url, navigationType);
}
