import { Velaris } from "@/components/ui/velaris";
import { HeroPhone } from "./hero-phone";
import type { SectionProps } from "./types";
import { Container, WidePanel, type } from "./ui";

/**
 * The first view: who it's for, the promise, and the booking page itself on a phone
 * inside the template's wide panel, over the same slow Velaris gradient as the FAQ band (in the
 * panel tone). Visitors can book a pretend cut right here.
 */
export function Hero({ t }: SectionProps) {
  return (
    <section id="top" aria-labelledby="hero-title" className="pt-[calc(32px+5vh)]">
      <Container>
        <div className="grid grid-cols-1 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <h1 id="hero-title" className={type.h1}>
              {t.heroTitle}
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">{t.heroBody}</p>
          </div>
        </div>
      </Container>

      <div className="mt-10 md:mt-14">
        <WidePanel
          id="hero-panel"
          className="flex items-center justify-center px-4 py-10 md:p-16"
          background={
            <>
              <div className="absolute inset-0 bg-panel" />
              {/* A CSS gradient shows at once; the canvas fades in over it (globals.css → "Hero gradient"). */}
              <Velaris className="hero-velaris" speed={1} releaseOffscreen />
            </>
          }
        >
          <HeroPhone p={t.heroPhone} />
        </WidePanel>
      </div>
    </section>
  );
}
