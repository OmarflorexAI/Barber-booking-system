import { describe, expect, it } from "vitest";
import { summarizeDay, type DaySummaryRow } from "@/app/app/day/summary";

const row = (over: Partial<DaySummaryRow> = {}): DaySummaryRow => ({
  status: "confirmed",
  priceCents: 3000,
  paidWith: null,
  paidOnline: false,
  ...over,
});

describe("summarizeDay", () => {
  it("is all zeros for an empty day", () => {
    expect(summarizeDay([])).toEqual({
      total: 0,
      confirmed: 0,
      pending: 0,
      cancelled: 0,
      earned: { cash: 0, zelle: 0, card: 0, totalCents: 0 },
      doneWithoutMethod: 0,
    });
  });

  it("counts tiles: total excludes cancelled; confirmed includes Done; pending is pending_payment", () => {
    const s = summarizeDay([
      row({ status: "confirmed" }),
      row({ status: "arrived", paidWith: "cash" }),
      row({ status: "pending_payment" }),
      row({ status: "no_show" }),
      row({ status: "cancelled" }),
      row({ status: "cancelled" }),
    ]);
    expect(s.total).toBe(4);
    expect(s.confirmed).toBe(2);
    expect(s.pending).toBe(1);
    expect(s.cancelled).toBe(2);
  });

  it("adds Done rows under their method", () => {
    const s = summarizeDay([
      row({ status: "arrived", paidWith: "cash", priceCents: 2500 }),
      row({ status: "arrived", paidWith: "cash", priceCents: 3000 }),
      row({ status: "arrived", paidWith: "zelle", priceCents: 4000 }),
      row({ status: "arrived", paidWith: "card", priceCents: 3500 }),
    ]);
    expect(s.earned).toEqual({ cash: 5500, zelle: 4000, card: 3500, totalCents: 13000 });
    expect(s.doneWithoutMethod).toBe(0);
  });

  it("counts an online-paid row as card before it is Done", () => {
    const s = summarizeDay([row({ status: "confirmed", paidOnline: true, priceCents: 4500 })]);
    expect(s.earned).toEqual({ cash: 0, zelle: 0, card: 4500, totalCents: 4500 });
  });

  it("counts an online-paid Done row once", () => {
    const s = summarizeDay([row({ status: "arrived", paidOnline: true, paidWith: "card", priceCents: 4500 })]);
    expect(s.earned).toEqual({ cash: 0, zelle: 0, card: 4500, totalCents: 4500 });
    expect(s.doneWithoutMethod).toBe(0);
  });

  it("does not count cancelled, no-show, upcoming unpaid, pending or refunded rows", () => {
    const s = summarizeDay([
      row({ status: "cancelled", paidOnline: true }),
      row({ status: "no_show" }),
      row({ status: "confirmed" }),
      row({ status: "pending_payment" }),
      // Refunded: payment_status 'refunded', so not paidOnline.
      row({ status: "cancelled", paidOnline: false }),
    ]);
    expect(s.earned.totalCents).toBe(0);
  });

  it("flags Done rows with no method that were not paid online", () => {
    const s = summarizeDay([
      row({ status: "arrived" }),
      row({ status: "arrived" }),
      row({ status: "arrived", paidOnline: true }),
      row({ status: "confirmed" }),
    ]);
    expect(s.doneWithoutMethod).toBe(2);
    expect(s.earned.card).toBe(3000);
  });
});
