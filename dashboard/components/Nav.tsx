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

/** A project in a section's menu. */
export type NavProject = { id: string; title: string; kind: string };
/** The sections that hold projects, and the kind of project each holds. */
const SECTION_KIND: Record<string, string> = { clients: "client", documentary: "documentary", narrative: "narrative", architecture: "architecture", ventures: "venture" };

export function NavLinks({ counts = {}, projects = [] }: { counts?: Record<string, number>; projects?: NavProject[] }) {
  const path = usePathname();
  return (
    <>
      {SECTIONS.map((s, i) => {
        if ("sep" in s) return <div key={i} className="nav-sep" />;
        const link = (
          <Link key={s.href} href={s.href} className="navlink" aria-current={path.startsWith(s.href) ? "page" : undefined}>
            {s.label}
            {counts[s.key] ? <span className="count">{counts[s.key]}</span> : null}
          </Link>
        );
        const kind = SECTION_KIND[s.key];
        if (!kind) return link;
        return <SectionMenu key={s.href} link={link} label={s.label} href={s.href} projects={projects.filter((p) => p.kind === kind)} />;
      })}
    </>
  );
}

/**
 * A project section's tab with a menu of its projects. The menu opens on hover or with the small arrow (for touch and
 * keyboards); the tab itself still goes to the section. The nav row scrolls sideways, which would clip a menu inside it,
 * so the menu is placed on the page under the tab instead.
 */
function SectionMenu({ link, label, href, projects }: { link: React.ReactNode; label: string; href: string; projects: NavProject[] }) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const path = usePathname();
  const id = `navmenu-${href.slice(1)}`;
  const show = () => {
    clearTimeout(timer.current);
    const r = box.current?.getBoundingClientRect();
    if (r) setAt({ left: Math.max(8, Math.min(r.left, window.innerWidth - 268)), top: r.bottom });
  };
  const hide = (wait = 160) => { clearTimeout(timer.current); timer.current = setTimeout(() => setAt(null), wait); };
  useEffect(() => setAt(null), [path]);
  useEffect(() => {
    if (!at) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setAt(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setAt(null); box.current?.querySelector<HTMLElement>(".navmenu-caret")?.focus(); } };
    const close = () => setAt(null);
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    window.addEventListener("scroll", close, true); window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close);
    };
  }, [at]);
  return (
    <div className="navmenu" ref={box} onPointerEnter={(e) => { if (e.pointerType === "mouse") show(); }} onPointerLeave={(e) => { if (e.pointerType === "mouse") hide(); }}>
      {link}
      <button type="button" className="navmenu-caret" aria-label={`${label} projects`} aria-haspopup="true" aria-expanded={!!at} aria-controls={id}
        onClick={() => (at ? setAt(null) : show())}>▾</button>
      {at ? (
        <div className="navmenu-list" id={id} style={{ left: at.left, top: at.top }} onMouseEnter={() => clearTimeout(timer.current)}>
          <Link href={href} className="navmenu-all" onClick={() => setAt(null)}>All {label} →</Link>
          {projects.length ? projects.map((p) => (
            <Link key={p.id} href={`/projects/${p.id}`} aria-current={path === `/projects/${p.id}` ? "page" : undefined} onClick={() => setAt(null)}>{p.title}</Link>
          )) : <span className="navmenu-none">No active projects</span>}
        </div>
      ) : null}
    </div>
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
