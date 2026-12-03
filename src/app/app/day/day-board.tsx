"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { Notice } from "@/components/notice";
import { PayTag } from "@/components/pay-tag";
import { SlotPicker, type Slot } from "@/components/slot-picker";
import { dictionaries, formatTime, type Locale } from "@/lib/i18n/dictionaries";
import {
  cancelAsStaffAction,
  editBookingAction,
  moveAsStaffAction,
  removeWalkInAction,
  setAttendanceAction,
  setPaidWithAction,
  undoAttendanceAction,
  walkInAction,
  type StaffResult,
} from "./actions";
import { loadStaffSlots, STAFF_DAYS } from "../bookings/staff-slots";
import { EditForm } from "./edit-form";
import { ArrowLeftIcon, BarberFace, CardIcon, CashIcon, CheckIcon, ClockIcon, CloseIcon, PencilIcon, PhoneIcon, PlusIcon, ShareIcon, UserOffIcon, ZelleIcon } from "./icons";
import type { DayBarber, DayRow } from "./types";

/** The status tile that filters the list (`?show=`); null is the default list (everything but cancelled). */
export type DayShow = "confirmed" | "pending" | "cancelled";

type PaidWith = NonNullable<DayRow["paidWith"]>;
const METHODS: readonly PaidWith[] = ["cash", "zelle", "card"];
const methodLabel = (d: (typeof dictionaries)[Locale]["day"], m: PaidWith) => (m === "cash" ? d.cash : m === "zelle" ? d.zelle : d.card);

type Props = {
  locale: Locale;
  shopId: string;
  shopName: string;
  bookingPath: string | null;
  smsEnabled: boolean;
  timezone: string;
  barbers: DayBarber[];
  filter: string | null;
  rows: DayRow[];
  show: DayShow | null;
  isToday: boolean;
  serverNow: number;
  loadFailed: boolean;
  /** The Owner's Day summary card, under the list (null for anyone else). */
  summary?: React.ReactNode;
};

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
/** The gray pill for Cancel: never red (DESIGN.md → "App buttons"). */
const GRAY_PILL = "btn w-full bg-raised text-ink hover:bg-line";
/** A small gray pill that sits beside the status tags (still a 44px tap target). */
const GRAY_CHIP =
  "inline-flex min-h-11 items-center rounded-full bg-raised px-4 text-sm font-medium text-ink transition-colors hover:bg-line disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
/** The sheet: a bottom sheet on phones, a centered dialog from 640px; transform + opacity only. */
const SHEET =
  "m-0 mt-auto max-h-[92dvh] w-full max-w-full overflow-y-auto overscroll-contain rounded-t-2xl border border-b-0 border-line bg-surface p-0 text-ink backdrop:bg-black/50 open:translate-y-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out starting:open:translate-y-full sm:m-auto sm:w-[30rem] sm:rounded-2xl sm:border-b sm:motion-safe:transition-[transform,opacity] sm:starting:open:translate-y-3 sm:starting:open:opacity-0";

const isDone = (r: DayRow, now: number) => r.endMs <= now || r.status === "arrived" || r.status === "no_show" || r.status === "cancelled";
/** Rows with no sheet: held for payment, or cancelled (read-only). */
const isStatic = (r: DayRow) => r.status === "pending_payment" || r.status === "cancelled";

/** The current minute, ticking on the minute; also refreshes the day when the app comes back. */
function useNow(serverNow: number, live: boolean) {
  const router = useRouter();
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (!live) return;
    let id: ReturnType<typeof setInterval> | undefined;
    const tick = () => setNow(Date.now());
    tick();
    const first = setTimeout(() => {
      tick();
      id = setInterval(tick, 60_000);
    }, 60_000 - (Date.now() % 60_000));
    return () => {
      clearTimeout(first);
      if (id) clearInterval(id);
    };
  }, [live]);
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      router.refresh();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [router]);
  return now;
}

/**
 * Where "now" falls inside a list of `[data-start][data-end]` blocks, in px from the
 * container's top: interpolated through the block in progress, on the hairline between
 * blocks in an idle gap, at the top before the first and at the bottom after the last.
 */
function nowOffset(container: HTMLElement, now: number): number | null {
  const blocks = [...container.querySelectorAll<HTMLElement>("[data-start]")];
  if (blocks.length === 0 || container.getBoundingClientRect().height === 0) return null;
  const top = container.getBoundingClientRect().top;
  const pts: { y: number; t: number }[] = [];
  blocks.forEach((el, i) => {
    const r = el.getBoundingClientRect();
    const s = Number(el.dataset.start);
    const next = blocks[i + 1] ? Number(blocks[i + 1].dataset.start) : Infinity;
    const e = Math.min(Number(el.dataset.end), Math.max(next, s));
    pts.push({ y: r.top - top, t: s }, { y: r.bottom - top, t: Math.max(s, e) });
  });
  for (let i = 1; i < pts.length; i++) pts[i].t = Math.max(pts[i].t, pts[i - 1].t);
  if (now <= pts[0].t) return pts[0].y;
  const last = pts[pts.length - 1];
  if (now >= last.t) return last.y;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (now >= a.t && now < b.t) return a.y + ((now - a.t) / (b.t - a.t)) * (b.y - a.y);
  }
  return last.y;
}

/** The red now line (with its dot), moved by transform only. Only on today's date. */
function NowLine({ container, now, label, scrollIntoView }: { container: React.RefObject<HTMLElement | null>; now: number; label: string; scrollIntoView?: boolean }) {
  const [y, setY] = useState<number | null>(null);
  // Glide between minutes, but land on the first position without animating from the top.
  const [placed, setPlaced] = useState(false);
  const scrolled = useRef(false);
  useEffect(() => {
    if (y === null || placed) return;
    const id = requestAnimationFrame(() => setPlaced(true));
    return () => cancelAnimationFrame(id);
  }, [y, placed]);

  useLayoutEffect(() => {
    const el = container.current;
    if (!el) return;
    const measure = () => setY(nowOffset(el, now));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [container, now]);

  // First view: bring the now line into the top third if it's further down the page.
  useEffect(() => {
    const el = container.current;
    if (!scrollIntoView || scrolled.current || y === null || !el) return;
    scrolled.current = true;
    const abs = el.getBoundingClientRect().top + window.scrollY + y;
    if (abs > window.scrollY + window.innerHeight * 0.66) window.scrollTo({ top: abs - window.innerHeight / 3 });
  }, [container, y, scrollIntoView]);

  if (y === null) return null;
  return (
    <div
      data-testid="now-line"
      className={`pointer-events-none absolute inset-x-1 top-0 z-10 -mt-px flex items-center ${placed ? "motion-safe:transition-transform motion-safe:duration-500" : ""}`}
      style={{ transform: `translateY(${y}px)` }}
    >
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className="-ml-1 h-2.5 w-2.5 shrink-0 rounded-full bg-red" />
      <span aria-hidden="true" className="h-0.5 flex-1 bg-red" />
    </div>
  );
}

/** One gray tag (the PayTag pill without the card). */
function Tag({ children }: { children: string }) {
  return <PayTag label={children} />;
}

/** The sheet's tags: how it's paid, then Done (with its method) / no-show / awaiting payment / cancelled. */
function RowTags({ row, locale }: { row: DayRow; locale: Locale }) {
  const d = dictionaries[locale].day;
  if (row.status === "pending_payment") return <Tag>{d.awaitingPayment}</Tag>;
  if (row.status === "cancelled") return <Tag>{d.cancelledTag}</Tag>;
  const done = row.status === "arrived";
  return (
    <>
      {row.kind === "booking" && (row.paidOnline ? <PayTag label={d.paidOnline} card /> : !done && <PayTag label={d.payAtShop} />)}
      {done && <Tag>{!row.paidOnline && row.paidWith ? d.doneWith(methodLabel(d, row.paidWith)) : d.arrived}</Tag>}
      {row.status === "no_show" && <Tag>{d.noShow}</Tag>}
    </>
  );
}

/** The status pill: green Confirmed / Done, amber Pending, red Cancelled, gray No-show. */
function StatusPill({ row, locale }: { row: DayRow; locale: Locale }) {
  const d = dictionaries[locale].day;
  const [tone, label] =
    row.status === "confirmed"
      ? ["oh-green", d.statusConfirmed]
      : row.status === "arrived"
        ? ["oh-green", d.arrived]
        : row.status === "pending_payment"
          ? ["oh-amber", d.statusPending]
          : row.status === "cancelled"
            ? ["oh-red", d.cancelledTag]
            : ["oh-gray", d.noShow];
  return <span className={`oh-pill ${tone}`}>{label}</span>;
}

/** How it was paid: Cash / Zelle / Card, "Online · Card" when paid online, "—" when not recorded. */
function PaymentCell({ row, locale }: { row: DayRow; locale: Locale }) {
  const d = dictionaries[locale].day;
  if (row.status === "pending_payment") return <span className="block truncate text-muted">{d.awaitingPayment}</span>;
  const method: PaidWith | null = row.paidOnline ? "card" : row.status === "arrived" ? row.paidWith : null;
  if (!method) {
    return (
      <span className="text-muted">
        <span aria-hidden="true">—</span>
        <span className="sr-only">{d.payNotRecorded}</span>
      </span>
    );
  }
  const Icon = method === "cash" ? CashIcon : method === "zelle" ? ZelleIcon : CardIcon;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Icon className="size-5 shrink-0 text-muted" />
      <span className="truncate">{row.paidOnline ? d.onlineCard : methodLabel(d, method)}</span>
    </span>
  );
}

function RowName({ row, locale, dim }: { row: DayRow; locale: Locale; dim: boolean }) {
  const d = dictionaries[locale].day;
  return (
    <span className={`flex min-w-0 items-center gap-2 font-semibold ${dim ? "text-muted" : "text-ink"}`}>
      {row.isNew && (
        <span className="h-2 w-2 shrink-0 rounded-full bg-red" role="img" aria-label={d.newBooking} title={d.newBooking} />
      )}
      <span className="truncate">{row.kind === "walk_in" ? d.walkIn : row.client}</span>
    </span>
  );
}

/** The Barber cell: their face (from 1024px) and their name on a pill in their color. */
function BarberCell({ barber }: { barber: DayBarber | undefined }) {
  if (!barber) return null;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <BarberFace name={barber.name} photoUrl={barber.photoUrl} className="oh-face size-8 text-xs" />
      <span className={`oh-pill oh-p${barber.tone} min-w-0 truncate`}>{barber.name}</span>
    </span>
  );
}

/**
 * One row of the day. One markup for every width, laid out by CSS (globals.css → "Owner Home"):
 * a stacked card row on phones (time · client · status / Service · price / Barber · payment),
 * the table's columns from 1024px (Time · Client · Barber · Service + price · Payment · Status).
 */
function ListRow({ row, now, locale, barber, onOpen }: { row: DayRow; now: number; locale: Locale; barber: DayBarber | undefined; onOpen: (id: string, el: HTMLElement) => void }) {
  const d = dictionaries[locale].day;
  const dim = isDone(row, now);
  const body = (
    <>
      <span className="oh-c-time flex flex-col">
        <span className={`text-base font-semibold tabular-nums ${dim ? "text-muted" : "text-ink"}`}>
          {row.startHm}
          <span className="ml-1 text-xs font-medium text-muted">{row.startPeriod}</span>
        </span>
        <span className="text-sm text-muted tabular-nums">{row.endHm}</span>
      </span>
      <span className="oh-c-client flex min-w-0 flex-col gap-0.5">
        <RowName row={row} locale={locale} dim={dim} />
        {row.note && <span className="truncate text-sm italic text-muted">{row.note}</span>}
      </span>
      <span className="oh-c-service min-w-0 truncate text-sm text-muted">
        {row.service} · <span className="tabular-nums">{d.min(row.durationMin)}</span>
      </span>
      <span className={`oh-c-price text-sm font-semibold tabular-nums ${dim ? "text-muted" : "text-ink"}`}>{row.price}</span>
      {/* One line on phones (Barber · payment); two table cells from 1024px (display: contents). */}
      <span className="oh-meta">
        <span className="oh-c-barber min-w-0">
          <BarberCell barber={barber} />
        </span>
        <span className="oh-c-pay min-w-0 text-sm">
          <PaymentCell row={row} locale={locale} />
        </span>
      </span>
      <span className="oh-c-status">
        <StatusPill row={row} locale={locale} />
      </span>
    </>
  );
  return (
    <li data-start={row.startMs} data-end={row.endMs} data-row={row.id} data-done={dim || undefined} className="oh-li">
      {isStatic(row) ? (
        <div className="oh-row">{body}</div>
      ) : (
        <button type="button" className={`oh-row oh-row-tap ${focusRing} focus-visible:-outline-offset-2`} onClick={(e) => onOpen(row.id, e.currentTarget)}>
          {body}
        </button>
      )}
    </li>
  );
}

export function DayBoard(props: Props) {
  const { locale, rows, barbers, filter, isToday, show } = props;
  const t = dictionaries[locale];
  const d = t.day;
  const now = useNow(props.serverNow, isToday);
  const listRef = useRef<HTMLOListElement>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  const nameOf = (id: string) => barbers.find((b) => b.id === id)?.name ?? "";
  const listRows = filter ? rows.filter((r) => r.barberId === filter) : rows;
  const canWalkIn = isToday && barbers.some((b) => b.services.length > 0);
  const nowLabel = d.now(formatTime(new Date(now), props.timezone, locale));
  const open = useCallback((id: string) => {
    setFlash(null);
    setOpenId(id);
  }, []);

  const empty = (list: DayRow[]) =>
    list.length === 0 && (
      <div className="flex flex-col items-start gap-3 border-y border-line py-6">
        <p>{show ? d.emptyShow : isToday ? d.emptyToday : d.emptyOther}</p>
        {props.bookingPath && !show && <ShareLink path={props.bookingPath} shopName={props.shopName} locale={locale} />}
      </div>
    );

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4">
      {props.loadFailed && (
        <Notice role="alert">
          <p>{t.errors.UNKNOWN}</p>
        </Notice>
      )}
      {flash && (
        <Notice role="status">
          <p>{flash}</p>
        </Notice>
      )}

      {/* One list: stacked card rows on phones, the table from 1024px (its header row shows there). */}
      {empty(listRows) || (
        <div className="card-depth min-w-0 overflow-hidden rounded-2xl border border-line bg-surface">
          <div aria-hidden="true" className="oh-row oh-head border-b border-line text-sm font-medium text-muted">
            <span className="oh-c-time">{d.colTime}</span>
            <span className="oh-c-client">{d.colClient}</span>
            <span className="oh-c-barber">{d.colBarber}</span>
            <span className="oh-c-service">{d.colService}</span>
            <span className="oh-c-pay">{d.colPayment}</span>
            <span className="oh-c-status">{d.colStatus}</span>
          </div>
          <div className="relative">
            <ol ref={listRef}>
              {listRows.map((r) => (
                <ListRow key={r.id} row={r} now={now} locale={locale} barber={barbers.find((b) => b.id === r.barberId)} onOpen={open} />
              ))}
            </ol>
            {isToday && <NowLine container={listRef} now={now} label={nowLabel} scrollIntoView />}
          </div>
        </div>
      )}

      {props.summary}

      {canWalkIn && (
        <div className="sticky z-20 mt-auto flex pt-2 lg:justify-end" style={{ bottom: "calc(var(--shell-bottom, calc(var(--tabbar-h, 64px) + env(safe-area-inset-bottom))) + 0.75rem)" }}>
          <button type="button" className="btn-primary min-h-14 w-full text-base lg:w-auto lg:px-8" onClick={() => { setFlash(null); setWalkInOpen(true); }}>
            <PlusIcon className="h-5 w-5" />
            {d.addWalkIn}
          </button>
        </div>
      )}

      <RowSheet
        row={rows.find((r) => r.id === openId) ?? null}
        barberName={openId ? nameOf(rows.find((r) => r.id === openId)?.barberId ?? "") : null}
        locale={locale}
        shopId={props.shopId}
        timezone={props.timezone}
        smsEnabled={props.smsEnabled}
        barbers={barbers}
        onClose={() => setOpenId(null)}
        onDone={(msg) => {
          setOpenId(null);
          setFlash(msg);
        }}
      />
      {canWalkIn && (
        <WalkInSheet
          // A fresh sheet each time it opens, starting on the Barber the Owner is filtering by.
          key={walkInOpen ? "open" : "closed"}
          open={walkInOpen}
          locale={locale}
          shopId={props.shopId}
          timezone={props.timezone}
          barbers={barbers.filter((b) => b.services.length > 0)}
          defaultBarber={filter}
          onClose={() => setWalkInOpen(false)}
        />
      )}
    </div>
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
  const dialogProps = {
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
  return dialogProps;
}

function SheetBody({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-5 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pt-6">
      <span aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-line sm:hidden" />
      {children}
    </div>
  );
}

const actionRow = `flex min-h-14 w-full items-center gap-3 px-4 text-left font-medium transition-colors hover:bg-raised disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent ${focusRing} focus-visible:-outline-offset-2`;

function RowSheet(props: {
  row: DayRow | null;
  barberName: string | null;
  locale: Locale;
  shopId: string;
  timezone: string;
  smsEnabled: boolean;
  barbers: DayBarber[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { row, locale } = props;
  const t = dictionaries[locale];
  const d = t.day;
  const router = useRouter();
  const [mode, setMode] = useState<"actions" | "pay" | "edit" | "move" | "cancel" | "remove">("actions");
  const [error, setError] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [pending, start] = useTransition();
  const sheet = useSheet(row !== null, () => {
    setMode("actions");
    setError(null);
    setSlot(null);
    props.onClose();
  }, pending);

  const run = (fn: () => Promise<StaffResult>, after: (r: StaffResult) => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(t.errors[r.code === "OUTSIDE_WINDOW" ? "OUTSIDE_WINDOW_STAFF" : r.code] ?? t.errors.UNKNOWN);
      after(r);
      router.refresh();
    });

  const told = props.smsEnabled ? null : d.textsOff;
  const locked = row && (row.kind === "walk_in" ? d.lockedWalkIn : row.status !== "confirmed" ? d.lockedDone : null);
  // A Walk-in can still change Service or Barber; a finished Booking can't change at all.
  const editLocked = row && row.kind === "booking" && row.status !== "confirmed";
  const done = row?.status === "arrived";
  // "Done", "Done · Cash" or "Paid online · Card" once it's marked.
  const doneLabel = !row || !done ? d.arrived : row.paidOnline ? d.paidOnlineCard : row.paidWith ? d.doneWith(methodLabel(d, row.paidWith)) : d.arrived;

  const errorBox = error && (
    <Notice role="alert">
      <p>{error}</p>
    </Notice>
  );

  return (
    <dialog {...sheet} aria-labelledby="row-sheet-title">
      {row && (
        <SheetBody>
          {mode === "actions" && (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <h2 id="row-sheet-title" className="truncate text-xl font-semibold tracking-tight">
                    {row.kind === "walk_in" ? d.walkIn : row.client}
                  </h2>
                  <p className="text-muted">
                    {row.service} · <span className="font-mono tabular-nums">{d.min(row.durationMin)}</span>
                  </p>
                  <p className="font-mono tabular-nums">{row.range}</p>
                  {props.barberName && <p className="text-sm text-muted">{props.barberName}</p>}
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="font-mono font-medium tabular-nums">{row.price}</span>
                    <RowTags row={row} locale={locale} />
                    {row.kind === "booking" && (row.status === "arrived" || row.status === "no_show") && (
                      <button type="button" className={GRAY_CHIP} disabled={pending} onClick={() => run(() => undoAttendanceAction(row.id), () => {})}>
                        {d.undo}
                      </button>
                    )}
                  </div>
                </div>
                <CloseButton label={d.close} onClick={() => sheet.ref.current?.close()} />
              </div>

              {row.phone && (
                <a href={`tel:${row.phone}`} className="btn-ghost w-full">
                  <PhoneIcon className="h-5 w-5" />
                  {d.call(row.phoneLabel ?? row.phone)}
                </a>
              )}

              {errorBox}

              <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
                {row.kind === "booking" && (
                  <>
                    {/* Done asks how they paid (Cash · Zelle · Card); paid online is Card already. */}
                    <button
                      type="button"
                      aria-pressed={done}
                      className={`${actionRow} ${done ? "bg-raised" : ""}`}
                      disabled={pending || done}
                      onClick={() => (row.paidOnline ? run(() => setAttendanceAction(row.id, "arrived"), () => {}) : (setError(null), setMode("pay")))}
                    >
                      <CheckIcon className="h-6 w-6" />
                      <span className="flex-1">{doneLabel}</span>
                      {done && <CheckIcon className="h-5 w-5 text-muted" />}
                    </button>
                    <button
                      type="button"
                      aria-pressed={row.status === "no_show"}
                      className={`${actionRow} ${row.status === "no_show" ? "bg-raised" : ""}`}
                      disabled={pending || row.status === "no_show"}
                      onClick={() => run(() => setAttendanceAction(row.id, "no_show"), () => {})}
                    >
                      <UserOffIcon className="h-6 w-6" />
                      <span className="flex-1">{d.noShow}</span>
                      {row.status === "no_show" && <CheckIcon className="h-5 w-5 text-muted" />}
                    </button>
                  </>
                )}
                {done && !row.paidOnline && (
                  <button type="button" className={actionRow} disabled={pending} onClick={() => { setError(null); setMode("pay"); }}>
                    <CashIcon className="h-6 w-6" />
                    <span className="flex-1">{row.paidWith ? d.changePayment : d.addPayment}</span>
                    {row.kind === "walk_in" && row.paidWith && <span className="text-sm text-muted">{methodLabel(d, row.paidWith)}</span>}
                  </button>
                )}
                <button type="button" className={actionRow} disabled={pending || Boolean(editLocked)} onClick={() => { setError(null); setMode("edit"); }}>
                  <PencilIcon className="h-6 w-6" />
                  <span className="flex-1">{d.edit}</span>
                </button>
                <button type="button" className={actionRow} disabled={pending || Boolean(locked)} onClick={() => { setError(null); setMode("move"); }}>
                  <ClockIcon className="h-6 w-6" />
                  <span className="flex-1">{d.move}</span>
                </button>
                <button type="button" className={actionRow} disabled={pending || Boolean(locked)} onClick={() => { setError(null); setMode("cancel"); }}>
                  <CloseIcon className="h-6 w-6" />
                  <span className="flex-1">{d.cancel}</span>
                </button>
              </div>
              {(row.status === "arrived" || row.status === "no_show") && row.kind === "booking" && <p className="text-sm text-muted">{d.attendanceHint}</p>}
              {locked && <p className="text-sm text-muted">{locked}</p>}
              {row.kind === "walk_in" && (
                <button type="button" className={GRAY_PILL} disabled={pending} onClick={() => { setError(null); setMode("remove"); }}>
                  {d.removeWalkIn}
                </button>
              )}
            </>
          )}

          {mode === "pay" && (
            <>
              <div className="flex items-center gap-2">
                <BackButton label={d.back} onClick={() => { setMode("actions"); setError(null); }} />
                <div className="flex min-w-0 flex-col">
                  <h2 id="row-sheet-title" className="text-xl font-semibold tracking-tight">
                    {d.payHow}
                  </h2>
                  <p className="truncate text-sm text-muted">
                    {row.kind === "walk_in" ? d.walkIn : row.client} · <span className="tabular-nums">{row.price}</span>
                  </p>
                </div>
              </div>
              {errorBox}
              {/* Three 48px choices; tapping one saves it (and marks the Booking Done). */}
              <div role="group" aria-label={d.payHowLabel} className="grid grid-cols-3 gap-2">
                {METHODS.map((m) => {
                  const on = done && row.paidWith === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={on}
                      disabled={pending}
                      className={`press inline-flex min-h-12 min-w-0 items-center justify-center rounded-full border px-3 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${focusRing} ${
                        on ? "border-ink bg-ink text-paper" : "border-line bg-surface text-ink hover:border-ink/40"
                      }`}
                      onClick={() =>
                        run(
                          () => (done ? setPaidWithAction(row.id, m) : setAttendanceAction(row.id, "arrived", m)),
                          (r) => r.ok && setMode("actions"),
                        )
                      }
                    >
                      <span className="truncate">{methodLabel(d, m)}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {mode === "remove" && (
            <>
              <div className="flex flex-col gap-2">
                <h2 id="row-sheet-title" className="text-xl font-semibold tracking-tight">
                  {d.removeTitle}
                </h2>
                <p className="text-muted">
                  {row.service} · <span className="font-mono tabular-nums">{row.range}</span>
                </p>
              </div>
              <Notice>
                <p>{d.removeTold}</p>
              </Notice>
              {errorBox}
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  className="btn-primary w-full"
                  disabled={pending}
                  aria-busy={pending}
                  onClick={() => run(() => removeWalkInAction(row.id), (r) => r.ok && props.onDone(d.removed))}
                >
                  {pending ? d.removing : d.removeWalkIn}
                </button>
                <button type="button" autoFocus className={GRAY_PILL} disabled={pending} onClick={() => { setMode("actions"); setError(null); }}>
                  {d.keepWalkIn}
                </button>
              </div>
            </>
          )}

          {mode === "edit" && (
            <>
              <div className="flex items-center gap-2">
                <BackButton label={d.back} onClick={() => { setMode("actions"); setError(null); }} />
                <div className="flex min-w-0 flex-col">
                  <h2 id="row-sheet-title" className="text-xl font-semibold tracking-tight">
                    {d.editTitle}
                  </h2>
                  <p className="truncate text-sm text-muted">
                    {row.kind === "walk_in" ? d.walkIn : row.client} · <span className="font-mono tabular-nums">{row.range}</span>
                  </p>
                </div>
              </div>
              <EditForm
                row={row}
                barbers={props.barbers}
                locale={locale}
                smsEnabled={props.smsEnabled}
                pending={pending}
                error={error && <Notice role="alert"><p>{error}</p></Notice>}
                onSave={(patch) =>
                  start(async () => {
                    setError(null);
                    const r = await editBookingAction(row.id, patch);
                    if (r.ok) props.onDone(d.bookingUpdated);
                    else setError(r.code === "SLOT_TAKEN" ? d.editBusy : (t.errors[r.code] ?? t.errors.UNKNOWN));
                    router.refresh();
                  })
                }
              />
            </>
          )}

          {mode === "move" && (
            <>
              <div className="flex items-center gap-2">
                <BackButton label={d.back} onClick={() => { setMode("actions"); setSlot(null); setError(null); }} />
                <div className="flex min-w-0 flex-col">
                  <h2 id="row-sheet-title" className="text-xl font-semibold tracking-tight">
                    {d.moveTitle}
                  </h2>
                  <p className="truncate text-sm text-muted">
                    {row.client} · <span className="font-mono tabular-nums">{row.range}</span>
                  </p>
                </div>
              </div>
              <Notice>
                <p>{told ?? d.moveTold}</p>
                {row.paid && <p>{d.keepsPayment}</p>}
              </Notice>
              <SlotPicker
                shopId={props.shopId}
                serviceId={row.serviceId}
                barberId={row.barberId}
                timezone={props.timezone}
                locale={locale}
                selected={slot?.startsAt ?? null}
                refreshKey={refreshKey}
                loadSlots={loadStaffSlots}
                dayCount={STAFF_DAYS}
                onPick={(s) => {
                  setSlot(s);
                  setError(null);
                }}
              />
              <div className="sticky bottom-0 -mx-5 flex flex-col gap-3 bg-surface px-5 pt-2 pb-1">
                {errorBox}
                {slot && slot.startsAt !== new Date(row.startMs).toISOString() && (
                  <button
                    type="button"
                    className="btn-primary w-full"
                    disabled={pending}
                    aria-busy={pending}
                    onClick={() =>
                      run(
                        () => moveAsStaffAction(row.id, slot.startsAt),
                        (r) => {
                          if (r.ok) props.onDone(d.moved);
                          else if (r.code === "SLOT_TAKEN") {
                            setSlot(null);
                            setRefreshKey((k) => k + 1);
                          }
                        },
                      )
                    }
                  >
                    {pending ? d.moving : d.moveTo(formatTime(slot.startsAt, props.timezone, locale))}
                  </button>
                )}
              </div>
            </>
          )}

          {mode === "cancel" && (
            <>
              <div className="flex flex-col gap-2">
                <h2 id="row-sheet-title" className="text-xl font-semibold tracking-tight">
                  {d.cancelTitle}
                </h2>
                <p className="text-muted">
                  {row.client} · {row.service} · <span className="font-mono tabular-nums">{row.range}</span>
                </p>
              </div>
              <Notice>
                <p>{told ?? d.cancelTold}</p>
                <p>{row.paid ? d.refund(row.price) : d.nothingToRefund}</p>
              </Notice>
              {errorBox}
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  className="btn-primary w-full"
                  disabled={pending}
                  aria-busy={pending}
                  onClick={() => run(() => cancelAsStaffAction(row.id), (r) => r.ok && props.onDone(d.cancelled))}
                >
                  {pending ? d.cancelling : d.cancel}
                </button>
                <button type="button" autoFocus className={GRAY_PILL} disabled={pending} onClick={() => { setMode("actions"); setError(null); }}>
                  {d.keep}
                </button>
              </div>
            </>
          )}
        </SheetBody>
      )}
    </dialog>
  );
}

function WalkInSheet(props: {
  open: boolean;
  locale: Locale;
  shopId: string;
  timezone: string;
  barbers: DayBarber[];
  defaultBarber: string | null;
  onClose: () => void;
}) {
  const { locale, barbers } = props;
  const t = dictionaries[locale];
  const d = t.day;
  const router = useRouter();
  const [barberId, setBarberId] = useState<string>(() => barbers.find((b) => b.id === props.defaultBarber)?.id ?? barbers[0]?.id ?? "");
  const barber = barbers.find((b) => b.id === barberId) ?? barbers[0];
  const [serviceId, setServiceId] = useState<string>(barber?.services[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const sheet = useSheet(props.open, () => {
    setError(null);
    props.onClose();
  }, pending);

  const service = barber?.services.find((s) => s.id === serviceId) ?? barber?.services[0];

  const submit = () =>
    start(async () => {
      if (!barber || !service) return;
      setError(null);
      const r = await walkInAction(props.shopId, barber.id, service.id);
      if (r.ok) {
        sheet.ref.current?.close();
        router.refresh();
      } else setError(r.code === "SLOT_TAKEN" ? d.walkInBusy : (t.errors[r.code] ?? t.errors.UNKNOWN));
    });

  const choice = (on: boolean) =>
    `flex min-h-14 w-full cursor-pointer items-center gap-3 px-4 font-medium transition-colors hover:bg-raised has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ink ${on ? "bg-raised" : ""}`;

  return (
    <dialog {...sheet} aria-labelledby="walkin-title">
      {props.open && barber && (
        <SheetBody>
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 id="walkin-title" className="text-xl font-semibold tracking-tight">
                {d.walkInTitle}
              </h2>
              <p className="text-sm text-muted">{d.walkInStarts(formatTime(new Date(), props.timezone, locale))}</p>
            </div>
            <CloseButton label={d.close} onClick={() => sheet.ref.current?.close()} />
          </div>

          {barbers.length > 1 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium text-muted">{d.chooseBarber}</legend>
              <div className="flex flex-wrap gap-2">
                {barbers.map((b) => {
                  const on = b.id === barber.id;
                  return (
                    <label
                      key={b.id}
                      className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink ${on ? "border-ink bg-ink text-paper" : "border-line bg-surface hover:border-ink/40"}`}
                    >
                      <input
                        type="radio"
                        name="walkin-barber"
                        className="sr-only"
                        checked={on}
                        onChange={() => {
                          setBarberId(b.id);
                          setServiceId(b.services[0]?.id ?? "");
                          setError(null);
                        }}
                      />
                      {b.name}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          <fieldset>
            <legend className="mb-2 text-sm font-medium text-muted">{d.chooseService}</legend>
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
              {barber.services.map((s) => {
                const on = s.id === service?.id;
                return (
                  <label key={s.id} className={choice(on)}>
                    <input
                      type="radio"
                      name="walkin-service"
                      className="sr-only"
                      checked={on}
                      onChange={() => {
                        setServiceId(s.id);
                        setError(null);
                      }}
                    />
                    <span className="flex-1">{s.name}</span>
                    {on && <CheckIcon className="h-5 w-5" />}
                  </label>
                );
              })}
            </div>
          </fieldset>

          {error && (
            <Notice role="alert">
              <p>{error}</p>
            </Notice>
          )}

          <button type="button" className="btn-primary w-full" disabled={pending || !service} aria-busy={pending} onClick={submit}>
            {pending ? d.adding : d.addWalkIn}
          </button>
        </SheetBody>
      )}
    </dialog>
  );
}

/** The booking link as the empty day's one action: the phone's share sheet, else copy. */
function ShareLink({ path, shopName, locale }: { path: string; shopName: string; locale: Locale }) {
  const d = dictionaries[locale].day;
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        className="btn-ghost"
        onClick={async () => {
          const url = `${window.location.origin}${path}`;
          try {
            if (navigator.share) {
              await navigator.share({ title: d.shareTitle(shopName), url });
              return;
            }
          } catch (e) {
            if ((e as Error).name === "AbortError") return;
          }
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        <ShareIcon className="h-5 w-5" />
        {d.shareLink}
      </button>
      <p className="font-mono text-sm break-all text-muted" aria-live="polite">
        {copied ? d.linkCopied : path}
      </p>
    </div>
  );
}

function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={`-mt-1 -mr-2 inline-grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted transition-colors hover:text-ink ${focusRing}`}>
      <CloseIcon className="h-6 w-6" />
    </button>
  );
}

function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={`-ml-2 inline-grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted transition-colors hover:text-ink ${focusRing}`}>
      <ArrowLeftIcon className="h-6 w-6" />
    </button>
  );
}
