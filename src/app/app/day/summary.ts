import type { DayRow } from "./types";

export type DaySummaryRow = Pick<DayRow, "status" | "priceCents" | "paidWith" | "paidOnline">;

export type DaySummary = {
  /** Every row that is not cancelled (Bookings and Walk-ins, any other status). */
  total: number;
  /** Confirmed or Done (arrived). */
  confirmed: number;
  /** Waiting for an online payment. */
  pending: number;
  cancelled: number;
  /** Money in, in cents, by method. Each row counts at most once. */
  earned: { cash: number; zelle: number; card: number; totalCents: number };
  /** Done rows with no payment method recorded (and not paid online). */
  doneWithoutMethod: number;
};

/**
 * The Owner Home tiles and the "Earned today" card for one day.
 * A row paid online counts as card as soon as the money is in (even before it is Done);
 * a Done row counts under its recorded method; nothing else counts. Refunded rows are
 * not paid online, so they never count.
 */
export function summarizeDay(rows: readonly DaySummaryRow[]): DaySummary {
  const s: DaySummary = {
    total: 0,
    confirmed: 0,
    pending: 0,
    cancelled: 0,
    earned: { cash: 0, zelle: 0, card: 0, totalCents: 0 },
    doneWithoutMethod: 0,
  };
  for (const r of rows) {
    if (r.status === "cancelled") {
      s.cancelled += 1;
      continue;
    }
    s.total += 1;
    if (r.status === "confirmed" || r.status === "arrived") s.confirmed += 1;
    if (r.status === "pending_payment") s.pending += 1;

    const method = r.paidOnline ? "card" : r.status === "arrived" ? r.paidWith : null;
    if (method) {
      s.earned[method] += r.priceCents;
      s.earned.totalCents += r.priceCents;
    } else if (r.status === "arrived") {
      s.doneWithoutMethod += 1;
    }
  }
  return s;
}
