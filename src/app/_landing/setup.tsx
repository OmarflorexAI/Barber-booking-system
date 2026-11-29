import { SupportIcon } from "./icons";
import { LiveDot } from "./live-dot";
import type { SectionProps } from "./types";
import { Container, type } from "./ui";

/**
 * Setup and the first month, as one section: a sticky heading beside the steps, Day 1 (the
 * setup visit) to Day 30, top to bottom. Day 1 carries the red live dot. The scroll-drawn
 * rail that used to run beside the steps is saved for the product landing (see progress.md).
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

          <div className="relative pl-8">
            <ol>
              {t.month.map((entry, i) => {
                const first = i === 0;
                const last = i === t.month.length - 1;
                return (
                  <li key={entry.when} className={`relative ${last ? "" : "pb-20"}`}>
                    <span aria-hidden className="absolute -left-8 top-[0.35rem]">
                      {first ? <LiveDot className="h-[11px] w-[11px]" /> : <span className="block h-[11px] w-[11px] rounded-full bg-muted-foreground" />}
                    </span>
                    <p className="flex flex-wrap items-center gap-x-3 text-sm font-medium text-muted-foreground">
                      <span>{entry.when}</span>
                      {first && <span className="text-foreground">{t.monthStart}</span>}
                    </p>
                    <h3 className="mt-3 text-xl leading-snug font-semibold tracking-[-0.015em] text-foreground">
                      {entry.title}
                    </h3>
                    <p className="mt-2 max-w-[52ch] text-sm leading-relaxed text-muted-foreground">
                      {entry.body}
                    </p>
                    <ul className="mt-5 flex flex-wrap gap-2">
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
