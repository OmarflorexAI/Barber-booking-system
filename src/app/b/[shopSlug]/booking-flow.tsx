"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import type { BookingEngine } from "@/server/booking-engine";
import type { Slot } from "@/components/slot-picker";
import { Turnstile } from "@/components/turnstile";
import { ClientShell, PhoneIcon } from "@/components/client-shell";
import { Notice } from "@/components/notice";
import { PayTag } from "@/components/pay-tag";
import { formatPhone } from "@/lib/phone";
import { dictionaries, formatCutoff, formatMoney, formatTime, type Dictionary, type Locale } from "@/lib/i18n/dictionaries";
import { createBookingAction } from "./actions";
import { ShopFooter } from "./shop-footer";

type Catalog = NonNullable<Awaited<ReturnType<BookingEngine["getShopCatalog"]>>>;
type Barber = Catalog["barbers"][number];
type Service = Catalog["services"][number];

/** How many days the day row shows (R22). */
const DAYS_AHEAD = 14;
/** The engine's NOTE_MAX (R14); the engine holds the real limit. */
const NOTE_LIMIT = 200;
/** Name, phone and email remembered on this device (R15). Read and written in try/catch. */
const CLIENT_KEY = "bm:client";

const intl = (l: Locale) => (l === "es" ? "es-US" : "en-US");
/** Today's calendar date in the Shop's time zone, as YYYY-MM-DD. */
function todayIn(tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Parts of a local date, read at noon UTC so the date never shifts. */
function dayParts(date: string, locale: Locale) {
  const d = new Date(`${date}T12:00:00Z`);
  const f = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString(intl(locale), { timeZone: "UTC", ...o });
  return {
    weekday: f({ weekday: "short" }).replace(".", ""),
    day: f({ day: "numeric" }),
    month: f({ month: "short" }).replace(".", ""),
    long: f({ weekday: "long", month: "long", day: "numeric" }),
  };
}
function to12h(time: string, locale: Locale): string {
  const [h, m] = time.split(":").map(Number);
  return new Date(Date.UTC(2000, 0, 1, h, m)).toLocaleTimeString(intl(locale), { timeZone: "UTC", hour: "numeric", minute: "2-digit" });
}
/** "until Jan 12": an Offer's stored end is the next local midnight, so its last day is 1 ms earlier. */
function untilLabel(iso: string, tz: string, locale: Locale, t: Dictionary) {
  const day = new Date(new Date(iso).getTime() - 1).toLocaleDateString(intl(locale), { timeZone: tz, month: "short", day: "numeric" });
  return t.home.offerUntil(day.replace(".", ""));
}
function formatLongDay(iso: string, tz: string, locale: Locale) {
  return new Date(iso).toLocaleDateString(intl(locale), { timeZone: tz, weekday: "long", month: "long", day: "numeric" });
}
function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}
const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
/** The bio in the Client's language, else the one the Barber wrote (Q35: no auto-translation). */
function bioFor(b: Barber, locale: Locale) {
  const [mine, other] = locale === "es" ? [b.bioEs, b.bio] : [b.bio, b.bioEs];
  return mine.trim() || other.trim();
}
const hasProfile = (b: Barber, locale: Locale) => !!(b.photoUrl || bioFor(b, locale) || b.instagram || b.gallery.length > 0);

const GROUPS = ["morning", "afternoon", "evening"] as const;
const groupOf = (time: string) => {
  const h = Number(time.slice(0, 2));
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
};

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const r = await fetch(url, { signal, cache: "no-store" });
  const body = await r.json();
  if (!r.ok) throw new Error(body.code ?? "UNKNOWN");
  return body as T;
}

type Remembered = { name: string; phone: string; email: string };
const storeListeners = new Set<() => void>();
function subscribeRemembered(fn: () => void) {
  storeListeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    storeListeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
}
function rememberedRaw(): string | null {
  try {
    return window.localStorage.getItem(CLIENT_KEY);
  } catch {
    return null;
  }
}
function parseRemembered(raw: string | null): Remembered | null {
  try {
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<Remembered>;
    if (typeof v.name !== "string" || typeof v.phone !== "string") return null;
    return { name: v.name, phone: v.phone, email: typeof v.email === "string" ? v.email : "" };
  } catch {
    return null;
  }
}
function writeRemembered(v: Remembered | null) {
  try {
    if (v) window.localStorage.setItem(CLIENT_KEY, JSON.stringify(v));
    else window.localStorage.removeItem(CLIENT_KEY);
  } catch {
    // Private mode or blocked storage: the form simply starts empty next time.
  }
  storeListeners.forEach((fn) => fn());
}

/** A Service and/or Barber ("any" = any available) picked before booking opens (home page cards). */
export type BookingPreset = { serviceId: string | null; barberId: string | "any" | null };
const EMPTY_PRESET: BookingPreset = { serviceId: null, barberId: null };

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
/** A ruled row inside one .c-card (the recipe in globals.css → "Client pages (premium)"). */
const rowClass = "c-row press w-full justify-between gap-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink";
const h2Class = "text-lg leading-tight font-semibold tracking-[-0.015em]";

type Result = { manageToken: string; barberId: string; startsAt: string; priceCents: number; bookedAt: string };

/**
 * Booking on one scrolling screen (simplified flow, R13 to R16): Barber, haircut, a row of the
 * next 14 days, the free times, a live summary, an optional note, name and phone, and a sticky
 * button that says what happens. After booking the same column shows the Done screen.
 */
export function BookingFlow({
  catalog,
  locale,
  fromSite = false,
  preset = EMPTY_PRESET,
  homeHref,
}: {
  catalog: Catalog;
  locale: Locale;
  fromSite?: boolean;
  /** Choices made on the home page (already checked by the page). */
  preset?: BookingPreset;
  /** The Back link returns here (the Client home). */
  homeHref?: string;
}) {
  const t = dictionaries[locale];
  const tb = t.book;
  const { shop, services, barbers } = catalog;

  const [serviceId, setServiceId] = useState<string | null>(preset.serviceId);
  const [barberId, setBarberId] = useState<string | "any">(preset.barberId ?? "any");
  const [barberOpen, setBarberOpen] = useState(false);
  const [haircutOpen, setHaircutOpen] = useState(!preset.serviceId);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [note, setNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  // The header's Barber step: done once a Barber is picked here or on the home.
  const [barberChosen, setBarberChosen] = useState(preset.barberId !== null);
  // Name and phone from last time (R15). The server and the first paint have none; the
  // device's copy fills the fields until the Client types (then their own text wins).
  const rememberedJson = useSyncExternalStore(subscribeRemembered, rememberedRaw, () => null);
  const saved = parseRemembered(rememberedJson);
  const [typedName, setName] = useState<string | null>(null);
  const [typedPhone, setPhone] = useState<string | null>(null);
  const [typedEmail, setEmail] = useState<string | null>(null);
  const name = typedName ?? saved?.name ?? "";
  const phone = typedPhone ?? saved?.phone ?? "";
  const email = typedEmail ?? saved?.email ?? "";
  const remembered = !!saved && typedName === null && typedPhone === null;
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  // A Turnstile token works once: after any answer that keeps the Client here, a fresh widget issues a new one.
  const [turnstileKey, setTurnstileKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [profile, setProfile] = useState<Barber | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const errorRef = useRef<HTMLDivElement>(null);
  const timesRef = useRef<HTMLElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  // Bot check is on when a site key is configured; until it issues a token the server would reject the booking.
  const botCheckOn = !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const botCheckDone = !botCheckOn || !!turnstileToken;

  const [days] = useState(() => {
    const today = todayIn(shop.timezone);
    return Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i));
  });

  const service = services.find((s) => s.id === serviceId) ?? null;
  const barber = barberId === "any" ? null : (barbers.find((b) => b.id === barberId) ?? null);
  const offering = barbers.filter((b) => (serviceId ? b.services[serviceId] : Object.keys(b.services).length > 0));
  const listedServices = barber ? services.filter((s) => barber.services[s.id]) : services;
  const serviceName = (s: { nameEn: string; nameEs: string }) => (locale === "es" ? s.nameEs : s.nameEn);
  const takingBookings = services.length > 0 && barbers.length > 0;

  /** What this haircut costs with the chosen Barber; for "any", the lowest, marked "from" when prices differ. */
  function priceOf(s: Service, b: Barber | null = barber) {
    const p = b?.services[s.id];
    if (p) {
      const until = p.specialEndsAt ? untilLabel(p.specialEndsAt, shop.timezone, locale, t) : null;
      return { cents: p.priceCents, regular: p.specialEndsAt ? p.regularPriceCents : null, from: false, until };
    }
    const until = s.specialEndsAt ? untilLabel(s.specialEndsAt, shop.timezone, locale, t) : null;
    return { cents: s.fromPriceCents, regular: s.specialEndsAt ? s.regularPriceCents : null, from: s.pricesVary, until };
  }

  // Which of the 14 days have a free time. Keeps the chosen day if it still has one, else
  // moves to the first that does.
  const openKey = service ? `${service.id}|${barberId}|${refreshKey}` : "";
  const [open, setOpen] = useState<{ key: string; days: Set<string> | null }>({ key: "", days: null });
  useEffect(() => {
    if (!openKey || !service) return;
    const ctrl = new AbortController();
    const q = new URLSearchParams({ shopId: shop.id, serviceId: service.id, barberId, from: days[0], days: String(DAYS_AHEAD) });
    getJson<{ open: string[] }>(`/api/availability/days?${q}`, ctrl.signal)
      .then((body) => {
        const set = new Set(body.open);
        setOpen({ key: openKey, days: set });
        setDate((d) => (d && set.has(d) ? d : (body.open[0] ?? d ?? days[0])));
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        // Without the hints every day still works.
        setOpen({ key: openKey, days: null });
        setDate((d) => d ?? days[0]);
      });
    return () => ctrl.abort();
  }, [openKey, service, shop.id, barberId, days]);
  const openDays = open.key === openKey ? open.days : null;
  const openLoaded = open.key === openKey;

  // The free times of the chosen day.
  const slotsKey = service && date ? `${service.id}|${barberId}|${date}|${refreshKey}` : "";
  const [times, setTimes] = useState<{ key: string; slots: Slot[] | null; error: string | null }>({ key: "", slots: null, error: null });
  useEffect(() => {
    if (!slotsKey || !service || !date) return;
    const ctrl = new AbortController();
    const q = new URLSearchParams({ shopId: shop.id, serviceId: service.id, barberId, date });
    getJson<{ slots: Slot[] }>(`/api/availability?${q}`, ctrl.signal)
      .then((body) => setTimes({ key: slotsKey, slots: body.slots, error: null }))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setTimes({ key: slotsKey, slots: null, error: e.message });
      });
    return () => ctrl.abort();
  }, [slotsKey, service, shop.id, barberId, date]);
  const timesLoading = times.key !== slotsKey;
  const timesStale = timesLoading && times.key !== "";

  // Keep the chosen day in view inside its row (the row scrolls; the page doesn't).
  useEffect(() => {
    const row = rowRef.current;
    const chip = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !chip) return;
    const left = chip.offsetLeft - row.clientWidth / 2 + chip.clientWidth / 2;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollTo({ left, behavior: reduce ? "auto" : "smooth" });
  }, [date]);

  // An error must be seen where the Client is looking.
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [error]);

  // The Done screen starts at the top, with focus on its heading for screen readers.
  useEffect(() => {
    if (!result) return;
    window.scrollTo({ top: 0 });
    doneRef.current?.focus({ preventScroll: true });
  }, [result]);

  function pickBarber(id: string | "any") {
    setError(null);
    setBarberId(id);
    setBarberChosen(true);
    setBarberOpen(false);
    setSlot(null);
  }
  function pickService(id: string) {
    setError(null);
    setServiceId(id);
    setHaircutOpen(false);
    setSlot(null);
  }
  function pickDay(d: string) {
    setDate(d);
    setSlot(null);
  }
  const nextOpenDay = date && openDays ? days.find((d) => d > date && openDays.has(d)) : undefined;

  function forget() {
    writeRemembered(null);
    setName(null);
    setPhone(null);
    setEmail(null);
  }

  function submit(payment: "in_person" | "online") {
    if (!serviceId || !slot) return;
    setError(null);
    startTransition(async () => {
      const r = await createBookingAction({
        shopId: shop.id,
        serviceId,
        barberId,
        startsAt: slot.startsAt,
        name,
        phone,
        email: email.trim(),
        paymentMethod: payment,
        locale,
        note: note.trim() || undefined,
        turnstileToken: turnstileToken ?? undefined,
      });
      if (r.ok) writeRemembered({ name: name.trim(), phone: phone.trim(), email: email.trim() });
      if (r.ok && r.checkoutUrl) {
        window.location.assign(r.checkoutUrl);
        return;
      }
      if (r.ok && payment === "online") {
        // Checkout couldn't start: the manage page has "Pay now" for the rest of the hold.
        router.push(`/m/${r.manageToken}`);
        return;
      }
      if (r.ok) {
        setResult({ ...r, bookedAt: new Date().toISOString() });
        return;
      }
      setTurnstileToken(null);
      setTurnstileKey((k) => k + 1);
      setError(t.errors[r.code] ?? t.errors.UNKNOWN);
      if (r.code === "SLOT_TAKEN" || r.code === "OUTSIDE_WINDOW") {
        setSlot(null);
        setRefreshKey((k) => k + 1);
        timesRef.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
    });
  }

  const shell = (children: React.ReactNode) => (
    <ClientShell locale={locale} t={t} shop={shop} shopNameAs="h1" backHref={fromSite ? (locale === "es" ? "/es" : "/") : undefined}>
      {children}
    </ClientShell>
  );

  if (!takingBookings) return shell(<EmptyNotice text={t.errors.SHOP_UNAVAILABLE} phone={shop.phone} t={t} />);

  if (result && service) {
    const doneBarber = barbers.find((b) => b.id === result.barberId) ?? null;
    return shell(
      <Confirmation
        t={t}
        locale={locale}
        headingRef={doneRef}
        shop={shop}
        barber={doneBarber}
        serviceName={serviceName(service)}
        result={result}
        durationMin={service.durationMin}
        onAgain={() => {
          setResult(null);
          setSlot(null);
          setNote("");
          setNoteOpen(false);
          setRefreshKey((k) => k + 1);
          // The just-saved details fill the form again, with "Not you?" beside them.
          setName(null);
          setPhone(null);
          setEmail(null);
          window.scrollTo({ top: 0 });
        }}
      />,
    );
  }

  const slotTime = slot ? formatTime(slot.startsAt, shop.timezone, locale) : null;
  const price = service ? priceOf(service) : null;
  const slots = timesLoading && !timesStale ? null : times.slots;
  const busy = pending || !botCheckDone;
  const buttonLabel = (ready: string) => (pending ? t.booking : !slot ? tb.pickTime : !botCheckDone ? t.verifying : ready);

  // The four steps in the header follow what the Client has chosen. "Any available barber" is the
  // default, so the Barber step counts as done once a haircut is picked (or a Barber was).
  const done = [barberChosen || !!service, !!service, !!slot, false];
  const current = done.indexOf(false);
  const monthLabel = new Date(`${date ?? days[0]}T12:00:00Z`).toLocaleDateString(intl(locale), { timeZone: "UTC", month: "long", year: "numeric" });
  const ready = !!slot && !pending && botCheckDone;

  /** "Available today", "Next: Tomorrow 10:00 AM", "Next: Fri 9:30 AM" (the home's wording and dot). */
  function freeOf(b: Barber): { text: string; state: "today" | "later" | "none" } {
    if (!b.nextFreeAt) return { text: t.home.noOpenings, state: "none" };
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: shop.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(b.nextFreeAt));
    const time = formatTime(b.nextFreeAt, shop.timezone, locale);
    if (day === days[0]) return { text: t.home.availableToday, state: "today" };
    if (day === days[1]) return { text: t.home.nextFree(`${t.home.tomorrow} ${time}`), state: "later" };
    return { text: t.home.nextFree(`${dayParts(day, locale).weekday} ${time}`), state: "later" };
  }
  /** The day row's arrows move it by most of its width (the row scrolls; the page doesn't). */
  function scrollDays(dir: 1 | -1) {
    const row = rowRef.current;
    if (!row) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollBy({ left: dir * row.clientWidth * 0.8, behavior: reduce ? "auto" : "smooth" });
  }

  return (
    <ClientShell locale={locale} t={t} shop={null} backHref={fromSite ? (locale === "es" ? "/es" : "/") : undefined}>
      {/* The compact dark header (both themes, like the home's hero): name, line, the four steps. */}
      <div className={`c-home-hero relative mx-[calc(50%-50vw)] -mt-(--cbar-h) overflow-hidden ${shop.coverUrl ? "" : "c-home-hero-plain"}`}>
        {shop.coverUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- Storage URL, already sized on upload
          <img src={shop.coverUrl} alt="" fetchPriority="high" className="c-in-photo absolute inset-0 size-full object-cover" />
        )}
        <div aria-hidden="true" className="c-home-hero-shade absolute inset-0" />
        <div className="relative mx-auto flex w-full max-w-3xl flex-col items-center px-4 pt-[calc(var(--cbar-h)+0.5rem)] pb-5 text-center lg:pb-7">
          {homeHref && (
            <Link href={homeHref} className={`c-bk-back press -ml-2 inline-flex min-h-11 items-center gap-1 self-start rounded-full pr-3.5 pl-2 text-sm font-medium ${focusRing}`}>
              <BackChevron />
              {t.back}
            </Link>
          )}
          <h1 className="c-in c-bk-name mt-1" style={{ "--i": 1 } as React.CSSProperties}>
            {shop.name}
          </h1>
          <p className="c-in c-home-hero-dim mt-1.5 text-[0.9375rem]" style={{ "--i": 2 } as React.CSSProperties}>
            {tb.headerLine}
          </p>
          <ol aria-label={tb.stepsLabel} className="c-in c-bk-steps mt-5 grid w-full max-w-xl grid-cols-4" style={{ "--i": 3 } as React.CSSProperties}>
            {tb.steps.map((label, i) => (
              <li key={label} className="c-bk-step" data-state={done[i] ? "done" : i === current ? "current" : "todo"} aria-current={i === current ? "step" : undefined}>
                <span className="c-bk-step-icon">
                  <StepGlyph step={i} />
                  {done[i] && (
                    <span className="c-bk-badge">
                      <TickGlyph />
                    </span>
                  )}
                </span>
                <span className="text-[0.75rem] leading-tight font-medium text-balance sm:text-[0.8125rem]">
                  {label}
                  {done[i] && <span className="sr-only">, {tb.stepDone}</span>}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <form
        className="c-book-wide relative flex flex-1 flex-col gap-5 pt-6 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          const via = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("data-pay");
          submit(via === "online" ? "online" : "in_person");
        }}
      >
        {/* 1 + 2. The chosen Barber and the chosen haircut, side by side from 768px. */}
        <div className="grid gap-4 md:grid-cols-2 md:items-stretch">
          <section
            aria-labelledby="bk-barber"
            className={`c-in c-card flex flex-col gap-3 p-4 ${barberOpen ? "md:col-span-2" : ""}`}
            style={{ "--i": 0 } as React.CSSProperties}
          >
            <div className="flex min-h-6 items-center justify-between gap-3">
              <h2 id="bk-barber" className="c-bk-eyebrow">
                {tb.barber}
              </h2>
              {barberOpen && <ChangeButton t={t} label={tb.changeBarber} open controls="bk-barber-list" onClick={() => setBarberOpen(false)} />}
            </div>
            {barberOpen ? (
              <ul id="bk-barber-list" aria-label={tb.chooseBarber} className="c-in c-card-list -mx-4 -mb-4 divide-y divide-line overflow-hidden border-t border-line [--sep:5rem]">
                <li>
                  <button type="button" aria-pressed={barberId === "any"} onClick={() => pickBarber("any")} className={`${rowClass} min-h-[4.5rem]!`}>
                    <span className="flex min-w-0 items-center gap-3.5">
                      <AnyAvatar size="size-12" />
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="block font-semibold tracking-[-0.01em]">{t.anyBarber}</span>
                        <span className="block text-sm text-muted">{t.anyBarberHint}</span>
                      </span>
                    </span>
                    {service && <PriceTag t={t} price={priceOf(service, null)} />}
                  </button>
                </li>
                {offering.map((b) => (
                  <li key={b.id} className="flex items-stretch">
                    <button
                      type="button"
                      aria-pressed={barberId === b.id}
                      onClick={() => pickBarber(b.id)}
                      className={`${rowClass} min-h-[4.5rem]! min-w-0 flex-1 ${hasProfile(b, locale) ? "pr-2!" : ""}`}
                    >
                      <span className="flex min-w-0 items-center gap-3.5">
                        <Avatar barber={b} size="size-12" />
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="block truncate font-semibold tracking-[-0.01em]">{b.displayName}</span>
                          {b.specialties.length > 0 && <span className="block truncate text-sm text-muted">{b.specialties.join(" · ")}</span>}
                        </span>
                      </span>
                      {service && <PriceTag t={t} price={priceOf(service, b)} />}
                    </button>
                    {hasProfile(b, locale) && (
                      <span className="flex shrink-0 items-center pr-3 pl-1">
                        <button type="button" onClick={() => setProfile(b)} className={`c-chip c-chip-quiet press px-3.5! text-sm font-medium whitespace-nowrap ${focusRing}`}>
                          {b.gallery.length > 0 ? t.seeWork : t.aboutBarber}
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex items-center gap-4">
                {barber ? <Avatar barber={barber} size="size-20" /> : <AnyAvatar size="size-20" />}
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                  <p className="max-w-full truncate text-xl leading-tight font-semibold tracking-[-0.02em]">{barber ? barber.displayName : t.anyBarber}</p>
                  {barber ? (
                    <p className="flex items-center gap-2 text-sm text-muted">
                      <span aria-hidden="true" className="c-home-dot" data-state={freeOf(barber).state} />
                      {freeOf(barber).text}
                    </p>
                  ) : (
                    <p className="text-sm text-muted">{t.anyBarberHint}</p>
                  )}
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    <ChangeButton t={t} label={tb.changeBarber} open={false} controls="bk-barber-list" onClick={() => setBarberOpen(true)} />
                    {barber && hasProfile(barber, locale) && (
                      <button type="button" onClick={() => setProfile(barber)} className={`c-chip c-chip-quiet press shrink-0 px-3.5! text-sm font-medium whitespace-nowrap ${focusRing}`}>
                        {barber.gallery.length > 0 ? t.seeWork : t.aboutBarber}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
            <BarberSheet
              barber={profile}
              t={t}
              locale={locale}
              priceCents={profile && serviceId ? (profile.services[serviceId]?.priceCents ?? null) : null}
              onClose={() => setProfile(null)}
              onChoose={(b) => {
                setProfile(null);
                pickBarber(b.id);
              }}
            />
          </section>

          <section
            aria-labelledby="bk-haircut"
            className={`c-in c-card flex flex-col gap-3 p-4 ${haircutOpen || !service ? "md:col-span-2" : ""}`}
            style={{ "--i": 1 } as React.CSSProperties}
          >
            <div className="flex min-h-6 items-center justify-between gap-3">
              <h2 id="bk-haircut" className="c-bk-eyebrow">
                {tb.haircut}
              </h2>
              {service && haircutOpen && <ChangeButton t={t} label={tb.changeHaircut} open controls="bk-haircut-list" onClick={() => setHaircutOpen(false)} />}
            </div>
            {haircutOpen || !service ? (
              <ul id="bk-haircut-list" aria-label={tb.chooseHaircut} className="c-in c-card-list -mx-4 -mb-4 divide-y divide-line overflow-hidden border-t border-line">
                {listedServices.map((s) => (
                  <li key={s.id}>
                    <button type="button" aria-pressed={serviceId === s.id} onClick={() => pickService(s.id)} className={`${rowClass} min-h-16!`}>
                      <ServiceLine t={t} name={serviceName(s)} minutes={s.durationMin} />
                      <PriceTag t={t} price={priceOf(s)} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex items-center gap-4">
                {service.photoUrl ? (
                  <span className="c-photo size-20 shrink-0 overflow-hidden rounded-2xl">
                    {/* eslint-disable-next-line @next/next/no-img-element -- Storage URL, already sized on upload */}
                    <img src={service.photoUrl} alt="" width={160} height={160} loading="lazy" className="size-full object-cover" />
                  </span>
                ) : (
                  <span aria-hidden="true" className="c-home-initials grid size-20 shrink-0 place-items-center rounded-2xl">
                    <ScissorsGlyph className="h-7 w-7" />
                  </span>
                )}
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                  <p className="text-lg leading-snug font-semibold tracking-[-0.015em]">{serviceName(service)}</p>
                  <p className="inline-flex items-center gap-1.5 text-sm text-muted tabular-nums">
                    <ClockIcon />
                    {service.durationMin} {t.min}
                  </p>
                  {price && (
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      {price.from && <span className="text-sm text-muted">{t.from}</span>}
                      <span className="c-bk-price">{formatMoney(price.cents)}</span>
                      {price.regular !== null && (
                        <s className="text-[0.9375rem] text-muted tabular-nums">
                          <span className="sr-only">{t.home.regularPrice} </span>
                          {formatMoney(price.regular)}
                        </s>
                      )}
                      {price.until && <span className="text-sm text-muted">{price.until}</span>}
                    </p>
                  )}
                  <div className="mt-1">
                    <ChangeButton t={t} label={tb.changeHaircut} open={false} controls="bk-haircut-list" onClick={() => setHaircutOpen(true)} />
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* 3 + 4. Day and time, side by side from 768px. */}
        {!service ? (
          <p className="c-in c-card px-4 py-4 text-muted" style={{ "--i": 2 } as React.CSSProperties}>
            {tb.pickHaircutFirst}
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 md:items-start">
            <section aria-labelledby="bk-day" className="c-in c-card flex min-w-0 flex-col gap-3 p-4" style={{ "--i": 2 } as React.CSSProperties}>
              <h2 id="bk-day" className="c-bk-title">
                <CalendarIcon />
                {tb.chooseDate}
              </h2>
              <div className="flex items-center justify-between gap-2">
                <button type="button" aria-label={tb.earlierDays} onClick={() => scrollDays(-1)} className={`c-bk-arrow press ${focusRing}`}>
                  <BackChevron />
                </button>
                <p className="font-semibold tabular-nums first-letter:uppercase">{monthLabel}</p>
                <button type="button" aria-label={tb.laterDays} onClick={() => scrollDays(1)} className={`c-bk-arrow press ${focusRing}`}>
                  <span className="-scale-x-100">
                    <BackChevron />
                  </span>
                </button>
              </div>
              <div ref={rowRef} role="group" aria-label={tb.day} className="c-dayrow -mx-4 flex gap-2 overflow-x-auto px-4 pt-2 pb-1">
                {days.map((d) => {
                  const p = dayParts(d, locale);
                  const on = d === date;
                  const closed = openLoaded && openDays ? !openDays.has(d) : false;
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      aria-label={`${p.long}${d === days[0] ? `, ${t.today}` : ""}${closed ? `, ${t.noSlots}` : ""}`}
                      aria-current={d === days[0] ? "date" : undefined}
                      onClick={() => pickDay(d)}
                      className={`c-bk-day ${closed ? "is-closed" : ""} ${focusRing}`}
                    >
                      <span aria-hidden="true" className="text-xs font-medium first-letter:uppercase">
                        {p.weekday}
                      </span>
                      <span aria-hidden="true" className="text-xl leading-6 font-semibold tabular-nums">
                        {p.day}
                      </span>
                      {on && (
                        <span className="c-bk-badge">
                          <TickGlyph />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            <section ref={timesRef} aria-labelledby="bk-time" className="c-in c-card flex min-w-0 scroll-mt-24 flex-col gap-3 p-4" style={{ "--i": 3 } as React.CSSProperties}>
              <div className="flex items-center justify-between gap-3">
                <h2 id="bk-time" className="c-bk-title">
                  <ClockIcon className="h-5 w-5 shrink-0" />
                  {tb.chooseTime}
                </h2>
                <p className="shrink-0 text-xs text-muted">{t.nyTimeShort}</p>
              </div>
              {date && (
                <p className="text-sm font-medium text-muted first-letter:uppercase" aria-live="polite">
                  {dayParts(date, locale).long}
                </p>
              )}
              {openLoaded && openDays && openDays.size === 0 ? (
                <EmptyTimes text={tb.noTimesTwoWeeks}>
                  {shop.phone && (
                    <a href={telHref(shop.phone)} className={`c-btn c-btn-secondary press ${focusRing}`}>
                      <PhoneIcon />
                      {t.callShop}
                    </a>
                  )}
                </EmptyTimes>
              ) : !slots && !times.error ? (
                <div className="grid grid-cols-3 gap-2" role="status" aria-busy="true">
                  <span className="sr-only">{t.loadingSlots}</span>
                  {Array.from({ length: 9 }, (_, i) => (
                    <div key={i} className="h-12 rounded-[0.875rem] bg-raised motion-safe:animate-pulse" style={{ animationDelay: `${i * 60}ms` }} />
                  ))}
                </div>
              ) : (
                <div className={`c-times-list flex flex-col gap-4 ${timesStale ? "is-stale" : ""}`} inert={timesStale} aria-hidden={timesStale || undefined}>
                  {timesStale && (
                    <p role="status" className="sr-only">
                      {t.loadingSlots}
                    </p>
                  )}
                  {times.error && (
                    <Notice role="alert">
                      <p>{t.errors[times.error] ?? t.errors.UNKNOWN}</p>
                    </Notice>
                  )}
                  {slots && slots.length === 0 && (
                    <EmptyTimes text={t.noSlots}>
                      {nextOpenDay && (
                        <button type="button" className={`c-btn c-btn-secondary press ${focusRing}`} onClick={() => pickDay(nextOpenDay)}>
                          {t.nextFreeDay}
                          <ArrowIcon />
                        </button>
                      )}
                    </EmptyTimes>
                  )}
                  {slots &&
                    slots.length > 0 &&
                    GROUPS.map((g) => {
                      const group = slots.filter((s) => groupOf(s.time) === g);
                      if (group.length === 0) return null;
                      return (
                        <div key={g} role="group" aria-label={t.dayParts[g]} className="flex flex-col gap-2">
                          <h3 className="text-xs font-medium text-muted">{t.dayParts[g]}</h3>
                          <div className="grid grid-cols-3 gap-2">
                            {group.map((s) => {
                              const on = slot?.startsAt === s.startsAt;
                              return (
                                <button
                                  key={s.startsAt}
                                  type="button"
                                  aria-pressed={on}
                                  onClick={() => {
                                    setError(null);
                                    setSlot(s);
                                  }}
                                  className={`c-time c-bk-time min-h-12 px-1 text-[0.9375rem] font-medium whitespace-nowrap tabular-nums ${on ? "text-paper" : "text-ink"} ${focusRing}`}
                                >
                                  {to12h(s.time, locale)}
                                  {on && (
                                    <span className="c-bk-badge">
                                      <TickGlyph />
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* 5. Your booking: a green-ringed card that fills in as the Client chooses. */}
        <section aria-labelledby="bk-summary" className="c-in c-card c-bk-summary flex flex-col gap-4 p-4" style={{ "--i": 4 } as React.CSSProperties}>
          <h2 id="bk-summary" className="c-bk-title">
            <span aria-hidden="true" className="c-bk-summary-icon">
              <TickGlyph />
            </span>
            {t.yourBooking}
          </h2>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center" aria-live="polite">
            <div className="flex min-w-0 items-center gap-3.5 sm:w-[44%] sm:shrink-0 sm:border-r sm:border-line sm:pr-4">
              {barber ? <Avatar barber={barber} size="size-16" /> : <AnyAvatar size="size-16" />}
              <dl className="flex min-w-0 flex-col gap-1.5 text-sm">
                <div className="min-w-0">
                  <dt className="text-xs text-muted">{tb.barber}</dt>
                  <dd className="truncate text-base font-semibold">{barber ? barber.displayName : t.anyBarber}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted">{tb.haircut}</dt>
                  <dd className="font-medium">{service ? serviceName(service) : <Unpicked t={t} />}</dd>
                </div>
              </dl>
            </div>
            <dl className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
              <SummaryRow icon={<CalendarIcon className="h-4 w-4 shrink-0" />} label={tb.day} value={slot ? formatLongDay(slot.startsAt, shop.timezone, locale) : date ? dayParts(date, locale).long : <Unpicked t={t} />} />
              <SummaryRow icon={<ClockIcon />} label={tb.time} value={slotTime ?? <Unpicked t={t} />} />
              {service && <SummaryRow icon={<HourglassGlyph />} label={tb.length} value={`${service.durationMin} ${t.min}`} />}
              {price && (
                <SummaryRow
                  icon={<TagGlyph />}
                  label={tb.price}
                  value={
                    <span className="inline-flex flex-wrap items-baseline justify-end gap-x-2">
                      {price.from && <span className="text-xs font-normal text-muted">{t.from}</span>}
                      <span className="c-bk-ok text-base font-semibold tabular-nums">{formatMoney(price.cents)}</span>
                      {price.regular !== null && (
                        <span className="font-normal text-muted tabular-nums line-through">
                          <span className="sr-only">{t.home.regularPrice} </span>
                          {formatMoney(price.regular)}
                        </span>
                      )}
                      {price.until && <span className="text-xs font-normal text-muted">{price.until}</span>}
                    </span>
                  }
                />
              )}
            </dl>
          </div>
        </section>

        {/* 6. Note: a row that opens the field. */}
        <section className="c-in" style={{ "--i": 5 } as React.CSSProperties}>
          <button
            type="button"
            aria-expanded={noteOpen}
            aria-controls="bk-note"
            onClick={() => {
              setNoteOpen((o) => !o);
              if (!noteOpen) requestAnimationFrame(() => noteRef.current?.focus());
            }}
            className={`c-card c-bk-row press flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left ${focusRing}`}
          >
            <span aria-hidden="true" className="c-bk-row-icon">
              <PencilGlyph />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-semibold">{tb.addNote}</span>
              <span className="truncate text-sm text-muted">{note.trim() || tb.notePlaceholder}</span>
            </span>
            <span aria-hidden="true" className="c-bk-row-chevron" data-open={noteOpen || undefined}>
              <BackChevron />
            </span>
          </button>
          <label id="bk-note" hidden={!noteOpen} className="mt-3 flex flex-col gap-1.5">
            <span className="text-sm font-medium">{tb.note}</span>
            <input
              ref={noteRef}
              className="c-field"
              name="note"
              maxLength={NOTE_LIMIT}
              autoComplete="off"
              placeholder={tb.notePlaceholder}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </section>

        {/* 7. Name and phone */}
        <section aria-labelledby="bk-details" className="c-in flex flex-col gap-4 pt-2" style={{ "--i": 6 } as React.CSSProperties}>
          <SectionHead id="bk-details" title={tb.details}>
            {remembered && (
              <button type="button" onClick={forget} className={`-mr-2 min-h-11 rounded-full px-2 text-sm font-medium text-muted hover:text-ink ${focusRing}`}>
                <span className="c-link">{tb.notYou}</span>
              </button>
            )}
          </SectionHead>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t.name}</span>
            <input className="c-field" name="name" autoComplete="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t.phone}</span>
            <input
              className="c-field tabular-nums"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <span className="text-sm text-muted">{t.phoneHint}</span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t.clientEmail}</span>
            <input
              className="c-field"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <span className="text-sm text-muted">{t.clientEmailHint}</span>
          </label>
        </section>

        <ul className="c-in flex flex-col gap-2.5 text-sm leading-relaxed text-muted" style={{ "--i": 7 } as React.CSSProperties}>
          {shop.onlinePayments && <FinePrint icon="card">{t.payOnlineHint}</FinePrint>}
          <FinePrint icon="refund">{t.refundRule(formatCutoff(shop.cancelCutoffMinutes, locale))}</FinePrint>
          <FinePrint icon="tip">{t.tipsInPerson}</FinePrint>
          {/* Only promise texts when this Shop actually sends them. */}
          {shop.smsEnabled && <FinePrint icon="text">{t.smsConsent}</FinePrint>}
        </ul>

        <Turnstile key={turnstileKey} onToken={setTurnstileToken} lang={locale} />

        {/* 8. The button that says what happens, in thumb reach. */}
        <div role="group" aria-label={t.yourBooking} className="c-dock c-dock-bare sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mt-auto flex flex-col gap-2">
          {error && (
            <Notice ref={errorRef} role="alert">
              <p>{error}</p>
            </Notice>
          )}
          {shop.onlinePayments ? (
            <div className="flex flex-col gap-2 min-[25rem]:flex-row">
              <button type="submit" data-pay="online" className={`c-btn c-btn-primary c-home-cta press w-full min-[25rem]:flex-1 ${focusRing}`} disabled={busy || !slot} aria-busy={pending || undefined}>
                <span className="c-btn-label">{buttonLabel(tb.payNow)}</span>
                <span aria-hidden="true" className="c-spin" />
              </button>
              <button type="submit" data-pay="in_person" className={`c-btn c-btn-secondary press w-full min-[25rem]:flex-1 ${focusRing}`} disabled={busy || !slot}>
                {tb.payAtShop}
              </button>
            </div>
          ) : (
            <button type="submit" data-pay="in_person" className={`c-btn c-btn-primary c-home-cta press w-full text-base! ${focusRing}`} disabled={busy || !slot} aria-busy={pending || undefined}>
              <span className="c-btn-label">
                {ready && <CalendarIcon />}
                {buttonLabel(tb.confirmMine)}
                {ready && <ArrowIcon />}
              </span>
              <span aria-hidden="true" className="c-spin" />
            </button>
          )}
        </div>
      </form>

      <ShopFooter shop={shop} t={t} locale={locale} />
    </ClientShell>
  );
}

function SectionHead({ id, title, children }: { id: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <h2 id={id} className={h2Class}>
        {title}
      </h2>
      {children}
    </div>
  );
}

/** Opens or closes a chooser. Closed: the accent-outline "Change barber" pill; open: "Close". */
function ChangeButton(props: { t: Dictionary; label: string; open: boolean; controls: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={props.open ? undefined : props.label}
      aria-expanded={props.open}
      aria-controls={props.open ? props.controls : undefined}
      onClick={props.onClick}
      className={`c-bk-change press ${props.open ? "is-quiet" : ""} ${focusRing}`}
    >
      {!props.open && <SwapGlyph />}
      {props.open ? props.t.close : props.label}
    </button>
  );
}

function ServiceLine({ t, name, minutes }: { t: Dictionary; name: string; minutes: number }) {
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="block leading-snug font-semibold">{name}</span>
      <span className="inline-flex items-center gap-1.5 text-sm text-muted tabular-nums">
        <ClockIcon />
        {minutes} {t.min}
      </span>
    </span>
  );
}

function PriceTag({ t, price }: { t: Dictionary; price: { cents: number; regular: number | null; from: boolean; until: string | null } }) {
  return (
    <span className="flex shrink-0 flex-col items-end">
      {price.from && <span className="block text-xs text-muted">{t.from}</span>}
      <span className="c-price block">{formatMoney(price.cents)}</span>
      {price.regular !== null && (
        <span className="block text-sm text-muted tabular-nums line-through">
          <span className="sr-only">{t.home.regularPrice} </span>
          {formatMoney(price.regular)}
        </span>
      )}
      {price.until && <span className="block text-xs text-muted">{price.until}</span>}
    </span>
  );
}

function Unpicked({ t }: { t: Dictionary }) {
  return <span className="font-normal text-muted">{t.book.notPicked}</span>;
}

function EmptyTimes({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <div className="c-slots-empty flex flex-col items-center gap-4 rounded-2xl px-5 py-7 text-center">
      <p className="max-w-[28ch] text-pretty text-muted">{text}</p>
      {children}
    </div>
  );
}

function BackChevron() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <path d="M15 5l-7 7 7 7" />
    </svg>
  );
}
function ArrowIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="c-chevron h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 10h11M11 6l4 4-4 4" />
    </svg>
  );
}
function ClockIcon({ className = "h-4 w-4 shrink-0" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}
function CalendarIcon({ className = "h-5 w-5 shrink-0" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}

function FinePrint({ icon, children }: { icon: "refund" | "tip" | "text" | "card"; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 h-4 w-4 shrink-0">
        {icon === "refund" ? (
          <path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4h4" />
        ) : icon === "tip" ? (
          <>
            <circle cx="12" cy="12" r="8.5" />
            <path d="M14.5 9.5c-.4-.9-1.3-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.2 0-2.1-.6-2.5-1.5M12 6.5V8M12 16v1.5" />
          </>
        ) : icon === "card" ? (
          <>
            <rect x="2.5" y="5.5" width="19" height="13" rx="2" />
            <path d="M2.5 10h19M6 15h4" />
          </>
        ) : (
          <path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-4 3.5v-3.5h0a1.5 1.5 0 0 1-1.5-1.5Z" />
        )}
      </svg>
      <span className="min-w-0">{children}</span>
    </li>
  );
}

function Avatar({ barber, size }: { barber: Barber; size: string }) {
  if (barber.photoUrl) {
    return (
      <span className={`c-photo c-avatar-photo ${size} shrink-0 rounded-full`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- photos come from any host the Owner uses */}
        <img src={barber.photoUrl} alt="" width={112} height={112} loading="lazy" className="size-full object-cover" />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={`c-avatar ${size}`}>
      {initials(barber.displayName)}
    </span>
  );
}
function AnyAvatar({ size }: { size: string }) {
  return (
    <span aria-hidden="true" className={`c-avatar c-avatar-any ${size}`}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
        <path d="M15.5 4.6a3.5 3.5 0 0 1 0 6.8M18 14.4c2.1.7 3.5 2.8 3.5 5.6" />
      </svg>
    </span>
  );
}

/** A summary line. With an icon: the booking card's compact row; without: the Done card's ruled row. */
function SummaryRow({ icon, label, value }: { icon?: React.ReactNode; label: string; value: React.ReactNode }) {
  if (!icon)
    return (
      <div className="flex min-h-12 items-baseline justify-between gap-4 px-4 py-3">
        <dt className="shrink-0 text-muted">{label}</dt>
        <dd className="min-w-0 text-right font-medium">{value}</dd>
      </div>
    );
  return (
    <div className="flex min-h-9 items-center justify-between gap-4">
      <dt className="flex shrink-0 items-center gap-2 text-muted">
        {icon}
        {label}
      </dt>
      <dd className="min-w-0 text-right font-medium first-letter:uppercase">{value}</dd>
    </div>
  );
}

const glyph = {
  "aria-hidden": true,
  focusable: false,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;
/** The header's four step icons: Barber, Service, Day & time, Confirm. */
function StepGlyph({ step }: { step: number }) {
  if (step === 0)
    return (
      <svg {...glyph} className="h-5 w-5">
        <circle cx="12" cy="8" r="3.75" />
        <path d="M5 20c.6-3.4 3.4-5.5 7-5.5s6.4 2.1 7 5.5" />
      </svg>
    );
  if (step === 1) return <ScissorsGlyph className="h-5 w-5" />;
  if (step === 2) return <CalendarIcon className="h-5 w-5" />;
  return (
    <svg {...glyph} className="h-5 w-5">
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.5 12.25 2.25 2.25 4.75-5" />
    </svg>
  );
}
function ScissorsGlyph({ className }: { className: string }) {
  return (
    <svg {...glyph} className={className}>
      <circle cx="6.5" cy="6.5" r="2.75" />
      <circle cx="6.5" cy="17.5" r="2.75" />
      <path d="M8.6 8.4 20 18M8.6 15.6 20 6" />
    </svg>
  );
}
/** The small check inside a badge (done step, chosen day and time, the summary's header). */
function TickGlyph() {
  return (
    <svg {...glyph} strokeWidth={2.5} className="size-full">
      <path d="m6.5 12.5 3.5 3.5 7.5-8" />
    </svg>
  );
}
function HourglassGlyph() {
  return (
    <svg {...glyph} className="h-4 w-4 shrink-0">
      <path d="M7 3.5h10M7 20.5h10M8 3.5c0 4 8 5 8 8.5s-8 4.5-8 8.5M16 3.5c0 4-8 5-8 8.5s8 4.5 8 8.5" />
    </svg>
  );
}
function TagGlyph() {
  return (
    <svg {...glyph} className="h-4 w-4 shrink-0">
      <path d="M3.5 12.1V4.5a1 1 0 0 1 1-1h7.6a1 1 0 0 1 .7.3l7.7 7.7a1 1 0 0 1 0 1.4l-7.6 7.6a1 1 0 0 1-1.4 0l-7.7-7.7a1 1 0 0 1-.3-.7Z" />
      <circle cx="8" cy="8" r="1.25" />
    </svg>
  );
}
function PencilGlyph() {
  return (
    <svg {...glyph} className="h-5 w-5">
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4" />
    </svg>
  );
}
function SwapGlyph() {
  return (
    <svg {...glyph} className="h-4 w-4 shrink-0">
      <circle cx="9" cy="8" r="3.25" />
      <path d="M3.5 19c.5-3 2.7-4.75 5.5-4.75 1 0 1.9.2 2.7.6M15 14.5h6M18.5 12l2.5 2.5-2.5 2.5M21 19.5h-6M17.5 17l-2.5 2.5 2.5 2.5" />
    </svg>
  );
}

function EmptyNotice({ text, phone, t }: { text: string; phone: string | null; t: Dictionary }) {
  return (
    <section className="c-card c-in mt-2 flex flex-col items-start gap-4 p-5">
      <p className="text-lg leading-snug">{text}</p>
      {phone && (
        <a href={telHref(phone)} className={`c-btn c-btn-primary press ${focusRing}`}>
          <PhoneIcon />
          {t.callShop}
        </a>
      )}
    </section>
  );
}

/** The profile sheet: a real <dialog>, a bottom sheet on phones and a centered dialog on desktop. */
function BarberSheet(props: { barber: Barber | null; t: Dictionary; locale: Locale; priceCents: number | null; onClose: () => void; onChoose: (b: Barber) => void }) {
  const { barber: b, t } = props;
  const bio = b ? bioFor(b, props.locale) : "";
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (b && !d.open) d.showModal();
    if (!b && d.open) d.close();
  }, [b]);

  const closeButton = (
    <button
      type="button"
      aria-label={t.close}
      onClick={() => ref.current?.close()}
      className={`press grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-raised hover:text-ink ${focusRing}`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="h-5 w-5">
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    </button>
  );
  const heading = b && (
    <div className="min-w-0 flex-1 pt-1">
      <h2 id="barber-sheet-name" className="c-h2">
        {b.displayName}
      </h2>
      {b.specialties.length > 0 && <p className="mt-1 text-sm text-muted">{b.specialties.join(" · ")}</p>}
    </div>
  );

  return (
    <dialog
      ref={ref}
      aria-labelledby="barber-sheet-name"
      onClose={props.onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className="c-sheet m-0 mt-auto max-h-[90dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-[1.5rem] border border-b-0 border-line bg-surface p-0 text-ink transition-[opacity,translate] duration-(--dur-slow) ease-(--ease-out) backdrop:bg-black/55 starting:translate-y-full starting:opacity-0 motion-reduce:transition-none sm:m-auto sm:max-w-md sm:rounded-[1.5rem] sm:border-b sm:starting:translate-y-3"
    >
      {b && (
        <div className="flex flex-col gap-5 px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-6">
          <div aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-line sm:hidden" />
          {b.photoUrl ? (
            <>
              <div className="c-photo relative aspect-[4/3] rounded-2xl">
                {/* eslint-disable-next-line @next/next/no-img-element -- photos come from any host the Owner uses */}
                <img src={b.photoUrl} alt="" width={720} height={540} className="c-in-photo size-full object-cover object-[50%_25%]" />
              </div>
              <div className="-mt-1 flex items-start gap-3">
                {heading}
                {closeButton}
              </div>
            </>
          ) : (
            <div className="flex items-start gap-4">
              <Avatar barber={b} size="size-20 text-2xl" />
              {heading}
              {closeButton}
            </div>
          )}
          {bio && <p className="leading-relaxed whitespace-pre-line">{bio}</p>}
          {b.instagram && (
            <a
              href={`https://instagram.com/${b.instagram}`}
              target="_blank"
              rel="noopener noreferrer"
              className={`-my-2 inline-flex min-h-11 items-center gap-2 self-start rounded-md font-medium ${focusRing}`}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 shrink-0 text-muted">
                <rect x="3" y="3" width="18" height="18" rx="5" />
                <circle cx="12" cy="12" r="4" />
                <circle cx="17.5" cy="6.5" r="0.75" fill="currentColor" />
              </svg>
              <span className="c-link min-w-0 break-all">
                <span className="sr-only">Instagram </span>@{b.instagram}
                <span className="sr-only"> {t.opensNewTab}</span>
              </span>
            </a>
          )}
          {b.gallery.length > 0 && (
            <ul className="grid grid-cols-3 gap-2">
              {b.gallery.slice(0, 6).map((url, i) => (
                <li key={url} className="c-photo aspect-square rounded-xl">
                  {/* eslint-disable-next-line @next/next/no-img-element -- gallery photos from the Barber's own host */}
                  <img src={url} alt={t.workPhoto(b.displayName, i + 1)} width={240} height={240} loading="lazy" className="size-full object-cover" />
                </li>
              ))}
            </ul>
          )}
          <button type="button" className={`c-btn c-btn-primary press w-full ${focusRing}`} onClick={() => props.onChoose(b)}>
            {t.bookWith(b.displayName)}
            {props.priceCents !== null && <span className="tabular-nums opacity-70">· {formatMoney(props.priceCents)}</span>}
          </button>
        </div>
      )}
    </dialog>
  );
}

/** The public origin for links that leave the page: NEXT_PUBLIC_SITE_URL when set, else this page's own origin. */
const siteOrigin = () => (process.env.NEXT_PUBLIC_SITE_URL || window.location.origin).replace(/\/+$/, "");
/** UTC as YYYYMMDDTHHMMSSZ (iCalendar and Google Calendar). */
const utcStamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

type CalendarEvent = { uid: string; title: string; startsAt: string; durationMin: number; location: string; details: string; url: string; stamp: string };

/** A Google Calendar "new event" link, prefilled. */
function googleCalendarHref(e: CalendarEvent) {
  const start = new Date(e.startsAt);
  const end = new Date(start.getTime() + e.durationMin * 60_000);
  const q = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${utcStamp(start)}/${utcStamp(end)}`, details: e.details });
  if (e.location) q.set("location", e.location);
  return `https://calendar.google.com/calendar/render?${q}`;
}

/** An .ics file (RFC 5545) made on the device, start and end in UTC, as a data: link. */
function icsHref(e: CalendarEvent) {
  const start = new Date(e.startsAt);
  const end = new Date(start.getTime() + e.durationMin * 60_000);
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Barber Master//Booking//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.uid}@barbermaster`,
    `DTSTAMP:${utcStamp(new Date(e.stamp))}`,
    `DTSTART:${utcStamp(start)}`,
    `DTEND:${utcStamp(end)}`,
    `SUMMARY:${esc(e.title)}`,
    ...(e.location ? [`LOCATION:${esc(e.location)}`] : []),
    `DESCRIPTION:${esc(e.details)}`,
    `URL:${e.url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join("\r\n") + "\r\n")}`;
}

function Confirmation(props: {
  t: Dictionary;
  locale: Locale;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  shop: Catalog["shop"];
  barber: Barber | null;
  serviceName: string;
  result: Result;
  durationMin: number;
  onAgain: () => void;
}) {
  const { t, locale, shop, headingRef, result, onAgain, barber } = props;
  const path = `/m/${result.manageToken}`;
  const manageUrl = `${siteOrigin()}${path}`;
  const event: CalendarEvent = {
    uid: result.manageToken.slice(0, 24),
    title: `${props.serviceName} · ${shop.name}`,
    startsAt: result.startsAt,
    durationMin: props.durationMin,
    location: shop.address ?? "",
    details: [barber ? `${t.bookedWith} ${barber.displayName}` : "", `${t.manageBooking}: ${manageUrl}`].filter(Boolean).join("\n\n"),
    url: manageUrl,
    stamp: result.bookedAt,
  };

  return (
    <section className="flex flex-col gap-6 pt-6" aria-live="polite">
      <div className="flex flex-col items-center gap-4 text-center">
        {/* The booked check: disc springs in, the tick draws itself, one soft ring ripples out (CSS: .c-check). */}
        <svg aria-hidden="true" viewBox="0 0 48 48" fill="none" strokeLinecap="round" strokeLinejoin="round" overflow="visible" className="c-check h-14 w-14">
          <circle className="c-check-ring" cx="24" cy="24" r="22" stroke="currentColor" strokeWidth="1.5" />
          <circle className="c-check-disc" cx="24" cy="24" r="22" fill="currentColor" />
          <path className="c-check-tick" d="M14.5 24.5l6.5 6.5 12.5-13" stroke="white" strokeWidth="3" pathLength={1} strokeDasharray="1" />
        </svg>
        <h2 ref={headingRef} tabIndex={-1} className="c-h2 outline-none">
          {t.booked}
        </h2>
      </div>

      <div className="c-card c-in overflow-hidden" style={{ "--i": 1 } as React.CSSProperties}>
        <div className="flex items-center gap-3.5 px-4 py-4">
          {barber && <Avatar barber={barber} size="size-14" />}
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="font-semibold">{props.serviceName}</p>
            {barber && (
              <p className="text-sm text-muted">
                <span className="sr-only">{t.barber}: </span>
                {t.bookedWith} <span className="font-medium text-ink">{barber.displayName}</span>
              </p>
            )}
          </div>
        </div>
        <dl className="divide-y divide-line border-t border-line text-sm">
          <SummaryRow
            label={t.when}
            value={
              <>
                <span className="first-letter:uppercase">{formatLongDay(result.startsAt, shop.timezone, locale)}</span> ·{" "}
                <span className="tabular-nums">{formatTime(result.startsAt, shop.timezone, locale)}</span>
              </>
            }
          />
          <SummaryRow label={t.book.length} value={`${props.durationMin} ${t.min}`} />
          <SummaryRow
            label={t.total}
            value={
              <span className="flex flex-wrap items-center justify-end gap-2">
                <span className="tabular-nums">{formatMoney(result.priceCents)}</span>
                <PayTag label={t.manage.payAtShop} />
              </span>
            }
          />
          {(shop.address || shop.phone) && (
            <SummaryRow
              label={t.book.address}
              value={
                <>
                  <span className="block">{shop.name}</span>
                  {shop.address && <span className="block font-normal text-muted">{shop.address}</span>}
                  {shop.phone && (
                    <a href={telHref(shop.phone)} className={`-mr-1 inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 tabular-nums ${focusRing}`}>
                      <PhoneIcon />
                      <span className="c-link">{formatPhone(shop.phone)}</span>
                    </a>
                  )}
                </>
              }
            />
          )}
        </dl>
      </div>

      <div className="c-in flex flex-col gap-3" style={{ "--i": 2 } as React.CSSProperties}>
        <a href={icsHref(event)} download={`${shop.slug}-booking.ics`} className={`c-btn c-btn-primary press w-full ${focusRing}`}>
          <CalendarIcon />
          {t.book.addToCalendar}
        </a>
        <a
          href={googleCalendarHref(event)}
          target="_blank"
          rel="noopener noreferrer"
          className={`mx-auto -mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-sm font-medium ${focusRing}`}
        >
          <span className="c-link">{t.book.googleCalendar}</span>
          <span className="sr-only"> {t.opensNewTab}</span>
        </a>
      </div>

      <div className="c-in flex flex-col gap-3" style={{ "--i": 3 } as React.CSSProperties}>
        {!shop.smsEnabled && <p className="text-sm text-muted">{t.smsPending}</p>}
        <p className="text-sm">{t.saveLink}</p>
        <a href={path} className={`c-btn c-btn-secondary press w-full ${focusRing}`}>
          {t.manageBooking}
        </a>
        <button type="button" className={`c-btn c-btn-secondary press w-full ${focusRing}`} onClick={onAgain}>
          {t.bookAnother}
        </button>
      </div>
    </section>
  );
}
