import type { Sql } from "postgres";
import { reportMessage } from "@/server/monitoring";

/**
 * The sending worker. It drains the outbox that the booking engine writes in
 * the same transaction as each change, and hands every row to a sender.
 * Providers (Twilio, Resend, the payment provider) live behind the
 * `Senders` port, so tests use fakes and providers can be swapped.
 */

/**
 * Thrown by a sender that can't send yet but will be able to later (e.g. the Shop's
 * daily text limit is used up): the row waits until `retryAt` and keeps its retries.
 */
export class RetryLater extends Error {
  constructor(
    message: string,
    readonly retryAt: Date,
  ) {
    super(message);
    this.name = "RetryLater";
  }
}

export type SmsTemplate = "confirmation" | "reminder" | "cancelled" | "rescheduled";

export type SmsMessage = { shopId: string; bookingId: string; to: string; template: SmsTemplate };
export type ClientEmailKind = "confirmation" | "cancelled" | "rescheduled";
/** `by` is who made the change; `from` is the old start time of a moved Booking (ISO). */
export type ClientEmailMessage = {
  shopId: string;
  bookingId: string;
  to: string;
  kind: ClientEmailKind;
  by?: "client" | "barber" | "owner";
  from?: string;
};
export type BarberAlert = {
  shopId: string;
  bookingId: string;
  barberId: string;
  event: "created" | "cancelled" | "rescheduled" | "paid";
  details: Record<string, unknown>;
};
export type RefundRequest = { shopId: string; bookingId: string; amountCents: number; reason: string };
/** An automatic refund gave up after every retry: the Owner must refund by hand. */
export type RefundFailure = { shopId: string; bookingId: string; amountCents: number; error: string };

export type Senders = {
  sms(m: SmsMessage): Promise<void>;
  clientEmail(m: ClientEmailMessage): Promise<void>;
  barberAlert(m: BarberAlert): Promise<void>;
  refund(r: RefundRequest): Promise<void>;
  refundFailed(f: RefundFailure): Promise<void>;
};

type OutboxRow = {
  id: string;
  shop_id: string;
  booking_id: string | null;
  type: string;
  payload: Record<string, unknown>;
  attempts: number;
};

export type DispatchResult = { sent: number; skipped: number; retrying: number; failed: number };

/** How long a claimed row stays invisible to other workers while it is being sent. */
const LEASE_MS = 5 * 60_000;
/** Wait before retry n (after the 1st, 2nd, 3rd failure). The 4th failure is final. */
const RETRY_DELAYS_MIN = [1, 5, 30];
export const MAX_ATTEMPTS = RETRY_DELAYS_MIN.length + 1;

export type Failure = {
  id: string;
  shopId: string;
  bookingId: string | null;
  type: string;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
};

export function createDispatcher({ sql, senders }: { sql: Sql; senders: Senders }) {
  /** Claim due rows; SKIP LOCKED lets several workers run at once without sending a row twice. */
  async function claim(now: Date, limit: number, shopIds?: string[]) {
    const leaseUntil = new Date(now.getTime() + LEASE_MS);
    return sql<OutboxRow[]>`
      update public.outbox o
      set next_attempt_at = ${leaseUntil}, attempts = o.attempts + 1
      where o.id in (
        select id from public.outbox
        where status = 'pending' and next_attempt_at <= ${now}
          ${shopIds ? sql`and shop_id in ${sql(shopIds)}` : sql``}
        order by next_attempt_at
        limit ${limit}
        for update skip locked
      )
      returning o.id, o.shop_id, o.booking_id, o.type, o.payload, o.attempts
    `;
  }

  /**
   * Turn due reminders into outbox rows in one statement, so each reminder is
   * queued exactly once (SKIP LOCKED + sent_at) and then gets the outbox retries.
   */
  async function enqueueDueReminders(now: Date, limit: number, shopIds?: string[]) {
    await sql`
      with due as (
        update public.scheduled_messages sm set sent_at = ${now}
        where sm.id in (
          select id from public.scheduled_messages
          where sent_at is null and send_at <= ${now}
            ${shopIds ? sql`and shop_id in ${sql(shopIds)}` : sql``}
          order by send_at
          limit ${limit}
          for update skip locked
        )
        returning sm.shop_id, sm.booking_id
      )
      insert into public.outbox (shop_id, booking_id, type, next_attempt_at)
      select shop_id, booking_id, 'sms_reminder', ${now} from due
    `;
  }

  /**
   * Who to text, decided at send time, not when the row was written: the Client may
   * have replied STOP, the Shop may have turned texts off (or be on Free: texts are Pro),
   * or the Booking may be gone.
   * Returns null when the text should be skipped.
   */
  async function textRecipient(bookingId: string, template: SmsTemplate): Promise<string | null> {
    const [r] = await sql<{ status: string; phone_e164: string | null; sms_opt_out: boolean | null; sms_enabled: boolean }[]>`
      select b.status, c.phone_e164, c.sms_opt_out, (s.sms_enabled and s.plan = 'pro') as sms_enabled
      from public.bookings b
      join public.shops s on s.id = b.shop_id
      left join public.clients c on c.id = b.client_id
      where b.id = ${bookingId}
    `;
    if (!r || !r.sms_enabled || !r.phone_e164 || r.sms_opt_out) return null;
    if (r.status === "cancelled" && template !== "cancelled") return null;
    return r.phone_e164;
  }

  /**
   * Where to email the Client, decided at send time like texts: null when they left no
   * email, or when the Booking was cancelled before a confirmation or move email went out.
   */
  async function emailRecipient(bookingId: string, kind: ClientEmailKind): Promise<string | null> {
    const [r] = await sql<{ status: string; email: string | null }[]>`
      select b.status, c.email
      from public.bookings b
      left join public.clients c on c.id = b.client_id
      where b.id = ${bookingId}
    `;
    if (!r || !r.email) return null;
    if (r.status === "cancelled" && kind !== "cancelled") return null;
    return r.email;
  }

  async function deliver(row: OutboxRow): Promise<"sent" | "skipped"> {
    const p = row.payload;
    // The Booking was deleted (Shop data removed, test cleanup): nothing left to tell anyone.
    // Refunds (and their failure alerts) still go out: money owed doesn't disappear with the row.
    if (!row.booking_id && row.type !== "refund_requested" && row.type !== "refund_failed") return "skipped";
    switch (row.type) {
      case "barber_alert": {
        const { event, barberId, ...details } = p as { event: BarberAlert["event"]; barberId: string };
        await senders.barberAlert({ shopId: row.shop_id, bookingId: row.booking_id!, barberId, event, details });
        return "sent";
      }
      case "sms_confirmation":
      case "sms_reminder":
      case "sms_cancelled":
      case "sms_rescheduled": {
        const template = row.type.slice("sms_".length) as SmsTemplate;
        const to = await textRecipient(row.booking_id!, template);
        if (!to) return "skipped";
        await senders.sms({ shopId: row.shop_id, bookingId: row.booking_id!, to, template });
        return "sent";
      }
      case "email_confirmation":
      case "email_cancelled":
      case "email_rescheduled": {
        const kind = row.type.slice("email_".length) as ClientEmailKind;
        const to = await emailRecipient(row.booking_id!, kind);
        if (!to) return "skipped";
        const { by, from } = p as { by?: ClientEmailMessage["by"]; from?: string };
        await senders.clientEmail({ shopId: row.shop_id, bookingId: row.booking_id!, to, kind, by, from });
        return "sent";
      }
      case "refund_failed": {
        const { amountCents, error } = p as { amountCents: number; error: string };
        await senders.refundFailed({ shopId: row.shop_id, bookingId: row.booking_id!, amountCents, error });
        return "sent";
      }
      case "refund_requested": {
        // Refunds are always in full; the amount was fixed when the Booking was cancelled.
        const { amountCents, reason } = p as { amountCents: number; reason: string };
        await senders.refund({ shopId: row.shop_id, bookingId: row.booking_id!, amountCents, reason });
        return "sent";
      }
      default:
        throw new Error(`unknown outbox type ${row.type}`);
    }
  }

  /**
   * One pass over the due outbox rows. `shopIds` limits the pass to some Shops
   * (used by tests and by a Platform admin retrying one Shop).
   */
  async function run(args: { now: Date; limit?: number; shopIds?: string[] }): Promise<DispatchResult> {
    const result: DispatchResult = { sent: 0, skipped: 0, retrying: 0, failed: 0 };
    await enqueueDueReminders(args.now, args.limit ?? 50, args.shopIds);
    const rows = await claim(args.now, args.limit ?? 50, args.shopIds);
    for (const row of rows) {
      try {
        const outcome = await deliver(row);
        const status = outcome === "sent" ? "done" : "skipped";
        await sql`update public.outbox set status = ${status}, processed_at = ${args.now}, last_error = null where id = ${row.id}`;
        result[outcome] += 1;
      } catch (e) {
        const error = (e instanceof Error ? e.message : String(e)).slice(0, 500);
        if (e instanceof RetryLater) {
          // Not a failure: give the attempt back and wait.
          await sql`
            update public.outbox set next_attempt_at = ${e.retryAt}, attempts = attempts - 1, last_error = ${error}
            where id = ${row.id}
          `;
          result.retrying += 1;
        } else if (row.attempts >= MAX_ATTEMPTS) {
          await sql.begin(async (tx) => {
            await tx`update public.outbox set status = 'failed', processed_at = ${args.now}, last_error = ${error} where id = ${row.id}`;
            if (row.type === "refund_requested") {
              // Money is owed: tell the Owner, not just the admin failures list.
              const { amountCents } = row.payload as { amountCents: number };
              await tx`
                insert into public.outbox (shop_id, booking_id, type, payload, next_attempt_at)
                values (${row.shop_id}, ${row.booking_id}, 'refund_failed', ${tx.json({ amountCents, error })}, ${args.now})
              `;
            }
          });
          void reportMessage(`outbox send gave up: ${row.type}`, { outboxId: row.id, shopId: row.shop_id, type: row.type }, { error });
          result.failed += 1;
        } else {
          const retryAt = new Date(args.now.getTime() + RETRY_DELAYS_MIN[row.attempts - 1] * 60_000);
          await sql`update public.outbox set next_attempt_at = ${retryAt}, last_error = ${error} where id = ${row.id}`;
          result.retrying += 1;
        }
      }
    }
    return result;
  }

  /** Sends that gave up, newest first: what the Platform admin failures view shows. */
  async function failures(args: { shopIds?: string[]; limit?: number } = {}): Promise<Failure[]> {
    const rows = await sql<{ id: string; shop_id: string; booking_id: string | null; type: string; attempts: number; last_error: string | null; created_at: Date }[]>`
      select id, shop_id, booking_id, type, attempts, last_error, created_at
      from public.outbox
      where status = 'failed' ${args.shopIds ? sql`and shop_id in ${sql(args.shopIds)}` : sql``}
      order by created_at desc
      limit ${args.limit ?? 100}
    `;
    return rows.map((r) => ({
      id: r.id,
      shopId: r.shop_id,
      bookingId: r.booking_id,
      type: r.type,
      attempts: r.attempts,
      lastError: r.last_error,
      createdAt: r.created_at,
    }));
  }

  return { run, failures };
}
