"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { cleanNote, isBookingError, NOTE_MAX } from "@/server/booking-engine";
import { drainSoon } from "@/server/drain-soon";
import { bookingEngine } from "@/server/engine";
import { payments } from "@/server/senders";
import { verifyTurnstile } from "@/server/turnstile";

const Input = z.object({
  shopId: z.uuid(),
  serviceId: z.uuid(),
  barberId: z.union([z.literal("any"), z.uuid()]),
  startsAt: z.iso.datetime(),
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().min(7).max(25),
  // Optional: empty means no emails. The engine checks it again and lowercases it.
  email: z.string().trim().max(254).pipe(z.union([z.literal(""), z.email()])).optional(),
  paymentMethod: z.enum(["in_person", "online"]),
  locale: z.enum(["en", "es"]).default("en"),
  turnstileToken: z.string().optional(),
  // The Client's note (R14). Loose here; the engine cleans it and holds the 200 limit.
  note: z.string().max(2000).optional(),
});

export type CreateBookingResult =
  | { ok: true; manageToken: string; barberId: string; startsAt: string; priceCents: number; checkoutUrl?: string }
  | { ok: false; code: string };

/** The public booking form. Holds no rules itself: it checks the bot test and asks the engine. */
export async function createBookingAction(raw: z.input<typeof Input>): Promise<CreateBookingResult> {
  const parsed = Input.safeParse(raw);
  if (!parsed.success) {
    const emailBad = parsed.error.issues.some((i) => i.path[0] === "email");
    const noteBad = parsed.error.issues.some((i) => i.path[0] === "note");
    return { ok: false, code: emailBad ? "INVALID_EMAIL" : noteBad ? "NOTE_TOO_LONG" : "INVALID_INPUT" };
  }
  const input = parsed.data;
  // The engine says INVALID_INPUT for a long note too; name it so the Client knows what to fix.
  if (cleanNote(input.note).length > NOTE_MAX) return { ok: false, code: "NOTE_TOO_LONG" };

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  if (!(await verifyTurnstile(input.turnstileToken, ip))) return { ok: false, code: "BOT_CHECK" };

  try {
    const { booking, manageToken } = await bookingEngine().createBooking({
      shopId: input.shopId,
      serviceId: input.serviceId,
      barberId: input.barberId,
      startsAt: new Date(input.startsAt),
      client: { name: input.name, phone: input.phone, email: input.email || null },
      paymentMethod: input.paymentMethod,
      locale: input.locale,
      note: input.note,
      now: new Date(),
    });
    drainSoon({ shopIds: [input.shopId] });
    // An online Booking is only held: send the Client to pay. If that fails, the manage
    // link still has a "Pay now" button for the rest of the hold.
    let checkoutUrl: string | undefined;
    if (input.paymentMethod === "online") {
      try {
        checkoutUrl = (await payments()?.startCheckout({ bookingId: booking.id, manageToken }))?.url;
      } catch (e) {
        console.error("startCheckout failed", e);
      }
    }
    return {
      ok: true,
      checkoutUrl,
      manageToken,
      barberId: booking.barberId,
      startsAt: booking.startsAt.toISOString(),
      priceCents: booking.priceCents,
    };
  } catch (e) {
    if (isBookingError(e)) return { ok: false, code: e.code };
    console.error("createBooking failed", e);
    return { ok: false, code: "UNKNOWN" };
  }
}
