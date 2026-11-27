import { Velaris } from "@/components/ui/velaris";
import { Shot } from "./shot";
import type { SectionProps } from "./types";
import { CONTACT_ID, Container, WidePanel, focusRing, type } from "./ui";

/**
 * The first view: the promise, one action, and the real product: a screenshot of the demo
 * Shop's Client page (what the QR code opens) inside the wide panel, over the same slow
 * Velaris gradient as the FAQ band. The screenshot rises in once on load (.hero-shot).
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
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              <a href={`#${CONTACT_ID}`} className={`inline-flex min-h-12 items-center justify-center rounded-full bg-white px-6 text-[15px] font-medium text-black transition-colors duration-200 hover:bg-white/85 ${focusRing}`}>
                {t.heroCta}
              </a>
              <a href="#how" className={`nav-link inline-flex min-h-11 items-center text-sm font-medium text-foreground ${focusRing}`}>
                <span className="nav-link-label">{t.heroHow}</span>
              </a>
            </div>
          </div>
        </div>
      </Container>

      <div className="mt-10 md:mt-14">
        <WidePanel
          id="hero-panel"
          className="py-10 md:py-16"
          background={
            <>
              <div className="absolute inset-0 bg-panel" />
              {/* A CSS gradient shows at once; the canvas fades in over it (globals.css → "Hero gradient"). */}
              <Velaris className="hero-velaris" speed={1} releaseOffscreen />
            </>
          }
        >
          <figure className="flex flex-col items-center">
            <Shot
              name="client-home"
              alt={t.shots.home}
              eager
              sizes="(min-width: 768px) 320px, min(72vw, 300px)"
              className="hero-shot w-[min(72vw,300px)] md:w-[320px]"
            />
            <figcaption className="mt-5 max-w-[34ch] text-center text-sm text-white/80">{t.shots.heroCaption}</figcaption>
          </figure>
        </WidePanel>
      </div>
    </section>
  );
}
