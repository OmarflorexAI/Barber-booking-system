import type { Sql } from "postgres";
import { addDays, toLocal, type LocalDate } from "@/server/booking-engine/time";
import type { BarberAlert, RefundFailure } from "@/server/dispatch";
import { formatMoney, type Locale } from "@/lib/i18n/dictionaries";
import { formatPhone } from "@/lib/phone";
import { createReporting } from "@/server/reporting";
import type { Texting } from "@/server/texting";

/**
 * Barber and Owner alerts (B4, simplified flow R32/R33). Each Barber gets one alert per
 * new, cancelled or moved Booking, by the channel the Owner picked on the Barber's page:
 * - `email` (the default): to the alert email the Owner set for the Barber, else the
 *   Barber's login, else the Owners (that email names the Barber and links to the day).
 * - `sms`: a text to the Barber's phone, counted against the Shop's daily text limit.
 *   When the Shop can't text (Free, or texting not approved), the Barber has no phone,
 *   the limit is used up or the text fails, the alert goes by email instead.
 * The alert carries the Client's name and phone, the Service, the day and time, and the
 * Client's note when there is one, in the Barber's alert language.
 * Also: the Owner's daily summary email and refund-failure email.
 */

/** `html` is optional; without it the email is plain text. */
export type EmailProvider = { send(m: { to: string[]; subject: string; text: string; html?: string }): Promise<void> };

export type AlertsConfig = {
  siteUrl: string;
};

/** The part of texting that alerts use (tests pass a fake or a real texting module). */
export type BarberTexts = Pick<Texting, "sendBarberText">;

/** The Owner's daily email goes out from this local hour on. */
const DAILY_EMAIL_HOUR = 7;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The Owner emails (daily summary, refund problem) have no stored language of their own: the
 * Owner's app language is only a cookie. The Owner's language is set on the alert language of
 * the Barbers (Settings picks it when they choose a channel), so: 'es' when the Owner's own
 * Barber row is 'es'; else 'es' when any Barber of the Shop is 'es'; else English.
 */
const OWNER_COPY = {
  en: {
    yesterday: (shop: string, day: string) => `Yesterday at ${shop} (${day}):`,
    online: (n: number) => plural(n, "online booking", "online bookings"),
    walkIns: (n: number) => plural(n, "walk-in", "walk-ins"),
    noShows: (n: number) => plural(n, "no-show", "no-shows"),
    saved: (n: number) => `${plural(n, "minute", "minutes")} saved on the phone`,
    yourDay: "Your day",
    summarySubject: (shop: string) => `${shop}: yesterday in Barber Master`,
    walkIn: "Walk-in",
    deleted: "a deleted booking",
    refundSubject: (amount: string) => `Barber Master: a ${amount} refund needs you`,
    refundBody: (amount: string, what: string) => `We could not refund ${amount} automatically for ${what}.`,
    refundHand: "Please refund it by hand in your payment account so the client gets their money back.",
    reason: "Reason from the payment provider",
  },
  es: {
    yesterday: (shop: string, day: string) => `Ayer en ${shop} (${day}):`,
    online: (n: number) => plural(n, "cita en línea", "citas en línea"),
    walkIns: (n: number) => plural(n, "cliente sin cita", "clientes sin cita"),
    noShows: (n: number) => plural(n, "cliente que no vino", "clientes que no vinieron"),
    saved: (n: number) => `${plural(n, "minuto", "minutos")} ahorrados al teléfono`,
    yourDay: "Tu día",
    summarySubject: (shop: string) => `${shop}: ayer en Barber Master`,
    walkIn: "Sin cita",
    deleted: "una cita eliminada",
    refundSubject: (amount: string) => `Barber Master: hay que devolver ${amount}`,
    refundBody: (amount: string, what: string) => `No pudimos devolver ${amount} automáticamente por ${what}.`,
    refundHand: "Por favor devuélvelo a mano desde tu cuenta de pagos para que el cliente recupere su dinero.",
    reason: "Motivo del proveedor de pagos",
  },
} as const;

function shortWhen(d: Date, timezone: string, locale: Locale = "en") {
  return d
    .toLocaleString(locale === "es" ? "es-US" : "en-US", { timeZone: timezone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    .replace(/[  ]/g, " ");
}

export function createAlerts({ sql, email, texts, config, clock = () => new Date() }: {
  sql: Sql;
  email: EmailProvider;
  texts: BarberTexts;
  config: AlertsConfig;
  clock?: () => Date;
}) {
  const reporting = createReporting(sql);

  /** The language of the Owner emails of a Shop (see OWNER_COPY). */
  async function ownerLocale(shopId: string): Promise<Locale> {
    const rows = await sql<{ alert_locale: Locale; is_owner: boolean }[]>`
      select b.alert_locale, exists (
        select 1 from public.shop_members m where m.shop_id = b.shop_id and m.user_id = b.user_id and m.role = 'owner'
      ) as is_owner
      from public.barbers b where b.shop_id = ${shopId}
    `;
    const own = rows.find((r) => r.is_owner);
    if (own) return own.alert_locale;
    return rows.some((r) => r.alert_locale === "es") ? "es" : "en";
  }

  /** Login emails of a Shop's Owners. */
  async function ownerEmails(shopId: string): Promise<string[]> {
    const rows = await sql<{ email: string }[]>`
      select u.email from public.shop_members m join auth.users u on u.id = m.user_id
      where m.shop_id = ${shopId} and m.role = 'owner' and u.email is not null
      order by u.email
    `;
    return rows.map((r) => r.email);
  }

  async function send(a: BarberAlert): Promise<void> {
    const [b] = await sql<
      {
        starts_at: Date;
        timezone: string;
        service_en: string;
        service_es: string;
        client: string | null;
        client_phone: string | null;
        client_note: string | null;
        barber_name: string;
        channel: "email" | "sms";
        barber_phone: string | null;
        can_text: boolean;
        locale: Locale;
        barber_email: string | null;
      }[]
    >`
      select k.starts_at, s.timezone, sv.name_en as service_en, sv.name_es as service_es, c.name as client,
             c.phone_e164 as client_phone, k.client_note,
             br.display_name as barber_name, br.alert_channel as channel, br.phone_e164 as barber_phone,
             (s.sms_enabled and s.plan = 'pro') as can_text,
             br.alert_locale as locale,
             coalesce(br.email, u.email) as barber_email
      from public.bookings k
      join public.shops s on s.id = k.shop_id
      join public.services sv on sv.id = k.service_id
      join public.barbers br on br.id = ${a.barberId} and br.shop_id = k.shop_id
      left join public.clients c on c.id = k.client_id
      left join auth.users u on u.id = br.user_id
      where k.id = ${a.bookingId} and k.shop_id = ${a.shopId}
    `;
    if (!b) throw new Error(`booking ${a.bookingId} not found for alert`);

    const es = b.locale === "es";
    const who = b.client ?? (es ? "Sin cita" : "Walk-in");
    const service = es ? b.service_es : b.service_en;
    const when = shortWhen(b.starts_at, b.timezone, b.locale);
    const link = `${config.siteUrl}/app/day?date=${toLocal(b.starts_at, b.timezone).date}&barber=${a.barberId}`;
    const from = typeof a.details.from === "string" ? shortWhen(new Date(a.details.from), b.timezone, b.locale) : null;
    const byShop = a.details.by && a.details.by !== "client";
    const what = `${who}, ${service}, ${a.event === "rescheduled" && from ? `${from} -> ` : ""}${when}`;
    const headline = es
      ? {
          created: `Nueva cita: ${what}`,
          cancelled: `Cancelada${byShop ? " por la barbería" : ""}: ${what}`,
          rescheduled: `Cambio de hora: ${what}`,
          paid: `Pagada en línea: ${what}`,
        }[a.event]
      : {
          created: `New booking: ${what}`,
          cancelled: `Cancelled${byShop ? " by the shop" : ""}: ${what}`,
          rescheduled: `Moved: ${what}`,
          paid: `Paid online: ${what}`,
        }[a.event];
    const note = b.client_note?.trim();
    const lines = [
      headline,
      b.client_phone ? `${es ? "Teléfono" : "Phone"}: ${formatPhone(b.client_phone)}` : null,
      note ? `${es ? "Nota" : "Note"}: ${note}` : null,
    ].filter((l): l is string => l !== null);
    const body = lines.join("\n");

    if (b.channel === "sms") {
      if (!b.can_text || !b.barber_phone) {
        console.info("[alerts] text alert not possible, sending by email", {
          barberId: a.barberId,
          reason: b.barber_phone ? "shop_cannot_text" : "no_phone",
        });
      } else {
        try {
          await texts.sendBarberText({ shopId: a.shopId, bookingId: a.bookingId, to: b.barber_phone, body });
          return;
        } catch (e) {
          console.warn("[alerts] text alert failed, sending by email", { barberId: a.barberId, error: e instanceof Error ? e.name : "error" });
        }
      }
    }

    const to = b.barber_email ? [b.barber_email] : await ownerEmails(a.shopId);
    if (to.length === 0) throw new Error(`no email to alert barber ${a.barberId}`);
    const subject = `Barber Master: ${headline}` + (b.barber_email ? "" : ` (for ${b.barber_name})`);
    // Barbers don't sign in: an email to the Barber leaves out the /app/day link; the Owners' keeps it.
    await email.send({ to, subject, text: b.barber_email ? body : `${body}\n${link}` });
  }

  /**
   * Scheduled job (no user): email each active Shop's Owners yesterday's numbers,
   * from 7:00 Shop time on. Each Shop is claimed per day first, so running the job
   * twice (or hourly) sends once. A Shop whose email fails is tried on the next run
   * and doesn't stop the others.
   */
  async function sendDailySummaries(args: { shopIds?: string[] } = {}): Promise<{ sent: number; failed: number }> {
    const now = clock();
    const shops = await sql<{ id: string; name: string; timezone: string }[]>`
      select id, name, timezone from public.shops
      where status = 'active' ${args.shopIds ? sql`and id in ${sql(args.shopIds)}` : sql``}
    `;
    let sent = 0;
    let failed = 0;
    for (const shop of shops) {
      const local = toLocal(now, shop.timezone);
      if (local.minutes < DAILY_EMAIL_HOUR * 60) continue;
      const yesterday: LocalDate = addDays(local.date, -1);
      const [claimed] = await sql<{ previous: string | null }[]>`
        update public.shops s set daily_email_last_date = ${yesterday}
        from (select id, daily_email_last_date::text as previous from public.shops where id = ${shop.id} for update) old
        where s.id = old.id and (old.previous is null or old.previous::date < ${yesterday}::date)
        returning old.previous
      `;
      if (!claimed) continue;
      try {
        const to = await ownerEmails(shop.id);
        if (to.length === 0) continue;
        const st = await reporting.dayStatsForScheduledJob({ shopId: shop.id, date: yesterday });
        const c = OWNER_COPY[await ownerLocale(shop.id)];
        const text = [
          c.yesterday(shop.name, yesterday),
          `- ${c.online(st.bookings)}`,
          `- ${c.walkIns(st.walkIns)}`,
          `- ${c.noShows(st.noShows)}`,
          `- ${c.saved(st.timeSavedMin)}`,
          "",
          `${c.yourDay}: ${config.siteUrl}/app/day`,
        ].join("\n");
        await email.send({ to, subject: c.summarySubject(shop.name), text });
        sent++;
      } catch (e) {
        // Give the day back so the next run tries again.
        await sql`update public.shops set daily_email_last_date = ${claimed.previous} where id = ${shop.id}`;
        console.error("[alerts] daily email failed", { shopId: shop.id, error: String(e) });
        failed++;
      }
    }
    return { sent, failed };
  }

  /** An automatic refund gave up: the Owners get an email saying what to refund by hand. */
  async function refundFailed(f: RefundFailure): Promise<void> {
    const to = await ownerEmails(f.shopId);
    if (to.length === 0) throw new Error(`no owner email to report a failed refund for shop ${f.shopId}`);
    const locale = await ownerLocale(f.shopId);
    const c = OWNER_COPY[locale];
    const [b] = await sql<{ starts_at: Date; timezone: string; service: string; client: string | null; phone: string | null }[]>`
      select k.starts_at, s.timezone, ${locale === "es" ? sql`sv.name_es` : sql`sv.name_en`} as service, c.name as client, c.phone_e164 as phone
      from public.bookings k
      join public.shops s on s.id = k.shop_id
      join public.services sv on sv.id = k.service_id
      left join public.clients c on c.id = k.client_id
      where k.id = ${f.bookingId} and k.shop_id = ${f.shopId}
    `;
    const amount = formatMoney(f.amountCents);
    const what = b ? `${b.client ?? c.walkIn}${b.phone ? ` (${b.phone})` : ""}, ${b.service}, ${shortWhen(b.starts_at, b.timezone, locale)}` : c.deleted;
    await email.send({
      to,
      subject: c.refundSubject(amount),
      text: [
        c.refundBody(amount, what),
        c.refundHand,
        "",
        `${c.reason}: ${f.error}`,
      ].join("\n"),
    });
  }

  return { send, sendDailySummaries, refundFailed };
}

export type Alerts = ReturnType<typeof createAlerts>;
