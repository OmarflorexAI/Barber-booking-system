import type { Sql } from "postgres";
import { hashToken } from "@/server/booking-engine";
import { requireOwner } from "@/server/booking-engine/access";
import { BookingError, notFound, pgCode, PG_UNIQUE_VIOLATION } from "@/server/booking-engine/errors";

/**
 * Client reviews of a Shop and its Barbers. No fake reviews: a review is always
 * tied to one real Booking, reached through that Booking's /m manage link, and
 * only once the visit happened (arrived, or confirmed and over), for 60 days.
 * One review per Booking (unique in the DB). Owners can hide a review, not edit it.
 */

/** A review's text is at most this many characters (DB check too). */
export const REVIEW_BODY_MAX = 280;
/** How long after the visit a Client can still leave a review. */
export const REVIEW_WINDOW_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
/** The engine's name for a number blocked before it ever booked (see clients/PLACEHOLDER_NAME). */
const PLACEHOLDER_NAME = "Blocked number";

export type ReviewForToken = {
  canReview: boolean;
  review: { rating: number; body: string; createdAt: Date } | null;
};

export type PublicReview = {
  id: string;
  /** "Marcus T." from the Client's name; null when there is no usable name (the UI localizes "Client"). */
  authorName: string | null;
  barberName: string;
  barberPhotoUrl: string | null;
  serviceName: { en: string; es: string };
  rating: number;
  body: string;
  createdAt: Date;
};

export type OwnerReview = PublicReview & { hidden: boolean; bookingId: string; barberId: string };

const reviewInvalid = () =>
  new BookingError("REVIEW_INVALID", `Pick 1 to 5 stars and keep the text to ${REVIEW_BODY_MAX} characters or fewer.`);
const reviewNotAllowed = () => new BookingError("REVIEW_NOT_ALLOWED", "This visit can't be reviewed.");
const reviewExists = () => new BookingError("REVIEW_EXISTS", "This visit already has a review.");

/** Trims, turns any run of whitespace (line breaks too) into one space and drops control characters. */
export function cleanReviewBody(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/[\u0000-\u0008\u000b\u000e-\u001f\u007f-\u009f]/g, "")
    .replace(/\s+/gu, " ")
    .trim();
}

/** "Marcus Taylor" → "Marcus T."; "Marcus" → "Marcus"; empty or placeholder → null. */
export function shortAuthorName(name: string | null | undefined): string | null {
  const clean = (name ?? "").replace(/\s+/g, " ").trim();
  if (!clean || clean === PLACEHOLDER_NAME) return null;
  const parts = clean.split(" ");
  const first = parts[0];
  if (parts.length === 1) return first;
  const initial = Array.from(parts[parts.length - 1])[0]?.toLocaleUpperCase("en-US");
  return initial ? `${first} ${initial}.` : first;
}

type EligibilityRow = {
  id: string;
  shop_id: string;
  barber_id: string;
  client_id: string | null;
  kind: "booking" | "walk_in";
  status: string;
  ends_at: Date;
};

function eligible(b: EligibilityRow, now: Date): boolean {
  if (b.kind !== "booking") return false;
  const happened = b.status === "arrived" || (b.status === "confirmed" && b.ends_at.getTime() <= now.getTime());
  return happened && now.getTime() <= b.ends_at.getTime() + REVIEW_WINDOW_DAYS * DAY_MS;
}

type ListRow = {
  id: string;
  booking_id: string;
  barber_id: string;
  client_name: string | null;
  barber_name: string;
  barber_photo_url: string | null;
  service_en: string;
  service_es: string;
  rating: number;
  body: string;
  hidden: boolean;
  created_at: Date;
};

const toPublic = (r: ListRow): PublicReview => ({
  id: r.id,
  authorName: shortAuthorName(r.client_name),
  barberName: r.barber_name,
  barberPhotoUrl: r.barber_photo_url,
  serviceName: { en: r.service_en, es: r.service_es },
  rating: r.rating,
  body: r.body,
  createdAt: r.created_at,
});

export function createReviews(sql: Sql) {
  async function bookingForToken(token: string): Promise<EligibilityRow | null> {
    if (!token) return null;
    const [b] = await sql<EligibilityRow[]>`
      select id, shop_id, barber_id, client_id, kind, status, ends_at
      from public.bookings where manage_token_hash = ${hashToken(token)}
    `;
    return b ?? null;
  }

  return {
    /** What the /m page needs: null when the token matches no Booking. */
    async getReviewForToken(token: string, now: Date): Promise<ReviewForToken | null> {
      const b = await bookingForToken(token);
      if (!b) return null;
      const [r] = await sql<{ rating: number; body: string; created_at: Date }[]>`
        select rating, body, created_at from public.reviews where booking_id = ${b.id}
      `;
      return {
        canReview: !r && eligible(b, now),
        review: r ? { rating: r.rating, body: r.body, createdAt: r.created_at } : null,
      };
    },

    /** The Client leaves their one review for this Booking. */
    async leaveReview(args: { token: string; rating: number; body: string; now: Date }): Promise<void> {
      const body = cleanReviewBody(args.body);
      if (!Number.isInteger(args.rating) || args.rating < 1 || args.rating > 5) throw reviewInvalid();
      if (Array.from(body).length > REVIEW_BODY_MAX) throw reviewInvalid();

      const b = await bookingForToken(args.token);
      if (!b) throw notFound("Booking");
      const [existing] = await sql`select 1 from public.reviews where booking_id = ${b.id}`;
      if (existing) throw reviewExists();
      if (!eligible(b, args.now)) throw reviewNotAllowed();

      try {
        await sql`
          insert into public.reviews (shop_id, booking_id, barber_id, client_id, rating, body, created_at)
          values (${b.shop_id}, ${b.id}, ${b.barber_id}, ${b.client_id}, ${args.rating}, ${body}, ${args.now})
        `;
      } catch (e) {
        if (pgCode(e) === PG_UNIQUE_VIOLATION) throw reviewExists();
        throw e;
      }
    },

    /** Public reviews for the landing marquee and the Shop's page: visible, with text, newest first. */
    async listShopReviews(args: { shopId: string; limit?: number }): Promise<PublicReview[]> {
      const limit = Math.max(1, Math.min(100, Math.floor(args.limit ?? 24)));
      const rows = await sql<ListRow[]>`
        select r.id, r.booking_id, r.barber_id, c.name as client_name,
               br.display_name as barber_name, br.photo_url as barber_photo_url,
               s.name_en as service_en, s.name_es as service_es,
               r.rating, r.body, r.hidden, r.created_at
        from public.reviews r
        join public.shops sh on sh.id = r.shop_id
        join public.bookings bk on bk.id = r.booking_id
        join public.barbers br on br.id = r.barber_id
        join public.services s on s.id = bk.service_id
        left join public.clients c on c.id = r.client_id
        where r.shop_id = ${args.shopId} and sh.status = 'active'
          and not r.hidden and r.body <> ''
        order by r.created_at desc, r.id
        limit ${limit}
      `;
      return rows.map(toPublic);
    },

    /** Every review of the Shop, hidden ones too. Owner only. */
    async listReviewsForOwner(args: { userId: string; shopId: string }): Promise<OwnerReview[]> {
      await requireOwner(sql, args.userId, args.shopId);
      const rows = await sql<ListRow[]>`
        select r.id, r.booking_id, r.barber_id, c.name as client_name,
               br.display_name as barber_name, br.photo_url as barber_photo_url,
               s.name_en as service_en, s.name_es as service_es,
               r.rating, r.body, r.hidden, r.created_at
        from public.reviews r
        join public.bookings bk on bk.id = r.booking_id
        join public.barbers br on br.id = r.barber_id
        join public.services s on s.id = bk.service_id
        left join public.clients c on c.id = r.client_id
        where r.shop_id = ${args.shopId}
        order by r.created_at desc, r.id
      `;
      return rows.map((r) => ({ ...toPublic(r), hidden: r.hidden, bookingId: r.booking_id, barberId: r.barber_id }));
    },

    /** The Owner hides (or shows again) one review of their Shop. */
    async setReviewHidden(args: { userId: string; shopId: string; reviewId: string; hidden: boolean }): Promise<void> {
      await requireOwner(sql, args.userId, args.shopId);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(args.reviewId)) throw notFound("Review");
      const rows = await sql`
        update public.reviews set hidden = ${args.hidden}
        where id = ${args.reviewId} and shop_id = ${args.shopId}
        returning id
      `;
      if (rows.length === 0) throw notFound("Review");
    },
  };
}

export type Reviews = ReturnType<typeof createReviews>;
