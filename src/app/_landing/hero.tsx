import Image from "next/image";
import type { CSSProperties } from "react";
import type { SectionProps } from "./types";

/**
 * The first view: a full-bleed photo of the shop (the same licensed Unsplash picture the
 * pricing band uses, darkened for contrast), the promise and one line of body. Nothing else.
 * The section is pulled up by the sticky nav's height (-mt-20) so the photo runs from the very
 * top of the page and the floating nav pill sits on it. The text rises in once on load
 * (.hero-rise: opacity and translate only).
 */
export function Hero({ t }: SectionProps) {
  return (
    <section
      id="top"
      aria-labelledby="hero-title"
      className="relative isolate -mt-20 flex min-h-[88svh] flex-col overflow-hidden bg-black md:min-h-[80vh]"
    >
      <Image
        src="/landing/photos/pricing-red-chairs.webp"
        alt=""
        fill
        sizes="100vw"
        loading="eager"
        fetchPriority="high"
        className="-z-20 object-cover object-center"
      />
      {/* Contrast: a steady dark veil, deeper behind the text, easing into the page ground below. */}
      <div aria-hidden className="hero-veil absolute inset-0 -z-10" />

      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-6 pb-16 pt-[calc(96px+4vh)] text-center">
        <h1
          id="hero-title"
          className="hero-rise max-w-[18ch] text-balance text-4xl font-medium leading-[1.06] tracking-[-0.035em] text-white sm:text-5xl lg:max-w-[20ch] lg:text-7xl"
        >
          {t.heroTitle}
        </h1>
        <p className="hero-rise mt-6 max-w-xl text-pretty text-lg leading-relaxed text-white" style={{ "--d": "80ms" } as CSSProperties}>
          {t.heroBody}
        </p>
      </div>
    </section>
  );
}
