/**
 * Error monitoring for server jobs (the outbox dispatcher, scheduled routes).
 * On only when SENTRY_DSN is set (src/instrumentation.ts initialises the SDK and scrubs
 * phones, emails and manage link tokens). Without it every call is a no-op and the SDK
 * is never loaded: the normal dev and test state.
 * The returned promise resolves once the event is flushed (at most 2 s); await it where a
 * serverless function may end right after, ignore it elsewhere. It never rejects.
 * No `server-only` import: the dispatcher is imported by the engine tests.
 */
type Tags = Record<string, string | number | boolean | null | undefined>;
type SentryModule = typeof import("@sentry/nextjs");

async function send(capture: (sentry: SentryModule) => void): Promise<void> {
  if (!process.env.SENTRY_DSN) return;
  try {
    const Sentry = await import("@sentry/nextjs");
    capture(Sentry);
    await Sentry.flush(2000);
  } catch {
    // Monitoring must never break the job it watches.
  }
}

/** `tags` are short searchable values (ids, types); `extra` holds longer detail. */
export function reportError(error: unknown, tags: Tags = {}, extra: Record<string, unknown> = {}): Promise<void> {
  return send((Sentry) => Sentry.captureException(error, { tags, extra }));
}

export function reportMessage(message: string, tags: Tags = {}, extra: Record<string, unknown> = {}): Promise<void> {
  return send((Sentry) => Sentry.captureMessage(message, { level: "error", tags, extra }));
}
