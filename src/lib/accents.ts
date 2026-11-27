import type { Locale } from "@/lib/i18n/dictionaries";

/**
 * The 8 preset accent colors an Owner can pick for the Client page (PRD R39).
 * Keys only: the colors themselves live in the UI. The database check on
 * `shops.accent` lists the same keys (migration 20261126090000_client_home).
 */
export const ACCENTS = ["red", "blue", "gold", "emerald", "violet", "orange", "teal", "rose"] as const;

export type Accent = (typeof ACCENTS)[number];

export const DEFAULT_ACCENT: Accent = "red";

export const ACCENT_NAMES: Record<Locale, Record<Accent, string>> = {
  en: {
    red: "Red",
    blue: "Blue",
    gold: "Gold",
    emerald: "Emerald",
    violet: "Violet",
    orange: "Orange",
    teal: "Teal",
    rose: "Rose",
  },
  es: {
    red: "Rojo",
    blue: "Azul",
    gold: "Dorado",
    emerald: "Esmeralda",
    violet: "Violeta",
    orange: "Naranja",
    teal: "Verde azulado",
    rose: "Rosa",
  },
};

export function isAccent(value: unknown): value is Accent {
  return typeof value === "string" && (ACCENTS as readonly string[]).includes(value);
}
