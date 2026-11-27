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
    if (p) return { cents: p.priceCents, regular: p.specialEndsAt ? p.regularPriceCents : null, from: false };
    return { cents: s.fromPriceCents, regular: s.specialEndsAt ? s.regularPriceCents : null, from: s.pricesVary };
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

  return shell(
    <form
      className="relative flex flex-1 flex-col gap-8 pt-2 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        const via = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("data-pay");
        submit(via === "online" ? "online" : "in_person");
      }}
    >
      {homeHref && (
        <div className="-mb-4 flex border-t border-line pt-2">
          <Link href={homeHref} className={`press -ml-2.5 inline-flex min-h-11 items-center gap-1 rounded-full pr-3.5 pl-2 text-sm font-medium text-ink hover:bg-raised ${focusRing}`}>
            <BackChevron />
            {t.back}
          </Link>
        </div>
      )}

      {/* 1. Barber */}
      <section aria-labelledby="bk-barber" className="c-in flex flex-col gap-3" style={{ "--i": 0 } as React.CSSProperties}>
        <SectionHead id="bk-barber" title={tb.barber}>
          <ChangeButton t={t} label={tb.changeBarber} open={barberOpen} controls="bk-barber-list" onClick={() => setBarberOpen((o) => !o)} />
        </SectionHead>
        {barberOpen ? (
          <ul id="bk-barber-list" aria-label={tb.chooseBarber} className="c-card c-in divide-y divide-line overflow-hidden [--sep:5rem]">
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
          <div className="c-card flex min-h-[4.5rem] items-center gap-3.5 px-4 py-3">
            {barber ? <Avatar barber={barber} size="size-12" /> : <AnyAvatar size="size-12" />}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="block truncate font-semibold tracking-[-0.01em]">{barber ? barber.displayName : t.anyBarber}</span>
              <span className="block truncate text-sm text-muted">{barber ? barber.specialties.join(" · ") : t.anyBarberHint}</span>
            </span>
            {barber && hasProfile(barber, locale) && (
              <button type="button" onClick={() => setProfile(barber)} className={`c-chip c-chip-quiet press shrink-0 px-3.5! text-sm font-medium whitespace-nowrap ${focusRing}`}>
                {barber.gallery.length > 0 ? t.seeWork : t.aboutBarber}
              </button>
            )}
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

      {/* 2. Haircut */}
      <section aria-labelledby="bk-haircut" className="c-in flex flex-col gap-3" style={{ "--i": 1 } as React.CSSProperties}>
        <SectionHead id="bk-haircut" title={tb.haircut}>
          {service && <ChangeButton t={t} label={tb.changeHaircut} open={haircutOpen} controls="bk-haircut-list" onClick={() => setHaircutOpen((o) => !o)} />}
        </SectionHead>
        {haircutOpen || !service ? (
          <ul id="bk-haircut-list" aria-label={tb.chooseHaircut} className="c-card c-in divide-y divide-line overflow-hidden">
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
          <div className="c-card flex min-h-16 items-center justify-between gap-4 px-4 py-3">
            <ServiceLine t={t} name={serviceName(service)} minutes={service.durationMin} />
            {price && <PriceTag t={t} price={price} />}
          </div>
        )}
      </section>

      {/* 3. Day */}
      <section aria-labelledby="bk-day" className="c-in flex flex-col gap-3" style={{ "--i": 2 } as React.CSSProperties}>
        <SectionHead id="bk-day" title={tb.day} />
        {!service ? (
          <p className="c-card px-4 py-4 text-muted">{tb.pickHaircutFirst}</p>
        ) : (
          <div className="c-card overflow-hidden">
            <div ref={rowRef} role="group" aria-label={tb.day} className="c-dayrow flex gap-2 overflow-x-auto px-3 pt-3 pb-3">
              {days.map((d) => {
                const p = dayParts(d, locale);
                const on = d === date;
                const closed = openLoaded && openDays ? !openDays.has(d) : false;
                const face = (
                  <>
                    <span className="text-xs font-medium first-letter:uppercase">{p.weekday}</span>
                    <span className="text-lg leading-6 font-semibold tabular-nums">{p.day}</span>
                    <span className="text-xs first-letter:uppercase">{p.month}</span>
                  </>
                );
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    aria-label={`${p.long}${d === days[0] ? `, ${t.today}` : ""}${closed ? `, ${t.noSlots}` : ""}`}
                    aria-current={d === days[0] ? "date" : undefined}
                    onClick={() => pickDay(d)}
                    className={`c-dayrow-day ${closed ? "is-closed" : ""} ${focusRing}`}
                  >
                    <span aria-hidden="true" className="c-dayrow-face">
                      {face}
                    </span>
                    <span aria-hidden="true" className="c-dayrow-ink">
                      {face}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* 4. Time */}
      {service && (
        <section ref={timesRef} aria-labelledby="bk-time" className="c-in flex scroll-mt-24 flex-col gap-3" style={{ "--i": 3 } as React.CSSProperties}>
          <SectionHead id="bk-time" title={tb.time} />
          <div className="c-card flex flex-col gap-4 px-4 pt-4 pb-5">
            {date && (
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-semibold first-letter:uppercase" aria-live="polite">
                  {dayParts(date, locale).long}
                </p>
                <p className="shrink-0 text-xs text-muted">{t.nyTimeShort}</p>
              </div>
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
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" role="status" aria-busy="true">
                <span className="sr-only">{t.loadingSlots}</span>
                {Array.from({ length: 9 }, (_, i) => (
                  <div key={i} className="h-12 rounded-[0.875rem] bg-raised motion-safe:animate-pulse" style={{ animationDelay: `${i * 60}ms` }} />
                ))}
              </div>
            ) : (
              <div className={`c-times-list flex flex-col gap-5 ${timesStale ? "is-stale" : ""}`} inert={timesStale} aria-hidden={timesStale || undefined}>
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
                        <h3 className="text-sm font-medium text-muted">{t.dayParts[g]}</h3>
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                          {group.map((s) => (
                            <button
                              key={s.startsAt}
                              type="button"
                              aria-pressed={slot?.startsAt === s.startsAt}
                              onClick={() => {
                                setError(null);
                                setSlot(s);
                              }}
                              className={`c-time min-h-12 px-2 text-[0.9375rem] font-medium whitespace-nowrap tabular-nums ${slot?.startsAt === s.startsAt ? "text-paper" : "text-ink"} ${focusRing}`}
                            >
                              {to12h(s.time, locale)}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 5. Your booking */}
      <section aria-labelledby="bk-summary" className="c-in flex flex-col gap-3" style={{ "--i": 4 } as React.CSSProperties}>
        <SectionHead id="bk-summary" title={t.yourBooking} />
        <dl className="c-card divide-y divide-line text-sm" aria-live="polite">
          <SummaryRow label={tb.barber} value={barber ? barber.displayName : t.anyBarber} />
          <SummaryRow label={tb.haircut} value={service ? serviceName(service) : <Unpicked t={t} />} />
          <SummaryRow label={tb.day} value={slot ? formatLongDay(slot.startsAt, shop.timezone, locale) : date ? dayParts(date, locale).long : <Unpicked t={t} />} />
          <SummaryRow label={tb.time} value={slotTime ?? <Unpicked t={t} />} />
          {service && <SummaryRow label={tb.length} value={`${service.durationMin} ${t.min}`} />}
          {price && (
            <SummaryRow
              label={tb.price}
              value={
                <span className="inline-flex flex-wrap items-baseline justify-end gap-x-2">
                  {price.from && <span className="text-xs font-normal text-muted">{t.from}</span>}
                  <span className="tabular-nums">{formatMoney(price.cents)}</span>
                  {price.regular !== null && (
                    <span className="font-normal text-muted tabular-nums line-through">
                      <span className="sr-only">{t.home.regularPrice} </span>
                      {formatMoney(price.regular)}
                    </span>
                  )}
                </span>
              }
            />
          )}
        </dl>
      </section>

      {/* 6. Note */}
      <section className="c-in" style={{ "--i": 5 } as React.CSSProperties}>
        <label className="flex flex-col gap-1.5">
          <span className={h2Class}>{tb.note}</span>
          <input
            className="c-field mt-1.5"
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
      <section aria-labelledby="bk-details" className="c-in flex flex-col gap-4" style={{ "--i": 6 } as React.CSSProperties}>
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
            <button type="submit" data-pay="online" className={`c-btn c-btn-primary press w-full min-[25rem]:flex-1 ${focusRing}`} disabled={busy || !slot} aria-busy={pending || undefined}>
              <span className="c-btn-label">{buttonLabel(tb.payNow)}</span>
              <span aria-hidden="true" className="c-spin" />
            </button>
            <button type="submit" data-pay="in_person" className={`c-btn c-btn-secondary press w-full min-[25rem]:flex-1 ${focusRing}`} disabled={busy || !slot}>
              {tb.payAtShop}
            </button>
          </div>
        ) : (
          <button type="submit" data-pay="in_person" className={`c-btn c-btn-primary press w-full ${focusRing}`} disabled={busy || !slot} aria-busy={pending || undefined}>
            <span className="c-btn-label">{buttonLabel(slotTime ? tb.confirmFor(slotTime) : t.confirm)}</span>
            <span aria-hidden="true" className="c-spin" />
          </button>
        )}
      </div>
    </form>,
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

function ChangeButton(props: { t: Dictionary; label: string; open: boolean; controls: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={props.open ? undefined : props.label}
      aria-expanded={props.open}
      aria-controls={props.open ? props.controls : undefined}
      onClick={props.onClick}
      className={`c-chip press px-4! text-sm font-medium ${focusRing}`}
    >
      {props.open ? props.t.close : props.t.book.change}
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

function PriceTag({ t, price }: { t: Dictionary; price: { cents: number; regular: number | null; from: boolean } }) {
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
function ClockIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}
function CalendarIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 shrink-0">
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

function SummaryRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex min-h-12 items-baseline justify-between gap-4 px-4 py-3">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium">{value}</dd>
    </div>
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
