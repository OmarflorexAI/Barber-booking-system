import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { formatPhone } from "@/lib/phone";
import { clients } from "@/server/engine";
import { ChevronIcon } from "../_shell/icons";
import { RowsSkeleton } from "../_shell/skeleton";
import { focusRing, ownerContext } from "../settings/_owner";
import { AddBlock } from "./block-controls";
import { visitDate, initials } from "./format";
import { ClientSearch } from "./search";

export const metadata: Metadata = { title: "Clients", robots: { index: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * The Clients tab (Owner only): everyone who has booked, newest visit first, with a search
 * (name or phone, server-side, debounced into ?q=) and an All | Blocked filter (?filter=blocked),
 * which is where the old Blocklist lives. One `.c-card` holds the rows; a row opens the Client.
 */
export default function ClientsPage(props: Props) {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Suspense fallback={<RowsSkeleton rows={6} />}>
        <ClientsList searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function ClientsList({ searchParams }: { searchParams: Props["searchParams"] }) {
  const ctx = await ownerContext();
  if (!ctx) return null;
  const { staff, membership, t, locale } = ctx;
  const c = t.clientsTab;
  const sp = await searchParams;
  const q = first(sp.q).trim().slice(0, 60);
  const blockedOnly = first(sp.filter) === "blocked";

  const rows = await clients().listClients({ userId: staff.userId, shopId: membership.shopId, query: q, blockedOnly });
  const href = (blocked: boolean) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (blocked) p.set("filter", "blocked");
    const qs = p.toString();
    return qs ? `/app/clients?${qs}` : "/app/clients";
  };
  const chip = (active: boolean) =>
    `inline-flex min-h-11 items-center rounded-full px-5 text-sm font-medium transition-colors ${focusRing} ${
      active ? "bg-ink text-paper" : "border border-line bg-surface text-ink hover:border-ink/40"
    }`;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-[-0.015em]">{c.title}</h1>

      <div className="flex flex-col gap-3">
        <ClientSearch initial={q} blockedOnly={blockedOnly} label={c.searchLabel} placeholder={c.searchPlaceholder} />
        <nav aria-label={c.filterLabel} className="flex gap-2">
          <Link href={href(false)} className={chip(!blockedOnly)} aria-current={!blockedOnly ? "page" : undefined} replace>
            {c.filterAll}
          </Link>
          <Link href={href(true)} className={chip(blockedOnly)} aria-current={blockedOnly ? "page" : undefined} replace>
            {c.filterBlocked}
          </Link>
        </nav>
      </div>

      {blockedOnly && (
        <div className="flex flex-col gap-4">
          <p className="max-w-prose leading-relaxed text-muted">{c.blockedIntro}</p>
          <AddBlock
            shopId={membership.shopId}
            labels={{
              label: c.blockAddLabel,
              placeholder: t.settings.blocklist.placeholder,
              add: t.settings.blocklist.add,
              adding: t.settings.blocklist.adding,
              added: t.settings.blocklist.added,
              errors: t.settings.blocklist.errors,
            }}
          />
        </div>
      )}

      {rows.length === 0 ? (
        <p className="border-t border-line pt-4 text-muted" data-testid="clients-empty">
          {q ? c.emptySearch(q) : blockedOnly ? c.blockedEmpty : c.empty}
        </p>
      ) : (
        <section aria-label={c.title} className="flex flex-col gap-2">
          <p className="px-1 text-sm text-muted tabular-nums" role="status">
            {c.count(rows.length)}
          </p>
          <ul className="c-card divide-y divide-line overflow-hidden rounded-[1.25rem] [--sep:4.5rem]">
            {rows.map((r) => {
              const phone = formatPhone(r.phone);
              const name = r.name ?? phone;
              return (
                <li key={r.id}>
                  <Link
                    href={`/app/clients/${r.id}`}
                    className={`c-row press transition-colors hover:bg-raised ${focusRing} focus-visible:-outline-offset-2`}
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-raised text-sm font-semibold text-muted"
                    >
                      {r.name ? initials(r.name) : "#"}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-semibold">{name}</span>
                        {r.blocked && (
                          <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-xs font-medium text-muted">{c.blockedTag}</span>
                        )}
                      </span>
                      {r.name && <span className="truncate text-sm tabular-nums text-muted">{phone}</span>}
                      <span className="truncate text-sm text-muted">{r.lastVisit ? c.lastVisit(visitDate(r.lastVisit, locale)) : c.noVisits}</span>
                    </span>
                    <ChevronIcon className="h-5 w-5 shrink-0 text-muted" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
