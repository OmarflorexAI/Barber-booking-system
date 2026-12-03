"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Notice } from "@/components/notice";
import { SlotPicker, type Slot } from "@/components/slot-picker";
import { dictionaries, formatTime, type Locale } from "@/lib/i18n/dictionaries";
import { CheckIcon, CloseIcon, PlusIcon } from "../day/icons";
import { createNewBookingAction } from "./actions";
import { loadStaffSlots, STAFF_DAYS } from "./staff-slots";

export type NewBookingBarber = { id: string; name: string; services: { id: string; name: string; durationMin: number; price: string }[] };

type Kind = "booking" | "walk_in";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
/** Same sheet as Home: a bottom sheet on phones, a centered dialog from 640px; transform + opacity only. */
const SHEET =
  "m-0 mt-auto max-h-[92dvh] w-full max-w-full overflow-y-auto overscroll-contain rounded-t-2xl border border-b-0 border-line bg-surface p-0 text-ink backdrop:bg-black/50 open:translate-y-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out starting:open:translate-y-full sm:m-auto sm:w-[34rem] sm:rounded-2xl sm:border-b sm:motion-safe:transition-[transform,opacity] sm:starting:open:translate-y-3 sm:starting:open:opacity-0";
const pill = (on: boolean) =>
  `inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink ${on ? "border-ink bg-ink text-paper" : "border-line bg-surface hover:border-ink/40"}`;
const choice = (on: boolean) =>
  `flex min-h-14 w-full cursor-pointer items-center gap-3 px-4 font-medium transition-colors hover:bg-raised has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ink ${on ? "bg-raised" : ""}`;
const legend = "mb-2 text-sm font-medium text-muted";

/** The local calendar date of an instant in the Shop's zone, YYYY-MM-DD. */
const localDate = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

/**
 * + New booking: the sticky main button (as on Home) and its sheet. A phone booking picks a
 * Service, a Barber or Any, and a real free time; a Walk-in starts now. Both go through the engine.
 */
export function NewBooking(props: { locale: Locale; shopId: string; timezone: string; date: string; today: string; smsEnabled: boolean; barbers: NewBookingBarber[] }) {
  const t = dictionaries[props.locale];
  const b = t.bookingsTab;
  const [open, setOpen] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const canBook = props.barbers.length > 0;

  return (
    <>
      <div className="sticky z-20 mt-auto flex flex-col gap-3 pt-2 lg:items-end" style={{ bottom: "calc(var(--shell-bottom, calc(var(--tabbar-h, 64px) + env(safe-area-inset-bottom))) + 0.75rem)" }}>
        {flash && (
          <div className="w-full lg:max-w-md">
            <Notice role="status">
              <p>{flash}</p>
            </Notice>
          </div>
        )}
        {!canBook && (
          <div className="w-full lg:max-w-md">
            <Notice>
              <p>{b.noServices}</p>
            </Notice>
          </div>
        )}
        <button
          type="button"
          className="btn-primary min-h-14 w-full text-base lg:w-auto lg:px-8"
          disabled={!canBook}
          onClick={() => {
            setFlash(null);
            setOpen(true);
          }}
        >
          <PlusIcon className="h-5 w-5" />
          {b.newBooking}
        </button>
      </div>
      {canBook && (
        <NewBookingSheet
          key={open ? "open" : "closed"}
          {...props}
          open={open}
          onClose={() => setOpen(false)}
          onDone={(msg) => {
            setOpen(false);
            setFlash(msg);
          }}
        />
      )}
    </>
  );
}

function NewBookingSheet(props: {
  locale: Locale;
  shopId: string;
  timezone: string;
  date: string;
  today: string;
  smsEnabled: boolean;
  barbers: NewBookingBarber[];
  open: boolean;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const { locale, barbers, timezone } = props;
  const t = dictionaries[locale];
  const b = t.bookingsTab;
  const d = t.day;
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();

  // Every Service any Barber offers, in the first offering Barber's order.
  const services = barbers.flatMap((x) => x.services).filter((s, i, all) => all.findIndex((o) => o.id === s.id) === i);
  const [kind, setKind] = useState<Kind>("booking");
  const [serviceId, setServiceId] = useState(services[0]?.id ?? "");
  const offering = barbers.filter((x) => x.services.some((s) => s.id === serviceId));
  const [barberId, setBarberId] = useState<string>(offering.length > 1 ? "any" : (offering[0]?.id ?? ""));
  const [slot, setSlot] = useState<Slot | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (props.open && !el.open) el.showModal();
    if (!props.open && el.open) el.close();
  }, [props.open]);

  const walkIn = kind === "walk_in";
  // A Walk-in is one real Barber (it starts now); "Any" falls back to the first who does the Service.
  const realBarber = barberId === "any" || !offering.some((x) => x.id === barberId) ? (offering[0]?.id ?? "") : barberId;
  const pickerBarber = barberId === "any" && offering.length > 1 ? "any" : realBarber;
  const service = services.find((s) => s.id === serviceId);

  const pickService = (id: string) => {
    setServiceId(id);
    const next = barbers.filter((x) => x.services.some((s) => s.id === id));
    if (barberId !== "any" && !next.some((x) => x.id === barberId)) setBarberId(next.length > 1 && !walkIn ? "any" : (next[0]?.id ?? ""));
    setSlot(null);
    setError(null);
  };

  const clientFilled = name.trim() !== "" && phone.trim() !== "";
  const clientHalf = (name.trim() === "") !== (phone.trim() === "");
  const ready = !!service && (walkIn || (!!slot && clientFilled));

  const message = (code: string) => (code === "INVALID_INPUT" ? b.checkClient : code === "SLOT_TAKEN" && walkIn ? d.walkInBusy : code === "OUTSIDE_WINDOW" ? t.errors.OUTSIDE_WINDOW_STAFF : (t.errors[code] ?? t.errors.UNKNOWN));

  const submit = () =>
    start(async () => {
      if (!service) return;
      setError(null);
      if (walkIn && clientHalf) return setError(b.bothOrNeither);
      const r = walkIn
        ? await createNewBookingAction({ kind: "walk_in", shopId: props.shopId, serviceId: service.id, barberId: realBarber, name: name.trim(), phone: phone.trim() })
        : slot
          ? await createNewBookingAction({
              kind: "booking",
              shopId: props.shopId,
              serviceId: service.id,
              barberId: pickerBarber,
              startsAt: slot.startsAt,
              name: name.trim(),
              phone: phone.trim(),
              note,
              locale,
            })
          : null;
      if (!r) return;
      if (!r.ok) {
        setError(message(r.code));
        if (r.code === "SLOT_TAKEN" && !walkIn) {
          setSlot(null);
          setRefreshKey((k) => k + 1);
        }
        return;
      }
      const day = walkIn ? props.today : localDate(slot!.startsAt, timezone);
      const msg = walkIn
        ? b.walkInAdded
        : b.booked(new Date(`${day}T12:00:00Z`).toLocaleDateString(locale === "es" ? "es-US" : "en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" }), formatTime(slot!.startsAt, timezone, locale));
      props.onDone(msg);
      if (day !== props.date) router.push(day === props.today ? "/app/bookings" : `/app/bookings?date=${day}`, { scroll: false });
      router.refresh();
    });

  return (
    <dialog
      ref={ref}
      aria-labelledby="new-booking-title"
      className={SHEET}
      onClose={props.onClose}
      onCancel={(e) => pending && e.preventDefault()}
      onClick={(e) => e.target === e.currentTarget && !pending && e.currentTarget.close()}
    >
      {props.open && (
        <form
          className="flex flex-col gap-5 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pt-6"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <span aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-line sm:hidden" />
          <div className="flex items-start justify-between gap-3">
            <h2 id="new-booking-title" className="text-xl font-semibold tracking-tight">
              {b.newBooking}
            </h2>
            <button type="button" aria-label={d.close} onClick={() => ref.current?.close()} className={`-mt-1 -mr-2 inline-grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted transition-colors hover:text-ink ${focusRing}`}>
              <CloseIcon className="h-6 w-6" />
            </button>
          </div>

          <fieldset>
            <legend className={legend}>{b.kindLabel}</legend>
            <div className="grid grid-cols-2 gap-2">
              {(["booking", "walk_in"] as const).map((k) => (
                <label key={k} className={`${pill(kind === k)} justify-center`}>
                  <input
                    type="radio"
                    name="new-kind"
                    className="sr-only"
                    checked={kind === k}
                    onChange={() => {
                      setKind(k);
                      setError(null);
                      if (k === "walk_in" && barberId === "any") setBarberId(offering[0]?.id ?? "");
                    }}
                  />
                  {k === "booking" ? b.kindCall : b.kindWalkIn}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className={legend}>{b.service}</legend>
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
              {services.map((s) => {
                const on = s.id === serviceId;
                return (
                  <label key={s.id} className={choice(on)}>
                    <input type="radio" name="new-service" className="sr-only" checked={on} onChange={() => pickService(s.id)} />
                    <span className="min-w-0 flex-1 truncate">{s.name}</span>
                    <span className="text-sm font-normal text-muted tabular-nums">
                      {d.min(s.durationMin)} · {s.price}
                    </span>
                    <span className="flex w-5 justify-end">{on && <CheckIcon className="h-5 w-5" />}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {offering.length > 1 && (
            <fieldset>
              <legend className={legend}>{b.barber}</legend>
              <div className="flex flex-wrap gap-2">
                {[...(walkIn ? [] : [{ id: "any", name: b.anyBarber }]), ...offering].map((x) => {
                  const on = walkIn ? x.id === realBarber : x.id === barberId;
                  return (
                    <label key={x.id} className={pill(on)}>
                      <input
                        type="radio"
                        name="new-barber"
                        className="sr-only"
                        checked={on}
                        onChange={() => {
                          setBarberId(x.id);
                          setSlot(null);
                          setError(null);
                        }}
                      />
                      {x.name}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          {walkIn ? (
            <p className="text-sm text-muted">{d.walkInStarts(formatTime(new Date(), timezone, locale))}</p>
          ) : (
            service && (
              <div className="flex flex-col gap-2">
                <p className={legend.replace("mb-2 ", "")}>{b.time}</p>
                <SlotPicker
                  shopId={props.shopId}
                  serviceId={service.id}
                  barberId={pickerBarber}
                  timezone={timezone}
                  locale={locale}
                  selected={slot?.startsAt ?? null}
                  refreshKey={refreshKey}
                  startDate={props.date}
                  loadSlots={loadStaffSlots}
                  dayCount={STAFF_DAYS}
                  onPick={(s) => {
                    setSlot(s);
                    setError(null);
                  }}
                />
              </div>
            )
          )}

          <fieldset className="flex flex-col gap-4">
            <legend className={legend}>{walkIn ? b.clientOptional : b.client}</legend>
            <label className="flex flex-col gap-2 text-sm font-medium text-muted">
              {b.name}
              <input className="field" name="client-name" autoComplete="off" autoCapitalize="words" maxLength={80} required={!walkIn} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium text-muted">
              {b.phone}
              <input className="field" name="client-phone" type="tel" inputMode="tel" autoComplete="off" maxLength={40} required={!walkIn} value={phone} onChange={(e) => setPhone(e.target.value)} />
            </label>
            {!walkIn && (
              <label className="flex flex-col gap-2 text-sm font-medium text-muted">
                {b.note}
                <textarea className="field min-h-20 resize-y py-3" name="client-note" maxLength={200} rows={2} placeholder={b.noteHint} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
            )}
          </fieldset>

          {!walkIn && (
            <Notice>
              <p>{props.smsEnabled ? b.textOn : b.textOff}</p>
            </Notice>
          )}

          <div className="sticky bottom-0 -mx-5 flex flex-col gap-3 bg-surface px-5 pt-2 pb-1">
            {error && (
              <Notice role="alert">
                <p>{error}</p>
              </Notice>
            )}
            <button type="submit" className="btn-primary w-full" disabled={pending || !ready} aria-busy={pending}>
              {walkIn
                ? pending
                  ? b.adding
                  : b.addWalkIn
                : pending
                  ? b.booking
                  : slot
                    ? b.bookAt(formatTime(slot.startsAt, timezone, locale))
                    : b.pickTime}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
