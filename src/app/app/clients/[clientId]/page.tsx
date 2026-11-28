import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { formatMoney, formatTime } from "@/lib/i18n/dictionaries";
import { formatPhone } from "@/lib/phone";
import { isBookingError } from "@/server/booking-engine";
import { clients } from "@/server/engine";
import { RowsSkeleton } from "../../_shell/skeleton";
import { focusRing, ownerContext } from "../../settings/_owner";
import { BlockToggle } from "../block-controls";
import { initials, visitDate } from "../format";

export const metadata: Metadata = { title: "Client", robots: { index: false } };

/**
 * One Client (Owner only): tap-to-call and tap-to-text, visits and total spent (arrived
 * Bookings only), the last haircut, the Block control and the full history.
 */
export default function ClientPage(props: { params: Promise<{ clientId: string }> }) {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Suspense fallback={<RowsSkeleton rows={6} />}>
        <ClientDetail params={props.params} />
      </Suspense>
    </div>
  );
}

const TZ = "America/New_York";

async function ClientDetail({ params }: { params: Promise<{ clientId: string }> }) {
  const ctx = await ownerContext();
  if (!ctx) return null;
  const { staff, membership, t, locale } = ctx;
  const d = t.clientsTab.detail;
  const { clientId } = await params;

  let client;
  try {
    client = await clients().getClient({ userId: staff.userId, shopId: membership.shopId, clientId });
  } catch (e) {
    if (isBookingError(e) && (e.code === "NOT_FOUND" || e.code === "INVALID_INPUT")) notFound();
    throw e;
  }

  const phone = formatPhone(client.phone);
  const svc = (v: { en: string; es: string }) => (locale === "es" ? v.es : v.en);
  const bl = t.settings.blocklist;
  const action = "btn-ghost flex-1 sm:flex-none sm:px-8";

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/app/clients"
        className={`-ml-2 inline-flex min-h-11 items-center gap-1 self-start rounded-md px-2 text-sm font-medium text-muted transition-colors hover:text-ink ${focusRing}`}
      >
        <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="m15 6-6 6 6 6" />
        </svg>
        {d.back}
      </Link>

      <header className="flex items-center gap-4">
        <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-raised text-lg font-semibold text-muted">
          {client.name ? initials(client.name) : "#"}
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="truncate text-2xl font-semibold tracking-[-0.015em]">{client.name ?? d.noName}</h1>
          <p className="tabular-nums text-muted">{phone}</p>
        </div>
      </header>

      <div className="flex gap-3">
        <a href={`tel:${client.phone}`} className={action} aria-label={d.callLabel(phone)}>
          {d.call}
        </a>
        <a href={`sms:${client.phone}`} className={action} aria-label={d.textLabel(phone)}>
          {d.text}
        </a>
      </div>

      <dl className="c-card grid grid-cols-2 divide-x divide-line overflow-hidden rounded-[1.25rem]">
        <div className="flex flex-col gap-1 px-4 py-4">
          <dt className="text-sm text-muted">{d.visits}</dt>
          <dd className="text-2xl font-semibold tabular-nums" data-testid="client-visits">
            {client.visits}
          </dd>
        </div>
        <div className="flex flex-col gap-1 px-4 py-4">
          <dt className="text-sm text-muted">{d.spent}</dt>
          <dd className="text-2xl font-semibold tabular-nums" data-testid="client-spent">
            {formatMoney(client.spentCents)}
          </dd>
        </div>
      </dl>

      <div className="flex flex-col gap-1 px-1">
        <h2 className="text-sm text-muted">{d.lastHaircut}</h2>
        <p className="font-medium" data-testid="client-last">
          {client.lastService && client.lastVisit
            ? `${d.lastHaircutValue(svc(client.lastService), client.lastService.barberName)} · ${visitDate(client.lastVisit, locale)}`
            : d.never}
        </p>
      </div>

      <section aria-label={d.block} className="flex flex-col gap-3">
        {client.blocked && (
          <p className="text-sm text-muted" data-testid="client-blocked-note">
            {d.blockedNote}
          </p>
        )}
        <BlockToggle
          shopId={membership.shopId}
          phone={client.phone}
          blocked={client.blocked}
          labels={{
            block: d.block,
            blockConfirm: d.blockConfirm(phone),
            blockYes: d.blockYes,
            blockKeep: d.blockKeep,
            done: d.blocked,
            unblock: bl.unblock,
            unblockConfirm: bl.confirmUnblock(phone),
            unblockYes: bl.confirm,
            unblockKeep: bl.keep,
            undone: bl.unblocked,
            errors: bl.errors,
          }}
        />
      </section>

      <section aria-labelledby="history-title" className="flex flex-col gap-2">
        <h2 id="history-title" className="px-1 text-sm font-medium">
          {d.history}
        </h2>
        {client.history.length === 0 ? (
          <p className="border-t border-line pt-4 text-muted">{d.historyEmpty}</p>
        ) : (
          <ul className="c-card divide-y divide-line overflow-hidden rounded-[1.25rem]" data-testid="client-history">
            {client.history.map((h) => (
              <li key={h.id} className="flex items-start gap-3 px-4 py-3">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-medium">{locale === "es" ? h.serviceEs : h.serviceEn}</span>
                  <span className="text-sm text-muted">
                    {visitDate(h.startsAt, locale)} · <span className="tabular-nums">{formatTime(h.startsAt, TZ, locale)}</span> · {h.barberName}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                  <span className="text-sm tabular-nums">{formatMoney(h.priceCents)}</span>
                  <span className="text-sm text-muted">{(t.status as Record<string, string>)[h.status] ?? h.status}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
