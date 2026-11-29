"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The barber-red live dot (the next free time is a live signal). Its ring pulses only while it is
 * on screen; under reduced motion it sits still (.landing-live in globals.css).
 */
export function LiveDot({ className = "h-2 w-2" }: { className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <span ref={ref} aria-hidden className={`landing-live block shrink-0 rounded-full bg-barber ${on ? "is-on" : ""} ${className}`} />;
}
