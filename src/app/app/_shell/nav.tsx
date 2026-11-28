"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { NavIcon } from "./icons";
import { useSidebarCollapsed } from "./sidebar";
import type { NavKey } from "./staff";
import { cssDurationMs } from "@/components/motion/css-time";

export type NavItem = { key: NavKey; href: string; label: string; also?: readonly string[] };

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/** The tab that owns this path: a tab's `also` pages win over the tab whose path they sit under. */
function activeKey(pathname: string, items: readonly NavItem[]): NavKey | undefined {
  return (items.find((i) => i.also?.some((a) => under(pathname, a))) ?? items.find((i) => under(pathname, i.href)))?.key;
}

/**
 * The tab the person just tapped, before its page lands (one for the whole app, shared by the
 * rail and the tab bar). The active look (capsule, indicator, filled icon) moves to it on the
 * tap itself; aria-current stays on the real route. Cleared when the path changes, when that
 * Link's navigation ends without reaching it (failed or cancelled: see PendingWatch), and after
 * 10s at the latest, so the look always falls back to the real route.
 */
let pendingHref: string | null = null;
let pendingTimer: number | undefined;
const pendingListeners = new Set<() => void>();
function setPendingHref(href: string | null) {
  if (pendingHref === href) return;
  pendingHref = href;
  window.clearTimeout(pendingTimer);
  if (href) pendingTimer = window.setTimeout(() => setPendingHref(null), 10_000);
  pendingListeners.forEach((l) => l());
}
function subscribePending(onChange: () => void) {
  pendingListeners.add(onChange);
  return () => pendingListeners.delete(onChange);
}

/** The real active tab (for aria-current) and the one to draw as active (the tapped one while it loads). */
function useActiveTabs(items: readonly NavItem[]) {
  const pathname = usePathname();
  const pending = useSyncExternalStore(subscribePending, () => pendingHref, () => null);
  useEffect(() => setPendingHref(null), [pathname]);
  const current = activeKey(pathname, items);
  const shown = pending ? (activeKey(pending, items) ?? current) : current;
  return { current, shown };
}

/** On a client-side navigation (not a new-tab click), draw that tab as active now (none if it is the current one). */
function onNavigateTo(href: string) {
  return () => setPendingHref(under(window.location.pathname, href) ? null : href);
}

/** Inside each tab's Link: when its navigation ends without landing on it (failed, cancelled), drop the pending look. */
function PendingWatch({ href }: { href: string }) {
  const { pending } = useLinkStatus();
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !pending && pendingHref === href && !under(window.location.pathname, href)) setPendingHref(null);
    was.current = pending;
  }, [pending, href]);
  return null;
}

/**
 * The phone's bottom tab bar (below 1024px): icon + label per tab on --surface with a --line
 * top edge, 64px tall plus the phone's safe area. The active tab is ink, semibold, with a
 * filled icon and aria-current="page"; the others are muted. No color. A short ink bar at
 * the top edge slides to the active tab (translate); tabs give a press under the thumb.
 */
export function TabBar({ items, label }: { items: NavItem[]; label: string }) {
  const { current, shown } = useActiveTabs(items);
  const activeIndex = items.findIndex((i) => i.key === shown);
  return (
    <nav
      aria-label={label}
      className="staff-tabbar fixed inset-x-0 bottom-0 z-30 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <div className="relative mx-auto max-w-lg">
      <span
        aria-hidden="true"
        className="tab-indicator pointer-events-none absolute top-0 left-0 flex justify-center"
        style={{ width: `${100 / items.length}%`, "--tab": Math.max(activeIndex, 0), opacity: activeIndex < 0 ? 0 : 1 } as React.CSSProperties}
      >
        <span className="-mt-px h-0.5 w-8 rounded-full bg-ink" />
      </span>
      <ul className="grid h-[var(--tabbar-h)]" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((item) => {
          const active = item.key === shown;
          return (
            <li key={item.key} className="flex">
              <Link
                href={item.href}
                onNavigate={onNavigateTo(item.href)}
                aria-current={item.key === current ? "page" : undefined}
                className={`press flex flex-1 flex-col items-center justify-center gap-1 rounded-lg text-[0.8125rem] transition-colors min-[400px]:text-sm ${focusRing} ${
                  active ? "font-semibold text-ink" : "font-medium text-muted hover:text-ink"
                }`}
              >
                <NavIcon name={item.key} filled={active} />
                <span className="max-w-full truncate px-1 leading-none">{item.label}</span>
                <PendingWatch href={item.href} />
              </Link>
            </li>
          );
        })}
      </ul>
      </div>
    </nav>
  );
}

/** One row of the desktop sidebar (from 1024px): the icon stays in the rail, the label fades when collapsed. */
export function RailLink({
  href,
  label,
  icon,
  active = false,
  current = active,
  collapsed,
  tab = false,
}: {
  href: string;
  label: string;
  icon: React.ReactNode;
  /** Drawn as the active row (the real route, or the tab just tapped while it loads). */
  active?: boolean;
  /** The real route: aria-current. */
  current?: boolean;
  collapsed: boolean;
  /** A main tab: its tap moves the active look at once (see pendingHref). */
  tab?: boolean;
}) {
  return (
    <Link
      href={href}
      onNavigate={tab ? onNavigateTo(href) : undefined}
      aria-current={current ? "page" : undefined}
      // The tooltip only when the label is hidden; the label itself stays readable to screen readers.
      title={collapsed ? label : undefined}
      className={`rail-item press flex min-h-12 items-center gap-3 rounded-xl px-3 ${focusRing} ${
        active ? "rail-on font-semibold text-ink" : "font-medium text-muted hover:text-ink"
      }`}
    >
      {/* The icon never shrinks: in the 48px rail row the label overflows (faded) instead. */}
      <span className="flex shrink-0">{icon}</span>
      <span className="rail-fade whitespace-nowrap">{label}</span>
      {tab && <PendingWatch href={href} />}
    </Link>
  );
}

/** The same items as rows in the desktop sidebar (from 1024px). The active row sits one tone step up. */
export function SidebarNav({ items, label, initialCollapsed }: { items: NavItem[]; label: string; initialCollapsed: boolean }) {
  const collapsed = useSidebarCollapsed(initialCollapsed);
  const { current, shown } = useActiveTabs(items);
  return (
    <nav aria-label={label}>
      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const active = item.key === shown;
          return (
            <li key={item.key}>
              <RailLink tab href={item.href} label={item.label} active={active} current={item.key === current} collapsed={collapsed} icon={<NavIcon name={item.key} filled={active} />} />
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The Platform admin row at the sidebar's foot, a rail row like the nav's. */
export function SidebarAdminLink({ label, initialCollapsed }: { label: string; initialCollapsed: boolean }) {
  const collapsed = useSidebarCollapsed(initialCollapsed);
  return <RailLink href="/admin" label={label} collapsed={collapsed} icon={<NavIcon name="admin" />} />;
}

/**
 * The shell's <main>. It enters with `.enter` on first paint (CSS, so nothing waits on a
 * script); on each move to another page it plays the same 240ms fade + 8px rise again, before
 * paint, unless the person prefers reduced motion.
 */
export function ShellMain({ className, children }: { className: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const ref = useRef<HTMLElement>(null);
  const first = useRef(true);

  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const css = getComputedStyle(document.documentElement);
    el.animate([{ opacity: 0, translate: "0 8px" }, { opacity: 1, translate: "0 0" }], {
      duration: cssDurationMs("--dur-base", 240),
      easing: css.getPropertyValue("--ease-out").trim() || "ease-out",
    });
  }, [pathname]);

  return (
    <main ref={ref} className={`enter ${className}`}>
      {children}
    </main>
  );
}
