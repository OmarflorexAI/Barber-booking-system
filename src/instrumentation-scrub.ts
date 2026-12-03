/**
 * Strips personal data from error-monitoring events before they leave the app.
 * Clients' phone numbers and emails are personal data, and a manage link token
 * (/m/<token>) works like a password, so none of them may reach the monitoring service.
 * Shared by the server, edge and browser setups (no server-only imports).
 */

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// E.164 (+17185550000) and US shapes: (718) 555-0000, 718.555.0000, 1-718-555-0000.
const PHONE = /\+\d{10,15}\b|\b(?:1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
const MANAGE_LINK = /\/m\/[^/?#\s"']+/g;

export function scrubText(text: string): string {
  return text.replace(EMAIL, "[email]").replace(MANAGE_LINK, "/m/[token]").replace(PHONE, "[phone]");
}

/** Rewrites every string inside the event in place (bounded depth, cycles skipped). */
export function scrubEvent<T>(event: T): T {
  const seen = new WeakSet<object>();
  const walk = (value: unknown, depth: number): unknown => {
    if (typeof value === "string") return scrubText(value);
    if (!value || typeof value !== "object" || depth > 12 || seen.has(value)) return value;
    seen.add(value);
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) value[i] = walk(value[i], depth + 1);
    } else {
      const obj = value as Record<string, unknown>;
      for (const key of Object.keys(obj)) obj[key] = walk(obj[key], depth + 1);
    }
    return value;
  };
  return walk(event, 0) as T;
}
