"use server";

import { z } from "zod";
import { isBookingError } from "@/server/booking-engine";
import { reviews } from "@/server/engine";
import { REVIEW_BODY_MAX } from "@/server/reviews";

export type ReviewResult = { ok: true } | { ok: false; code: string };

const Token = z.string().min(20).max(100);
const Input = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().max(REVIEW_BODY_MAX),
});

/** Leave the one review this visit allows. The manage token is the Client's only key; the engine checks eligibility. */
export async function leaveReviewAction(token: string, rating: number, body: string): Promise<ReviewResult> {
  if (!Token.safeParse(token).success) return { ok: false, code: "NOT_FOUND" };
  const parsed = Input.safeParse({ rating, body });
  if (!parsed.success) return { ok: false, code: "REVIEW_INVALID" };
  try {
    await reviews().leaveReview({ token, ...parsed.data, now: new Date() });
    return { ok: true };
  } catch (e) {
    if (isBookingError(e)) return { ok: false, code: e.code };
    console.error("review failed", e);
    return { ok: false, code: "UNKNOWN" };
  }
}
