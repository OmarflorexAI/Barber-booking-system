"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * The Clients search box. Typing waits 300 ms, then writes ?q= into the URL (replace, so Back
 * doesn't step through every letter) and the server page re-renders with the matches. The
 * Blocked filter is kept.
 */
export function ClientSearch({ initial, blockedOnly, label, placeholder }: { initial: string; blockedOnly: boolean; label: string; placeholder: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const last = useRef(initial);

  useEffect(() => {
    const q = value.trim();
    if (q === last.current.trim()) return;
    const id = setTimeout(() => {
      last.current = value;
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (blockedOnly) params.set("filter", "blocked");
      const qs = params.toString();
      router.replace(qs ? `/app/clients?${qs}` : "/app/clients", { scroll: false });
    }, 300);
    return () => clearTimeout(id);
  }, [value, blockedOnly, router]);

  return (
    <div className="relative">
      <label htmlFor="client-search" className="sr-only">
        {label}
      </label>
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted"
      >
        <circle cx="11" cy="11" r="6.5" />
        <path d="m20 20-4.2-4.2" />
      </svg>
      <input
        id="client-search"
        name="q"
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        className="field pl-12"
        placeholder={placeholder}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
    </div>
  );
}
