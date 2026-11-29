import Link from "next/link";
import { Wordmark } from "@/components/brand/logo";
import type { SectionProps } from "./types";
import { focusRing } from "./ui";

/**
 * A small floating glass bar (rim, glint and glass layers, see the `.nav-*` rules in globals.css,
 * shared with the Client pages): the wordmark on the left and one "Log in" link on the right.
 * No section links, no sign-up, no menu. It sticks to the top and the hero is pulled up under it.
 * Static: nothing here needs the browser.
 */
export function Nav({ t }: SectionProps) {
  return (
    <header id="main-header" className="landing-nav sticky top-0 z-40 h-20 w-full">
      <div className="mx-auto max-w-5xl px-3 pt-3 md:px-2">
        <div className="nav-bar relative h-16">
          <span aria-hidden="true" className="nav-shadow">
            <span />
          </span>
          <span aria-hidden="true" className="nav-rim" />
          <span aria-hidden="true" className="nav-glint" />
          <span aria-hidden="true" className="nav-glass" />
          <div className="relative flex h-full items-center justify-between gap-2 pl-4 pr-2.5 md:pl-[7px] md:pr-[13px]">
            <div className="nav-start">
              <Link href="/" className={`flex min-h-11 items-center rounded-full px-1.5 ${focusRing}`}>
                <Wordmark />
              </Link>
            </div>
            <div className="nav-end">
              <Link
                href="/login"
                prefetch={false}
                className={`nav-link inline-flex min-h-11 items-center rounded-full px-3 text-sm text-muted-foreground ${focusRing}`}
              >
                <span className="nav-link-label">{t.navLogin}</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
