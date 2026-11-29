"use server";

import { z } from "zod";
import { normalizePhone } from "@/lib/phone";
import { createClient } from "@/lib/supabase/server";
import { isBookingError } from "@/server/booking-engine";
import { ownerInvites } from "@/server/platform-admin/app";
import { loadStaff } from "../app/_shell/staff";

/**
 * Platform admin actions behind /admin (decision 3, 2026-11-28). Who is asking comes from the
 * session; the engine checks again that they are a Platform admin.
 */

export type AdminResult = { ok: true; ownerEmail: string; emailed: boolean; name?: string } | { ok: false; code: string };

/** The starting week for every Barber: Tuesday to Saturday, 9 AM to 7 PM. The Owner edits it later. */
const START_WEEK = [2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "09:00", end: "19:00" }));
const MAX_BARBERS = 6;

async function adminId(): Promise<string | null> {
  const staff = await loadStaff(await createClient());
  return staff?.isPlatformAdmin ? staff.userId : null;
}

function failure(e: unknown, what: string): AdminResult {
  if (isBookingError(e)) {
    if (e.code === "INVALID_EMAIL" && e.details?.reason === "in_use") return { ok: false, code: "EMAIL_IN_USE" };
    return { ok: false, code: e.code };
  }
  console.error(`[admin] ${what} failed`, e instanceof Error ? e.message : e);
  return { ok: false, code: "UNKNOWN" };
}

const NewShopInput = z.object({
  name: z.string().trim().min(1).max(80),
  slug: z.string().trim().min(3).max(40),
  ownerEmail: z.string().trim().min(3).max(254),
  ownerName: z.string().trim().max(80),
  phone: z.string().trim().max(40),
  address: z.string().trim().max(200),
  ownerCutsHair: z.boolean(),
  barbers: z.array(z.string().trim().max(40)).max(MAX_BARBERS),
  priceDollars: z.number().min(0).max(1000),
  manualBookingMinutes: z.number().int().min(0).max(60),
});

export async function createShopAction(input: z.input<typeof NewShopInput>): Promise<AdminResult> {
  const parsed = NewShopInput.safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  const d = parsed.data;
  if (d.phone && !normalizePhone(d.phone)) return { ok: false, code: "PHONE_INVALID" };
  const userId = await adminId();
  if (!userId) return { ok: false, code: "FORBIDDEN" };

  const ownerName = d.ownerName || null;
  if (d.ownerCutsHair && !ownerName) return { ok: false, code: "OWNER_NAME_REQUIRED" };
  try {
    const r = await ownerInvites().inviteOwner({
      userId,
      slug: d.slug,
      name: d.name,
      phone: d.phone || null,
      address: d.address || null,
      manualBookingMinutes: d.manualBookingMinutes,
      ownerEmail: d.ownerEmail,
      ownerName,
      ownerBarberName: d.ownerCutsHair ? ownerName : null,
      barbers: d.barbers.filter(Boolean),
      services: [{ nameEn: "Haircut", nameEs: "Corte", durationMin: 30, priceCents: Math.round(d.priceDollars * 100) }],
      weeklyHours: START_WEEK,
    });
    return { ok: true, ownerEmail: r.ownerEmail, emailed: r.emailed, name: d.name };
  } catch (e) {
    return failure(e, "create shop");
  }
}

const ShopId = z.uuid();

export async function resendInviteAction(shopId: string): Promise<AdminResult> {
  if (!ShopId.safeParse(shopId).success) return { ok: false, code: "NOT_FOUND" };
  const userId = await adminId();
  if (!userId) return { ok: false, code: "FORBIDDEN" };
  try {
    return { ok: true, ...(await ownerInvites().resendOwnerInvite({ userId, shopId })) };
  } catch (e) {
    return failure(e, "resend invite");
  }
}

export async function changeOwnerEmailAction(shopId: string, newEmail: string): Promise<AdminResult> {
  if (!ShopId.safeParse(shopId).success) return { ok: false, code: "NOT_FOUND" };
  if (typeof newEmail !== "string" || newEmail.length > 254) return { ok: false, code: "INVALID_EMAIL" };
  const userId = await adminId();
  if (!userId) return { ok: false, code: "FORBIDDEN" };
  try {
    return { ok: true, ...(await ownerInvites().changeOwnerEmail({ userId, shopId, newEmail })) };
  } catch (e) {
    return failure(e, "change owner email");
  }
}
