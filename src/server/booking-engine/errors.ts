/**
 * Errors the booking engine reports to its callers. Each has a stable `code`
 * the UI maps to a translated message; none carries internal details.
 */
export class BookingError extends Error {
  constructor(
    readonly code: BookingErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "BookingError";
  }
}

export type BookingErrorCode =
  | "SLOT_TAKEN" // the time is no longer free (race lost or not on the grid / in hours)
  | "OUTSIDE_WINDOW" // Client: earlier than 30 min from now or later than 30 days ahead; staff: in the past or over 365 days
  | "OUTSIDE_HOURS" // a staff edit would run into the Barber's break, past closing, or onto a day they don't work
  | "INVALID_INPUT"
  | "INVALID_EMAIL" // a Barber's alert email or a Client's booking email doesn't look like an email
  | "NOT_FOUND"
  | "SHOP_UNAVAILABLE"
  | "PHONE_BLOCKED"
  | "UNPAID_LIMIT" // already 2 active unpaid Bookings for this phone
  | "PAY_ONLINE_REQUIRED" // this phone missed too many recent visits: book with online payment
  | "CUTOFF_PASSED" // too late for the Client to cancel or change online
  | "BOOKING_NOT_ACTIVE" // already cancelled or completed
  | "DAY_HAS_BOOKINGS" // day off / closed day over live Bookings
  | "FORBIDDEN"
  | "BARBER_LIMIT" // a Shop already has its maximum of active Barbers
  | "BARBER_HAS_BOOKINGS" // a Barber with upcoming Bookings cannot be removed yet
  | "OWN_BARBER" // an Owner cannot delete their own Barber profile
  | "SLUG_TAKEN" // another Shop already uses that booking link name
  | "PRO_ONLY" // the feature needs the Pro plan (details.feature says which)
  | "REVIEW_NOT_ALLOWED" // not a finished Booking, or more than 60 days after it
  | "REVIEW_EXISTS" // this Booking already has a review
  | "REVIEW_INVALID"; // rating not 1..5, or the text is longer than 280 characters

export const slotTaken = () => new BookingError("SLOT_TAKEN", "That time was just taken. Please pick another.");
export const outsideWindow = (staff: boolean) =>
  new BookingError(
    "OUTSIDE_WINDOW",
    staff ? "Pick a time from now up to a year ahead." : "Bookings must be at least 30 minutes and at most 30 days ahead.",
  );
export const outsideHours = () =>
  new BookingError("OUTSIDE_HOURS", "That would run into a break or past closing. Pick a shorter service or another time.");
export const notFound = (what: string) => new BookingError("NOT_FOUND", `${what} not found`);
export const invalid = (message: string) => new BookingError("INVALID_INPUT", message);
export const forbidden = () => new BookingError("FORBIDDEN", "You are not allowed to do that.");
export const barberLimit = (max: number) =>
  new BookingError("BARBER_LIMIT", `A shop can have at most ${max} active barbers.`);
export const slugTaken = () => new BookingError("SLUG_TAKEN", "Another shop already uses that link name.");
export const barberHasBookings = (upcoming: number) =>
  new BookingError("BARBER_HAS_BOOKINGS", "Cancel or move this barber's upcoming bookings first.", { upcoming });
export const proOnly = (feature: string) =>
  new BookingError("PRO_ONLY", "This needs the Pro plan.", { feature });
export const ownBarber = () => new BookingError("OWN_BARBER", "You can't delete your own barber profile.");

export function isBookingError(e: unknown, code?: BookingErrorCode): e is BookingError {
  return e instanceof BookingError && (code === undefined || e.code === code);
}

/** Postgres SQLSTATE for an exclusion-constraint violation (our no-double-booking rule). */
export const PG_EXCLUSION_VIOLATION = "23P01";
/** Raised by the day-off / closed-day guard triggers. */
export const PG_DAY_HAS_BOOKINGS = "BB001";
/** Raised by the Barber-limit trigger (more than MAX_ACTIVE_BARBERS active Barbers). */
export const PG_BARBER_LIMIT = "BB002";
/** A row points at something that doesn't exist (here: in another Shop, or deleted). */
export const PG_FOREIGN_KEY_VIOLATION = "23503";
export const PG_UNIQUE_VIOLATION = "23505";

export function pgCode(e: unknown): string | undefined {
  return typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : undefined;
}
