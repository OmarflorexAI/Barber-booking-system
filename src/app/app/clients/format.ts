import type { Locale } from "@/lib/i18n/dictionaries";

const TZ = "America/New_York";

/** "Nov 27, 2026" in the Shop's time zone. */
export function visitDate(d: Date, locale: Locale) {
  return d.toLocaleDateString(locale === "es" ? "es-US" : "en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" });
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
