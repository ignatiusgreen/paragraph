"use client";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import type { ViewId } from "./types";

type Step = { title: string; body: string; view?: ViewId; target?: string; only?: "edit" | "full" };

const STEPS: Step[] = [
  { title: "Welcome to the budget", body: "A quick tour of how this budget works. It takes about a minute, and you can leave any time." },
  { title: "Move around", body: "These take you to each part of the budget. Everything you change saves by itself.", target: ".pb-rail, .pb-mobnav" },
  { title: "Overview", body: "The grand total and where the money goes, at a glance. Click an account to jump to its lines.", view: "overview", target: ".pb-main .pb-page" },
  { title: "Schedule", body: "Phases, shoot days, crew and milestones by week. Drag a bar to move it, or drag its end to change its length. Click an empty week to add 5 shoot days, and hover a week for − and + to change it. Milestones move with their phase.", view: "schedule", target: ".pb-gantt-wrap" },
  { title: "Globals", body: "Named numbers like EDIT_WEEKS or SHOOTVIS_DAYS. The ones from the schedule can be typed here too, and the schedule changes to match. Add your own for rates and percentages.", view: "globals", target: ".pb-main .pb-grid" },
  { title: "Budget detail", body: "Every line, account by account. A line's total is # × X × rate. Put a global name in # (like EDIT_WEEKS) and the line follows the schedule. Search finds any account or line.", view: "detail", target: ".pb-main .pb-page" },
  { title: "Top sheet", body: "The summary by account, with fees and the grand total, the way it prints.", view: "topsheet", target: ".pb-main .pb-page" },
  { title: "Finance plan", body: "Money secured and money pending, so you can see the gap to close.", view: "finance", target: ".pb-main .pb-page" },
  { title: "Project info", body: "Title, people and formats. These fill the title block on the PDF.", view: "info", target: ".pb-main .pb-page" },
  { title: "Versions", body: "Save a snapshot of the budget, like \"v.5 SUBMITTED\", and bring it back later.", view: "versions", target: ".pb-main .pb-page" },
  { title: "Saving and undo", body: "This shows when your changes were saved. Undo and redo are beside it, or press ⌘Z and ⇧⌘Z.", target: "[data-tour=save]", only: "edit" },
  { title: "Share", body: "Share this budget with someone outside the dashboard. Pick Can view or Can edit. They sign in here with a code sent to their email.", target: "[data-tour=share]", only: "full" },
  { title: "Export PDF", body: "Make a PDF of the top sheet, the detail and more, ready to send.", target: "[data-tour=export]" },
  { title: "That's it", body: "You can take this tour again any time with the ? button.", view: "overview" },
];

const KEY = "pb-tour-seen-v1";

/** Shows the tour the first time someone opens a budget, and again when asked. */
export function useTour() {
  const [open, setOpen] = useState(false);
  useEffect(() => { try { if (!localStorage.getItem(KEY)) setOpen(true); } catch { /* private mode */ } }, []);
  const close = useCallback(() => { setOpen(false); try { localStorage.setItem(KEY, "1"); } catch { /* ignore */ } }, []);
  return { open, start: () => setOpen(true), close };
}

export default function Tour({ access, go, onClose }: { access: "full" | "edit" | "view"; go: (v: ViewId) => void; onClose: () => void }) {
  const steps = STEPS.filter((s) => !s.only || (s.only === "edit" ? access !== "view" : access === "full"));
  const [i, setI] = useState(0);
  const [box, setBox] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const step = steps[i];

  useEffect(() => { if (step.view) go(step.view); }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  // Find what this step points at, and keep the highlight on it as the page moves.
  useLayoutEffect(() => {
    let raf = 0;
    const measure = () => {
      // The first match that is showing (the rail is hidden on phones, where the row of buttons takes its place).
      const el = step.target ? ([...document.querySelectorAll(step.target)] as HTMLElement[]).find((x) => x.getClientRects().length && x.getBoundingClientRect().width > 0) ?? null : null;
      if (!el) return setBox(null);
      const r = el.getBoundingClientRect();
      const pad = 6, top = Math.max(8, r.top - pad), bottom = Math.min(window.innerHeight - 8, r.bottom + pad);
      if (bottom - top < 20 || r.width === 0) return setBox(null);
      setBox({ top, left: Math.max(8, r.left - pad), width: Math.min(window.innerWidth - 16, r.width + pad * 2), height: bottom - top });
    };
    const later = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure); };
    const t = setTimeout(measure, 60);
    measure();
    window.addEventListener("resize", later); window.addEventListener("scroll", later, true);
    return () => { clearTimeout(t); cancelAnimationFrame(raf); window.removeEventListener("resize", later); window.removeEventListener("scroll", later, true); };
  }, [i, step.target]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setI((n) => Math.min(steps.length - 1, n + 1));
      if (e.key === "ArrowLeft") setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, steps.length]);

  const last = i === steps.length - 1;
  return (
    <div className="pb-tour" role="dialog" aria-modal="true" aria-labelledby="pb-tour-title">
      {box ? <div className="pb-tour-hole" style={box} /> : <div className="pb-tour-dim" />}
      <div className={`pb-tour-card ${box ? "side" : "center"}`}>
        <div className="pb-tour-count">{i + 1} of {steps.length}</div>
        <h2 id="pb-tour-title">{step.title}</h2>
        <p>{step.body}</p>
        <div className="pb-tour-dots" aria-hidden="true">{steps.map((_, n) => <i key={n} className={n === i ? "on" : ""} />)}</div>
        <div className="pb-tour-btns">
          {!last ? <button className="pb-btn ghost" onClick={onClose}>Skip tour</button> : <span />}
          <span style={{ flex: 1 }} />
          {i > 0 ? <button className="pb-btn" onClick={() => setI(i - 1)}>Back</button> : null}
          <button className="pb-btn dark" autoFocus onClick={() => (last ? onClose() : setI(i + 1))}>{i === 0 ? "Start the tour" : last ? "Done" : "Next"}</button>
        </div>
      </div>
    </div>
  );
}
