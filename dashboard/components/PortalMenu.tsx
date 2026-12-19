"use client";

import { useEffect, useRef, useState } from "react";
import { Glyph } from "@/components/Icon";

// The teal ¶ square at the top left of the dashboard, video portal and budget portal.
// A click opens a menu to jump between the three.
const ICONS: Record<string, React.ReactNode> = {
  dashboard: <Glyph name="dashboard" />,
  videos: <Glyph name="videos" />,
  budgets: <Glyph name="budgets" />,
};

export const PORTALS = [
  { id: "dashboard", label: "Dashboard", href: "https://dash.paragraphfilms.com/" },
  { id: "videos", label: "Videos", href: "https://vids.paragraphfilms.com/" },
  { id: "budgets", label: "Budgets", href: "https://prodbudget.paragraphfilms.com/" },
] as const;

export function PortalMenu({ current, className = "" }: { current: (typeof PORTALS)[number]["id"]; className?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className={`pm ${className}`} ref={box}>
      <button type="button" className="pm-sq" aria-label="Switch portal" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/pilcrow-white.png" alt="" width={141} height={297} />
      </button>
      {open ? (
        <div className="pm-menu" role="menu">
          {PORTALS.map((p) => (
            <a key={p.id} role="menuitem" href={p.href} className={p.id === current ? "on" : ""} aria-current={p.id === current ? "page" : undefined} aria-label={p.label} title={p.label}>{ICONS[p.id]}</a>
          ))}
        </div>
      ) : null}
    </div>
  );
}
