"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

/**
 * Phones only: a Book bar pinned to the bottom once the hero has scrolled out of view. Hidden
 * (and out of the tab order) while the hero's own button is on screen. It moves with transform
 * and opacity only; without IntersectionObserver it simply stays hidden.
 */
export function StickyBook({ href, label, heroId }: { href: string; label: string; heroId: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const hero = document.getElementById(heroId);
    if (!hero || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting));
    io.observe(hero);
    return () => io.disconnect();
  }, [heroId]);

  return (
    <div className="sh-sticky md:hidden" data-show={show ? "" : undefined} aria-hidden={!show || undefined} inert={!show || undefined}>
      <Link href={href} className="sh-btn flex min-h-14 w-full items-center justify-center rounded-full px-6 text-base font-semibold">
        {label}
      </Link>
    </div>
  );
}
