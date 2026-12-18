"use client";

import { useEffect, useRef, useState } from "react";

// The teal ¶ square at the top left of the dashboard, video portal and budget portal.
// A click opens a menu to jump between the three.
const ICONS: Record<string, React.ReactNode> = {
  dashboard: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="9" /><rect x="13.5" y="3.5" width="7" height="5" /><rect x="13.5" y="11.5" width="7" height="9" /><rect x="3.5" y="15.5" width="7" height="5" /></svg>,
  videos: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8.5" /><circle cx="11" cy="6.6" r="1.8" /><circle cx="6.8" cy="9.7" r="1.8" /><circle cx="15.2" cy="9.7" r="1.8" /><circle cx="8.4" cy="14.6" r="1.8" /><circle cx="13.6" cy="14.6" r="1.8" /><path d="M11 19.5h10.5v-3h-4.2" /></svg>,
  budgets: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="2.5" width="15" height="19" rx="1.5" /><rect x="7.5" y="5.5" width="9" height="4" /><path d="M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01M16 17h.01" strokeWidth="2.4" /></svg>,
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
