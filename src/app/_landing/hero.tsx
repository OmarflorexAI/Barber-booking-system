import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import type { SectionProps } from "./types";
import { CONTACT_ID, focusRing } from "./ui";

/** Four small line icons for the strip, on the same 24px grid and 1.5px stroke as icons.tsx. */
function StepIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="h-6 w-6 shrink-0"
    >
      {children}
    </svg>
  );
}

const stepIcons = [
  // A link.
  <StepIcon key="link">
    <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />
  </StepIcon>,
  // A calendar with a check.
  <StepIcon key="book">
    <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
    <path d="M3.5 10h17M8 3v4M16 3v4M9 15l2 2 4-4" />
  </StepIcon>,
  // A bell.
  <StepIcon key="alert">
    <path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15z" />
    <path d="M10 21a2.2 2.2 0 0 0 4 0" />
  </StepIcon>,
  // A day column of three bookings.
  <StepIcon key="day">
    <rect x="3.5" y="4" width="17" height="16" rx="3" />
    <path d="M8 9h8M8 12.5h8M8 16h5" />
  </StepIcon>,
];

/**
 * The first view: a full-bleed photo of the shop (the same licensed Unsplash picture the
 * pricing band uses, darkened for contrast), the promise, one red button and the Owner's four
 * steps in a slim glass strip. No phone and no screenshot here: the product screens come later
 * in How it works. The text rises in once on load (.hero-rise: opacity and translate only).
 */
export function Hero({ t }: SectionProps) {
  return (
    <section
      id="top"
      aria-labelledby="hero-title"
      className="relative isolate flex min-h-[88svh] flex-col overflow-hidden bg-black md:min-h-[80vh]"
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

      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-6 pb-8 pt-[calc(88px+4vh)] text-center">
        <h1
          id="hero-title"
          className="hero-rise max-w-[18ch] text-balance text-4xl font-medium leading-[1.06] tracking-[-0.035em] text-white sm:text-5xl lg:max-w-[20ch] lg:text-7xl"
        >
          {t.heroTitle}
        </h1>
        <p className="hero-rise mt-6 max-w-xl text-pretty text-lg leading-relaxed text-white/90" style={{ "--d": "80ms" } as CSSProperties}>
          {t.heroBody}
        </p>
        <div className="hero-rise mt-9 flex flex-col items-center gap-x-6 gap-y-2 sm:flex-row" style={{ "--d": "160ms" } as CSSProperties}>
          <a href={`#${CONTACT_ID}`} className={`hero-cta group inline-flex min-h-12 items-center justify-center gap-2.5 rounded-full px-7 text-base font-semibold text-white ${focusRing}`}>
            {t.heroCta}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </a>
          <a href="#how" className={`nav-link inline-flex min-h-11 items-center text-sm font-medium text-white ${focusRing}`}>
            <span className="nav-link-label">{t.heroHow}</span>
          </a>
        </div>
      </div>

      <div className="relative mx-auto w-full max-w-5xl px-4 pb-6 sm:px-6 sm:pb-8">
        <ol aria-label={t.heroStepsLabel} className="hero-glass hero-rise grid grid-cols-2 gap-px overflow-hidden rounded-2xl sm:grid-cols-4" style={{ "--d": "240ms" } as CSSProperties}>
          {t.heroSteps.map((label, i) => (
            <li key={label} className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm font-medium leading-tight text-white sm:justify-center sm:px-3">
              {stepIcons[i]}
              <span>{label}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
