import type { SectionProps } from "./types";
import { Container, type } from "./ui";

/**
 * Time given back: a plain-spoken headline and a short list of jobs the Owner and the
 * Barbers stop doing by hand (before, then with Barber Master). Typographic on purpose: hairline
 * rows, no cards, no icons, no numbers. One CTA; the only price words are "first month free,
 * then $50 a month".
 */
export function Time({ t }: SectionProps) {
  return (
    <section id="time" aria-labelledby="time-title" className="scroll-mt-20 py-[calc(48px+8vh)]">
      <Container>
        <div className="max-w-2xl" data-reveal>
          <h2 id="time-title" className={type.h2}>
            {t.timeTitle}
          </h2>
          <p className={`mt-4 ${type.body}`}>{t.timeBody}</p>
        </div>

        <dl className="mt-14 border-t border-border">
          {t.timeRows.map((row) => (
            <div key={row.task} className="grid gap-3 border-b border-border py-8 md:grid-cols-[11rem_1fr_1fr] md:gap-10">
              <dt className="text-sm font-medium text-foreground">{row.task}</dt>
              <dd className="text-[15px] leading-relaxed text-muted-foreground">
                <span className="mb-1 block text-xs font-medium uppercase tracking-[0.08em] opacity-70">{t.timeBefore}</span>
                {row.before}
              </dd>
              <dd className="text-[15px] leading-relaxed text-foreground">
                <span className="mb-1 block text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">{t.timeAfter}</span>
                {row.after}
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-14 flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
          <p className="max-w-[44ch] text-xl font-semibold leading-snug tracking-[-0.02em] text-foreground">{t.timeClose}</p>
          <div className="flex w-full flex-col gap-3 md:w-auto md:items-end">
            {/* From Uiverse.io by e-coders - https://uiverse.io/e-coders/new-shrimp-32
                MIT License, Copyright (c) e-coders (E - Coders (Aasheesh Agarwal)) */}
            <a href="/login?mode=signup" className="lx-uiverse-btn w-full md:w-auto md:min-w-64">
              {t.timeCta}
            </a>
            <p className="text-sm text-muted-foreground">{t.timePrice}</p>
          </div>
        </div>
      </Container>
    </section>
  );
}
