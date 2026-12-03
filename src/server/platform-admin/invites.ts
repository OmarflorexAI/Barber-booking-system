import type { Sql } from "postgres";
import type { EmailProvider } from "@/server/alerts";
import { requirePlatformAdmin } from "@/server/booking-engine/access";
import { BookingError, forbidden, notFound, slugTaken } from "@/server/booking-engine/errors";
import { checkNewShop, createPlatformAdmin, type NewShop } from "./index";
import { renderOwnerInvite } from "./invite-email";

/**
 * Inviting a Shop's Owner (decision 3, 2026-11-28): public sign-up is off, so our team
 * creates the Shop at the setup visit and the Owner gets a "Your shop is ready" email with a
 * sign-in link. Admins can send it again and change the Owner's email. Platform admins only.
 *
 * The login is a Supabase auth user; `logins` is the admin API (service role) in the app
 * and a fake in tests. The email goes straight out (not through the outbox): this is not a
 * Booking change, and the admin sees at once whether it was sent.
 */

/** The part of the Supabase admin API this needs. */
export type LoginAdmin = {
  /** The login for this email, created (no password, email confirmed) when there is none. */
  findOrCreate(email: string, name: string | null): Promise<{ id: string; created: boolean }>;
  /** Give an existing login a new email (confirmed, no message from Supabase). */
  updateEmail(userId: string, email: string): Promise<void>;
};

export type InviteConfig = { siteUrl: string };

export type InviteResult = { shopId: string; slug: string; ownerEmail: string; emailed: boolean };

export type ShopOwner = { shopId: string; ownerUserId: string; email: string; name: string | null };

type AdminActor = { userId: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The login's name comes from user_metadata, which the person can set themselves: one line,
 * at most 80 characters, before it goes into an email (the HTML is escaped as well).
 */
const cleanName = (name: string | null) => name?.replace(/\s+/g, " ").trim().slice(0, 80) || null;

/** Trimmed, lowercased email, or INVALID_EMAIL. */
export function checkEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) throw new BookingError("INVALID_EMAIL", "That email doesn't look right.");
  return email;
}

/** Another login already has this email (INVALID_EMAIL with details.reason = "in_use"). */
export const emailInUse = () =>
  new BookingError("INVALID_EMAIL", "Another login already uses that email.", { reason: "in_use" });

export function createOwnerInvites(deps: { sql: Sql; logins: LoginAdmin; email: EmailProvider; config: InviteConfig }) {
  const { sql, logins, email, config } = deps;
  const platform = createPlatformAdmin(sql);
  const site = config.siteUrl.replace(/\/+$/, "");

  async function owner(shopId: string): Promise<ShopOwner & { shopName: string; slug: string }> {
    const [row] = await sql<{ user_id: string; email: string | null; name: string | null; shop_name: string; slug: string }[]>`
      select m.user_id, u.email, coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name') as name,
             s.name as shop_name, s.slug
      from public.shops s
      join public.shop_members m on m.shop_id = s.id and m.role = 'owner'
      join auth.users u on u.id = m.user_id
      where s.id = ${shopId}
      order by m.created_at nulls last
      limit 1
    `;
    if (!row || !row.email) throw notFound("Shop owner");
    return { shopId, ownerUserId: row.user_id, email: row.email, name: cleanName(row.name), shopName: row.shop_name, slug: row.slug };
  }

  /** Send the email; false (and a log line without the address) when the provider fails. */
  async function send(to: string, shopName: string, slug: string, ownerName: string | null): Promise<boolean> {
    const m = renderOwnerInvite({
      shopName,
      ownerName,
      ownerEmail: to,
      signInUrl: `${site}/login`,
      bookingUrl: `${site}/b/${slug}`,
    });
    try {
      await email.send({ to: [to], ...m });
      return true;
    } catch (e) {
      console.warn("[owner-invite] email failed:", e instanceof Error ? e.message : String(e));
      return false;
    }
  }

  /**
   * Create (or reuse) the Owner's login, create the whole Shop with it, and email the Owner.
   * The form is checked, and the link name looked up, before any login is created. A failed
   * email does not undo the Shop: the result says `emailed: false` and the admin resends.
   */
  async function inviteOwner(
    args: Omit<NewShop, "ownerUserId"> & { ownerEmail: string; ownerName?: string | null },
  ): Promise<InviteResult> {
    await requirePlatformAdmin(sql, args.userId);
    const { ownerEmail: rawEmail, ownerName: rawName, ...shop } = args;
    const checked = checkNewShop(shop);
    const ownerEmail = checkEmail(rawEmail);
    const ownerName = rawName?.trim().slice(0, 80) || null;
    const [taken] = await sql`select 1 from public.shops where slug = ${checked.slug}`;
    if (taken) throw slugTaken();

    const login = await logins.findOrCreate(ownerEmail, ownerName);
    const created = await platform.createShop({ ...shop, ownerUserId: login.id });
    const emailed = await send(ownerEmail, checked.name, created.slug, ownerName);
    return { ...created, ownerEmail, emailed };
  }

  /** Email the Shop's Owner the sign-in link again. */
  async function resendOwnerInvite(args: AdminActor & { shopId: string }): Promise<{ ownerEmail: string; emailed: boolean }> {
    await requirePlatformAdmin(sql, args.userId);
    const o = await owner(args.shopId);
    return { ownerEmail: o.email, emailed: await send(o.email, o.shopName, o.slug, o.name) };
  }

  /**
   * Move the Owner's login to a new email (they typed the wrong one, or changed address),
   * then send the invite there. The login is shared by every Shop that person owns, so the
   * new email applies to all of them. Refused when another login already has that email.
   */
  async function changeOwnerEmail(
    args: AdminActor & { shopId: string; newEmail: string },
  ): Promise<{ ownerEmail: string; emailed: boolean }> {
    await requirePlatformAdmin(sql, args.userId);
    const newEmail = checkEmail(args.newEmail);
    const o = await owner(args.shopId);
    // A Platform admin's login is never moved from here: whoever holds the new address would
    // sign in as our team. That change goes through Supabase by hand.
    const [admin] = await sql`select 1 from public.platform_admins where user_id = ${o.ownerUserId}`;
    if (admin) throw forbidden();
    if (o.email.toLowerCase() !== newEmail) {
      const [other] = await sql<{ id: string }[]>`
        select id from auth.users where lower(email) = ${newEmail} and id <> ${o.ownerUserId}
      `;
      if (other) throw emailInUse();
      await logins.updateEmail(o.ownerUserId, newEmail);
    }
    return { ownerEmail: newEmail, emailed: await send(newEmail, o.shopName, o.slug, o.name) };
  }

  /** Each Shop's Owner email, for the admin's Shops list. */
  async function listOwners(args: AdminActor): Promise<ShopOwner[]> {
    await requirePlatformAdmin(sql, args.userId);
    const rows = await sql<{ shop_id: string; user_id: string; email: string | null; name: string | null }[]>`
      select distinct on (m.shop_id) m.shop_id, m.user_id, u.email,
             coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name') as name
      from public.shop_members m
      join auth.users u on u.id = m.user_id
      where m.role = 'owner'
      order by m.shop_id, m.created_at nulls last
    `;
    return rows.map((r) => ({ shopId: r.shop_id, ownerUserId: r.user_id, email: r.email ?? "", name: r.name }));
  }

  return { inviteOwner, resendOwnerInvite, changeOwnerEmail, listOwners };
}

export type OwnerInvites = ReturnType<typeof createOwnerInvites>;
