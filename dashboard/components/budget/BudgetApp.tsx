"use client";
import Link from "next/link";
import { PortalMenu } from "@/components/PortalMenu";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { produce } from "immer";
import { createPortal } from "react-dom";
import { archiveBudget, duplicateBudget, saveBudget } from "@/app/budget/actions";
import { type BudgetDoc, calcBudget, money } from "@/lib/budget/model";
import { Icon } from "./icons";
import DetailView from "./DetailView";
import ScheduleView from "./ScheduleView";
import { FinanceView, GlobalsView, InfoView, OverviewView, TopsheetView, VersionsView } from "./OtherViews";
import ExportDialog from "./ExportDialog";
import ShareDialog from "./ShareDialog";
import Tour, { useTour } from "./Tour";

import type { Update, ViewId } from "./types";

const VIEWS = [
  { id: "overview", label: "Overview", icon: "home" },
  { id: "schedule", label: "Schedule", icon: "calendar" },
  { id: "globals", label: "Globals", icon: "globe" },
  { id: "detail", label: "Budget detail", icon: "list" },
  { id: "topsheet", label: "Top sheet", icon: "sigma" },
  { id: "finance", label: "Finance plan", icon: "coins" },
  { id: "info", label: "Project info", icon: "info" },
  { id: "versions", label: "Versions", icon: "history" },
] as const satisfies readonly { id: ViewId; label: string; icon: string }[];

export default function BudgetApp({ id, initial, savedAt, archived, portals = true, access = "full" }: { id: string; initial: BudgetDoc; savedAt: string; archived: boolean; portals?: boolean; access?: "full" | "edit" | "view" }) {
  const readOnly = access === "view";
  const [doc, setDoc] = useState<BudgetDoc>(initial);
  const [view, setView] = useState<ViewId>("overview");
  const [status, setStatus] = useState<{ kind: "saved" | "dirty" | "saving" | "error"; at?: string; msg?: string }>({ kind: "saved", at: savedAt });
  const [exportOpen, setExportOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const tour = useTour();
  const [focusAcct, setFocusAcct] = useState<string | null>(null);
  const past = useRef<BudgetDoc[]>([]);
  const future = useRef<BudgetDoc[]>([]);
  const lastPush = useRef(0);
  const [, force] = useState(0);
  const [pending, start] = useTransition();

  // View from the URL (?view=schedule) so a link or reload lands on the same page.
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("view") as ViewId | null;
    if (v && VIEWS.some((x) => x.id === v)) setView(v);
  }, []);
  const go = useCallback((v: ViewId, acct?: string) => {
    setView(v);
    if (acct) setFocusAcct(acct);
    const u = new URL(window.location.href);
    u.searchParams.set("view", v);
    window.history.replaceState(null, "", u);
    window.scrollTo({ top: 0 });
  }, []);

  const docRef = useRef(doc);
  const [, setHist] = useState(0);
  const update: Update = useCallback((fn) => {
    if (readOnly) return;
    const prev = docRef.current;
    const next = produce(prev, fn);
    if (next === prev) return;
    const now = Date.now();
    // Group quick edits (typing, dragging) into one undo step.
    if (now - lastPush.current > 1200) { past.current.push(prev); if (past.current.length > 80) past.current.shift(); future.current = []; }
    lastPush.current = now;
    docRef.current = next;
    setDoc(next);
    setHist(past.current.length);
    setStatus({ kind: "dirty" });
  }, [readOnly]);

  const undo = useCallback(() => {
    const p = past.current.pop();
    if (!p) return;
    future.current.push(docRef.current);
    docRef.current = p; setDoc(p);
    lastPush.current = 0; setStatus({ kind: "dirty" }); force((n) => n + 1);
  }, []);
  const redo = useCallback(() => {
    const f = future.current.pop();
    if (!f) return;
    past.current.push(docRef.current);
    docRef.current = f; setDoc(f);
    lastPush.current = 0; setStatus({ kind: "dirty" }); force((n) => n + 1);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA") && !e.altKey) {
        // Let the field undo its own typing first; Cmd+Alt+Z (or the toolbar) undoes budget-wide.
        return;
      }
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  // Autosave shortly after the last change.
  useEffect(() => {
    if (status.kind !== "dirty") return;
    const t = setTimeout(async () => {
      setStatus({ kind: "saving" });
      const r = await saveBudget(id, docRef.current).catch((e: Error) => ({ ok: false, error: e.message, at: undefined }));
      setStatus((s) => (s.kind === "dirty" ? s : r.ok ? { kind: "saved", at: r.at } : { kind: "error", msg: r.error }));
    }, 900);
    return () => clearTimeout(t);
  }, [doc, status.kind, id]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (status.kind === "dirty" || status.kind === "saving") { e.preventDefault(); } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [status.kind]);

  const calc = useMemo(() => calcBudget(doc), [doc]);
  const props = { doc, calc, update, go, budgetId: id };
  const label = VIEWS.find((v) => v.id === view)!.label;
  const saveText = status.kind === "saved" ? `Saved${status.at ? " " + new Date(status.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : ""}`
    : status.kind === "saving" ? "Saving…" : status.kind === "dirty" ? "Unsaved changes" : `Couldn't save: ${status.msg}`;

  return (
    <div className="pb">
      <aside className="pb-rail" aria-label="Sections">
        {portals ? <PortalMenu current="budgets" className="pb-pm" /> : null}
        <span className="pb-rail-label">Menu</span>
        {VIEWS.slice(0, 6).map((v) => (
          <a key={v.id} href={`?view=${v.id}`} aria-current={view === v.id ? "page" : undefined} onClick={(e) => { e.preventDefault(); go(v.id); }}>
            <Icon name={v.icon} /><span className="pb-tip">{v.label}</span>
          </a>
        ))}
        <span className="pb-rail-label">Settings</span>
        {VIEWS.slice(6).map((v) => (
          <a key={v.id} href={`?view=${v.id}`} aria-current={view === v.id ? "page" : undefined} onClick={(e) => { e.preventDefault(); go(v.id); }}>
            <Icon name={v.icon} /><span className="pb-tip">{v.label}</span>
          </a>
        ))}
        <div className="pb-rail-spacer" />
        <a href="#" onClick={(e) => { e.preventDefault(); tour.start(); }} aria-label="Take the tour"><span className="pb-q">?</span><span className="pb-tip">Take the tour</span></a>
        <Link href="/budget"><Icon name="back" /><span className="pb-tip">All budgets</span></Link>
      </aside>
      <div className="pb-main">
        <header className="pb-top">
          <div className="pb-crumbs">
            <Link href="/budget" className="muted">Budgets</Link>
            <Icon name="chev" />
            <span style={{ maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{doc.meta.title || "Untitled"}</span>
            <Icon name="chev" />
            <b>{label}</b>
          </div>
          <div className="pb-top-spacer" />
          <button className="pb-iconbtn pb-tour-mob" onClick={tour.start} aria-label="Take the tour"><span className="pb-q">?</span></button>
          {readOnly ? <span className="pb-save">View only</span> : <>
          <span data-tour="save" className={`pb-save ${status.kind === "dirty" ? "dirty" : status.kind === "error" ? "err" : ""}`}>{saveText}</span>
          <button className="pb-iconbtn" title="Undo (⌘Z)" onClick={undo} disabled={!past.current.length}><Icon name="undo" /></button>
          <button className="pb-iconbtn" title="Redo (⇧⌘Z)" onClick={redo} disabled={!future.current.length}><Icon name="redo" /></button>
          </>}
          <span className="pb-total-pill"><span>Grand total</span>{money(calc.grand)}</span>
          {access === "full" ? <button className="pb-btn" data-tour="share" onClick={() => setShareOpen(true)}>Share</button> : null}
          {access === "full" ? <Menu items={[
            { label: "Duplicate as Plan B", run: () => start(() => duplicateBudget(id, "(Plan B)")) },
            { label: "Duplicate as a copy", run: () => start(() => duplicateBudget(id, "(copy)")) },
            { label: archived ? "Archived" : "Archive this budget", run: () => { if (!archived) start(() => archiveBudget(id, true)); } },
          ]} disabled={pending} /> : null}
          <button className="pb-btn dark" data-tour="export" onClick={() => setExportOpen(true)}><Icon name="download" /> Export PDF</button>
        </header>
        <nav className="pb-mobnav">
          {VIEWS.map((v) => <button key={v.id} className={`pb-btn sm ${view === v.id ? "dark" : ""}`} onClick={() => go(v.id)}>{v.label}</button>)}
        </nav>
        <fieldset disabled={readOnly} className="pb-fs">
        {view === "overview" && <OverviewView {...props} />}
        {view === "schedule" && <ScheduleView {...props} />}
        {view === "globals" && <GlobalsView {...props} />}
        {view === "detail" && <DetailView {...props} focus={focusAcct} clearFocus={() => setFocusAcct(null)} />}
        {view === "topsheet" && <TopsheetView {...props} />}
        {view === "finance" && <FinanceView {...props} />}
        {view === "info" && <InfoView {...props} />}
        {view === "versions" && <VersionsView {...props} replace={(d) => update((x) => Object.assign(x, structuredClone(d)))} />}
        </fieldset>
      </div>
      {tour.open ? <Tour access={access} go={go} onClose={tour.close} /> : null}
      {shareOpen ? <ShareDialog id={id} onClose={() => setShareOpen(false)} /> : null}
      {exportOpen ? <ExportDialog doc={doc} calc={calc} onClose={() => setExportOpen(false)} /> : null}
    </div>
  );
}

export function Menu({ items, disabled, icon = "dots" }: { items: { label: string; run: () => void; danger?: boolean }[]; disabled?: boolean; icon?: string }) {
  // The list opens in a layer over the page, so rows below (and the scrolling schedule) can't cover or clip it.
  const [open, setOpen] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { const t = e.target as Node; if (!ref.current?.contains(t) && !pop.current?.contains(t)) setOpen(null); };
    const gone = () => setOpen(null);
    document.addEventListener("mousedown", close);
    window.addEventListener("scroll", gone, true);
    window.addEventListener("resize", gone);
    return () => { document.removeEventListener("mousedown", close); window.removeEventListener("scroll", gone, true); window.removeEventListener("resize", gone); };
  }, [open]);
  const toggle = () => {
    if (open) return setOpen(null);
    const r = ref.current!.getBoundingClientRect();
    const right = window.innerWidth - r.right;
    // Open upward near the bottom of the window.
    setOpen(r.bottom + 40 * items.length + 20 > window.innerHeight ? { bottom: window.innerHeight - r.top + 4, right } : { top: r.bottom + 4, right });
  };
  return (
    <div className="pb-menu" ref={ref}>
      <button className="pb-iconbtn" disabled={disabled} onClick={toggle} aria-label="More" aria-expanded={!!open}><Icon name={icon} /></button>
      {open ? createPortal(
        <div className="pb pb-menu-pop" ref={pop} style={{ position: "fixed", top: open.top ?? "auto", bottom: open.bottom ?? "auto", right: open.right, zIndex: 200 }}>
          {items.map((it, i) => it.label === "-" ? <hr key={i} /> : (
            <button key={i} style={it.danger ? { color: "#c43c3c" } : undefined} onClick={() => { setOpen(null); it.run(); }}>{it.label}</button>
          ))}
        </div>, document.body) : null}
    </div>
  );
}
