"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { focusRing } from "./ui";

/**
 * The showcase's haircuts as a sideways scroll-snap row, on every width. Phones swipe; wider
 * screens also get previous/next buttons beside the title, disabled at either end. The row
 * fades out on whichever side still has tiles to show. Tabbing through the tiles scrolls each
 * one into view, so it works from the keyboard too. Under reduced motion the buttons jump
 * instead of gliding.
 *
 * The tiles come in as `<li>` children, rendered on the server.
 */
export function HaircutSlider({
  title,
  prevLabel,
  nextLabel,
  children,
}: {
  title: string;
  prevLabel: string;
  nextLabel: string;
  children: ReactNode;
}) {
  const rowRef = useRef<HTMLUListElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const update = () => {
      // A pixel of slack: fractional widths can leave scrollLeft just short of the end.
      setAtStart(row.scrollLeft <= 1);
      setAtEnd(row.scrollLeft + row.clientWidth >= row.scrollWidth - 1);
    };
    update();
    row.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(row);
    return () => {
      row.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, []);

  function page(dir: 1 | -1) {
    const row = rowRef.current;
    if (!row) return;
    const instant = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Most of a screenful, so the last tile seen stays in sight as a landmark.
    row.scrollBy({ left: dir * row.clientWidth * 0.85, behavior: instant ? "auto" : "smooth" });
  }

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between gap-4">
        <h3 id="haircuts-title" className="lx-h3">
          {title}
        </h3>
        <div className="hidden gap-2 md:flex">
          <ArrowButton label={prevLabel} disabled={atStart} onClick={() => page(-1)} dir="prev" />
          <ArrowButton label={nextLabel} disabled={atEnd} onClick={() => page(1)} dir="next" />
        </div>
      </div>
      <ul
        ref={rowRef}
        aria-labelledby="haircuts-title"
        data-start={atStart ? "" : undefined}
        data-end={atEnd ? "" : undefined}
        className="lx-row lx-cuts -mx-6 mt-4 flex snap-x snap-mandatory scroll-px-6 gap-3 overflow-x-auto px-6 pt-2 pb-8 lg:gap-4"
      >
        {children}
      </ul>
    </div>
  );
}

function ArrowButton({ label, disabled, onClick, dir }: { label: string; disabled: boolean; onClick: () => void; dir: "prev" | "next" }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={`lx-arrow grid size-12 place-items-center rounded-full ${focusRing}`}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={dir === "prev" ? "M15 18l-6-6 6-6" : "M9 6l6 6-6 6"} />
      </svg>
    </button>
  );
}
