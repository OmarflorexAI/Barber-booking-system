import "server-only";
import type { NewShop } from "./platform-admin";
import { ownerInvites } from "./platform-admin/app";

/**
 * Install visit: create the Owner's login (by email), the whole Shop, and send the Owner the
 * "Your shop is ready" email. Kept as the old entry point; the work is in platform-admin/invites.
 */
export async function onboardShop(args: Omit<NewShop, "ownerUserId"> & { ownerEmail: string; ownerName?: string | null }) {
  return ownerInvites().inviteOwner(args);
}
