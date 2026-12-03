import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { isBookingError } from "@/server/booking-engine";
import { staffRole } from "@/server/booking-engine/access";
import { createOwnerInvites, type LoginAdmin } from "@/server/platform-admin/invites";
import { dropUser, makeLoneUser, makePlatformAdmin, sql } from "./fixtures";

/**
 * Owner invites (decision 3, 2026-11-28): a Platform admin creates the Shop and the Owner
 * gets a "Your shop is ready" email. Real Postgres; the Supabase admin API and the email
 * sender are fakes. Every Shop and login a test creates is deleted afterwards.
 */

type Sent = { to: string[]; subject: string; text: string; html?: string };
let sent: Sent[];
let failEmail: boolean;
const shopIds: string[] = [];
const users: string[] = [];

/** A fake admin API that writes real auth.users rows, so the Shop's foreign keys hold. */
const logins: LoginAdmin = {
  async findOrCreate(email, name) {
    const [found] = await sql<{ id: string }[]>`select id from auth.users where lower(email) = ${email}`;
    if (found) return { id: found.id, created: false };
    const id = randomUUID();
    await sql`
      insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
      values (${id}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${email},
              ${sql.json(name ? { full_name: name } : {})})
    `;
    users.push(id);
    return { id, created: true };
  },
  async updateEmail(userId, email) {
    await sql`update auth.users set email = ${email} where id = ${userId}`;
  },
};

const invites = createOwnerInvites({
  sql,
  logins,
  email: {
    async send(m) {
      if (failEmail) throw new Error("provider down");
      sent.push(m);
    },
  },
  config: { siteUrl: "https://example.test/" },
});

let adminUser: string;

beforeEach(async () => {
  sent = [];
  failEmail = false;
  adminUser = await makePlatformAdmin();
  users.push(adminUser);
});
afterEach(async () => {
  if (shopIds.length) await sql`delete from public.shops where id in ${sql(shopIds.splice(0))}`;
  for (const u of users.splice(0)) await dropUser(u);
});
afterAll(async () => {
  await sql.end();
});

const errorCode = (e: unknown) => (isBookingError(e) ? e.code : String(e));
async function expectCode(p: Promise<unknown>, code: string) {
  await expect(p.then(() => "resolved", errorCode)).resolves.toBe(code);
}
const slug = () => `test-${randomUUID().slice(0, 8)}`;
const ownerEmail = () => `owner-${randomUUID().slice(0, 8)}@test.invalid`;

async function invite(over: Partial<Parameters<typeof invites.inviteOwner>[0]> = {}) {
  const r = await invites.inviteOwner({
    userId: adminUser,
    slug: slug(),
    name: "Kings Cuts",
    phone: "(718) 555-0100",
    address: "1 Fordham Rd, Bronx",
    manualBookingMinutes: 4,
    ownerEmail: ownerEmail(),
    ownerName: "Rafa",
    ownerBarberName: "Rafa",
    barbers: [],
    services: [{ nameEn: "Haircut", nameEs: "Corte", durationMin: 30, priceCents: 2500 }],
    weeklyHours: [{ weekday: 2, start: "09:00", end: "19:00" }],
    ...over,
  });
  shopIds.push(r.shopId);
  return r;
}

const loginId = async (email: string) =>
  (await sql<{ id: string }[]>`select id from auth.users where lower(email) = ${email}`)[0]?.id;

describe("inviting an Owner", () => {
  it("creates the login and the Shop, makes them its Owner and emails the sign-in link", async () => {
    const email = ownerEmail();
    const r = await invite({ ownerEmail: `  ${email.toUpperCase()} ` });
    expect(r).toMatchObject({ ownerEmail: email, emailed: true });
    const id = await loginId(email);
    expect(id).toBeTruthy();
    expect(await staffRole(sql, id!, r.shopId)).toMatchObject({ owner: true });

    expect(sent).toHaveLength(1);
    expect(sent[0].to).toEqual([email]);
    expect(sent[0].subject).toContain("Kings Cuts");
    expect(sent[0].text).toContain("https://example.test/login");
    expect(sent[0].text).toContain(`https://example.test/b/${r.slug}`);
    expect(sent[0].html).toContain("Entrar");
  });

  it("reuses an existing login for the same email", async () => {
    const email = ownerEmail();
    const a = await invite({ ownerEmail: email });
    const b = await invite({ ownerEmail: email });
    const id = await loginId(email);
    expect(await staffRole(sql, id!, a.shopId)).toMatchObject({ owner: true });
    expect(await staffRole(sql, id!, b.shopId)).toMatchObject({ owner: true });
  });

  it("checks the form and the link name before creating any login", async () => {
    const email = ownerEmail();
    await expectCode(invite({ ownerEmail: email, slug: "No Spaces!" }), "INVALID_INPUT");
    await expectCode(invite({ ownerEmail: "not-an-email" }), "INVALID_EMAIL");
    const first = await invite();
    await expectCode(invite({ ownerEmail: email, slug: first.slug }), "SLUG_TAKEN");
    expect(await loginId(email)).toBeUndefined();
  });

  it("keeps the Shop when the email fails, and says so", async () => {
    failEmail = true;
    const r = await invite();
    expect(r.emailed).toBe(false);
    const [shop] = await sql`select 1 from public.shops where id = ${r.shopId}`;
    expect(shop).toBeTruthy();
  });

  it("only Platform admins invite, resend or change emails", async () => {
    const r = await invite();
    const stranger = await makeLoneUser();
    users.push(stranger);
    await expectCode(invite({ userId: stranger }), "FORBIDDEN");
    await expectCode(invites.resendOwnerInvite({ userId: stranger, shopId: r.shopId }), "FORBIDDEN");
    await expectCode(invites.changeOwnerEmail({ userId: stranger, shopId: r.shopId, newEmail: ownerEmail() }), "FORBIDDEN");
    await expectCode(invites.listOwners({ userId: stranger }), "FORBIDDEN");
  });
});

describe("after the invite", () => {
  it("sends the invite again to the Owner's current email", async () => {
    const email = ownerEmail();
    const r = await invite({ ownerEmail: email });
    sent = [];
    expect(await invites.resendOwnerInvite({ userId: adminUser, shopId: r.shopId })).toEqual({ ownerEmail: email, emailed: true });
    expect(sent.map((m) => m.to)).toEqual([[email]]);
    expect(sent[0].text).toContain("Hi Rafa,");
  });

  it("moves the Owner's login to a new email and sends the invite there", async () => {
    const r = await invite();
    const before = (await invites.listOwners({ userId: adminUser })).find((o) => o.shopId === r.shopId)!;
    const next = ownerEmail();
    sent = [];
    expect(await invites.changeOwnerEmail({ userId: adminUser, shopId: r.shopId, newEmail: next })).toEqual({ ownerEmail: next, emailed: true });
    expect(sent.map((m) => m.to)).toEqual([[next]]);
    const after = (await invites.listOwners({ userId: adminUser })).find((o) => o.shopId === r.shopId)!;
    expect(after).toMatchObject({ ownerUserId: before.ownerUserId, email: next, name: "Rafa" });
  });

  it("refuses an email another login already has, and a bad one", async () => {
    const r = await invite();
    const other = await invite();
    await expectCode(invites.changeOwnerEmail({ userId: adminUser, shopId: r.shopId, newEmail: other.ownerEmail }), "INVALID_EMAIL");
    await expectCode(invites.changeOwnerEmail({ userId: adminUser, shopId: r.shopId, newEmail: "nope" }), "INVALID_EMAIL");
  });

  it("puts a self-chosen login name in the email as one escaped line", async () => {
    const r = await invite();
    const id = await loginId(r.ownerEmail);
    const name = `<b>Rafa</b>\n\nClick http://evil.test ${"x".repeat(200)}`;
    await sql`update auth.users set raw_user_meta_data = ${sql.json({ full_name: name })} where id = ${id!}`;
    sent = [];
    await invites.resendOwnerInvite({ userId: adminUser, shopId: r.shopId });
    expect(sent[0].html).not.toContain("<b>");
    expect(sent[0].html).toContain("&lt;b&gt;Rafa&lt;/b&gt;");
    const hi = sent[0].text.split("\n")[0];
    expect(hi.startsWith("Hi <b>Rafa</b> Click")).toBe(true);
    expect(hi.length).toBeLessThanOrEqual("Hi ,".length + 80);
  });

  it("never moves a Platform admin's login to another email", async () => {
    const otherAdmin = await makePlatformAdmin();
    users.push(otherAdmin);
    const [{ email }] = await sql<{ email: string }[]>`select email from auth.users where id = ${otherAdmin}`;
    const r = await invite({ ownerEmail: email });
    sent = [];
    await expectCode(invites.changeOwnerEmail({ userId: adminUser, shopId: r.shopId, newEmail: ownerEmail() }), "FORBIDDEN");
    const [{ email: still }] = await sql<{ email: string }[]>`select email from auth.users where id = ${otherAdmin}`;
    expect(still).toBe(email);
    expect(sent).toEqual([]);
  });

  it("reports an unknown Shop as not found", async () => {
    await expectCode(invites.resendOwnerInvite({ userId: adminUser, shopId: randomUUID() }), "NOT_FOUND");
  });
});
