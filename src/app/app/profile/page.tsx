import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LOCALE_NAMES } from "@/lib/i18n/dictionaries";
import { shopPlan } from "@/server/booking-engine/plans";
import { getSql } from "@/server/db";
import { reviews as reviewsModule } from "@/server/engine";
import { createClient } from "@/lib/supabase/server";
import { ChevronIcon, NavIcon } from "../_shell/icons";
import { RowsSkeleton } from "../_shell/skeleton";
import { SignOutButton } from "../_shell/sign-out";
import { ADMIN_PANEL_READY } from "../_shell/staff";
import { SettingsIcon, type SettingsKey } from "../settings/_icons";
import { focusRing, ownerContext } from "../settings/_owner";
import { CopyLink } from "../settings/shop/copy-link";
import { siteOrigin } from "../settings/shop/origin";
import { ProRow } from "../settings/upgrade";
import { ReviewsSection } from "./reviews-section";

export const metadata: Metadata = { title: "Profile", robots: { index: false } };

/**
 * The Profile tab (Owner only): everything about the Shop in one iOS-Settings-style list. A
 * Shop card on top (cover, logo, name, address, booking link + Copy), the Plan, then grouped
 * `.c-card` lists with inset separators and chevrons: Shop (profile, Barbers, hours), Booking
 * (rules, payments, texts, QR code & link) and App (language, export), then Sign out. On Free,
 * the Pro rows (payments, texts) carry the gray "Pro" tag and open the "Ask us to upgrade"
 * sheet. The sub-pages still live at /app/settings/...; their back link says "Profile".
 */
export default function ProfilePage() {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Suspense fallback={<RowsSkeleton rows={8} />}>
        <Profile />
      </Suspense>
    </div>
  );
}

type RowKey = Exclude<SettingsKey, "services" | "blocklist"> | "texts";
type Row = { key: RowKey; href?: string; pro?: true };

const SHOP_ROWS: Row[] = [
  { key: "shop", href: "/app/settings/shop" },
  { key: "barbers", href: "/app/settings/barbers" },
  { key: "hours", href: "/app/settings/hours" },
];
const BOOKING_ROWS: Row[] = [
  { key: "rules", href: "/app/settings/rules" },
  { key: "payments", pro: true },
  { key: "texts", pro: true },
  { key: "link", href: "/app/settings/link" },
];
const APP_ROWS: Row[] = [
  { key: "language", href: "/app/settings/language" },
  { key: "export", href: "/app/settings/export" },
];

const LIST = "c-card divide-y divide-line overflow-hidden rounded-[1.25rem] [--sep:4rem]";
const ROW = "c-row press";

/** "Luis Peña" → "LP"; one word → its first letter. */
function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

async function Profile() {
  const ctx = await ownerContext();
  if (!ctx) return null;
  const { staff, membership, t, locale } = ctx;
  const pt = t.profileTab;
  const s = t.shopTab;
  const p = t.plans;
  const sql = getSql();
  const supabase = await createClient();
  const [plan, [texting], shopRes, origin, ownerReviews] = await Promise.all([
    shopPlan(sql, membership.shopId),
    sql<{ on: boolean }[]>`select sms_enabled as on from public.shops where id = ${membership.shopId}`,
    supabase
      .from("shops")
      .select("slug, name, address, logo_url, cover_url")
      .eq("id", membership.shopId)
      .single<{ slug: string; name: string; address: string | null; logo_url: string | null; cover_url: string | null }>(),
    siteOrigin(),
    reviewsModule().listReviewsForOwner({ userId: staff.userId, shopId: membership.shopId }),
  ]);
  const shop = shopRes.data;
  if (!shop) throw new Error("Couldn't load the Shop");
  const textsOn = plan === "pro" && (texting?.on ?? false);
  const url = `${origin}/b/${shop.slug}`;

  const rowText = (key: RowKey) => (key === "texts" ? p.rows.texts : pt[key === "shop" ? "shopProfile" : key]);

  const renderRow = ({ key, href, pro }: Row) => {
    const { title, desc } = rowText(key);
    const locked = pro && plan !== "pro";
    const body = (
      <>
        {key === "texts" ? <TextsIcon className="h-6 w-6 shrink-0 text-muted" /> : <SettingsIcon name={key} className="h-6 w-6 shrink-0 text-muted" />}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={`font-semibold ${href || locked || key === "texts" ? "" : "text-muted"}`}>{title}</span>
          <span className="text-sm leading-snug text-muted">{desc}</span>
        </span>
      </>
    );
    return (
      <li key={key}>
        {href ? (
          <Link href={href} className={`${ROW} transition-colors hover:bg-raised ${focusRing} focus-visible:-outline-offset-2`}>
            {body}
            {key === "language" && (
              <span className="shrink-0 text-sm text-muted" lang={locale} data-testid="row-state-language">
                {LOCALE_NAMES[locale]}
              </span>
            )}
            <ChevronIcon className="h-5 w-5 shrink-0 text-muted" />
          </Link>
        ) : locked ? (
          <ProRow locale={locale} rowClass={ROW} fill>
            {body}
          </ProRow>
        ) : (
          <div className={ROW}>
            {body}
            {/* Texts work on Pro (switched on by our team), so they show their state; Payments isn't built yet. */}
            <span className="shrink-0 rounded-full border border-line px-2.5 py-0.5 text-xs font-medium text-muted" data-testid={`row-state-${key}`}>
              {key === "texts" ? (textsOn ? p.textsOn : p.textsOff) : t.settings.soon}
            </span>
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-[-0.015em]">{pt.title}</h1>
        <p className="max-w-prose leading-relaxed text-muted">{pt.intro}</p>
      </div>

      <section aria-labelledby="shop-title" className="c-card overflow-hidden rounded-[1.25rem]">
        {/* No cover yet: a short band, just enough to seat the logo. */}
        <div className={shop.cover_url ? "aspect-[3/1] bg-raised" : "h-16 bg-raised"}>
          {shop.cover_url && (
            // eslint-disable-next-line @next/next/no-img-element -- Storage URL, already sized for covers
            <img src={shop.cover_url} alt="" className="size-full object-cover" data-testid="shop-cover" />
          )}
        </div>
        <div className="flex flex-col gap-5 px-5 pb-5">
          <div className="flex items-end gap-4">
            <span
              aria-hidden="true"
              className={`-mt-8 grid size-16 shrink-0 place-items-center overflow-hidden rounded-full text-lg ring-4 ring-surface ${shop.logo_url ? "c-avatar-photo bg-surface" : "c-avatar"}`}
            >
              {shop.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element -- Storage URL, already square
                <img src={shop.logo_url} alt="" className="size-full object-cover" />
              ) : (
                initials(shop.name)
              )}
            </span>
            <div className="flex min-w-0 flex-col gap-0.5 pt-3">
              <h2 id="shop-title" className="truncate text-lg font-semibold tracking-[-0.01em]">
                {shop.name}
              </h2>
              <p className={`text-sm leading-snug text-muted ${shop.address ? "" : "italic"}`}>{shop.address || s.noAddress}</p>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-muted">{s.linkLabel}</h3>
            <p data-testid="shop-booking-url" className="rounded-xl bg-raised px-4 py-3 font-mono text-sm break-all select-all">
              {url}
            </p>
            <CopyLink url={url} labels={{ copy: s.copy, copied: s.copied, copyFailed: s.copyFailed }} />
          </div>
        </div>
      </section>

      {/* The plan: on Free the row opens the "Ask us to upgrade" sheet. */}
      <section aria-labelledby="plan-label" className="flex flex-col gap-2">
        <h2 id="plan-label" className="px-4 text-sm font-medium text-muted">
          {pt.plan}
        </h2>
        <ul className={LIST}>
          <li>
            {plan === "pro" ? (
              <div className={ROW}>
                <PlanBody name={p.pro} note={p.proNote} />
              </div>
            ) : (
              <ProRow locale={locale} rowClass={ROW} fill>
                <PlanBody name={p.free} note={p.freeNote} />
              </ProRow>
            )}
          </li>
        </ul>
      </section>

      <Group label={pt.groups.shop} labelId="g-shop">
        {SHOP_ROWS.map(renderRow)}
      </Group>
      <Group label={pt.groups.booking} labelId="g-booking">
        {BOOKING_ROWS.map(renderRow)}
      </Group>
      <Group label={pt.groups.app} labelId="g-app">
        {APP_ROWS.map(renderRow)}
      </Group>

      <ReviewsSection
        shopId={membership.shopId}
        locale={locale}
        timezone="America/New_York"
        rows={ownerReviews.map((x) => ({
          id: x.id,
          authorName: x.authorName,
          barberName: x.barberName,
          serviceName: x.serviceName[locale],
          rating: x.rating,
          body: x.body,
          createdAt: x.createdAt.toISOString(),
          hidden: x.hidden,
        }))}
      />

      {staff.isPlatformAdmin && ADMIN_PANEL_READY && (
        <ul className={LIST}>
          <li>
            <Link href="/admin" className={`${ROW} justify-between transition-colors hover:bg-raised ${focusRing} focus-visible:-outline-offset-2`}>
              <span className="flex items-center gap-3 font-medium">
                <NavIcon name="admin" className="h-5 w-5 text-muted" />
                {t.shell.platformAdmin}
              </span>
              <ChevronIcon className="h-5 w-5 text-muted" />
            </Link>
          </li>
        </ul>
      )}

      <SignOutButton label={t.signOut} />
    </div>
  );
}

function Group({ label, labelId, children }: { label: string; labelId: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={labelId} className="flex flex-col gap-2">
      <h2 id={labelId} className="px-4 text-sm font-medium text-muted">
        {label}
      </h2>
      <ul className={LIST}>{children}</ul>
    </section>
  );
}

function PlanBody({ name, note }: { name: string; note: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="font-semibold" data-testid="plan-name">
        {name}
      </span>
      <span className="text-sm leading-snug text-muted">{note}</span>
    </span>
  );
}

/** A chat bubble: texts to Clients. */
function TextsIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-4 3.5v-3.5a2 2 0 0 1-1.5-2v-8Z" />
      <path d="M8.5 9.5h7M8.5 12.5h4" />
    </svg>
  );
}
