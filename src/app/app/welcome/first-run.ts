import "server-only";
import { getSql } from "@/server/db";

/**
 * Whether this Owner should land on /app/welcome now, and if so, stamp it so it happens once.
 * Tolerant on purpose: if the column isn't there yet (migration not applied) or the query
 * fails, sign-in just goes to Today as before.
 */
export async function takeFirstRun(userId: string): Promise<boolean> {
  try {
    const sql = getSql();
    const rows = await sql<{ shop_id: string }[]>`
      update public.shop_members set welcome_seen_at = now()
      where user_id = ${userId} and role = 'owner' and welcome_seen_at is null
      returning shop_id`;
    return rows.length > 0;
  } catch {
    return false;
  }
}
