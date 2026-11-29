import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { RowsSkeleton } from "../_shell/skeleton";
import { focusRing, ownerContext } from "../settings/_owner";
import { ShareActions } from "./share-actions";

export const metadata: Metadata = { title: "Welcome" };

/**
 * First-run checklist for a new Owner: sign in (done), add the icon to the home screen, print
 * the QR card, share the booking link. The sign-in callback sends an Owner here once, on their
 * first sign-in; the page stays reachable by its address afterwards.
 */
export default function WelcomePage() {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Suspense fallback={<RowsSkeleton rows={4} />}>
        <Checklist />
      </Suspense>
    </div>
  );
}

async function siteOrigin(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/+$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

function Step({ n, title, done, doneLabel, children }: { n: number; title: string; done?: boolean; doneLabel: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border text-sm font-medium tabular-nums ${done ? "border-ink bg-ink text-paper" : "border-line text-muted"}`}
        >
          {done ? "✓" : n}
        </span>
        <h2 className="text-base font-semibold">{title}</h2>
        {done ? <span className="ml-auto text-sm text-muted">{doneLabel}</span> : null}
      </div>
      <div className="flex flex-col gap-2 pl-11 text-sm leading-relaxed text-muted">{children}</div>
    </li>
  );
}

async function Checklist() {
  const ctx = await ownerContext();
  if (!ctx) return null;
  const { membership, t } = ctx;
  const w = t.welcome;

  const supabase = await createClient();
  const { data: shop } = await supabase.from("shops").select("slug").eq("id", membership.shopId).single<{ slug: string }>();
  if (!shop) throw new Error("Shop not found");
  const url = `${await siteOrigin()}/b/${shop.slug}`;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-[-0.015em]">{w.title}</h1>
        <p className="max-w-prose leading-relaxed text-muted">{w.intro}</p>
        <p className="text-sm text-muted tabular-nums">{w.progress(1, 4)}</p>
      </div>

      <ol className="flex flex-col gap-4">
        <Step n={1} title={w.stepSignIn.title} done doneLabel={w.done}>
          <p>{w.stepSignIn.body}</p>
        </Step>
        <Step n={2} title={w.stepIcon.title} doneLabel={w.done}>
          <p>{w.stepIcon.body}</p>
          <p className="text-ink">{w.stepIcon.ios}</p>
          <p className="text-ink">{w.stepIcon.android}</p>
          <p>{w.stepIcon.note}</p>
        </Step>
        <Step n={3} title={w.stepQr.title} doneLabel={w.done}>
          <p>{w.stepQr.body}</p>
          <Link href="/app/settings/link" className={`btn-ghost ${focusRing}`}>
            {w.stepQr.cta}
          </Link>
        </Step>
        <Step n={4} title={w.stepShare.title} doneLabel={w.done}>
          <p>{w.stepShare.body}</p>
          <ShareActions url={url} shopName={membership.shopName} labels={w.stepShare} />
        </Step>
      </ol>

      <Link href="/app/day" className={`btn-primary ${focusRing}`}>
        {w.finish}
      </Link>
    </div>
  );
}
