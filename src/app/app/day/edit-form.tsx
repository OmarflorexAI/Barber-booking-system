"use client";

import { useState } from "react";
import { dictionaries, type Locale } from "@/lib/i18n/dictionaries";
import { CheckIcon } from "./icons";
import type { DayBarber, DayRow } from "./types";

export type EditPatch = { serviceId?: string; barberId?: string; clientName?: string; clientPhone?: string };

/** One ruled list (a single .c-card, hairlines between 56px rows) with a checkmark on the chosen row. */
const LIST = "c-card divide-y divide-line overflow-hidden rounded-[1.25rem]";
const choice = (on: boolean) =>
  `flex min-h-14 w-full cursor-pointer items-center gap-3 px-4 font-medium transition-colors hover:bg-raised has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ink ${on ? "bg-raised" : ""}`;

/**
 * The edit step of a Booking's sheet: Client name and phone (not for a Walk-in), a Service list
 * and a Barber list. Changing the Barber narrows the Services to what that Barber offers. It only
 * collects the changes; the sheet sends them and shows the result.
 */
export function EditForm(props: {
  row: DayRow;
  barbers: DayBarber[];
  locale: Locale;
  smsEnabled: boolean;
  pending: boolean;
  error: React.ReactNode;
  onSave: (patch: EditPatch) => void;
}) {
  const { row, locale } = props;
  const d = dictionaries[locale].day;
  const walkIn = row.kind === "walk_in";
  const barbers = props.barbers.filter((b) => b.services.length > 0 || b.id === row.barberId);
  const [barberId, setBarberId] = useState(row.barberId);
  const [serviceId, setServiceId] = useState<string | null>(row.serviceId);
  const [name, setName] = useState(row.client ?? "");
  const [phone, setPhone] = useState(row.phoneLabel ?? row.phone ?? "");

  const barber = barbers.find((b) => b.id === barberId);
  const services = barber?.services ?? [];

  const patch: EditPatch = {};
  if (serviceId && serviceId !== row.serviceId) patch.serviceId = serviceId;
  if (barberId !== row.barberId) patch.barberId = barberId;
  if (!walkIn && name.trim() !== (row.client ?? "")) patch.clientName = name;
  if (!walkIn && phone.trim() !== (row.phoneLabel ?? row.phone ?? "")) patch.clientPhone = phone;
  const changed = Object.keys(patch).length > 0;
  const valid = serviceId !== null && (walkIn || name.trim().length > 0);

  const pickBarber = (id: string) => {
    setBarberId(id);
    // Keep the Service when the new Barber offers it; otherwise the Owner picks again.
    const next = barbers.find((b) => b.id === id)?.services ?? [];
    setServiceId((cur) => (cur && next.some((s) => s.id === cur) ? cur : null));
  };

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (changed && valid && !props.pending) props.onSave(patch);
      }}
    >
      {!walkIn && (
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-2 text-sm font-medium text-muted">
            {d.clientName}
            <input className="field" name="client-name" autoComplete="off" autoCapitalize="words" maxLength={80} required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-2 text-sm font-medium text-muted">
            {d.clientPhone}
            <input className="field" name="client-phone" type="tel" inputMode="tel" autoComplete="off" maxLength={40} required value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
        </div>
      )}

      {barbers.length > 1 && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-muted">{d.chooseBarber}</legend>
          <div className={LIST}>
            {barbers.map((b) => {
              const on = b.id === barberId;
              return (
                <label key={b.id} className={choice(on)}>
                  <input type="radio" name="edit-barber" className="sr-only" checked={on} onChange={() => pickBarber(b.id)} />
                  <span className="flex-1">{b.name}</span>
                  {on && <CheckIcon className="h-5 w-5" />}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-muted">{d.chooseService}</legend>
        {services.length === 0 ? (
          <p className="text-sm text-muted">{d.noServices}</p>
        ) : (
          <div className={LIST}>
            {services.map((s) => {
              const on = s.id === serviceId;
              return (
                <label key={s.id} className={choice(on)}>
                  <input type="radio" name="edit-service" className="sr-only" checked={on} onChange={() => setServiceId(s.id)} />
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  <span className="font-mono text-sm font-normal text-muted tabular-nums">
                    {d.min(s.durationMin)}
                    {!row.paid && ` · ${s.price}`}
                  </span>
                  <span className="flex w-5 justify-end">{on && <CheckIcon className="h-5 w-5" />}</span>
                </label>
              );
            })}
          </div>
        )}
      </fieldset>

      {(props.smsEnabled || row.paid) && (
        <div className="flex flex-col gap-1 text-sm text-muted">
          {props.smsEnabled && !walkIn && <p>{d.editTexted}</p>}
          {row.paid && <p>{d.keepsPayment}</p>}
        </div>
      )}

      <div className="sticky bottom-0 -mx-5 flex flex-col gap-3 bg-surface px-5 pt-2 pb-1">
        {props.error}
        <button type="submit" className="btn-primary w-full" disabled={props.pending || !changed || !valid} aria-busy={props.pending}>
          {props.pending ? d.saving : d.save}
        </button>
      </div>
    </form>
  );
}
