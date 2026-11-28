"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBookingError } from "@/server/booking-engine";
import { shopAdmin } from "@/server/engine";

export type AlertsResult = { ok: true } | { ok: false; code: string };

const Input = z.object({
  shopId: z.uuid(),
  barberId: z.uuid(),
  channel: z.enum(["email", "sms"]),
  locale: z.enum(["en", "es"]),
});

/**
 * Save how a Barber gets Booking alerts: Email or Text (simplified flow R32). The engine checks
 * the caller owns the Shop and that the Barber has a phone for Text (INVALID_INPUT without one).
 */
export async function setAlertChannelAction(input: z.input<typeof Input>): Promise<AlertsResult> {
  const parsed = Input.safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (!userId) return { ok: false, code: "FORBIDDEN" };
  try {
    await shopAdmin().setBarberAlertChannel({ userId, ...parsed.data });
    return { ok: true };
  } catch (e) {
    if (isBookingError(e)) return { ok: false, code: e.code };
    console.error("set barber alert channel failed", e);
    return { ok: false, code: "UNKNOWN" };
  }
}
