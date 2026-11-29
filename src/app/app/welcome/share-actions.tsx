"use client";

import { useState } from "react";

type Labels = { copy: string; copied: string; copyFailed: string; share: string; shareText: string };

/** Copy and Share (the phone's share sheet, else copy) for the booking link, one calm status line. */
export function ShareActions({ url, shopName, labels }: { url: string; shopName: string; labels: Labels }) {
  const [status, setStatus] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus(labels.copied);
    } catch {
      setStatus(labels.copyFailed);
    }
  }

  async function share() {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: shopName, text: labels.shareText, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    await copy();
  }

  return (
    <div className="flex flex-col gap-3">
      <p data-testid="welcome-url" className="rounded-md border border-line bg-paper px-4 py-3 font-mono text-base break-all select-all">
        {url}
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button type="button" onClick={share} className="btn-primary">
          {labels.share}
        </button>
        <button type="button" onClick={copy} className="btn-ghost">
          {labels.copy}
        </button>
      </div>
      <p role="status" className="min-h-6 text-sm text-muted">
        {status}
      </p>
    </div>
  );
}
