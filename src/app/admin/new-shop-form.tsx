"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { Notice } from "@/components/notice";
import { dictionaries, type Locale } from "@/lib/i18n/dictionaries";
import { formatPhone, normalizePhone } from "@/lib/phone";
import { createShopAction, type AdminResult } from "./actions";

type Field = "name" | "slug" | "ownerEmail" | "ownerName" | "phone" | "barbers" | "price";

const MAX_BARBERS = 6;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** "Kings Cuts & Co." → "kings-cuts-co": a link name suggestion while the admin hasn't typed one. */
function toSlug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
}

const FIELD_OF: Partial<Record<string, Field>> = {
  SLUG_TAKEN: "slug",
  INVALID_EMAIL: "ownerEmail",
  EMAIL_IN_USE: "ownerEmail",
  PHONE_INVALID: "phone",
  BARBER_LIMIT: "barbers",
  OWNER_NAME_REQUIRED: "ownerName",
};

/**
 * The New shop form (decision 3, 2026-11-28): the Shop, its Owner and a minimal start (one
 * Service at the price typed, Tuesday to Saturday hours). Creates the Owner's login and emails
 * the invite. Closed until "New shop" is pressed; what was typed stays after an error.
 */
export function NewShopForm({ locale, origin }: { locale: Locale; origin: string }) {
  const a = dictionaries[locale].admin;
  const f = a.form;
  const id = useId();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [ownerCuts, setOwnerCuts] = useState(true);
  const [barbers, setBarbers] = useState("");
  const [price, setPrice] = useState("25");
  const [minutes, setMinutes] = useState("4");
  const [error, setError] = useState<{ text: string; field?: Field } | null>(null);
  const [status, setStatus] = useState("");
  const [pending, start] = useTransition();
  const errorRef = useRef<HTMLDivElement>(null);

  const errText = (code: string) => a.errors[code as keyof typeof a.errors] ?? a.errors.UNKNOWN;
  const touched = (field?: Field) => {
    setStatus("");
    if (error && (!field || error.field === field || !error.field)) setError(null);
  };
  const fail = (code: string) => {
    setError({ text: errText(code), field: FIELD_OF[code] });
    requestAnimationFrame(() => errorRef.current?.focus());
  };

  const barberList = () =>
    barbers
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

  function reset() {
    setName("");
    setSlug("");
    setSlugTouched(false);
    setOwnerEmail("");
    setOwnerName("");
    setPhone("");
    setAddress("");
    setOwnerCuts(true);
    setBarbers("");
    setPrice("25");
    setMinutes("4");
  }

  function submit() {
    setStatus("");
    const list = barberList();
    const priceNum = Number(price.replace(/[$,\s]/g, ""));
    const minutesNum = Number(minutes);
    if (!name.trim()) return setError({ text: a.errors.INVALID_INPUT, field: "name" });
    if (!SLUG.test(slug) || slug.length < 3 || slug.length > 40) return setError({ text: a.errors.INVALID_INPUT, field: "slug" });
    if (!EMAIL.test(ownerEmail.trim())) return fail("INVALID_EMAIL");
    if (ownerCuts && !ownerName.trim()) return fail("OWNER_NAME_REQUIRED");
    if (phone.trim() && !normalizePhone(phone)) return fail("PHONE_INVALID");
    if (list.length + (ownerCuts ? 1 : 0) > MAX_BARBERS || list.length + (ownerCuts ? 1 : 0) === 0) return fail("BARBER_LIMIT");
    if (!Number.isFinite(priceNum) || priceNum < 0 || priceNum > 1000) return setError({ text: a.errors.INVALID_INPUT, field: "price" });
    setError(null);
    start(async () => {
      const res = await createShopAction({
        name,
        slug,
        ownerEmail,
        ownerName,
        phone,
        address,
        ownerCutsHair: ownerCuts,
        barbers: list,
        priceDollars: priceNum,
        manualBookingMinutes: Number.isInteger(minutesNum) && minutesNum >= 0 && minutesNum <= 60 ? minutesNum : 4,
      }).catch((): AdminResult => ({ ok: false, code: "UNKNOWN" }));
      if (!res.ok) return fail(res.code);
      setStatus(res.emailed ? f.created(res.name ?? name, res.ownerEmail) : f.createdNoEmail(res.name ?? name));
      reset();
      setOpen(false);
      router.refresh();
    });
  }

  const describe = (field: Field, hint?: string) =>
    [error?.field === field ? `${id}-error` : null, hint].filter(Boolean).join(" ") || undefined;
  const invalid = (field: Field) => error?.field === field || undefined;

  if (!open) {
    return (
      <div className="flex flex-col gap-3">
        <button type="button" className="btn-primary sm:w-auto sm:self-start" onClick={() => { setOpen(true); setStatus(""); }}>
          {a.newShop}
        </button>
        <p role="status" className="text-sm text-muted">
          {status}
        </p>
      </div>
    );
  }

  return (
    <section aria-labelledby={`${id}-title`} className="card-depth rounded-2xl border border-line bg-surface p-5">
      <h2 id={`${id}-title`} className="text-lg font-semibold">
        {f.title}
      </h2>
      <p className="mt-1 text-sm text-muted text-pretty">{f.intro}</p>

      <form
        noValidate
        className="mt-6 flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{f.name}</span>
          <input
            className="field"
            autoComplete="off"
            autoCapitalize="words"
            maxLength={80}
            value={name}
            aria-invalid={invalid("name")}
            aria-describedby={describe("name")}
            onChange={(e) => {
              setName(e.target.value);
              if (!slugTouched) setSlug(toSlug(e.target.value));
              touched("name");
            }}
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{f.slug}</span>
          <input
            className="field"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={40}
            value={slug}
            aria-invalid={invalid("slug")}
            aria-describedby={describe("slug", `${id}-slug-hint`)}
            onChange={(e) => {
              setSlug(e.target.value.toLowerCase().replace(/\s+/g, "-"));
              setSlugTouched(true);
              touched("slug");
            }}
          />
          <span id={`${id}-slug-hint`} className="text-sm text-muted break-words">
            {f.slugHint(origin)}
          </span>
        </label>

        <div className="grid gap-6 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{f.ownerEmail}</span>
            <input
              className="field"
              type="email"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              value={ownerEmail}
              aria-invalid={invalid("ownerEmail")}
              aria-describedby={describe("ownerEmail", `${id}-email-hint`)}
              onChange={(e) => {
                setOwnerEmail(e.target.value);
                touched("ownerEmail");
              }}
            />
            <span id={`${id}-email-hint`} className="text-sm text-muted">
              {f.ownerEmailHint}
            </span>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{f.ownerName}</span>
            <input
              className="field"
              autoComplete="off"
              autoCapitalize="words"
              maxLength={80}
              value={ownerName}
              aria-invalid={invalid("ownerName")}
              aria-describedby={describe("ownerName")}
              onChange={(e) => {
                setOwnerName(e.target.value);
                touched("ownerName");
              }}
            />
          </label>
        </div>

        <label className="flex min-h-11 items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0 accent-(--ink)"
            checked={ownerCuts}
            aria-describedby={`${id}-cuts-hint`}
            onChange={(e) => {
              setOwnerCuts(e.target.checked);
              touched();
            }}
          />
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-medium">{f.ownerCuts}</span>
            <span id={`${id}-cuts-hint`} className="text-sm text-muted">
              {f.ownerCutsHint}
            </span>
          </span>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{f.barbers}</span>
          <textarea
            className="field min-h-24"
            rows={3}
            autoCapitalize="words"
            value={barbers}
            aria-invalid={invalid("barbers")}
            aria-describedby={describe("barbers", `${id}-barbers-hint`)}
            onChange={(e) => {
              setBarbers(e.target.value);
              touched("barbers");
            }}
          />
          <span id={`${id}-barbers-hint`} className="text-sm text-muted">
            {f.barbersHint}
          </span>
        </label>

        <div className="grid gap-6 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{f.phone}</span>
            <input
              className="field tabular-nums"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              maxLength={40}
              value={phone}
              aria-invalid={invalid("phone")}
              aria-describedby={describe("phone")}
              onChange={(e) => {
                setPhone(e.target.value);
                touched("phone");
              }}
              onBlur={() => {
                const e164 = phone.trim() ? normalizePhone(phone) : null;
                if (e164) setPhone(formatPhone(e164));
              }}
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{f.address}</span>
            <input
              className="field"
              autoComplete="off"
              maxLength={200}
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                touched();
              }}
            />
          </label>
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{f.price}</span>
            <span className="relative flex items-center">
              <span aria-hidden="true" className="pointer-events-none absolute left-3 text-muted">
                $
              </span>
              <input
                className="field w-full pl-7 tabular-nums"
                inputMode="decimal"
                maxLength={7}
                value={price}
                aria-invalid={invalid("price")}
                aria-describedby={describe("price", `${id}-price-hint`)}
                onChange={(e) => {
                  setPrice(e.target.value);
                  touched("price");
                }}
              />
            </span>
            <span id={`${id}-price-hint`} className="text-sm text-muted">
              {f.priceHint}
            </span>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{f.minutes}</span>
            <input
              className="field tabular-nums"
              inputMode="numeric"
              maxLength={2}
              value={minutes}
              aria-describedby={`${id}-minutes-hint`}
              onChange={(e) => {
                setMinutes(e.target.value.replace(/\D/g, ""));
                touched();
              }}
            />
            <span id={`${id}-minutes-hint`} className="text-sm text-muted">
              {f.minutesHint}
            </span>
          </label>
        </div>

        <p className="text-sm text-muted">{f.hours}</p>

        {error && (
          <Notice role="alert" id={`${id}-error`} tabIndex={-1} ref={errorRef}>
            <p>{error.text}</p>
          </Notice>
        )}

        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="submit" className="btn-primary sm:w-auto" disabled={pending} aria-busy={pending}>
            {pending && <span aria-hidden="true" className="size-2 rounded-full bg-paper motion-safe:animate-pulse" />}
            {pending ? f.creating : f.create}
          </button>
          <button type="button" className="btn-ghost sm:w-auto" disabled={pending} onClick={() => { setOpen(false); setError(null); }}>
            {a.cancel}
          </button>
        </div>
      </form>
    </section>
  );
}
