"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBookingError } from "@/server/booking-engine";
import { toLocal } from "@/server/booking-engine/time";
import { bookingEngine, shopAdmin } from "@/server/engine";

export type ClosedDayResult = { ok: true } | { ok: false; code: string };

const Input = z.object({ shopId: z.uuid(), date: z.iso.date() });

async function run(
  input: z.input<typeof Input>,
  label: string,
  fn: (userId: string, shopId: string, date: string) => Promise<void>,
): Promise<ClosedDayResult> {
  const parsed = Input.safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  const { shopId, date } = parsed.data;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (!userId) return { ok: false, code: "FORBIDDEN" };
  try {
    await fn(userId, shopId, date);
    return { ok: true };
  } catch (e) {
    if (isBookingError(e)) return { ok: false, code: e.code };
    console.error(`${label} failed`, e);
    return { ok: false, code: "UNKNOWN" };
  }
}

/** Close the Shop for one New York calendar day (today or later). Refused over live Bookings (DAY_HAS_BOOKINGS). */
export async function addClosedDayAction(input: z.input<typeof Input>): Promise<ClosedDayResult> {
  const parsed = Input.safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  const supabase = await createClient();
  const { data: shop } = await supabase.from("shops").select("timezone").eq("id", parsed.data.shopId).maybeSingle<{ timezone: string }>();
  if (!shop) return { ok: false, code: "FORBIDDEN" };
  if (parsed.data.date < toLocal(new Date(), shop.timezone).date) return { ok: false, code: "DAY_PAST" };
  return run(input, "add closed day", (userId, shopId, date) => bookingEngine().addShopClosedDay({ userId, shopId, date }));
}

/** Open the Shop again on a closed day. */
export async function removeClosedDayAction(input: z.input<typeof Input>): Promise<ClosedDayResult> {
  return run(input, "remove closed day", (userId, shopId, date) => shopAdmin().removeShopClosedDay({ userId, shopId, date }));
}
