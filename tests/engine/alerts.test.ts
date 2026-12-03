import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAlerts, type EmailProvider } from "@/server/alerts";
import { isBookingError } from "@/server/booking-engine";
import { createShopAdmin } from "@/server/shop-admin";
import { createTexting, type SmsProvider } from "@/server/texting";
import { at, book, dropShop, makeShop, makeUser, MANAGE_LINK_SECRET, NOW, sql, TOMORROW, type TestShop } from "./fixtures";

/**
 * Barber and Owner alerts (B4, simplified flow R32/R33). Real Postgres and the real texting
 * module (daily limit, sms_log); fake SMS and email providers.
 */

const SITE = "https://app.test";
const DAY = 24 * 60 * 60_000;
const ALEX_PHONE = "+17185550144";
const admin = createShopAdmin(sql);

function fakes(dailySegmentCap = 900) {
  const sms: { from: string; to: string; body: string }[] = [];
  const emails: { to: string[]; subject: string; text: string }[] = [];
  let smsDown = false;
  const provider: SmsProvider = {
    async send(m) {
      if (smsDown) throw new Error("sms down");
      sms.push(m);
      return { id: `fake-${sms.length}` };
    },
  };
  const email: EmailProvider = {
    async send(m) {
      emails.push(m);
    },
  };
  const texting = createTexting({
    sql,
    provider,
    config: { siteUrl: SITE, manageLinkSecret: MANAGE_LINK_SECRET, defaultFrom: "+15005550006", dailySegmentCap },
    clock: () => NOW,
  });
  return { email, texting, sms, emails, setSmsDown: (v: boolean) => (smsDown = v) };
}

let shop: TestShop;
let f: ReturnType<typeof fakes>;
let owner: string;
const alerts = (now = NOW, ff = f) => createAlerts({ sql, email: ff.email, texts: ff.texting, config: { siteUrl: SITE }, clock: () => now });
const emailOf = async (userId: string) => (await sql<{ email: string }[]>`select email from auth.users where id = ${userId}`)[0].email;

/** The Owner picks Text for Alex (who gets a phone) on a Shop that can text. */
async function alexByText(locale: "en" | "es" = "en") {
  await sql`update public.shops set sms_enabled = true where id = ${shop.shopId}`;
  await sql`update public.barbers set phone_e164 = ${ALEX_PHONE} where id = ${shop.alex}`;
  await admin.setBarberAlertChannel({ userId: owner, shopId: shop.shopId, barberId: shop.alex, channel: "sms", locale });
}

beforeEach(async () => {
  shop = await makeShop();
  f = fakes();
  owner = await makeUser(shop.shopId, "owner");
});
afterEach(async () => {
  await dropShop(shop);
});
afterAll(async () => {
  await sql.end();
});

describe("alerting a Barber by email (the default)", () => {
  it("emails the Barber's login, else the Owners (with a link to that day)", async () => {
    const { booking } = await book(shop);
    const alert = { shopId: shop.shopId, bookingId: booking.id, barberId: shop.alex, event: "cancelled" as const, details: { by: "client" } };

    await alerts().send(alert); // Alex has no email and no login: the Owner gets it
    expect(f.emails.at(-1)!.to).toEqual([await emailOf(owner)]);
    expect(f.emails.at(-1)!.subject).toContain("(for Alex");
    expect(f.emails.at(-1)!.text).toContain(`${SITE}/app/day?date=${TOMORROW}`);

    const alexLogin = await makeUser(shop.shopId, "barber", shop.alex);
    await alerts().send(alert);
    expect(f.emails.at(-1)!.to).toEqual([await emailOf(alexLogin)]);
    expect(f.emails.at(-1)!.subject).toMatch(/cancel/i);
    expect(f.sms).toHaveLength(0);
  });

  it("goes to the email the Owner set, without the sign-in link, with the Client's phone and note", async () => {
    const { booking } = await book(shop, { client: { name: "Ana Lopez", phone: "7185550101" } });
    await sql`update public.bookings set client_note = 'Skin fade, keep the top long' where id = ${booking.id}`;
    await sql`update public.barbers set email = 'alex.alerts@example.com' where id = ${shop.alex}`;
    await makeUser(shop.shopId, "barber", shop.alex); // the set email wins over a login
    await alerts().send({ shopId: shop.shopId, bookingId: booking.id, barberId: shop.alex, event: "created", details: {} });
    const sent = f.emails.at(-1)!;
    expect(sent.to).toEqual(["alex.alerts@example.com"]);
    expect(sent.subject).toContain("Ana Lopez");
    expect(sent.text).toMatch(/^New booking: Ana Lopez, Cut, /);
    expect(sent.text).toContain("Phone: (718) 555-0101");
    expect(sent.text).toContain("Note: Skin fade, keep the top long");
    expect(sent.text).not.toContain(SITE);
  });

  it("leaves the note line out when the Client left none", async () => {
    const { booking } = await book(shop);
    await sql`update public.barbers set email = 'alex.alerts@example.com' where id = ${shop.alex}`;
    await alerts().send({ shopId: shop.shopId, bookingId: booking.id, barberId: shop.alex, event: "created", details: {} });
    expect(f.emails.at(-1)!.text).not.toContain("Note:");
  });
});

describe("alerting a Barber by text", () => {
  it("texts the Barber's phone with the Client's name, phone, Service, time and note, and logs it", async () => {
    await alexByText();
    const { booking } = await book(shop, { client: { name: "Ana Lopez", phone: "7185550101" } });
    await sql`update public.bookings set client_note = 'Beard too, please' where id = ${booking.id}`;
    for (const event of ["created", "rescheduled", "cancelled"] as const) {
      const details = event === "rescheduled" ? { from: at(TOMORROW, 9).toISOString() } : {};
      await alerts().send({ shopId: shop.shopId, bookingId: booking.id, barberId: shop.alex, event, details });
    }

    expect(f.emails).toHaveLength(0);
    expect(f.sms.map((m) => m.to)).toEqual([ALEX_PHONE, ALEX_PHONE, ALEX_PHONE]);
    expect(f.sms[0].body).toMatch(/^New booking: Ana Lopez, Cut, .+\nPhone: \(718\) 555-0101\nNote: Beard too, please$/);
    expect(f.sms[1].body).toMatch(/^Moved: Ana Lopez, Cut, .+ -> /);
    expect(f.sms[2].body).toMatch(/^Cancelled: Ana Lopez/);
    for (const m of f.sms) expect(m.body).not.toContain(SITE);
    const logged = await sql<{ template: string }[]>`select template from public.sms_log where booking_id = ${booking.id}`;
    expect(logged.map((r) => r.template)).toEqual(["barber_alert", "barber_alert", "barber_alert"]);
  });

  it("falls back to email when the Shop can't text, the daily limit is used up, the text fails or the phone is gone", async () => {
    await alexByText();
    await sql`update public.barbers set email = 'alex.alerts@example.com' where id = ${shop.alex}`;
    const { booking } = await book(shop);
    const alert = { shopId: shop.shopId, bookingId: booking.id, barberId: shop.alex, event: "created" as const, details: {} };

    await sql`update public.shops set sms_enabled = false where id = ${shop.shopId}`; // texting not approved
    await alerts().send(alert);
    await sql`update public.shops set sms_enabled = true, plan = 'free' where id = ${shop.shopId}`; // Free can't text
    await alerts().send(alert);
    await sql`update public.shops set plan = 'pro' where id = ${shop.shopId}`;

    const full = fakes(1); // a one-segment limit, used up by a Client text earlier today
    await sql`insert into public.sms_log (shop_id, booking_id, template, segments, sent_at) values (${shop.shopId}, ${booking.id}, 'confirmation', 1, ${NOW})`;
    await alerts(NOW, full).send(alert);
    expect(full.sms).toHaveLength(0);
    expect(full.emails).toHaveLength(1);

    f.setSmsDown(true);
    await alerts().send(alert);
    f.setSmsDown(false);

    await sql`update public.barbers set phone_e164 = null where id = ${shop.alex}`; // phone cleared after picking Text
    await alerts().send(alert);

    expect(f.sms).toHaveLength(0);
    expect(f.emails).toHaveLength(4);
    for (const e of [...f.emails, ...full.emails]) expect(e.to).toEqual(["alex.alerts@example.com"]);
  });
});

describe("the Owner picks the alert channel", () => {
  const codeOf = (p: Promise<unknown>) =>
    p.then(
      () => null,
      (e: unknown) => (isBookingError(e) ? e.code : String(e)),
    );
  const channelOf = async (barberId: string) =>
    (await sql<{ alert_channel: string; alert_locale: string }[]>`select alert_channel, alert_locale from public.barbers where id = ${barberId}`)[0];

  it("Owner only, for a Barber of their Shop; Text needs the Barber's phone; Email is the default", async () => {
    expect(await channelOf(shop.alex)).toEqual({ alert_channel: "email", alert_locale: "en" });
    const set = (userId: string, channel: "email" | "sms", locale: "en" | "es" = "en", barberId = shop.alex) =>
      admin.setBarberAlertChannel({ userId, shopId: shop.shopId, barberId, channel, locale });

    expect(await codeOf(set(owner, "sms"))).toBe("INVALID_INPUT"); // no phone yet
    const alexLogin = await makeUser(shop.shopId, "barber", shop.alex);
    expect(await codeOf(set(alexLogin, "email"))).toBe("FORBIDDEN");
    const other = await makeShop();
    try {
      expect(await codeOf(set(owner, "email", "en", other.alex))).toBe("NOT_FOUND"); // another Shop's Barber
    } finally {
      await dropShop(other);
    }

    await sql`update public.barbers set phone_e164 = ${ALEX_PHONE} where id = ${shop.alex}`;
    await set(owner, "sms", "es");
    expect(await channelOf(shop.alex)).toEqual({ alert_channel: "sms", alert_locale: "es" });
    await set(owner, "email");
    expect(await channelOf(shop.alex)).toEqual({ alert_channel: "email", alert_locale: "en" });
  });
});

describe("the Owner's daily email", () => {
  it("sends yesterday's numbers once, however often the job runs", async () => {
    await sql`update public.shops set manual_booking_minutes = 5 where id = ${shop.shopId}`;
    const yesterday = "2027-01-10";
    const earlier = new Date(NOW.getTime() - 3 * DAY);
    await book(shop, { startsAt: at(yesterday, 10), now: earlier });
    await book(shop, { startsAt: at(yesterday, 11), now: earlier });
    const { booking: missed } = await book(shop, { startsAt: at(yesterday, 12), now: earlier });
    await sql`update public.bookings set status = 'no_show' where id = ${missed.id}`;

    const first = await alerts().sendDailySummaries({ shopIds: [shop.shopId] });
    expect(first).toEqual({ sent: 1, failed: 0 });
    expect(f.emails).toHaveLength(1);
    expect(f.emails[0].to).toEqual([await emailOf(owner)]);
    expect(f.emails[0].text).toContain("3 online bookings");
    expect(f.emails[0].text).toContain("1 no-show");
    expect(f.emails[0].text).toContain("15 minutes saved");

    expect(await alerts().sendDailySummaries({ shopIds: [shop.shopId] })).toEqual({ sent: 0, failed: 0 });
    expect(f.emails).toHaveLength(1);
  });
});

describe("the daily job", () => {
  it("waits until 7:00 shop time, and one Shop's failure doesn't stop the others", async () => {
    const other = await makeShop();
    const otherOwner = await makeUser(other.shopId, "owner");
    try {
      const sixAm = new Date("2027-01-11T11:00:00Z"); // 06:00 New York
      expect(await alerts(sixAm).sendDailySummaries({ shopIds: [shop.shopId, other.shopId] })).toEqual({ sent: 0, failed: 0 });

      const failFor = await emailOf(owner);
      const flaky: EmailProvider = {
        async send(m) {
          if (m.to.includes(failFor)) throw new Error("email down");
          f.emails.push(m);
        },
      };
      const a = createAlerts({ sql, email: flaky, texts: f.texting, config: { siteUrl: SITE }, clock: () => NOW });
      expect(await a.sendDailySummaries({ shopIds: [shop.shopId, other.shopId] })).toEqual({ sent: 1, failed: 1 });
      expect(f.emails.map((e) => e.to)).toEqual([[await emailOf(otherOwner)]]);

      // The failed Shop is tried again on the next run.
      expect(await alerts().sendDailySummaries({ shopIds: [shop.shopId, other.shopId] })).toEqual({ sent: 1, failed: 0 });
    } finally {
      await dropShop(other);
    }
  });
});

describe("refund problems", () => {
  it("emails the Owner what to refund by hand when an automatic refund keeps failing", async () => {
    const { booking } = await book(shop, { client: { name: "Ana Lopez", phone: "7185550101" } });
    await alerts().refundFailed({ shopId: shop.shopId, bookingId: booking.id, amountCents: 3000, error: "card network down" });
    expect(f.emails).toHaveLength(1);
    expect(f.emails[0].to).toEqual([await emailOf(owner)]);
    expect(f.emails[0].subject).toMatch(/refund/i);
    expect(f.emails[0].text).toContain("$30");
    expect(f.emails[0].text).toContain("Ana Lopez");
  });
});

describe("alerts in Spanish", () => {
  it("writes every headline, the Spanish Service name, Walk-ins, the date and the labels in Spanish", async () => {
    await sql`update public.services set name_es = 'Corte' where id = ${shop.cut}`;
    await alexByText("es");
    const { booking } = await book(shop, { barberId: shop.alex, serviceId: shop.cut, startsAt: at(TOMORROW, 10), client: { name: "Ana Lopez", phone: "7185550101" } });
    await sql`update public.bookings set client_note = 'Con barba' where id = ${booking.id}`;
    const send = (event: "created" | "cancelled" | "rescheduled" | "paid", details: Record<string, unknown> = {}) =>
      alerts().send({ shopId: shop.shopId, bookingId: booking.id, barberId: shop.alex, event, details });

    await send("created");
    await send("cancelled", { by: "client" });
    await send("cancelled", { by: "owner" });
    await send("rescheduled", { from: at(TOMORROW, 9).toISOString() });
    await send("paid");
    const texts = f.sms.map((c) => c.body);
    expect(texts[0]).toMatch(/^Nueva cita: Ana Lopez, Corte, /);
    expect(texts[1]).toMatch(/^Cancelada: Ana Lopez/);
    expect(texts[2]).toMatch(/^Cancelada por la barbería: /);
    expect(texts[3]).toMatch(/^Cambio de hora: Ana Lopez, Corte, .+ -> /);
    expect(texts[4]).toMatch(/^Pagada en línea: /);
    for (const t of texts) {
      expect(t).toMatch(/ene/); // Spanish month (January 12)
      expect(t).not.toMatch(/Jan|Tue|Phone|Note/);
      expect(t).toContain("\nTeléfono: (718) 555-0101\nNota: Con barba");
    }

    const [walkIn] = await sql<{ id: string }[]>`
      insert into public.bookings (shop_id, barber_id, service_id, kind, status, starts_at, ends_at, blocked_until, price_cents)
      values (${shop.shopId}, ${shop.alex}, ${shop.cut}, 'walk_in', 'arrived', ${at(TOMORROW, 15)}, ${at(TOMORROW, 15, 30)}, ${at(TOMORROW, 15, 30)}, 0)
      returning id`;
    await alerts().send({ shopId: shop.shopId, bookingId: walkIn.id, barberId: shop.alex, event: "created", details: {} });
    expect(f.sms.at(-1)!.body).toMatch(/^Nueva cita: Sin cita, Corte, [^\n]+$/);
  });
});

describe("Owner emails follow the Owner's language", () => {
  it("writes the daily summary and the refund email in Spanish when the Shop's alert language is Spanish, English otherwise", async () => {
    await sql`update public.services set name_es = 'Corte' where id = ${shop.cut}`;
    const { booking } = await book(shop, { client: { name: "Ana Lopez", phone: "7185550101" } });
    const refund = { shopId: shop.shopId, bookingId: booking.id, amountCents: 3000, error: "card network down" };

    await alerts().refundFailed(refund);
    expect(f.emails.at(-1)!.subject).toMatch(/refund/i);
    expect(f.emails.at(-1)!.text).toContain("We could not refund");

    await sql`update public.barbers set alert_locale = 'es' where id = ${shop.alex}`;
    await alerts().refundFailed(refund);
    expect(f.emails.at(-1)!.subject).toBe("Barber Master: hay que devolver $30");
    expect(f.emails.at(-1)!.text).toContain("No pudimos devolver $30 automáticamente");
    expect(f.emails.at(-1)!.text).toContain("Motivo del proveedor de pagos: card network down");

    expect(await alerts().sendDailySummaries({ shopIds: [shop.shopId] })).toEqual({ sent: 1, failed: 0 });
    expect(f.emails.at(-1)!.subject).toMatch(/ayer en Barber Master/);
    expect(f.emails.at(-1)!.text).toMatch(/^Ayer en /);
    expect(f.emails.at(-1)!.text).toContain("citas en línea");
    expect(f.emails.at(-1)!.text).toContain("Tu día: ");
  });
});
