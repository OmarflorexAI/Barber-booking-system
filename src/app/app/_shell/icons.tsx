import type { NavKey } from "./staff";

/*
 * The shell's 24px line icons (DESIGN.md → "Shape, icons and motion in the app"): one 1.5px
 * round-capped stroke. `filled` is the active tab's version: the main shape filled with ink
 * and its inner marks cut out in the bar's --surface tone.
 */
const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  focusable: false,
};

// The cut-out tone: the bar's --surface, or whatever the row sets in --icon-cut.
const cut = { stroke: "var(--icon-cut, var(--surface))" };

export function NavIcon({ name, filled = false, className = "h-6 w-6" }: { name: NavKey | "admin"; filled?: boolean; className?: string }) {
  const fill = filled ? "currentColor" : "none";
  switch (name) {
    case "today":
      // A house: Home.
      return (
        <svg {...base} className={className}>
          <path d="M4.5 10.5 12 4l7.5 6.5V19a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1Z" fill={fill} />
          <path d="M10 20v-5h4v5" {...(filled ? cut : {})} />
        </svg>
      );
    case "bookings":
      // A calendar page.
      return (
        <svg {...base} className={className}>
          <rect x="3.75" y="5" width="16.5" height="15.25" rx="2.5" fill={fill} />
          <path d="M8 3v4M16 3v4" />
          <path d="M3.75 10h16.5" {...(filled ? cut : {})} />
          <path d="M8 14h3" {...(filled ? cut : {})} />
        </svg>
      );
    case "clients":
      // Two people.
      return (
        <svg {...base} className={className}>
          <circle cx="9" cy="8.5" r="3.25" fill={fill} />
          <path d="M3.5 19.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5Z" fill={fill} />
          <path d="M15.5 5.5a3 3 0 0 1 0 6M17.5 14.75c1.8.5 3 2 3 4.75" />
        </svg>
      );
    case "services":
      // A price tag.
      return (
        <svg {...base} className={className}>
          <path d="M3.75 12.4V5.5a1.75 1.75 0 0 1 1.75-1.75h6.9a1.75 1.75 0 0 1 1.24.51l7.1 7.1a1.75 1.75 0 0 1 0 2.48l-6.9 6.9a1.75 1.75 0 0 1-2.48 0l-7.1-7.1a1.75 1.75 0 0 1-.51-1.24Z" fill={fill} />
          <circle cx="8.25" cy="8.25" r="1.1" {...(filled ? { ...cut, fill: "var(--icon-cut, var(--surface))" } : {})} />
        </svg>
      );
    case "profile":
      // A person in a circle.
      return (
        <svg {...base} className={className}>
          <circle cx="12" cy="12" r="8.5" fill={fill} />
          <circle cx="12" cy="10" r="2.75" {...(filled ? cut : {})} />
          <path d="M6.9 17.8c1-2.2 2.9-3.3 5.1-3.3s4.1 1.1 5.1 3.3" {...(filled ? cut : {})} />
        </svg>
      );
    case "admin":
      // A shield.
      return (
        <svg {...base} className={className}>
          <path d="M12 3.5 5 6v5.5c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6Z" fill={fill} />
        </svg>
      );
  }
}

/** The chevron that marks a row as a link to another page. */
export function ChevronIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}
