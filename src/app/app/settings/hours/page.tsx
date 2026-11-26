import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { toLocal } from "@/server/booking-engine/time";
import { RowsSkeleton } from "../../_shell/skeleton";
import { BackToSettings } from "../_back";
import { focusRing, ownerContext } from "../_owner";
import { ClosedDays } from "./closed-days";
import { summarizeWeek, type HourRow } from "./summary";

export const metadata: Metadata = { title: "Hours & closed days" };

/**
 * Hours & closed days (Owner only): the Shop's upcoming closed days (add/remove here) and one
 * row per Barber with their week at a glance. A row opens that Barber's page at the hours editor
 * and days off, which already do the editing (no second copy of that logic).
 */
export default function HoursPage() {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Suspense fallback={<RowsSkeleton rows={8} />}>
        <Hours />
      </Suspense>
    </div>
  );
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

async function Hours() {
  const ctx = await ownerContext();
  if (!ctx) return null;
  const { membership, t, locale } = ctx;
  const h = t.settings.hoursPage;
  const shopId = membership.shopId;

  const supabase = await createClient();
  const shop = await supabase.from("shops").select("timezone").eq("id", shopId).maybeSingle<{ timezone: string }>();
  const today = toLocal(new Date(), shop.data?.timezone ?? "America/New_York").date;

  const [closed, barbers, hours, off] = await Promise.all([
    supabase.from("shop_closed_days").select("day").eq("shop_id", shopId).gte("day", today).order("day").returns<{ day: string }[]>(),
    supabase
      .from("barbers")
      .select("id, display_name, photo_url")
      .eq("shop_id", shopId)
      .eq("active", true)
      .order("sort_order")
      .order("created_at")
      .returns<{ id: string; display_name: string; photo_url: string | null }[]>(),
    supabase.from("weekly_hours").select("barber_id, weekday, start_time, end_time").eq("shop_id", shopId).returns<(HourRow & { barber_id: string })[]>(),
    supabase.from("barber_time_off").select("barber_id").eq("shop_id", shopId).gte("day", today).returns<{ barber_id: string }[]>(),
  ]);
  if (shop.error || closed.error || barbers.error || hours.error || off.error) throw new Error("Couldn't load the hours");

  const hoursBy = new Map<string, HourRow[]>();
  for (const r of hours.data ?? []) hoursBy.set(r.barber_id, [...(hoursBy.get(r.barber_id) ?? []), r]);
  const offBy = new Map<string, number>();
  for (const r of off.data ?? []) offBy.set(r.barber_id, (offBy.get(r.barber_id) ?? 0) + 1);

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-2">
        <BackToSettings label={t.settings.back} />
        <h1 className="text-2xl font-semibold tracking-[-0.015em]">{h.title}</h1>
        <p className="max-w-prose leading-relaxed text-muted">{h.intro}</p>
      </div>

      <ClosedDays shopId={shopId} locale={locale} today={today} days={(closed.data ?? []).map((d) => d.day)} />

      <section aria-labelledby="week-title" className="flex flex-col gap-4">
        <h2 id="week-title" className="text-xl font-semibold tracking-tight">
          {h.weekTitle}
        </h2>
        {(barbers.data ?? []).length === 0 ? (
          <p className="max-w-prose text-muted">{h.weekEmpty}</p>
        ) : (
          <ul aria-label={h.weekList} className="c-card divide-y divide-line overflow-hidden rounded-[1.25rem] [--sep:4.75rem]">
            {(barbers.data ?? []).map((b) => {
              const n = offBy.get(b.id) ?? 0;
              return (
                <li key={b.id}>
                  <Link
                    href={`/app/settings/barbers/${b.id}#barber-hours-title`}
                    aria-label={h.weekOpen(b.display_name)}
                    className={`c-row group transition-colors hover:bg-raised ${focusRing} focus-visible:-outline-offset-2`}
                  >
                    <span aria-hidden="true" className={`grid size-12 shrink-0 place-items-center overflow-hidden rounded-full text-sm ${b.photo_url ? "c-avatar-photo" : "c-avatar"}`}>
                      {b.photo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element -- Storage URLs, already small
                        <img src={b.photo_url} alt="" className="size-full object-cover" />
                      ) : (
                        initials(b.display_name)
                      )}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate font-semibold">{b.display_name}</span>
                      <span className="text-sm text-muted" data-testid="week-summary">
                        {summarizeWeek(hoursBy.get(b.id) ?? [], locale)}
                      </span>
                      {n > 0 && <span className="text-sm text-muted">{h.daysOffCount(n)}</span>}
                    </span>
                    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 shrink-0 text-muted">
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
