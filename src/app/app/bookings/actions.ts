"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBookingError } from "@/server/booking-engine";
import { drainSoon } from "@/server/drain-soon";
import { bookingEngine } from "@/server/engine";

export type NewBookingResult = { ok: true } | { ok: false; code: string };
export type StaffSlot = { startsAt: string; time: string; barberIds: string[] };
export type StaffSlotsResult = { ok: true; slots: StaffSlot[] } | { ok: false; code: string };

async function currentUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

const Id = z.uuid();
const Phone = z.string().trim().max(40);
const Name = z.string().trim().max(200);

const PhoneBooking = z.strictObject({
  kind: z.literal("booking"),
  shopId: Id,
  serviceId: Id,
  barberId: z.union([z.literal("any"), Id]),
  startsAt: z.iso.datetime(),
  name: Name.min(1),
  phone: Phone.min(1),
  note: z.string().max(400),
  locale: z.enum(["en", "es"]),
});

const WalkIn = z.strictObject({
  kind: z.literal("walk_in"),
  shopId: Id,
  serviceId: Id,
  barberId: Id,
  name: Name,
  phone: Phone,
});

const Input = z.discriminatedUnion("kind", [PhoneBooking, WalkIn]);

const SlotsQuery = z.strictObject({
  shopId: Id,
  serviceId: Id,
  barberId: z.union([z.literal("any"), Id]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

/**
 * Free times for the staff pickers (New booking, Move): the staff window (from now up to a
 * year ahead) instead of the Client's 30 minutes to 30 days. The engine checks the signed-in
 * user is staff of this Shop; the public /api/availability stays on Client rules.
 */
export async function staffSlotsAction(raw: z.input<typeof SlotsQuery>): Promise<StaffSlotsResult> {
  const parsed = SlotsQuery.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  const userId = await currentUserId();
  if (!userId) return { ok: false, code: "FORBIDDEN" };
  try {
    const r = await bookingEngine().getAvailability({ ...parsed.data, now: new Date(), staffUserId: userId });
    return { ok: true, slots: r.slots };
  } catch (e) {
    if (isBookingError(e)) return { ok: false, code: e.code };
    console.error("staff slots failed", e);
    return { ok: false, code: "UNKNOWN" };
  }
}

/**
 * Bookings → New booking. A call becomes a confirmed Booking (the Client gets the usual
 * confirmation through the outbox); a Walk-in starts now, with the Client's name and phone
 * when they were given. The engine checks this person may book for that Barber.
 */
export async function createNewBookingAction(raw: z.input<typeof Input>): Promise<NewBookingResult> {
  const parsed = Input.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  const userId = await currentUserId();
  if (!userId) return { ok: false, code: "FORBIDDEN" };
  const v = parsed.data;
  const now = new Date();
  try {
    if (v.kind === "booking") {
      await bookingEngine().createBooking({
        shopId: v.shopId,
        serviceId: v.serviceId,
        barberId: v.barberId,
        startsAt: new Date(v.startsAt),
        client: { name: v.name, phone: v.phone },
        paymentMethod: "in_person",
        locale: v.locale,
        note: v.note,
        bookedBy: userId,
        now,
      });
      drainSoon();
      return { ok: true };
    }
    const hasClient = v.name !== "" || v.phone !== "";
    if (hasClient && (v.name === "" || v.phone === "")) return { ok: false, code: "INVALID_INPUT" };
    await bookingEngine().logWalkIn({
      userId,
      shopId: v.shopId,
      barberId: v.barberId,
      serviceId: v.serviceId,
      client: hasClient ? { name: v.name, phone: v.phone } : null,
      now,
    });
    drainSoon();
    return { ok: true };
  } catch (e) {
    if (isBookingError(e)) return { ok: false, code: e.code };
    console.error("new booking failed", e);
    return { ok: false, code: "UNKNOWN" };
  }
}
