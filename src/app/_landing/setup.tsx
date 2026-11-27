import type { CSSProperties } from "react";
import { SupportIcon } from "./icons";
import { LiveDot } from "./live-dot";
import { RailReveal } from "./rail-reveal";
import type { SectionProps } from "./types";
import { Container, type } from "./ui";

/**
 * Setup and the first month, as one section: the template's sticky-heading timeline, Day 1
 * (the setup visit) to Day 30 top to bottom. Day 1 carries the red dot, its ring pulsing
 * while on screen (still under reduced motion).
 *
 * Motion (globals.css → "First-month rail"): a white line draws down the rail as the
 * visitor scrolls, its tip held 60% down the screen. Each step stays hidden until the line
 * reaches it, showing only as a faint preview with an empty ring; then its bubble pops and
 * its when / title / body / tags brighten and rise in turn (rail-reveal.tsx).
 * Without JS, under reduced motion or without support, the whole timeline simply shows.
 */
export function Setup({ t }: SectionProps) {
  return (
    <section id="setup" aria-labelledby="setup-title" className="scroll-mt-20 py-[calc(48px+8vh)]">
      <Container>
        <div className="grid grid-cols-1 gap-16 md:grid-cols-2 md:gap-24">
          <div className="md:sticky md:top-32 md:self-start" data-reveal>
            <h2 id="setup-title" className={type.h2}>
              {t.setupTitle}
            </h2>
            <p className={`mt-4 ${type.body}`}>{t.setupBody}</p>
            <p className="mt-8 flex items-start gap-3 rounded-2xl border border-border bg-panel p-5 text-[15px] leading-relaxed text-foreground">
              <SupportIcon className="mt-0.5 h-5 w-5 text-foreground" />
              {t.setupSupport}
            </p>
          </div>

          <div id="month-rail" className="month-rail relative pl-8">
            <RailReveal railId="month-rail" />
            <span aria-hidden className="absolute bottom-0 left-[5px] top-0 w-px bg-[var(--l-border)]" />
            <span aria-hidden className="month-rail-fill absolute bottom-0 left-[5px] top-0 w-px" style={{ background: "linear-gradient(to bottom, var(--l-fg), var(--l-fg) 85%, var(--l-border))" }} />
            <ol>
              {t.month.map((entry, i) => {
                const first = i === 0;
                const last = i === t.month.length - 1;
                return (
                  <li key={entry.when} className={`month-step relative ${last ? "" : "pb-20"}`} data-step>
                    <span aria-hidden className="month-dot absolute -left-8 top-[0.35rem]">
                      {first ? <LiveDot className="h-[11px] w-[11px]" /> : <span className="block h-[11px] w-[11px] rounded-full bg-muted-foreground" />}
                    </span>
                    <p className="month-line flex flex-wrap items-center gap-x-3 text-sm font-medium text-muted-foreground">
                      <span>{entry.when}</span>
                      {first && <span className="text-foreground">{t.monthStart}</span>}
                    </p>
                    <h3 className="month-line mt-3 text-xl leading-snug font-semibold tracking-[-0.015em] text-foreground" style={{ "--rise": 1 } as CSSProperties}>
                      {entry.title}
                    </h3>
                    <p className="month-line mt-2 max-w-[52ch] text-sm leading-relaxed text-muted-foreground" style={{ "--rise": 2 } as CSSProperties}>
                      {entry.body}
                    </p>
                    <ul className="month-line mt-5 flex flex-wrap gap-2" style={{ "--rise": 3 } as CSSProperties}>
                      {entry.tags.map((tag) => (
                        <li key={tag} className="rounded-full border border-border bg-panel px-3 py-1.5 text-xs font-medium text-muted-foreground">
                          {tag}
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </Container>
    </section>
  );
}
