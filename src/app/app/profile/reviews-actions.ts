"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBookingError } from "@/server/booking-engine";
import { reviews } from "@/server/engine";

export type ReviewVisibilityResult = { ok: true } | { ok: false; code: string };

const Input = z.object({ shopId: z.uuid(), reviewId: z.uuid(), hidden: z.boolean() });

/** Hide or show one review on the Shop's page. The engine checks the caller owns the Shop. */
export async function setReviewHiddenAction(input: z.input<typeof Input>): Promise<ReviewVisibilityResult> {
  const parsed = Input.safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (!userId) return { ok: false, code: "FORBIDDEN" };
  try {
    await reviews().setReviewHidden({ userId, ...parsed.data });
    revalidatePath("/app/profile");
    return { ok: true };
  } catch (e) {
    if (isBookingError(e)) return { ok: false, code: e.code };
    console.error("set review hidden failed", e);
    return { ok: false, code: "UNKNOWN" };
  }
}
