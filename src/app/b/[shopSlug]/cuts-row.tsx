"use client";

import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { focusRing } from "./site-ui";

/**
 * The shop site's haircut menu as a sideways scroll-snap row, on every width. The section's
 * heading comes in as `head` and sits on the left of the top row; from 768px the previous/next
 * buttons sit on its right, disabled at either end. Phones swipe; a mouse can drag the row. The row
 * fades out on whichever side still has tiles to show. Tabbing through the tiles scrolls each
 * one into view, so it works from the keyboard too. Under reduced motion the buttons jump
 * instead of gliding.
 *
 * The tiles come in as `<li>` children, rendered on the server.
 */
export function CutsRow({
  head,
  label,
  prevLabel,
  nextLabel,
  children,
}: {
  head?: ReactNode;
  label: string;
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
    // The photos are lazy so they never compete with the hero, but lazy loading only looks a
    // little way sideways, so tiles past the edge would show up blank. Once the row nears the
    // screen, load every photo in it.
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        row.querySelectorAll("img").forEach((img) => (img.loading = "eager"));
        io.disconnect();
      },
      { rootMargin: "800px 0px" },
    );
    io.observe(row);
    row.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(row);
    return () => {
      row.removeEventListener("scroll", update);
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  // Mouse drag: touch and trackpads already scroll the row natively; a mouse needs this.
  // Snap is switched off while dragging (it fights scrollLeft), then the row settles on the
  // nearest tile. A drag past a few pixels swallows the click, so it never opens a tile.
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  function onPointerDown(e: PointerEvent<HTMLUListElement>) {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const row = rowRef.current;
    if (!row) return;
    drag.current = { x: e.clientX, left: row.scrollLeft, moved: false };
    suppressClick.current = false;
  }

  function onPointerMove(e: PointerEvent<HTMLUListElement>) {
    const d = drag.current;
    const row = rowRef.current;
    if (!d || !row) return;
    const dx = e.clientX - d.x;
    if (!d.moved) {
      if (Math.abs(dx) < 5) return;
      d.moved = true;
      row.setPointerCapture(e.pointerId);
      row.dataset.dragging = "";
    }
    row.scrollLeft = d.left - dx;
  }

  function endDrag(e: PointerEvent<HTMLUListElement>) {
    const d = drag.current;
    const row = rowRef.current;
    drag.current = null;
    if (!d?.moved || !row) return;
    suppressClick.current = true;
    if (row.hasPointerCapture(e.pointerId)) row.releasePointerCapture(e.pointerId);
    // Turning snap back on makes the browser settle on the nearest tile.
    delete row.dataset.dragging;
  }

  function onClickCapture(e: MouseEvent) {
    if (suppressClick.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressClick.current = false;
    }
  }

  function page(dir: 1 | -1) {
    const row = rowRef.current;
    if (!row) return;
    const instant = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Most of a screenful, so the last tile seen stays in sight as a landmark.
    row.scrollBy({ left: dir * row.clientWidth * 0.85, behavior: instant ? "auto" : "smooth" });
  }

  return (
    <div>
      <div className="flex items-end justify-between gap-6">
        <div className="min-w-0">{head}</div>
        <div className="hidden shrink-0 gap-2 md:flex">
          <ArrowButton label={prevLabel} disabled={atStart} onClick={() => page(-1)} dir="prev" />
          <ArrowButton label={nextLabel} disabled={atEnd} onClick={() => page(1)} dir="next" />
        </div>
      </div>
      <ul
        ref={rowRef}
        aria-label={label}
        data-start={atStart ? "" : undefined}
        data-end={atEnd ? "" : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={onClickCapture}
        onDragStart={(e) => e.preventDefault()}
        className="lx-row lx-cuts -mx-4 mt-6 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pt-2 pb-6 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:gap-4"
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
