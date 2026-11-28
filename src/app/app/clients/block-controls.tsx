"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Notice } from "@/components/notice";
import { blockPhoneAction, unblockPhoneAction } from "./actions";

type Errors = Record<string, string>;

function message(errors: Errors, code: string) {
  return errors[code] ?? errors.UNKNOWN;
}

/**
 * The Block / Unblock control on a Client's page. Both ask once, inline, before acting; the
 * result lands as a status line and the page refreshes so the Blocked note appears.
 */
export function BlockToggle({
  shopId,
  phone,
  blocked,
  labels,
}: {
  shopId: string;
  phone: string;
  blocked: boolean;
  labels: {
    block: string;
    blockConfirm: string;
    blockYes: string;
    blockKeep: string;
    done: string;
    unblock: string;
    unblockConfirm: string;
    unblockYes: string;
    unblockKeep: string;
    undone: string;
    errors: Errors;
  };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  const go = () => {
    setError(null);
    start(async () => {
      const res = blocked ? await unblockPhoneAction(shopId, phone) : await blockPhoneAction(shopId, phone);
      if (!res.ok) {
        setError(message(labels.errors, res.code));
        return;
      }
      setAsking(false);
      setStatus(blocked ? labels.undone : labels.done);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <Notice role="alert">
          <p>{error}</p>
        </Notice>
      )}
      {asking ? (
        <div className="flex flex-col gap-3">
          <p>{blocked ? labels.unblockConfirm : labels.blockConfirm}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button type="button" className="btn-primary" disabled={pending} aria-busy={pending} onClick={go}>
              {blocked ? labels.unblockYes : labels.blockYes}
            </button>
            <button type="button" className="btn-ghost" disabled={pending} onClick={() => setAsking(false)}>
              {blocked ? labels.unblockKeep : labels.blockKeep}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="btn-ghost w-full sm:w-auto sm:self-start"
          onClick={() => {
            setError(null);
            setStatus("");
            setAsking(true);
          }}
        >
          {blocked ? labels.unblock : labels.block}
        </button>
      )}
      <p role="status" className="min-h-6 text-sm text-muted">
        {status}
      </p>
    </div>
  );
}

/** The "Block a phone number" form under the Blocked filter: a number that never booked. */
export function AddBlock({
  shopId,
  labels,
}: {
  shopId: string;
  labels: { label: string; placeholder: string; add: string; adding: string; added: string; errors: Errors };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  const submit = () => {
    setError(null);
    setStatus("");
    start(async () => {
      const res = await blockPhoneAction(shopId, phone);
      if (!res.ok) {
        setError(message(labels.errors, res.code));
        return;
      }
      setPhone("");
      setStatus(labels.added);
      router.refresh();
    });
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor="block-phone" className="text-sm font-medium">
        {labels.label}
      </label>
      <input
        id="block-phone"
        name="phone"
        className="field tabular-nums"
        type="tel"
        inputMode="tel"
        autoComplete="off"
        maxLength={25}
        required
        placeholder={labels.placeholder}
        value={phone}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "block-phone-error" : undefined}
        onChange={(e) => {
          setPhone(e.target.value);
          setError(null);
        }}
      />
      {error && (
        <Notice role="alert" id="block-phone-error">
          <p>{error}</p>
        </Notice>
      )}
      <button type="submit" className="btn-primary w-full sm:w-auto sm:self-start" disabled={pending || !phone.trim()} aria-busy={pending}>
        {pending ? labels.adding : labels.add}
      </button>
      <p role="status" className="min-h-6 text-sm text-muted">
        {status}
      </p>
    </form>
  );
}
