import { CalendarIcon, ChairIcon, DoorIcon, ExportIcon, LanguagesIcon, PhoneIcon } from "./icons";
import type { SectionProps } from "./types";
import { Container, type } from "./ui";

const ICONS = [PhoneIcon, LanguagesIcon, CalendarIcon, ChairIcon, DoorIcon, ExportIcon];

/**
 * Why it matters (the template's 1/3 + 2/3 block), then the six things that work today in
 * its bordered grid, as one section on the band tone. The grid's hairlines are its 1px gaps
 * showing the border color through.
 */
export function Why({ t }: SectionProps) {
  return (
    <section aria-labelledby="why-title" className="l-band py-[calc(48px+8vh)]">
      <Container>
        <div className="grid gap-10 md:grid-cols-3 md:gap-12" data-reveal>
          <h2 id="why-title" className={type.h2}>
            {t.whyTitle}
          </h2>
          <div className="md:col-span-2">
            <p className="text-lg font-medium leading-relaxed text-foreground">{t.whyLead}</p>
            <p className={`mt-4 max-w-[65ch] ${type.body}`}>{t.whyBody}</p>
          </div>
        </div>

        <h3 className="sr-only">{t.factsLabel}</h3>
        <ul className="mt-14 grid auto-rows-fr grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border md:mt-20 md:grid-cols-3" data-reveal>
          {t.facts.map((fact, i) => {
            const Icon = ICONS[i];
            return (
              <li key={fact} data-card="fact" className="flex flex-col items-center gap-4 bg-panel px-4 py-8 text-center sm:px-6">
                <Icon className="h-6 w-6 text-foreground" />
                <p className="max-w-[24ch] text-pretty text-[15px] leading-snug text-foreground/90">{fact}</p>
              </li>
            );
          })}
        </ul>
      </Container>
    </section>
  );
}
