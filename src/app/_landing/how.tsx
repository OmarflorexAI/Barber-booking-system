import Image from "next/image";
import type { CSSProperties } from "react";
import { Shot } from "./shot";
import type { SectionProps } from "./types";
import { Container, type } from "./ui";

/**
 * How it works, in four steps: the QR code on the counter, the Client books on one screen,
 * the Barber gets an alert, the Owner sees the day. The steps are a ruled list; beside them
 * (under them on phones) a black panel over a dimmed shop photo holds step 2 as it really
 * looks: two screenshots of the demo Shop's booking, a time picked and the Done screen.
 * The Barber's alert and the Owner's screens are described in words only (the Owner
 * screens are being redesigned).
 */
export function HowItWorks({ t }: SectionProps) {
  return (
    <section id="how" aria-labelledby="how-title" className="scroll-mt-20 py-[calc(48px+8vh)]">
      <Container>
        <div className="max-w-2xl" data-reveal>
          <h2 id="how-title" className={type.h2}>
            {t.howTitle}
          </h2>
          <p className={`mt-4 ${type.body}`}>{t.howBody}</p>
        </div>

        <div className="mt-14 grid items-start gap-12 md:mt-20 lg:grid-cols-2 lg:gap-16">
          <ol className="border-t border-border" data-reveal>
            {t.how.map((step, i) => (
              <li key={step.title} className="grid grid-cols-[2rem_1fr] gap-x-3 border-b border-border py-7 sm:grid-cols-[2.5rem_1fr] md:py-8">
                <span aria-hidden className="pt-[0.2rem] text-sm font-medium tabular-nums text-muted-foreground">
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-xl font-semibold leading-snug tracking-[-0.015em] text-foreground sm:text-2xl">{step.title}</h3>
                  <p className={`mt-2 max-w-[48ch] ${type.body}`}>{step.body}</p>
                </div>
              </li>
            ))}
          </ol>

          <figure
            data-fade-bg
            className="relative isolate overflow-hidden rounded-2xl border border-white/12 bg-black px-5 pb-6 pt-8 sm:px-8 md:px-10 md:pt-10 lg:sticky lg:top-28"
            style={{ "--photo-opacity": 0.4 } as CSSProperties}
          >
            <Image
              src="/landing/photos/how-shop.webp"
              alt=""
              fill
              sizes="(min-width: 1024px) 470px, 100vw"
              className="-z-10 object-cover opacity-(--photo-opacity)"
            />
            <div className="grid grid-cols-2 items-start gap-4 sm:gap-6">
              <div>
                <Shot name="client-book" alt={t.shots.book} sizes="(min-width: 1024px) 200px, (min-width: 640px) 38vw, 40vw" />
                <p className="mt-3 text-center text-sm font-medium text-white/80">{t.shots.bookCaption}</p>
              </div>
              <div className="mt-10 sm:mt-14">
                <Shot name="client-done" alt={t.shots.done} sizes="(min-width: 1024px) 200px, (min-width: 640px) 38vw, 40vw" />
                <p className="mt-3 text-center text-sm font-medium text-white/80">{t.shots.doneCaption}</p>
              </div>
            </div>
          </figure>
        </div>
      </Container>
    </section>
  );
}
