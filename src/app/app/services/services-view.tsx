"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { deleteMediaAction } from "@/app/app/_media/actions";
import { Switch } from "@/app/app/settings/barbers/[barberId]/prices-list";
import { Notice } from "@/components/notice";
import { PhotoInput } from "@/components/photo-input";
import { Select } from "@/components/ui/select";
import { dictionaries, formatMoney, type Locale } from "@/lib/i18n/dictionaries";
import { endOfferAction, reorderHaircutsAction, saveHaircutAction, setOfferAction } from "./actions";

export type HaircutItem = {
  id: string;
  nameEn: string;
  nameEs: string;
  descriptionEn: string;
  descriptionEs: string;
  photoUrl: string | null;
  durationMin: number;
  bufferMin: number;
  active: boolean;
  /** What each active Barber who does it charges now (barberId → cents). */
  prices: Record<string, number>;
  /** The special prices still running (barberId → cents and last day, YYYY-MM-DD in the Shop's zone). */
  specials: Record<string, { cents: number; endsOn: string }>;
};
export type BarberOption = { id: string; name: string; photoUrl: string | null };

type Strings = (typeof dictionaries)["en"]["servicesTab"];

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
/** The Day view's sheet: a bottom sheet on phones, a centered dialog from 640px; transform + opacity only. */
const SHEET =
  "m-0 mt-auto max-h-[92dvh] w-full max-w-full overflow-y-auto overscroll-contain rounded-t-2xl border border-b-0 border-line bg-surface p-0 text-ink backdrop:bg-black/50 open:translate-y-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out starting:open:translate-y-full sm:m-auto sm:w-[32rem] sm:rounded-2xl sm:border-b sm:motion-safe:transition-[transform,opacity] sm:starting:open:translate-y-3 sm:starting:open:opacity-0";
const ICON_BTN = `inline-grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-40 ${focusRing}`;

/** Durations offered: the 15-minute grid from 15 min to 4 h. */
const DURATIONS = Array.from({ length: 16 }, (_, i) => (i + 1) * 15);
const BUFFERS = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120];
/** Every option list plus the haircut's own value, so an older value is never silently changed. */
const withCurrent = (list: number[], current: number) => [...new Set([...list, current])].sort((a, b) => a - b);

/** "30" or "27.50" (a leading "$" is fine) → cents; null when it isn't a price. */
function parseMoney(raw: string): number | null {
  const m = /^\$?\s*(\d{1,5})(?:\.(\d{1,2}))?$/.exec(raw.trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}
/** Cents → what goes back in the field: "30" or "27.50". */
const moneyField = (cents: number) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));

/** The one Shop price, or the low/high while Barbers' own prices differ; null when nobody offers it. */
function priceRange(item: HaircutItem): { low: number; high: number } | null {
  const list = Object.values(item.prices);
  if (list.length === 0) return null;
  return { low: Math.min(...list), high: Math.max(...list) };
}
/** The row's price: "$30", or a small "from" over "$35" while Barbers' prices differ (read as one phrase). */
function PriceTag({ s, item }: { s: Strings; item: HaircutItem }) {
  const r = priceRange(item);
  if (!r) return <span className="max-w-24 text-sm leading-snug text-muted">{s.noPrice}</span>;
  if (r.low === r.high) return <span className="font-semibold tabular-nums">{formatMoney(r.low)}</span>;
  // Both languages put the word first ("from $35", "desde $35").
  return (
    <span className="flex flex-col items-end leading-tight">
      <span className="text-xs text-muted">{s.from("").trim()} </span>
      <span className="font-semibold tabular-nums">{formatMoney(r.low)}</span>
    </span>
  );
}

/** Haircuts | Offers, the Services tab's top switch (`.seg`, the thumb slides by transform only). */
export function ServicesView(props: { shopId: string; locale: Locale; items: HaircutItem[]; barbers: BarberOption[]; today: string }) {
  const s = dictionaries[props.locale].servicesTab;
  const [tab, setTab] = useState<"haircuts" | "offers">("haircuts");
  const tabs = ["haircuts", "offers"] as const;
  return (
    <div className="flex flex-col gap-6">
      <div role="group" aria-label={s.switchLabel} className="seg relative grid h-12 grid-cols-2 rounded-full p-1 sm:w-80">
        <span
          aria-hidden="true"
          className="seg-thumb absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/2)] rounded-full motion-safe:transition-transform motion-safe:duration-(--dur-base) motion-safe:ease-(--ease-spring)"
          style={{ transform: `translateX(${tabs.indexOf(tab) * 100}%)` }}
        />
        {tabs.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={tab === k}
            onClick={() => setTab(k)}
            className={`press relative z-10 min-w-0 truncate rounded-full px-3 font-medium transition-colors ${tab === k ? "text-ink" : "text-muted hover:text-ink"} ${focusRing}`}
          >
            {s[k]}
          </button>
        ))}
      </div>

      {tab === "haircuts" ? (
        <Haircuts {...props} />
      ) : (
        <Offers {...props} />
      )}
    </div>
  );
}

/** The shown haircuts in Clients' order (tap to edit, up/down to reorder), the hidden ones, Add and the sheet. */
function Haircuts({ shopId, locale, items, barbers }: { shopId: string; locale: Locale; items: HaircutItem[]; barbers: BarberOption[] }) {
  const s = dictionaries[locale].servicesTab;
  const router = useRouter();
  const shownItems = items.filter((x) => x.active);
  const [order, setOrder] = useState(shownItems);
  const [prevItems, setPrevItems] = useState(items);
  if (items !== prevItems) {
    setPrevItems(items);
    setOrder(shownItems);
  }
  const hiddenItems = items.filter((x) => !x.active);
  const [sheet, setSheet] = useState<{ open: boolean; item: HaircutItem | null; key: number }>({ open: false, item: null, key: 0 });
  const [status, setStatus] = useState("");
  const [listError, setListError] = useState<string | null>(null);
  const [moving, startMove] = useTransition();
  const lastTrigger = useRef<HTMLElement | null>(null);
  const moveRefs = useRef(new Map<string, HTMLButtonElement>());

  const name = (it: HaircutItem) => (locale === "es" && it.nameEs ? it.nameEs : it.nameEn);

  function open(item: HaircutItem | null, trigger: HTMLElement) {
    lastTrigger.current = trigger;
    setStatus("");
    setListError(null);
    setSheet((p) => ({ open: true, item, key: p.key + 1 }));
  }

  function move(index: number, dir: -1 | 1) {
    const to = index + dir;
    if (to < 0 || to >= order.length) return;
    const before = order;
    const next = [...order];
    const [it] = next.splice(index, 1);
    next.splice(to, 0, it);
    setOrder(next);
    setListError(null);
    setStatus(s.moved(name(it), to + 1, next.length));
    // At the top or bottom the pressed button turns off: keep focus on its partner.
    const edge = (dir === -1 && to === 0) || (dir === 1 && to === next.length - 1);
    if (edge) requestAnimationFrame(() => moveRefs.current.get(`${it.id}:${dir === -1 ? "down" : "up"}`)?.focus());
    startMove(async () => {
      const res = await reorderHaircutsAction(shopId, next.map((x) => x.id));
      if (!res.ok) {
        setOrder(before);
        setStatus("");
        setListError(s.errors[res.code as keyof typeof s.errors] ?? s.errors.UNKNOWN);
      } else router.refresh();
    });
  }

  const row = (it: HaircutItem, i: number | null) => (
    <li key={it.id} className="flex items-center gap-1 pr-2">
      <button
        type="button"
        aria-label={s.editLabel(name(it))}
        onClick={(e) => open(it, e.currentTarget)}
        className={`c-row min-w-0 flex-1 transition-colors hover:bg-raised ${focusRing} focus-visible:-outline-offset-2`}
      >
        <Thumb src={it.photoUrl} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="line-clamp-2 leading-snug font-semibold [overflow-wrap:anywhere]">{name(it)}</span>
          <span className="text-sm leading-snug text-muted tabular-nums">
            {s.hours(it.durationMin)} · {s.barberCount(Object.keys(it.prices).length)}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1 text-right">
          <PriceTag s={s} item={it} />
        </span>
      </button>
      {i !== null && (
        <>
          <button
            type="button"
            ref={(el) => {
              if (el) moveRefs.current.set(`${it.id}:up`, el);
              else moveRefs.current.delete(`${it.id}:up`);
            }}
            aria-label={s.moveUp(name(it))}
            disabled={i === 0}
            onClick={() => move(i, -1)}
            className={ICON_BTN}
          >
            <ArrowIcon dir="up" className="h-5 w-5" />
          </button>
          <button
            type="button"
            ref={(el) => {
              if (el) moveRefs.current.set(`${it.id}:down`, el);
              else moveRefs.current.delete(`${it.id}:down`);
            }}
            aria-label={s.moveDown(name(it))}
            disabled={i === order.length - 1}
            onClick={() => move(i, 1)}
            className={ICON_BTN}
          >
            <ArrowIcon dir="down" className="h-5 w-5" />
          </button>
        </>
      )}
    </li>
  );

  // Separators start after the thumbnail, like an iOS grouped list.
  const sep = { "--sep": "4.75rem" } as React.CSSProperties;

  return (
    <div className="flex flex-col gap-6">
      <p className="-mt-2 max-w-prose leading-relaxed text-muted">{s.intro}</p>

      {order.length === 0 ? (
        <p className="c-card px-5 py-4 leading-relaxed">{s.empty}</p>
      ) : (
        <ul aria-label={s.listLabel} aria-busy={moving} style={sep} className="c-card divide-y divide-line overflow-hidden">
          {order.map((it, i) => row(it, i))}
        </ul>
      )}

      {listError && (
        <Notice role="alert">
          <p>{listError}</p>
        </Notice>
      )}

      <button type="button" className="btn-primary w-full sm:w-auto sm:self-start" onClick={(e) => open(null, e.currentTarget)}>
        <PlusIcon className="h-5 w-5" />
        {s.add}
      </button>

      <p role="status" className="-mt-3 min-h-6 text-sm text-muted">
        {status}
      </p>

      {hiddenItems.length > 0 && (
        <section aria-labelledby="hidden-title" className="flex flex-col gap-3">
          <h2 id="hidden-title" className="px-1 text-lg font-semibold tracking-[-0.01em]">
            {s.hiddenTitle}
          </h2>
          <ul aria-label={s.hiddenLabel} style={sep} className="c-card divide-y divide-line overflow-hidden">
            {hiddenItems.map((it) => row(it, null))}
          </ul>
        </section>
      )}

      <HaircutSheet
        key={sheet.key}
        open={sheet.open}
        item={sheet.item}
        shopId={shopId}
        locale={locale}
        barbers={barbers}
        onClose={() => {
          setSheet((p) => ({ ...p, open: false }));
          const el = lastTrigger.current;
          if (el?.isConnected) el.focus();
        }}
        onDone={(msg) => {
          setStatus(msg);
          router.refresh();
        }}
      />
    </div>
  );
}

const intl = (l: Locale) => (l === "es" ? "es-US" : "en-US");
/** "Jan 12" / "12 ene": a YYYY-MM-DD day, read at noon UTC so it never shifts. */
const dayLabel = (date: string, locale: Locale) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString(intl(locale), { timeZone: "UTC", month: "short", day: "numeric" }).replace(".", "");
function addDaysTo(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** A haircut that has a special price running for at least one Barber, read as one Offer. */
type OfferInfo = {
  item: HaircutItem;
  /** Barbers with a special, and whether that is every Barber who does the haircut. */
  barberIds: string[];
  everyone: boolean;
  /** One price and one last day for all of them; otherwise the Owner set them per Barber. */
  uniform: boolean;
  /** Every Barber has the same special price (the days may differ). */
  samePrice: boolean;
  cents: number;
  endsOn: string;
  sameEnd: boolean;
};
function offerOf(item: HaircutItem): OfferInfo | null {
  const barberIds = Object.keys(item.specials);
  if (barberIds.length === 0) return null;
  const list = barberIds.map((id) => item.specials[id]);
  const everyone = barberIds.length === Object.keys(item.prices).length;
  const sameCents = list.every((x) => x.cents === list[0].cents);
  const sameEnd = list.every((x) => x.endsOn === list[0].endsOn);
  const endsOn = list.map((x) => x.endsOn).sort()[0];
  return { item, barberIds, everyone, uniform: everyone && sameCents && sameEnd, samePrice: everyone && sameCents, cents: list[0].cents, endsOn, sameEnd };
}
/** The regular price, or "$25-$30" while Barbers' own prices differ. */
function regularText(item: HaircutItem): string {
  const r = priceRange(item);
  if (!r) return "";
  return r.low === r.high ? formatMoney(r.low) : `${formatMoney(r.low)}\u2013${formatMoney(r.high)}`;
}

/** The live Offers (tap to edit), New offer, and the sheet that sets or ends one. */
function Offers({ shopId, locale, items, barbers, today }: { shopId: string; locale: Locale; items: HaircutItem[]; barbers: BarberOption[]; today: string }) {
  const s = dictionaries[locale].servicesTab;
  const router = useRouter();
  const name = (it: HaircutItem) => (locale === "es" && it.nameEs ? it.nameEs : it.nameEn);
  const offers = items.filter((x) => x.active).map(offerOf).filter((o): o is OfferInfo => o !== null);
  // A hidden haircut can't be booked, so it can't carry a new Offer; nobody doing it can't either.
  const eligible = items.filter((x) => x.active && Object.keys(x.prices).length > 0);
  const [sheet, setSheet] = useState<{ open: boolean; offer: OfferInfo | null; key: number }>({ open: false, offer: null, key: 0 });
  const [status, setStatus] = useState("");
  const lastTrigger = useRef<HTMLElement | null>(null);

  function open(offer: OfferInfo | null, trigger: HTMLElement) {
    lastTrigger.current = trigger;
    setStatus("");
    setSheet((p) => ({ open: true, offer, key: p.key + 1 }));
  }
  const barberNames = (o: OfferInfo) =>
    o.everyone ? s.offerAllBarbers : barbers.filter((b) => o.barberIds.includes(b.id)).map((b) => b.name).join(", ");
  const sep = { "--sep": "1rem" } as React.CSSProperties;

  return (
    <div className="flex flex-col gap-6">
      <p className="-mt-2 max-w-prose leading-relaxed text-muted">{s.offersIntro}</p>

      {offers.length === 0 ? (
        <section aria-labelledby="offers-title" className="c-card flex flex-col items-start gap-2 px-5 py-6">
          <TagIcon className="mb-1 h-7 w-7 text-muted" />
          <h2 id="offers-title" className="text-lg font-semibold tracking-[-0.01em]">
            {s.offersTitle}
          </h2>
          <p className="max-w-prose leading-relaxed text-muted">{s.offersBody}</p>
        </section>
      ) : (
        <ul aria-label={s.offersListLabel} style={sep} className="c-card divide-y divide-line overflow-hidden">
          {offers.map((o) => (
            <li key={o.item.id}>
              <button
                type="button"
                aria-label={s.offerEditLabel(name(o.item))}
                onClick={(e) => open(o, e.currentTarget)}
                className={`c-row w-full min-w-0 transition-colors hover:bg-raised ${focusRing} focus-visible:-outline-offset-2`}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
                  <span className="line-clamp-2 leading-snug font-semibold [overflow-wrap:anywhere]">{name(o.item)}</span>
                  <span className="text-sm leading-snug text-muted [overflow-wrap:anywhere]">{barberNames(o)}</span>
                  <span className="text-sm leading-snug text-muted tabular-nums">
                    {o.sameEnd ? s.offerEndsOn(dayLabel(o.endsOn, locale)) : s.offerEndsVary}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                  {o.samePrice ? (
                    <>
                      <span className="font-semibold tabular-nums">{formatMoney(o.cents)}</span>
                      <s className="text-sm text-muted tabular-nums">
                        <span className="sr-only">{s.offerRegular} </span>
                        {regularText(o.item)}
                      </s>
                    </>
                  ) : (
                    <span className="max-w-28 text-sm leading-snug text-muted">{s.offerVaries}</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {eligible.length === 0 ? (
        <p className="c-card px-5 py-4 leading-relaxed">{s.offerNoHaircuts}</p>
      ) : (
        <button type="button" className="btn-primary w-full sm:w-auto sm:self-start" onClick={(e) => open(null, e.currentTarget)}>
          <PlusIcon className="h-5 w-5" />
          {s.offerNew}
        </button>
      )}

      <p role="status" className="-mt-3 min-h-6 text-sm text-muted">
        {status}
      </p>

      <OfferSheet
        key={sheet.key}
        open={sheet.open}
        offer={sheet.offer}
        shopId={shopId}
        locale={locale}
        eligible={eligible}
        offerIds={new Set(offers.map((o) => o.item.id))}
        today={today}
        onClose={() => {
          setSheet((p) => ({ ...p, open: false }));
          const el = lastTrigger.current;
          if (el?.isConnected) el.focus();
        }}
        onDone={(msg) => {
          setStatus(msg);
          router.refresh();
        }}
      />
    </div>
  );
}

type OfferField = "price" | "date";

/** New or edit one Offer: the haircut, the Offer price and the last day; editing adds End offer. */
function OfferSheet(props: {
  open: boolean;
  offer: OfferInfo | null;
  shopId: string;
  locale: Locale;
  eligible: HaircutItem[];
  offerIds: Set<string>;
  today: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { offer, locale, eligible, today } = props;
  const s = dictionaries[locale].servicesTab;
  const id = useId();
  const maxDay = addDaysTo(today, 365);
  const name = (it: HaircutItem) => (locale === "es" && it.nameEs ? it.nameEs : it.nameEn);

  // A new Offer starts on a haircut that has none yet, when there is one.
  const firstId = (eligible.find((x) => !props.offerIds.has(x.id)) ?? eligible[0])?.id ?? "";
  const [serviceId, setServiceId] = useState(offer?.item.id ?? firstId);
  const [price, setPrice] = useState(offer?.samePrice ? moneyField(offer.cents) : "");
  const [endsOn, setEndsOn] = useState(offer?.sameEnd ? offer.endsOn : "");
  const [error, setError] = useState<{ text: string; field?: OfferField } | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [pending, start] = useTransition();

  const item = eligible.find((x) => x.id === serviceId) ?? offer?.item ?? null;
  const range = item ? priceRange(item) : null;
  const errText = (code: string) => s.errors[code as keyof typeof s.errors] ?? s.errors.UNKNOWN;
  const touched = () => error && setError(null);
  const sheet = useSheet(props.open, props.onClose, pending);
  const varied = offer !== null && !offer.uniform;

  function save() {
    if (!item) return;
    const cents = parseMoney(price);
    if (cents === null) return setError({ text: s.errors.PRICE_INVALID, field: "price" });
    if (range && cents >= range.low) return setError({ text: s.errors.OFFER_NOT_LOWER, field: "price" });
    if (!endsOn) return setError({ text: s.errors.OFFER_DATE_REQUIRED, field: "date" });
    if (endsOn < today || endsOn > maxDay) return setError({ text: s.errors.OFFER_DATE, field: "date" });
    setError(null);
    start(async () => {
      const res = await setOfferAction({ shopId: props.shopId, serviceId: item.id, priceCents: cents, endsOn });
      if (res.ok) {
        sheet.ref.current?.close();
        props.onDone(s.offerSaved(name(item)));
      } else setError({ text: errText(res.code), field: res.code === "OFFER_NOT_LOWER" ? "price" : res.code === "OFFER_DATE" ? "date" : undefined });
    });
  }

  function end() {
    if (!offer) return;
    start(async () => {
      const res = await endOfferAction(props.shopId, offer.item.id);
      if (res.ok) {
        sheet.ref.current?.close();
        props.onDone(s.offerEnded(name(offer.item)));
      } else {
        setConfirmEnd(false);
        setError({ text: errText(res.code) });
      }
    });
  }

  const errId = `${id}-error`;
  const flag = (f: OfferField) => (error?.field === f ? { "aria-invalid": true, "aria-describedby": errId } : {});

  return (
    <dialog {...sheet} aria-labelledby={`${id}-title`}>
      {props.open && (
        <div className="flex flex-col gap-5 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pt-6">
          <span aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-line sm:hidden" />
          <div className="flex items-start justify-between gap-3">
            <h2 id={`${id}-title`} className="text-xl font-semibold tracking-tight">
              {offer ? s.offerEditTitle : s.offerNewTitle}
            </h2>
            <button
              type="button"
              aria-label={s.close}
              onClick={() => sheet.ref.current?.close()}
              disabled={pending}
              className={`-mt-1 -mr-2 inline-grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted transition-colors hover:text-ink ${focusRing}`}
            >
              <CloseIcon className="h-6 w-6" />
            </button>
          </div>

          <form
            noValidate
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <span id={`${id}-haircut`} className="text-sm font-medium">
                {s.offerHaircut}
              </span>
              {offer ? (
                <p className="field flex items-center" aria-labelledby={`${id}-haircut`}>
                  {name(offer.item)}
                </p>
              ) : (
                <Select
                  name="haircut"
                  aria-labelledby={`${id}-haircut`}
                  value={serviceId}
                  options={eligible.map((x) => ({ value: x.id, label: `${name(x)} \u00b7 ${regularText(x)}` }))}
                  onChange={(v) => {
                    setServiceId(v);
                    touched();
                  }}
                />
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-price`} className="text-sm font-medium">
                {s.offerPrice}
              </label>
              <span className="relative block">
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3.5 grid place-items-center text-muted">
                  $
                </span>
                <input
                  id={`${id}-price`}
                  className="field pl-8 tabular-nums"
                  name="offerPrice"
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={9}
                  placeholder="25"
                  value={price}
                  {...flag("price")}
                  aria-describedby={[`${id}-price-hint`, error?.field === "price" ? errId : null].filter(Boolean).join(" ")}
                  onChange={(e) => {
                    setPrice(e.target.value);
                    touched();
                  }}
                />
              </span>
              {range && (
                <span id={`${id}-price-hint`} className="text-sm text-muted">
                  {s.offerPriceHint(formatMoney(range.low), formatMoney(range.high))}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-date`} className="text-sm font-medium">
                {s.offerEnds}
              </label>
              <input
                id={`${id}-date`}
                type="date"
                className="field font-mono tabular-nums"
                min={today}
                max={maxDay}
                value={endsOn}
                {...flag("date")}
                aria-describedby={[`${id}-date-hint`, error?.field === "date" ? errId : null].filter(Boolean).join(" ")}
                onChange={(e) => {
                  setEndsOn(e.target.value);
                  touched();
                }}
              />
              <span id={`${id}-date-hint`} className="text-sm text-muted">
                {s.offerEndsHint}
              </span>
            </div>

            {varied && <p className="text-sm text-muted">{s.offerVariesNote}</p>}

            {error && (
              <Notice role="alert" id={errId}>
                <p>{error.text}</p>
              </Notice>
            )}

            <button type="submit" className="btn-primary w-full" disabled={pending || !item} aria-busy={pending}>
              {pending ? s.saving : s.offerSave}
            </button>
          </form>

          {offer &&
            (confirmEnd ? (
              <div className="flex flex-col gap-3">
                <p role="alert" className="leading-relaxed">
                  {s.offerEndConfirm(name(offer.item))}
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button type="button" className="btn-primary w-full sm:w-auto" disabled={pending} aria-busy={pending} onClick={end}>
                    {s.offerEndYes}
                  </button>
                  <button type="button" autoFocus className="btn-ghost w-full sm:w-auto" disabled={pending} onClick={() => setConfirmEnd(false)}>
                    {s.offerEndKeep}
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => setConfirmEnd(true)}>
                {s.offerEnd}
              </button>
            ))}
        </div>
      )}
    </dialog>
  );
}

/** A native modal <dialog> that opens with `open` and reports every close (Escape, backdrop, button). */
function useSheet(open: boolean, onClose: () => void, busy: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return {
    ref,
    onClose,
    onCancel: (e: React.SyntheticEvent) => {
      if (busy) e.preventDefault();
    },
    onClick: (e: React.MouseEvent<HTMLDialogElement>) => {
      if (e.target === e.currentTarget && !busy) e.currentTarget.close();
    },
    className: SHEET,
  };
}

type Field = "nameEn" | "price";

/** Add or edit one haircut: photo, names, descriptions, the one Shop price, time, Barbers and the show switch. */
function HaircutSheet(props: {
  open: boolean;
  item: HaircutItem | null;
  shopId: string;
  locale: Locale;
  barbers: BarberOption[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { item, locale, barbers } = props;
  const s = dictionaries[locale].servicesTab;
  const id = useId();
  const range = item ? priceRange(item) : null;
  const mixed = range !== null && range.low !== range.high;

  const [photo, setPhoto] = useState<string | null>(item?.photoUrl ?? null);
  const [nameEn, setNameEn] = useState(item?.nameEn ?? "");
  const [nameEs, setNameEs] = useState(item?.nameEs ?? "");
  const [descEn, setDescEn] = useState(item?.descriptionEn ?? "");
  const [descEs, setDescEs] = useState(item?.descriptionEs ?? "");
  const [price, setPrice] = useState(range && !mixed ? moneyField(range.low) : "");
  const [duration, setDuration] = useState(item?.durationMin ?? 30);
  const [buffer, setBuffer] = useState(item?.bufferMin ?? 0);
  // A new haircut starts with every Barber on; an existing one with who does it now.
  const [who, setWho] = useState<Set<string>>(() => new Set(item ? Object.keys(item.prices) : barbers.map((b) => b.id)));
  const [active, setActive] = useState(item?.active ?? true);
  const [error, setError] = useState<{ text: string; field?: Field } | null>(null);
  const [pending, start] = useTransition();
  const savedPhoto = useRef<string | null>(item?.photoUrl ?? null);
  const photoRef = useRef<string | null>(item?.photoUrl ?? null);
  const saved = useRef(false);

  const errText = (code: string) => s.errors[code as keyof typeof s.errors] ?? s.errors.UNKNOWN;
  const touched = (field?: Field) => {
    if (error && (!field || error.field === field || !error.field)) setError(null);
  };

  function changePhoto(url: string | null) {
    const old = photoRef.current;
    // An upload that was never saved has no owner once it's replaced: delete it now.
    if (old && old !== url && old !== savedPhoto.current) void deleteMediaAction(old).catch(() => {});
    photoRef.current = url;
    setPhoto(url);
    touched();
  }

  function close() {
    // Closed without saving: an upload made here belongs to nothing.
    const cur = photoRef.current;
    if (!saved.current && cur && cur !== savedPhoto.current) void deleteMediaAction(cur).catch(() => {});
    props.onClose();
  }
  const sheet = useSheet(props.open, close, pending);

  function save() {
    if (!nameEn.trim()) {
      setError({ text: s.errors.NAME_REQUIRED, field: "nameEn" });
      return;
    }
    let priceCents: number | null = null;
    if (price.trim()) {
      priceCents = parseMoney(price);
      if (priceCents === null) {
        setError({ text: s.errors.PRICE_INVALID, field: "price" });
        return;
      }
    } else if (who.size > 0 && range === null) {
      setError({ text: s.errors.PRICE_REQUIRED, field: "price" });
      return;
    }
    setError(null);
    start(async () => {
      const res = await saveHaircutAction({
        shopId: props.shopId,
        serviceId: item?.id,
        nameEn,
        nameEs,
        durationMin: duration,
        bufferMin: buffer,
        descriptionEn: descEn,
        descriptionEs: descEs,
        photoUrl: photo,
        active,
        priceCents,
        barberIds: barbers.filter((b) => who.has(b.id)).map((b) => b.id),
      });
      if (res.ok) {
        saved.current = true;
        const old = savedPhoto.current;
        if (old && old !== photo) void deleteMediaAction(old).catch(() => {});
        sheet.ref.current?.close();
        props.onDone(s.saved(locale === "es" && nameEs.trim() ? nameEs.trim() : nameEn.trim()));
      } else setError({ text: errText(res.code) });
    });
  }

  const errorBox = error && (
    <Notice role="alert" id={`${id}-error`}>
      <p>{error.text}</p>
    </Notice>
  );
  const described = (field: Field, hint?: string) =>
    [hint, error?.field === field ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;

  return (
    <dialog {...sheet} aria-labelledby={`${id}-title`}>
      {props.open && (
        <div className="flex flex-col gap-5 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pt-6">
          <span aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-line sm:hidden" />
          <div className="flex items-start justify-between gap-3">
            <h2 id={`${id}-title`} className="text-xl font-semibold tracking-tight">
              {item ? s.editTitle : s.addTitle}
            </h2>
            <button
              type="button"
              aria-label={s.close}
              onClick={() => sheet.ref.current?.close()}
              disabled={pending}
              className={`-mt-1 -mr-2 inline-grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted transition-colors hover:text-ink ${focusRing}`}
            >
              <CloseIcon className="h-6 w-6" />
            </button>
          </div>

          <form
            noValidate
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <PhotoInput kind="gallery" shape="rect" value={photo} onChange={changePhoto} label={s.photo} locale={locale} />

            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{s.nameEn}</span>
              <input
                className="field"
                name="nameEn"
                autoComplete="off"
                maxLength={80}
                value={nameEn}
                aria-invalid={error?.field === "nameEn" || undefined}
                aria-describedby={described("nameEn")}
                onChange={(e) => {
                  setNameEn(e.target.value);
                  touched("nameEn");
                }}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{s.nameEs}</span>
              <input
                className="field"
                name="nameEs"
                lang="es"
                autoComplete="off"
                maxLength={80}
                value={nameEs}
                aria-describedby={`${id}-name-es-hint`}
                onChange={(e) => setNameEs(e.target.value)}
              />
              <span id={`${id}-name-es-hint`} className="text-sm text-muted">
                {s.nameEsHint}
              </span>
            </label>

            <TextArea label={s.descEn} hint={s.descHint} value={descEn} onChange={setDescEn} count={s.count} />
            <TextArea label={s.descEs} lang="es" value={descEs} onChange={setDescEs} count={s.count} />

            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{s.price}</span>
              <span className="relative">
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-4 grid place-items-center text-muted">
                  $
                </span>
                <input
                  className="field pl-8 tabular-nums"
                  name="price"
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={9}
                  placeholder={mixed ? s.keepPrices : "30"}
                  value={price}
                  aria-invalid={error?.field === "price" || undefined}
                  aria-describedby={described("price", `${id}-price-hint`)}
                  onChange={(e) => {
                    setPrice(e.target.value);
                    touched("price");
                  }}
                />
              </span>
              <span id={`${id}-price-hint`} className="text-sm text-muted">
                {mixed ? s.priceMixed(formatMoney(range.low), formatMoney(range.high)) : s.priceHint}
              </span>
            </label>

            <div className="grid grid-cols-1 gap-5 min-[400px]:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1.5">
                <span id={`${id}-duration`} className="text-sm font-medium">
                  {s.duration}
                </span>
                <Select
                  name="duration"
                  aria-labelledby={`${id}-duration`}
                  value={duration}
                  options={withCurrent(DURATIONS, item?.durationMin ?? 30).map((m) => ({ value: m, label: s.hours(m) }))}
                  onChange={setDuration}
                />
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <span id={`${id}-buffer`} className="text-sm font-medium">
                  {s.buffer}
                </span>
                <Select
                  name="buffer"
                  aria-labelledby={`${id}-buffer`}
                  aria-describedby={`${id}-buffer-hint`}
                  value={buffer}
                  options={withCurrent(BUFFERS, item?.bufferMin ?? 0).map((m) => ({ value: m, label: m === 0 ? s.noBuffer : s.minutes(m) }))}
                  onChange={setBuffer}
                />
              </div>
            </div>
            <p id={`${id}-buffer-hint`} className="-mt-3 text-sm text-muted">
              {s.bufferHint}
            </p>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">{s.barbers}</legend>
              {barbers.length === 0 ? (
                <p className="text-sm text-muted">{s.noBarbers}</p>
              ) : (
                <>
                  <ul className="c-card divide-y divide-line overflow-hidden" style={{ "--sep": "4.25rem" } as React.CSSProperties}>
                    {barbers.map((b) => (
                      <li key={b.id} className="flex min-h-14 items-center gap-3 py-1.5 pr-2 pl-4">
                        <Avatar name={b.name} src={b.photoUrl} />
                        <span id={`${id}-b-${b.id}`} className="min-w-0 flex-1 truncate font-medium">
                          {b.name}
                        </span>
                        <Switch
                          checked={who.has(b.id)}
                          labelledBy={`${id}-b-${b.id}`}
                          onChange={(on) => {
                            setWho((prev) => {
                              const next = new Set(prev);
                              if (on) next.add(b.id);
                              else next.delete(b.id);
                              return next;
                            });
                            touched("price");
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                  <p className="text-sm text-muted">{s.barbersHint}</p>
                </>
              )}
            </fieldset>

            <div className="flex items-center gap-3">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span id={`${id}-shown`} className="font-medium">
                  {s.shown}
                </span>
                <span id={`${id}-shown-hint`} className="text-sm text-muted">
                  {s.shownHint}
                </span>
              </span>
              <Switch checked={active} labelledBy={`${id}-shown`} onChange={setActive} />
            </div>

            {errorBox}

            <button type="submit" className="btn-primary w-full" disabled={pending} aria-busy={pending}>
              {pending ? s.saving : s.save}
            </button>
          </form>
        </div>
      )}
    </dialog>
  );
}

function TextArea(props: { label: string; hint?: string; lang?: string; value: string; onChange: (v: string) => void; count: (n: number) => string }) {
  const id = useId();
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{props.label}</span>
      <textarea
        className="field min-h-24 resize-y py-3"
        lang={props.lang}
        rows={2}
        maxLength={300}
        value={props.value}
        aria-describedby={`${id}-hint`}
        onChange={(e) => props.onChange(e.target.value)}
      />
      <span id={`${id}-hint`} className="flex justify-between gap-3 text-sm text-muted">
        <span>{props.hint}</span>
        <span className="shrink-0 tabular-nums">{props.count(props.value.length)}</span>
      </span>
    </label>
  );
}

/** The haircut's photo as a rounded square, or a quiet scissors tile when it has none. */
function Thumb({ src }: { src: string | null }) {
  return (
    <span aria-hidden="true" className="c-avatar-photo grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-raised text-muted">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- Storage URLs already sized on the phone
        <img src={src} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <ScissorsIcon className="h-6 w-6" />
      )}
    </span>
  );
}

function Avatar({ name, src }: { name: string; src: string | null }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- Storage URLs already sized on the phone
    <img src={src} alt="" className="c-avatar-photo size-10 shrink-0 rounded-full object-cover" />
  ) : (
    <span aria-hidden="true" className="c-avatar size-10 text-sm">
      {initials}
    </span>
  );
}

function ArrowIcon({ dir, className }: { dir: "up" | "down"; className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {dir === "up" ? <path d="M12 19V5m-6 6 6-6 6 6" /> : <path d="M12 5v14m6-6-6 6-6-6" />}
    </svg>
  );
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={className}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={className}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function ScissorsIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M8.1 8.1 20 20M8.1 15.9 20 4M14.5 12h0" />
    </svg>
  );
}

function TagIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9Z" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </svg>
  );
}
