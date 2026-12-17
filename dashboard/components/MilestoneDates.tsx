"use client";
// The timeline's "Edit dates" window: every milestone (and, if wanted, every task) of a phase in one list, plus a phase
// start and end that spread them out between those two dates, skipping weekends.
import { useMemo, useRef, useState, useTransition } from "react";
import { saveTimelineDates } from "@/app/(app)/actions";
import { PHASE_MILESTONES, phaseTitles, spreadDates } from "@/lib/milestones";
import type { TimelineItem } from "@/lib/types";

type Row = { id: string; kind: "task" | "milestone"; title: string; start: string; end: string | null };
const OTHER = "Other";
const isWeekend = (d: string) => !!d && [0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());

export function MilestoneDates({ items }: { items: TimelineItem[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const phaseOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of Object.keys(PHASE_MILESTONES)) for (const t of phaseTitles(p)) map.set(t, p);
    return (title: string) => map.get(title) ?? OTHER;
  }, []);
  const sorted = useMemo(() => [...items].sort((a, b) => a.start_date.localeCompare(b.start_date) || (a.end_date ?? "").localeCompare(b.end_date ?? "")), [items]);
  const phases = useMemo(() => {
    const seen = [...new Set(sorted.map((i) => phaseOf(i.title)))];
    return seen.length > 1 ? ["All", ...seen] : seen;
  }, [sorted, phaseOf]);

  const fresh = () => Object.fromEntries(sorted.map((i) => [i.id, { id: i.id, kind: i.kind, title: i.title, start: i.start_date, end: i.kind === "task" ? i.end_date ?? i.start_date : null } as Row]));
  const [rows, setRows] = useState<Record<string, Row>>(fresh);
  const [phase, setPhase] = useState(phases.find((p) => p !== "All") ?? "All");
  const [withTasks, setWithTasks] = useState(true);
  const [error, setError] = useState("");
  const [saving, start] = useTransition();

  const shown = sorted.filter((i) => (phase === "All" || phaseOf(i.title) === phase) && (withTasks || i.kind === "milestone")).map((i) => rows[i.id]);
  const first = shown.length ? shown.reduce((m, r) => (r.start < m ? r.start : m), shown[0].start) : "";
  const last = shown.length ? shown.reduce((m, r) => ((r.end ?? r.start) > m ? r.end ?? r.start : m), shown[0].end ?? shown[0].start) : "";
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const open = () => { setRows(fresh()); setFrom(""); setTo(""); setError(""); ref.current?.showModal(); };
  const set = (id: string, patch: Partial<Row>) => setRows((r) => ({ ...r, [id]: { ...r[id], ...patch } }));
  const spread = () => {
    const a = from || first, b = to || last;
    if (!a || !b || b < a) { setError("The phase has to end on or after the day it starts."); return; }
    setError("");
    const out = spreadDates(shown.map((r) => ({ kind: r.kind, start: r.start, end: r.end })), a, b);
    setRows((cur) => {
      const next = { ...cur };
      shown.forEach((r, n) => { next[r.id] = { ...r, start: out[n].start, end: r.kind === "task" ? out[n].end : null }; });
      return next;
    });
  };
  const save = () => {
    const f = new FormData();
    for (const r of shown) { f.set(`d:${r.id}`, r.start); if (r.kind === "task" && r.end) f.set(`e:${r.id}`, r.end); }
    start(async () => {
      const res = await saveTimelineDates(f).catch((e) => ({ error: (e as Error).message }));
      if (res.error) setError(res.error); else ref.current?.close();
    });
  };

  return (
    <>
      <button type="button" className="btn ghost sm g-dates-btn" onClick={open}>Edit dates</button>
      <dialog ref={ref} className="dates-dialog" onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
        <div className="dialog-head">
          <h2>Edit dates</h2>
          <button type="button" aria-label="Close" onClick={() => ref.current?.close()}>×</button>
        </div>
        <div className="dialog-body stack">
          <div className="dates-spread">
            {phases.length > 1 ? (
              <label className="field">Phase
                <select value={phase} onChange={(e) => setPhase(e.target.value)}>{phases.map((p) => <option key={p}>{p}</option>)}</select>
              </label>
            ) : null}
            <label className="field">Phase starts<input type="date" value={from || first} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="field">Phase ends<input type="date" value={to || last} onChange={(e) => setTo(e.target.value)} /></label>
            <button type="button" className="btn sm" onClick={spread}>Spread dates</button>
          </div>
          <label className="row tiny" style={{ gap: 6 }}><input type="checkbox" checked={withTasks} onChange={(e) => setWithTasks(e.target.checked)} /> Include tasks</label>
          <p className="tiny muted">Spread dates places everything below in order between the phase start and end, on weekdays only. Then adjust any date by hand and save.</p>
          <div className="dates-list">
            {shown.map((r) => (
              <div key={r.id} className={`dates-row ${r.kind}`}>
                <span className="dates-title">{r.kind === "milestone" ? <i aria-hidden="true">◆ </i> : null}{r.title}</span>
                <input type="date" aria-label={`${r.title} ${r.kind === "task" ? "starts" : "date"}`} value={r.start} required
                  className={isWeekend(r.start) ? "weekend" : ""} onChange={(e) => set(r.id, { start: e.target.value, ...(r.end && r.end < e.target.value ? { end: e.target.value } : {}) })} />
                {r.kind === "task"
                  ? <input type="date" aria-label={`${r.title} ends`} value={r.end ?? r.start} min={r.start} className={isWeekend(r.end ?? "") ? "weekend" : ""} onChange={(e) => set(r.id, { end: e.target.value })} />
                  : <span />}
              </div>
            ))}
            {!shown.length ? <p className="muted tiny">Nothing in this phase.</p> : null}
          </div>
          {error ? <p className="error tiny">{error}</p> : null}
          <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="btn ghost" onClick={() => ref.current?.close()}>Cancel</button>
            <button type="button" className="btn" disabled={saving || !shown.length} onClick={save}>{saving ? "Saving…" : `Save ${shown.length} date${shown.length === 1 ? "" : "s"}`}</button>
          </div>
        </div>
      </dialog>
    </>
  );
}
