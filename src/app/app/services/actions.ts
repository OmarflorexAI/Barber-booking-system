"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBookingError } from "@/server/booking-engine";
import { shopAdmin } from "@/server/engine";

export type HaircutResult = { ok: true; serviceId?: string } | { ok: false; code: string };

const SaveInput = z.object({
  shopId: z.uuid(),
  serviceId: z.uuid().optional(),
  nameEn: z.string().trim().min(1).max(80),
  nameEs: z.string().trim().max(80),
  durationMin: z.number().int().min(15).max(240).refine((n) => n % 15 === 0),
  bufferMin: z.number().int().min(0).max(120),
  descriptionEn: z.string().max(300),
  descriptionEs: z.string().max(300),
  photoUrl: z.string().max(500).startsWith("https://").nullable(),
  active: z.boolean(),
  priceCents: z.number().int().min(0).max(1_000_000).nullable(),
  barberIds: z.array(z.uuid()).max(50),
});

async function run(label: string, fn: (userId: string) => Promise<HaircutResult>): Promise<HaircutResult> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const uid = data.user?.id;
  if (!uid) return { ok: false, code: "FORBIDDEN" };
  try {
    return await fn(uid);
  } catch (e) {
    if (isBookingError(e)) return { ok: false, code: e.code };
    console.error(`${label} failed`, e);
    return { ok: false, code: "UNKNOWN" };
  }
}

/**
 * Add or edit a haircut in one engine call: details, shown or hidden, the one Shop price
 * (null keeps each Barber's own) and which Barbers do it. The engine checks the Owner.
 */
export async function saveHaircutAction(input: z.input<typeof SaveInput>): Promise<HaircutResult> {
  const parsed = SaveInput.safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  return run("save haircut", async (uid) => {
    const { serviceId } = await shopAdmin().saveHaircut({ userId: uid, ...parsed.data });
    return { ok: true, serviceId };
  });
}

/** Save the order Clients see. The list must be every shown haircut, once. */
export async function reorderHaircutsAction(shopId: string, serviceIds: string[]): Promise<HaircutResult> {
  if (!z.object({ shopId: z.uuid(), serviceIds: z.array(z.uuid()).min(1).max(100) }).safeParse({ shopId, serviceIds }).success) {
    return { ok: false, code: "INVALID_INPUT" };
  }
  return run("reorder haircuts", async (uid) => {
    await shopAdmin().reorderServices({ userId: uid, shopId, serviceIds });
    return { ok: true };
  });
}
