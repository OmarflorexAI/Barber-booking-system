"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Notice } from "@/components/notice";
import { dictionaries, type Locale } from "@/lib/i18n/dictionaries";
import { setAlertChannelAction } from "./alerts-actions";

type Channel = "email" | "sms";
const CHANNELS: Channel[] = ["email", "sms"];
const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/**
 * The Alerts row on a Barber's page (simplified flow R32): an iOS segmented control,
 * Email | Text, saved on tap. Text is disabled, with the reason under it, while the Barber has
 * no phone. When the Shop can't text yet, a note says alerts go by email for now.
 */
export function AlertsSection({
  shopId,
  barberId,
  locale,
  initial,
  hasPhone,
  shopCanText,
}: {
  shopId: string;
  barberId: string;
  locale: Locale;
  initial: Channel;
  hasPhone: boolean;
  shopCanText: boolean;
}) {
  const a = dictionaries[locale].settings.barberProfile.alerts;
  const id = useId();
  const router = useRouter();
  const [channel, setChannel] = useState<Channel>(initial);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const choose = (next: Channel) => {
    if (next === channel || pending) return;
    if (next === "sms" && !hasPhone) return;
    const before = channel;
    setChannel(next);
    setStatus("");
    setError(null);
    start(async () => {
      const res = await setAlertChannelAction({ shopId, barberId, channel: next, locale });
      if (res.ok) {
        setStatus(a.saved);
        router.refresh();
      } else {
        setChannel(before);
        setError(a.errors[res.code as keyof typeof a.errors] ?? a.errors.UNKNOWN);
      }
    });
  };

  const hint = !hasPhone ? a.noPhone : channel === "sms" ? (shopCanText ? a.textHint : a.cantText) : null;

  return (
    <div className="flex flex-col gap-3">
      <span id={`${id}-label`} className="font-medium">
        {a.label}
      </span>
      <div
        role="group"
        aria-labelledby={`${id}-label`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        aria-busy={pending || undefined}
        className="seg relative grid h-12 grid-cols-2 rounded-full p-1 sm:w-96"
      >
        <span
          aria-hidden="true"
          className="seg-thumb absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/2)] rounded-full motion-safe:transition-transform motion-safe:duration-(--dur-base) motion-safe:ease-(--ease-spring)"
          style={{ transform: `translateX(${CHANNELS.indexOf(channel) * 100}%)` }}
        />
        {CHANNELS.map((c) => {
          const disabled = c === "sms" && !hasPhone;
          return (
            <button
              key={c}
              type="button"
              aria-pressed={channel === c}
              disabled={disabled}
              data-testid={`alert-channel-${c}`}
              onClick={() => choose(c)}
              className={`press relative z-10 min-w-0 truncate rounded-full px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${channel === c ? "text-ink" : "text-muted enabled:hover:text-ink"} ${focusRing}`}
            >
              {c === "email" ? a.email : a.text}
            </button>
          );
        })}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="max-w-prose text-sm leading-relaxed text-muted" data-testid="alert-channel-hint">
          {hint}
        </p>
      )}
      <p role="status" className="min-h-5 text-sm text-muted">
        {status}
      </p>
      {error && <Notice role="alert">{error}</Notice>}
    </div>
  );
}
