"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

export type SelectOption<V extends string | number> = { value: V; label: string };

type Props<V extends string | number> = {
  value: V;
  options: readonly SelectOption<V>[];
  onChange: (value: V) => void;
  /** Rendered as a hidden input so forms that read FormData still get the value. */
  name?: string;
  id?: string;
  "aria-labelledby": string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  disabled?: boolean;
  /** Times and durations: Geist Mono, tabular figures, on the trigger and in the list. */
  mono?: boolean;
  className?: string;
};

const GAP = 6; // between the trigger and the menu
const EDGE = 8; // the menu keeps this far from the viewport's edges
const MAX_H = 320;
const TYPEAHEAD_MS = 600;

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The staff app's one dropdown: a field-styled trigger and an iOS-style floating list (glass,
 * rim, depth, a check on the chosen row). A select-only combobox (WAI-ARIA APG): focus stays on
 * the trigger, the list follows aria-activedescendant. The list is a manual popover, so it sits
 * in the top layer above a modal <dialog> and is never clipped by the sheet it lives in.
 */
export function Select<V extends string | number>({
  value,
  options,
  onChange,
  name,
  id,
  "aria-labelledby": labelledBy,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  disabled,
  mono,
  className = "",
}: Props<V>) {
  const autoId = useId();
  const triggerId = id ?? `sel-${autoId}`;
  const listId = `${triggerId}-list`;
  const optId = (i: number) => `${triggerId}-opt-${i}`;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const typed = useRef({ text: "", at: 0 });

  const selected = options.findIndex((o) => o.value === value);
  const current = selected >= 0 ? options[selected] : undefined;

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus({ preventScroll: true });
  }, []);

  const openAt = (i: number) => {
    if (disabled) return;
    setActive(i >= 0 ? i : Math.max(0, selected));
    setOpen(true);
  };

  const pick = (i: number) => {
    const o = options[i];
    if (o && o.value !== value) onChange(o.value);
    close();
  };

  /* Place the menu under the trigger, or above it when there's more room there. */
  const place = useCallback(() => {
    const list = listRef.current;
    const trigger = triggerRef.current;
    if (!list || !trigger) return;
    const r = trigger.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const below = vh - r.bottom - GAP - EDGE;
    const above = r.top - GAP - EDGE;
    const natural = Math.min(list.scrollHeight, MAX_H);
    const up = below < natural && above > below;
    const room = Math.max(120, up ? above : below);
    const width = Math.min(Math.max(r.width, 176), vw - EDGE * 2);
    const left = Math.min(Math.max(EDGE, r.left), vw - EDGE - width);
    list.style.width = `${width}px`;
    list.style.left = `${left}px`;
    list.style.maxHeight = `${Math.min(MAX_H, room)}px`;
    if (up) {
      list.style.top = "auto";
      list.style.bottom = `${vh - r.top + GAP}px`;
    } else {
      list.style.bottom = "auto";
      list.style.top = `${r.bottom + GAP}px`;
    }
    list.dataset.side = up ? "top" : "bottom";
  }, []);

  /* Show / hide the popover, with the fade-and-scale in both directions. */
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (open) {
      if (list.showPopover) {
        if (!list.matches(":popover-open")) list.showPopover();
      } else list.style.display = "block";
      place();
      // The chosen option starts in the middle of the list.
      const opt = list.children[Math.max(0, selected)] as HTMLElement | undefined;
      if (opt) list.scrollTop = opt.offsetTop - list.clientHeight / 2 + opt.offsetHeight / 2;
      const raf = requestAnimationFrame(() => list.setAttribute("data-open", ""));
      return () => cancelAnimationFrame(raf);
    }
    list.removeAttribute("data-open");
    const hide = () => {
      if (list.hasAttribute("data-open")) return;
      if (list.hidePopover) {
        if (list.matches(":popover-open")) list.hidePopover();
      } else list.style.display = "none";
    };
    if (reducedMotion()) {
      hide();
      return;
    }
    const t = window.setTimeout(hide, 160);
    return () => window.clearTimeout(t);
    // `selected` is read on open only; the list stays where the user scrolled it after that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, place]);

  /* While open: follow the trigger on scroll and resize; a press outside closes the menu and is
     swallowed (the way a native select behaves), so it doesn't also close the sheet behind. */
  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) => t instanceof Node && (triggerRef.current?.contains(t) || listRef.current?.contains(t));
    const onDown = (e: PointerEvent) => {
      if (inside(e.target)) return;
      close(false);
      const eat = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      const stop = () => document.removeEventListener("click", eat, true);
      document.addEventListener("click", eat, { capture: true, once: true });
      // No click follows a drag or a scroll: stop waiting at the next press, or soon anyway.
      document.addEventListener("pointerdown", stop, { capture: true, once: true });
      window.setTimeout(stop, 1000);
    };
    const onMove = (e: Event) => {
      if (e.target instanceof Node && listRef.current?.contains(e.target)) return;
      place();
    };
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open, close, place]);

  /* Keep the active row in view while the keyboard moves it. */
  useEffect(() => {
    const list = listRef.current;
    if (!open || !list || active < 0) return;
    const opt = list.children[active] as HTMLElement | undefined;
    if (!opt) return;
    const pad = 6;
    if (opt.offsetTop < list.scrollTop + pad) list.scrollTop = opt.offsetTop - pad;
    else if (opt.offsetTop + opt.offsetHeight > list.scrollTop + list.clientHeight - pad) {
      list.scrollTop = opt.offsetTop + opt.offsetHeight - list.clientHeight + pad;
    }
  }, [active, open]);

  const typeahead = (ch: string) => {
    const now = Date.now();
    const t = typed.current;
    t.text = now - t.at > TYPEAHEAD_MS ? ch : t.text + ch;
    t.at = now;
    const q = fold(t.text);
    const from = open ? active : selected;
    // Repeating one letter cycles through the options that start with it.
    const cycling = q.length > 1 && [...q].every((c) => c === q[0]);
    const needle = cycling ? q[0]! : q;
    const start = cycling || q.length === 1 ? from + 1 : Math.max(0, from);
    for (let k = 0; k < options.length; k++) {
      const i = (start + k) % options.length;
      if (fold(options[i]!.label).startsWith(needle)) return i;
    }
    return -1;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const last = options.length - 1;
    const key = e.key;
    if (!open) {
      if (key === "ArrowDown" || key === "ArrowUp" || key === "Enter" || key === " ") {
        e.preventDefault();
        openAt(selected);
      } else if (key === "Home" || key === "End") {
        e.preventDefault();
        openAt(key === "Home" ? 0 : last);
      } else if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && key !== " ") {
        const i = typeahead(key);
        if (i >= 0) openAt(i);
      }
      return;
    }
    switch (key) {
      case "ArrowDown":
        e.preventDefault();
        setActive((a) => Math.min(last, a + 1));
        return;
      case "ArrowUp":
        e.preventDefault();
        setActive((a) => Math.max(0, a - 1));
        return;
      case "PageDown":
        e.preventDefault();
        setActive((a) => Math.min(last, a + 10));
        return;
      case "PageUp":
        e.preventDefault();
        setActive((a) => Math.max(0, a - 10));
        return;
      case "Home":
        e.preventDefault();
        setActive(0);
        return;
      case "End":
        e.preventDefault();
        setActive(last);
        return;
      case "Enter":
        e.preventDefault();
        pick(active);
        return;
      case "Escape":
        // Close the menu only, not the sheet it sits in.
        e.preventDefault();
        e.stopPropagation();
        close();
        return;
      case "Tab":
        close(false);
        return;
    }
    if (key === " " && Date.now() - typed.current.at > TYPEAHEAD_MS) {
      e.preventDefault();
      pick(active);
      return;
    }
    if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const i = typeahead(key);
      if (i >= 0) setActive(i);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        aria-activedescendant={open && active >= 0 ? optId(active) : undefined}
        disabled={disabled}
        onClick={() => (open ? close() : openAt(selected))}
        onKeyDown={onKeyDown}
        className={`field sel-trigger flex items-center justify-between gap-2 text-left disabled:opacity-50 ${mono ? "font-mono tabular-nums" : ""} ${className}`}
      >
        <span className="min-w-0 truncate">{current?.label ?? ""}</span>
        <ChevronsIcon />
      </button>
      {name !== undefined && <input type="hidden" name={name} value={String(value)} />}
      <ul
        ref={listRef}
        id={listId}
        role="listbox"
        aria-labelledby={labelledBy}
        popover="manual"
        className={`sel-menu ${mono ? "font-mono tabular-nums" : ""}`}
        // Keep focus on the trigger (aria-activedescendant drives the list).
        onPointerDown={(e) => e.preventDefault()}
      >
        {options.map((o, i) => (
          <li
            key={String(o.value)}
            id={optId(i)}
            role="option"
            aria-selected={i === selected}
            data-active={open && i === active ? "" : undefined}
            className="sel-opt"
            onPointerMove={(e) => {
              if (e.pointerType === "mouse" && i !== active) setActive(i);
            }}
            onClick={() => pick(i)}
          >
            <CheckIcon />
            <span className="min-w-0 truncate">{o.label}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function ChevronsIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      <path d="m8 9.5 4-4 4 4M8 14.5l4 4 4-4" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="sel-check h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}
