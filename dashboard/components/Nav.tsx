"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

export const SECTIONS = [
  { key: "todos", href: "/todos", label: "To-dos" },
  { key: "schedule", href: "/schedule", label: "Schedule" },
  { sep: true },
  { key: "clients", href: "/clients", label: "Branded" },
  { key: "documentary", href: "/documentary", label: "Doc" },
  { key: "narrative", href: "/narrative", label: "Narrative" },
  { key: "architecture", href: "/architecture", label: "Architecture" },
  { key: "ventures", href: "/ventures", label: "Ventures" },
  { sep: true },
  { key: "bizdev", href: "/bizdev", label: "New Biz" },
  { key: "ops", href: "/ops", label: "Ops" },
  { key: "finance", href: "/finance", label: "Finance" },
  { key: "gear", href: "/gear", label: "Gear" },
  { key: "notebook", href: "/notebook", label: "Notebook" },
] as const;

export function NavLinks({ counts = {} }: { counts?: Record<string, number> }) {
  const path = usePathname();
  return (
    <>
      {SECTIONS.map((s, i) =>
        "sep" in s ? <div key={i} className="nav-sep" /> : (
          <Link key={s.href} href={s.href} className="navlink" aria-current={path.startsWith(s.href) ? "page" : undefined}>
            {s.label}
            {counts[s.key] ? <span className="count">{counts[s.key]}</span> : null}
          </Link>
        ),
      )}
    </>
  );
}

/** The signed-in person's name as a button; it opens a small menu with Settings and Sign out. */
export function UserMenu({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const path = usePathname();
  // Close when moving to another page, clicking elsewhere, or pressing Escape.
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); box.current?.querySelector("button")?.focus(); } };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="usermenu" ref={box}>
      <button type="button" className="usermenu-btn" aria-haspopup="true" aria-expanded={open} aria-controls="usermenu-list" onClick={() => setOpen((v) => !v)}
        aria-current={path.startsWith("/settings") ? "page" : undefined}>
        {name}<span aria-hidden="true" className="usermenu-caret">▾</span>
      </button>
      {open ? (
        <div className="usermenu-list" id="usermenu-list">
          <Link href="/settings" onClick={() => setOpen(false)} aria-current={path.startsWith("/settings") ? "page" : undefined}>Settings</Link>
          <form action="/auth/signout" method="post"><button type="submit">Sign out</button></form>
        </div>
      ) : null}
    </div>
  );
}

/** The phone menu's tiles, two to a row: the project sections in colour, then the rest. */
const MOBILE_GROUPS: { href: string; label: string; tone?: string; key?: string }[][] = [
  [
    { href: "/schedule", label: "Schedule", tone: "t-schedule" }, { href: "/clients", label: "Branded", tone: "t-branded" },
    { href: "/documentary", label: "Documentary", tone: "t-doc" }, { href: "/narrative", label: "Narrative", tone: "t-narrative" },
    { href: "/architecture", label: "Architecture", tone: "t-arch" }, { href: "/ventures", label: "Ventures", tone: "t-ventures" },
  ],
  // The ones used most sit on the right, under the thumb of a right hand.
  [{ href: "/ops", label: "Operations" }, { href: "/bizdev", label: "New Biz" }, { href: "/gear", label: "Gear" }, { href: "/finance", label: "Finance" }],
  [{ href: "/notebook", label: "Notebook" }, { href: "/todos", label: "To Dos", key: "todos" }],
];

/** Phones: a three-line button at the top right that opens every section, plus Settings and Sign out. */
export function MobileMenu({ counts = {}, name }: { counts?: Record<string, number>; name: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); box.current?.querySelector("button")?.focus(); } };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  const current = (href: string) => (path.startsWith(href) ? "page" as const : undefined);
  return (
    <div className="mobilemenu" ref={box}>
      <button type="button" className="mobilemenu-btn" aria-label={open ? "Close menu" : "Open menu"} aria-haspopup="true" aria-expanded={open} aria-controls="mobilemenu-list" onClick={() => setOpen((v) => !v)}>
        <span aria-hidden="true" className={`burger${open ? " open" : ""}`}><i /><i /><i /></span>
      </button>
      {open ? (
        <nav className="mobilemenu-list" id="mobilemenu-list" aria-label="Sections">
          {MOBILE_GROUPS.map((group, g) => (
            <div className="mm-group" key={g}>
              {group.map((item) => (
                <Link key={item.href} href={item.href} className={`mm-tile${item.tone ? ` ${item.tone}` : ""}`} aria-current={current(item.href)} onClick={() => setOpen(false)}>
                  {item.label}{item.key && counts[item.key] ? <span className="count">{counts[item.key]}</span> : null}
                </Link>
              ))}
            </div>
          ))}
          <div className="mm-group">
            <form action="/auth/signout" method="post"><button type="submit" className="mm-tile quiet">Sign out<span className="who">{name}</span></button></form>
            <Link href="/settings" className="mm-tile" aria-current={current("/settings")} onClick={() => setOpen(false)}>Settings</Link>
          </div>
        </nav>
      ) : null}
    </div>
  );
}
