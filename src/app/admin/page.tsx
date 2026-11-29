import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { HtmlLang } from "@/app/_landing/html-lang";
import { Wordmark } from "@/components/brand/logo";
import { LanguageToggle } from "@/components/language-toggle";
import { ThemeSwitcher } from "@/components/ui/theme-switcher";
import { platformAdmin } from "@/server/engine";
import { ownerInvites } from "@/server/platform-admin/app";
import { RowsSkeleton } from "../app/_shell/skeleton";
import { SignOutButton } from "../app/_shell/sign-out";
import { getShellContext } from "../app/_shell/staff";
import { siteOrigin } from "../app/settings/shop/origin";
import { NewShopForm } from "./new-shop-form";
import { ShopActions } from "./shop-actions";

/**
 * /admin: our team's Shops list (decision 3, 2026-11-28). Create a Shop and invite its
 * Owner; per Shop, send the invite again or change the Owner's email. Platform admins only:
 * anyone else gets the 404, nobody signed in goes to /login.
 */
export default function AdminPage() {
  return (
    <Suspense fallback={<div className="pt-20"><RowsSkeleton /></div>}>
      <AdminShops />
    </Suspense>
  );
}

async function AdminShops() {
  const { staff, locale, t } = await getShellContext();
  if (!staff) redirect("/login");
  if (!staff.isPlatformAdmin) notFound();
  const a = t.admin;

  const [shops, owners, origin] = await Promise.all([
    platformAdmin().listShops({ userId: staff.userId, now: new Date() }),
    ownerInvites().listOwners({ userId: staff.userId }),
    siteOrigin(),
  ]);
  const ownerOf = new Map(owners.map((o) => [o.shopId, o]));

  return (
    <>
      <HtmlLang lang={locale} />
      <header className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="flex items-center gap-3">
          <Wordmark />
          <span className="text-sm font-medium text-muted">{a.brand}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <LanguageToggle locale={locale} label={t.otherLang} />
          <ThemeSwitcher labels={t.themeSwitch} />
        </div>
      </header>

      <main className="flex flex-col gap-8 pt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{a.title}</h1>
          <p className="text-sm text-muted tabular-nums">{a.count(shops.length)}</p>
        </div>

        <NewShopForm locale={locale} origin={origin} />

        {shops.length === 0 ? (
          <p className="text-muted">{a.empty}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {shops.map((s) => {
              const o = ownerOf.get(s.id);
              return (
                <li key={s.id} className="card-depth flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-semibold">{s.name}</h2>
                      <p className="truncate text-sm text-muted">/b/{s.slug}</p>
                    </div>
                    <span className="rounded-full border border-line px-2.5 py-0.5 text-sm text-muted">{a.status[s.status]}</span>
                  </div>
                  <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
                    <dt className="text-muted">{a.owner}</dt>
                    <dd className="min-w-0 break-words">{o ? [o.name, o.email].filter(Boolean).join(" · ") : a.noOwner}</dd>
                  </dl>
                  <p className="text-sm text-muted tabular-nums">
                    {a.barbers(s.barbers)} · {a.bookings7(s.bookingsLast7Days)}
                  </p>
                  {o && <ShopActions locale={locale} shopId={s.id} />}
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex flex-col gap-3 border-t border-line pt-6 sm:flex-row">
          {staff.membership && (
            <Link href="/app/day" className="btn-ghost sm:w-auto">
              {a.openApp}
            </Link>
          )}
          <div className="sm:w-48">
            <SignOutButton label={t.signOut} />
          </div>
        </div>
      </main>
    </>
  );
}
