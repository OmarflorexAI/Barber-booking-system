"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Notice } from "@/components/notice";
import { dictionaries, type Locale } from "@/lib/i18n/dictionaries";
import { changeOwnerEmailAction, resendInviteAction, type AdminResult } from "./actions";

/** One Shop's row actions: send the Owner's invite again, or change the Owner's email and send it there. */
export function ShopActions({ locale, shopId }: { locale: Locale; shopId: string }) {
  const a = dictionaries[locale].admin;
  const id = useId();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"resend" | "change" | null>(null);

  const errText = (code: string) => a.errors[code as keyof typeof a.errors] ?? a.errors.UNKNOWN;

  function run(kind: "resend" | "change", call: () => Promise<AdminResult>) {
    setStatus("");
    setError("");
    setBusy(kind);
    start(async () => {
      const res = await call().catch((): AdminResult => ({ ok: false, code: "UNKNOWN" }));
      setBusy(null);
      if (!res.ok) {
        setError(errText(res.code));
        return;
      }
      setStatus(res.emailed ? a.sent(res.ownerEmail) : a.notSent);
      if (kind === "change") {
        setEditing(false);
        setEmail("");
        router.refresh();
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          className="btn-ghost sm:w-auto"
          disabled={pending}
          aria-busy={busy === "resend"}
          onClick={() => run("resend", () => resendInviteAction(shopId))}
        >
          {busy === "resend" ? a.sending : a.resend}
        </button>
        <button
          type="button"
          className="btn-ghost sm:w-auto"
          disabled={pending}
          aria-expanded={editing}
          aria-controls={`${id}-email`}
          onClick={() => {
            setEditing((v) => !v);
            setError("");
          }}
        >
          {a.changeEmail}
        </button>
      </div>

      {editing && (
        <form
          id={`${id}-email`}
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!email.trim()) {
              setError(a.errors.INVALID_EMAIL);
              return;
            }
            run("change", () => changeOwnerEmailAction(shopId, email));
          }}
        >
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{a.newEmail}</span>
            <input
              className="field"
              type="email"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              value={email}
              aria-invalid={!!error || undefined}
              aria-describedby={`${id}-hint`}
              onChange={(e) => {
                setEmail(e.target.value);
                setError("");
              }}
            />
            <span id={`${id}-hint`} className="text-sm text-muted">
              {a.newEmailHint}
            </span>
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="submit" className="btn-primary sm:w-auto" disabled={pending} aria-busy={busy === "change"}>
              {busy === "change" ? a.sending : a.saveEmail}
            </button>
            <button type="button" className="btn-ghost sm:w-auto" disabled={pending} onClick={() => setEditing(false)}>
              {a.cancel}
            </button>
          </div>
        </form>
      )}

      {error && (
        <Notice role="alert">
          <p>{error}</p>
        </Notice>
      )}
      <p role="status" className="text-sm text-muted">
        {status}
      </p>
    </div>
  );
}
