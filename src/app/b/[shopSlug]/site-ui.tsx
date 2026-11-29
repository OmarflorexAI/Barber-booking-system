import type { ReactNode } from "react";

/**
 * Small building blocks the shop site shares, kept here so the site does not lean on the
 * landing's files. No "use client": server and client components both import it.
 */

/** The one keyboard focus ring (outline-solid is spelled out: Tailwind v4's outline-none resets the style). */
export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-foreground";

/** The site's column: 16px gutters on phones, 24px from 640px, 72rem wide at most. */
export function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-6xl px-4 sm:px-6 ${className}`}>{children}</div>;
}

/**
 * A section's heading block: the h2, left-aligned, with an optional one-line lede under it and an
 * optional slot on the right (the haircut arrows, the sample tag).
 */
export function SectionHead({ id, title, lede, aside }: { id: string; title: ReactNode; lede?: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h2 id={id} className="sh-h2">
          {title}
        </h2>
        {lede && <p className="sh-lede mt-3">{lede}</p>}
      </div>
      {aside && <div className="shrink-0">{aside}</div>}
    </div>
  );
}
