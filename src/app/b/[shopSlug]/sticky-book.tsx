"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

/**
 * Phones only: a Book bar pinned to the bottom once the hero has scrolled out of view. Hidden
 * (and out of the tab order) while the hero's own button is on screen, and again once the footer
 * (which has its own Book button) comes up, so two Book buttons never sit on one screen. It moves
 * with transform and opacity only; without IntersectionObserver it simply stays hidden.
 */
export function StickyBook({ href, label, heroId, footerId }: { href: string; label: string; heroId: string; footerId?: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const hero = document.getElementById(heroId);
    if (!hero || !("IntersectionObserver" in window)) return;
    const foot = footerId ? document.getElementById(footerId) : null;
    const seen = new Map<Element, boolean>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target, e.isIntersecting);
      setShow(!seen.get(hero) && !(foot && seen.get(foot)));
    });
    io.observe(hero);
    if (foot) io.observe(foot);
    return () => io.disconnect();
  }, [heroId, footerId]);

  return (
    <div className="sh-sticky md:hidden" data-show={show ? "" : undefined} aria-hidden={!show || undefined} inert={!show || undefined}>
      <Link href={href} className="sh-btn flex min-h-14 w-full items-center justify-center rounded-full px-6 text-base font-semibold">
        {label}
      </Link>
    </div>
  );
}
