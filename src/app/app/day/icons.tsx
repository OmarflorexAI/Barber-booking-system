/* 24px line icons in the app's one stroke (1.5px, round caps). */
type P = { className?: string };

function Svg({ className, children }: P & { children: React.ReactNode }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {children}
    </svg>
  );
}

export const PlusIcon = (p: P) => <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>;
export const CheckIcon = (p: P) => <Svg {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>;
export const CloseIcon = (p: P) => <Svg {...p}><path d="M6 6l12 12M18 6L6 18" /></Svg>;
export const ClockIcon = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Svg>
);
export const UserOffIcon = (p: P) => (
  <Svg {...p}>
    <circle cx="10" cy="8" r="3.5" />
    <path d="M3.5 19.5c.8-3.2 3.4-5 6.5-5 1.2 0 2.3.3 3.3.8M16 16l4 4M20 16l-4 4" />
  </Svg>
);
export const PhoneIcon = (p: P) => (
  <Svg {...p}>
    <path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16.5 16.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2z" />
  </Svg>
);
export const ShareIcon = (p: P) => (
  <Svg {...p}>
    <path d="M12 15V3.5M8 7.5l4-4 4 4M5.5 12v6.5a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V12" />
  </Svg>
);
export const CashIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="6.5" width="18" height="11" rx="2" />
    <circle cx="12" cy="12" r="2.25" />
    <path d="M6.5 9.5v.01M17.5 14.5v.01" />
  </Svg>
);
/** A card with its stripe. */
export const CardIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="5.5" width="18" height="13" rx="2" />
    <path d="M3 10h18M7 15h3" />
  </Svg>
);
/** Zelle as a plain "Z" in a rounded square: a generic mark, not the Zelle logo. */
export const ZelleIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
    <path d="M8.5 8.5h7l-7 7h7" />
  </Svg>
);
export const CalendarIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
    <path d="M3.5 9.5h17M8 3v4M16 3v4" />
  </Svg>
);
/** Rising bars on a baseline (the Day summary). */
export const ChartIcon = (p: P) => (
  <Svg {...p}>
    <path d="M4 20h16M7 16.5V13M12 16.5V9.5M17 16.5V5.5" />
  </Svg>
);

/** A Barber's face: their photo, or their initials on the lit disc. Decorative (the name sits beside it). */
export function BarberFace({ name, photoUrl, className = "size-9 text-xs" }: { name: string; photoUrl: string | null; className?: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center overflow-hidden rounded-full ${photoUrl ? "c-avatar-photo" : "c-avatar"} ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a Shop's own upload, any host */}
      {photoUrl ? <img src={photoUrl} alt="" className="size-full object-cover" /> : initials}
    </span>
  );
}

export const ArrowLeftIcon = (p: P) => <Svg {...p}><path d="M19 12H5M11 6l-6 6 6 6" /></Svg>;
export const PencilIcon = (p: P) => <Svg {...p}><path d="M4.5 19.5l1-4L16 5l3 3-10.5 10.5-4 1zM14 7l3 3" /></Svg>;
