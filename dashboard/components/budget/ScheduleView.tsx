"use client";
import { useMemo, useRef, useState } from "react";
import { type BudgetDoc, type Schedule, DAYS_PER_SHOOT_WEEK, fmtDate, num, scheduleGlobals, scheduleSpan, placeInPhase, setScheduleGlobal, shootTotal, syncMilestones, tieMilestone, uid, weekDate } from "@/lib/budget/model";
import { Icon } from "./icons";
import { Menu } from "./BudgetApp";
import { GlobalValue } from "./GlobalValue";
import type { ViewProps } from "./types";

const COLORS = ["#9cc7f0", "#88c9a1", "#f0a988", "#b9a6e8", "#f3d27a", "#e8b4c8", "#7fc4c4", "#c8d77d", "#d9c3a5", "#5b7cfa", "#2fa37a", "#d78f1f"];
const LEFT = 250;

type Drag = { kind: "phase" | "crew" | "ms"; id: string; mode: "move" | "r" | "l"; x0: number; start0: number; len0: number };

/** How many budget lines use each global. */
function usage(doc: BudgetDoc) {
  const m: Record<string, number> = {};
  const re = /[A-Za-z_][A-Za-z0-9_]*/g;
  for (const a of doc.accounts) for (const l of a.lines) {
    const seen = new Set<string>();
    for (const f of [l.qty, l.x, l.rate]) for (const t of f.match(re) ?? []) seen.add(t.toUpperCase());
    for (const t of seen) m[t] = (m[t] ?? 0) + 1;
  }
  for (const g of doc.globals) for (const t of g.value.match(re) ?? []) m[t.toUpperCase()] = (m[t.toUpperCase()] ?? 0) + 1;
  return m;
}

export default function ScheduleView({ doc, update, go }: ViewProps) {
  const s = doc.schedule;
  const [W, setW] = useState(18);
  const drag = useRef<Drag | null>(null);
  const span = scheduleSpan(s);
  const weeks = Math.max(span.end + (s.extraWeeks ?? 2), 12);
  const used = useMemo(() => usage(doc), [doc]);
  const sg = scheduleGlobals(s);
  const tw = sg.find((g) => g.name === "TOTAL_WEEKS")!.value;
  const totalDays = s.shoot.reduce((a, t) => a + shootTotal(t), 0);
  const endDate = weekDate(s.start, Math.max(0, span.end) - 1);
  endDate.setDate(endDate.getDate() + 4);
  const todayWeek = (Date.now() - new Date(s.start + "T12:00:00").getTime()) / (7 * 864e5);

  // Every schedule change ends by moving the milestones that follow a phase.
  const upS = (fn: (s: Schedule) => void) => update((d) => { fn(d.schedule); syncMilestones(d.schedule); });
  const [hover, setHover] = useState<{ t: string; w: number } | null>(null);
  const setDays = (tid: string, w: number, n: number) => upS((x) => { const r = x.shoot.find((y) => y.id === tid)!; const v = Math.max(0, Math.min(7, n)); if (v) r.days[String(w)] = v; else delete r.days[String(w)]; });

  // Month labels across the top.
  const months: { w: number; label: string }[] = [];
  let lastM = -1;
  for (let w = 0; w < weeks; w++) {
    const d = weekDate(s.start, w);
    const dEnd = new Date(d); dEnd.setDate(d.getDate() + 6);
    if (w === 0 || dEnd.getMonth() !== lastM) {
      const m = w === 0 ? d : new Date(dEnd.getFullYear(), dEnd.getMonth(), 1);
      months.push({ w, label: m.toLocaleDateString("en-US", { month: "short", year: (m.getMonth() === 0 || w === 0) ? "2-digit" : undefined }) });
      lastM = dEnd.getMonth();
    }
  }
  const monthStarts = new Set(months.map((m) => m.w));

  const onDown = (e: React.PointerEvent, d: Omit<Drag, "x0">) => {
    e.preventDefault(); e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { ...d, x0: e.clientX };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dw = Math.round((e.clientX - d.x0) / W);
    upS((sc) => {
      const row = d.kind === "phase" ? sc.phases.find((p) => p.id === d.id) : d.kind === "crew" ? sc.crew.find((c) => c.id === d.id) : null;
      if (d.kind === "ms") { const m = sc.milestones.find((x) => x.id === d.id); if (m) { m.week = Math.max(0, d.start0 + dw); if (m.phase) tieMilestone(sc, m); } return; }
      if (!row) return;
      if (d.mode === "move") row.start = Math.max(0, d.start0 + dw);
      else if (d.mode === "r") row.length = Math.max(1, d.len0 + dw);
      else { const ns = Math.max(0, Math.min(d.start0 + d.len0 - 1, d.start0 + dw)); row.length = d.len0 + (d.start0 - ns); row.start = ns; }
    });
  };
  const onUp = () => { drag.current = null; };

  const grid = (
    <div className="wkgrid" style={{ gridTemplateColumns: `repeat(${weeks}, ${W}px)` }}>
      {Array.from({ length: weeks }, (_, w) => <i key={w} className={monthStarts.has(w) ? "mo" : ""} />)}
    </div>
  );
  const rowStyle = { display: "grid", gridTemplateColumns: `${LEFT}px ${weeks * W}px` } as const;
  const todayEl = todayWeek >= 0 && todayWeek <= weeks ? <div className="today" style={{ left: todayWeek * W }} title="Today" /> : null;

  return (
    <div className="pb-page">
      <div className="pb-head">
        <div style={{ flex: 1 }}>
          <h1>Schedule</h1>
        </div>
      </div>

      <div className="pb-grid pb-g4">
        <div className="pb-card tight">
          <label className="pb-field">Week 1 starts (Monday)
            <input className="pb-input" type="date" value={s.start} onChange={(e) => e.target.value && upS((x) => { x.start = e.target.value; })} />
          </label>
        </div>
        <Stat label="Total schedule" value={`${tw} weeks`} sub={`${num(tw / 4.33)} months · ends ${fmtDate(endDate)}`} />
        <Stat label="Shoot days" value={`${totalDays} days`} sub={s.shoot.map((t) => `${shootTotal(t)} ${t.name.toLowerCase()}`).join(" · ")} />
        <div className="pb-card tight">
          <div className="pb-field">Zoom</div>
          <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
            {[12, 18, 26, 36].map((z) => <button key={z} className={`pb-btn sm ${W === z ? "dark" : ""}`} onClick={() => setW(z)}>{z === 12 ? "Year" : z === 18 ? "Default" : z === 26 ? "Wide" : "Weeks"}</button>)}
          </div>
        </div>
      </div>

      <div className="pb-card" style={{ padding: 12 }}>
        <div className="pb-gantt-wrap" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <div className="pb-gantt">
            <div className="hdr" style={rowStyle}>
              <div className="lc" style={{ fontWeight: 600, fontSize: 12 }}>{fmtDate(weekDate(s.start, 0))}</div>
              <div>
                <div className="months">{months.map((m) => <span key={m.w} style={{ left: m.w * W }}>{m.label}</span>)}</div>
                <div className="weeks">{Array.from({ length: weeks }, (_, w) => (W >= 18 || w % 4 === 0) ? <span key={w} style={{ left: w * W, width: W }}>{w + 1}</span> : null)}</div>
              </div>
            </div>

            <Section title="Phases" weeks={weeks} W={W} onAdd={() => upS((x) => { x.phases.push({ id: uid(), name: "New phase", start: 0, length: 4, color: COLORS[x.phases.length % COLORS.length], global: "", note: "" }); })} />
            {s.phases.map((p) => (
              <div key={p.id} style={rowStyle}>
                <div className="lc">
                  <span className="pb-swatch" style={{ background: p.color }} />
                  <input value={p.name} onChange={(e) => upS((x) => { x.phases.find((y) => y.id === p.id)!.name = e.target.value; })} aria-label="Phase name" />
                  {p.global ? <span className="pb-chip blue" title={`Global ${p.global} = ${p.length} (used on ${used[p.global] ?? 0} budget lines)`}>{p.length}w</span> : <span className="faint" style={{ fontSize: 11 }}>{p.length}w</span>}
                  <RowMenu onDelete={() => upS((x) => { x.phases = x.phases.filter((y) => y.id !== p.id); })} onUp={() => upS((x) => swap(x.phases, p.id, -1))} onDown={() => upS((x) => swap(x.phases, p.id, 1))} />
                </div>
                <div className="track">
                  {grid}{todayEl}
                  <div className="bar" style={{ left: p.start * W, width: p.length * W, background: p.color }} title={`${p.name}: weeks ${p.start + 1}–${p.start + p.length} (${fmtDate(weekDate(s.start, p.start))} to ${fmtDate(weekDate(s.start, p.start + p.length - 1))})`}
                    onPointerDown={(e) => onDown(e, { kind: "phase", id: p.id, mode: "move", start0: p.start, len0: p.length })}>
                    <span className="hl" onPointerDown={(e) => onDown(e, { kind: "phase", id: p.id, mode: "l", start0: p.start, len0: p.length })} />
                    {p.length * W > 60 ? p.name : ""}
                    <span className="h" onPointerDown={(e) => onDown(e, { kind: "phase", id: p.id, mode: "r", start0: p.start, len0: p.length })} />
                  </div>
                </div>
              </div>
            ))}

            <Section title="Shoot days" weeks={weeks} W={W} onAdd={() => upS((x) => { x.shoot.push({ id: uid(), name: "New shoot type", letter: "s", global: "", color: COLORS[(x.shoot.length + 9) % COLORS.length], days: {} }); })} />
            {s.shoot.map((t) => (
              <div key={t.id} style={rowStyle}>
                <div className="lc">
                  <span className="pb-swatch" style={{ background: t.color }} />
                  <input value={t.name} onChange={(e) => upS((x) => { x.shoot.find((y) => y.id === t.id)!.name = e.target.value; })} aria-label="Shoot type" />
                  <span className={`pb-chip ${t.global ? "green" : ""}`} title={t.global ? `Global ${t.global} (used on ${used[t.global] ?? 0} budget lines)` : "No global"}>{shootTotal(t)}d</span>
                  <RowMenu onDelete={() => upS((x) => { x.shoot = x.shoot.filter((y) => y.id !== t.id); })} onUp={() => upS((x) => swap(x.shoot, t.id, -1))} onDown={() => upS((x) => swap(x.shoot, t.id, 1))} />
                </div>
                <div className="track">
                  {grid}{todayEl}
                  {Array.from({ length: weeks }, (_, w) => {
                    const n = t.days[String(w)] ?? 0;
                    return (
                      <div key={w} className={`dcell ${n ? "" : "empty"}`} style={{ left: w * W + 1, width: W - 2, background: n ? t.color : undefined }}
                        title={`Week ${w + 1} (${fmtDate(weekDate(s.start, w))}): ${n} ${t.name.toLowerCase()} day${n === 1 ? "" : "s"}`}
                        onMouseEnter={() => setHover(n ? { t: t.id, w } : null)}
                        onClick={() => { if (!n) { setDays(t.id, w, DAYS_PER_SHOOT_WEEK); setHover({ t: t.id, w }); } }}
                        onContextMenu={(e) => { e.preventDefault(); setDays(t.id, w, n - 1); }}>
                        {n ? (W >= 14 ? `${n}${W >= 26 ? t.letter : ""}` : "") : "+"}
                      </div>
                    );
                  })}
                  {hover && hover.t === t.id && (t.days[String(hover.w)] ?? 0) > 0 ? (() => {
                    const n = t.days[String(hover.w)];
                    return (
                      <div className="dstep" style={{ left: hover.w * W + W / 2, background: t.color }} onMouseLeave={() => setHover(null)}>
                        <button aria-label="One less day" onClick={() => setDays(t.id, hover.w, n - 1)}>−</button>
                        <span>{n}d</span>
                        <button aria-label="One more day" disabled={n >= 7} onClick={() => setDays(t.id, hover.w, n + 1)}>+</button>
                      </div>
                    );
                  })() : null}
                </div>
              </div>
            ))}

            <Section title="Crew" weeks={weeks} W={W} onAdd={() => upS((x) => { x.crew.push({ id: uid(), role: "New crew member", start: 0, length: 8, alloc: 1, global: "" }); })} />
            {s.crew.map((c) => (
              <div key={c.id} style={rowStyle}>
                <div className="lc">
                  <Icon name="people" />
                  <input value={c.role} onChange={(e) => upS((x) => { x.crew.find((y) => y.id === c.id)!.role = e.target.value; })} aria-label="Role" />
                  <span className={`pb-chip ${c.global ? "violet" : ""}`} title={c.global ? `Global ${c.global} (used on ${used[c.global] ?? 0} budget lines)` : "No global"}>{c.length}w</span>
                  <RowMenu onDelete={() => upS((x) => { x.crew = x.crew.filter((y) => y.id !== c.id); })} onUp={() => upS((x) => swap(x.crew, c.id, -1))} onDown={() => upS((x) => swap(x.crew, c.id, 1))} />
                </div>
                <div className="track">
                  {grid}{todayEl}
                  <div className="bar" style={{ left: c.start * W, width: c.length * W, background: c.alloc < 1 ? `repeating-linear-gradient(135deg,#e9e4fb 0 6px,#d9d0f7 6px 12px)` : "#d9d0f7" }}
                    title={`${c.role}: ${c.length} weeks${c.alloc < 1 ? ` at ${Math.round(c.alloc * 100)}%` : ""}`}
                    onPointerDown={(e) => onDown(e, { kind: "crew", id: c.id, mode: "move", start0: c.start, len0: c.length })}>
                    <span className="hl" onPointerDown={(e) => onDown(e, { kind: "crew", id: c.id, mode: "l", start0: c.start, len0: c.length })} />
                    {c.length * W > 70 ? `${c.role}${c.alloc < 1 ? ` · ${Math.round(c.alloc * 100)}%` : ""}` : ""}
                    <span className="h" onPointerDown={(e) => onDown(e, { kind: "crew", id: c.id, mode: "r", start0: c.start, len0: c.length })} />
                  </div>
                </div>
              </div>
            ))}

            <Section title="Milestones" weeks={weeks} W={W} onAdd={() => upS((x) => { x.milestones.push({ id: uid(), name: "Milestone", week: Math.max(0, Math.round(todayWeek)) }); })} />
            <div style={rowStyle}>
              <div className="lc faint" style={{ fontSize: 12 }}>Drag to move</div>
              <div className="track" style={{ height: 30 + 18 * Math.max(0, s.milestones.length - 1) }}>
                {grid}{todayEl}
                {[...s.milestones].sort((a, b) => a.week - b.week).map((m, i) => (
                  <div key={m.id}>
                    <div className="msk" style={{ left: m.week * W + W / 2, top: 7 + i * 18 }} title={`${m.name}: week ${m.week + 1}, ${fmtDate(weekDate(s.start, m.week))}`}
                      onPointerDown={(e) => onDown(e, { kind: "ms", id: m.id, mode: "move", start0: m.week, len0: 1 })} />
                    <div className="msl" style={{ left: m.week * W + W / 2 + 14, top: 7 + i * 18 }}>{m.name}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="pb-grid pb-g21">
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="pb-card">
            <div className="pb-card-head"><h2>Phases</h2><span className="act">A global turns a phase&apos;s length in weeks into a number the budget can use.</span></div>
            <table className="pb-table">
              <thead><tr><th>Phase</th><th>Global</th><th className="num">Start wk</th><th className="num">Weeks</th><th>Dates</th><th>Color</th></tr></thead>
              <tbody>
                {s.phases.map((p) => (
                  <tr key={p.id}>
                    <td><input className="pb-cell" value={p.name} onChange={(e) => upS((x) => { x.phases.find((y) => y.id === p.id)!.name = e.target.value; })} /></td>
                    <td><input className="pb-cell" style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12 }} value={p.global} placeholder="none" onChange={(e) => upS((x) => { x.phases.find((y) => y.id === p.id)!.global = e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_"); })} /></td>
                    <td style={{ width: 80 }}><input className="pb-cell num" type="number" min={1} value={p.start + 1} onChange={(e) => upS((x) => { x.phases.find((y) => y.id === p.id)!.start = Math.max(0, (+e.target.value || 1) - 1); })} /></td>
                    <td style={{ width: 80 }}><input className="pb-cell num" type="number" min={1} value={p.length} onChange={(e) => upS((x) => { x.phases.find((y) => y.id === p.id)!.length = Math.max(1, +e.target.value || 1); })} /></td>
                    <td className="muted" style={{ fontSize: 12, whiteSpace: "nowrap", paddingTop: 11 }}>{fmtDate(weekDate(s.start, p.start), { month: "short", day: "numeric", year: "2-digit" })} – {fmtDate(endOfWeek(s.start, p.start + p.length - 1), { month: "short", day: "numeric", year: "2-digit" })}</td>
                    <td style={{ width: 50 }}><input type="color" value={p.color} onChange={(e) => upS((x) => { x.phases.find((y) => y.id === p.id)!.color = e.target.value; })} style={{ width: 30, height: 26, border: 0, background: "none" }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pb-card">
            <div className="pb-card-head"><h2>Shoot days</h2><span className="act">Days per week, by type</span></div>
            <table className="pb-table">
              <thead><tr><th>Type</th><th>Letter</th><th>Global</th><th className="num">Days</th><th>Fill a range</th></tr></thead>
              <tbody>
                {s.shoot.map((t) => (
                  <tr key={t.id}>
                    <td><input className="pb-cell" value={t.name} onChange={(e) => upS((x) => { x.shoot.find((y) => y.id === t.id)!.name = e.target.value; })} /></td>
                    <td style={{ width: 60 }}><input className="pb-cell" maxLength={2} value={t.letter} onChange={(e) => upS((x) => { x.shoot.find((y) => y.id === t.id)!.letter = e.target.value; })} /></td>
                    <td><input className="pb-cell" style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12 }} value={t.global} placeholder="none" onChange={(e) => upS((x) => { x.shoot.find((y) => y.id === t.id)!.global = e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_"); })} /></td>
                    <td className="num" style={{ paddingTop: 11, fontWeight: 600 }}>{shootTotal(t)}</td>
                    <td><Fill onFill={(from, to, n) => upS((x) => { const r = x.shoot.find((y) => y.id === t.id)!; for (let w = from; w <= to; w++) { if (n) r.days[String(w)] = n; else delete r.days[String(w)]; } })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pb-card">
            <div className="pb-card-head"><h2>Crew</h2><span className="act">Weeks on the job; part-time goes in the budget&apos;s X column</span></div>
            <table className="pb-table">
              <thead><tr><th>Role</th><th>Global</th><th className="num">Start wk</th><th className="num">Weeks</th><th className="num">Time</th></tr></thead>
              <tbody>
                {s.crew.map((c) => (
                  <tr key={c.id}>
                    <td><input className="pb-cell" value={c.role} onChange={(e) => upS((x) => { x.crew.find((y) => y.id === c.id)!.role = e.target.value; })} /></td>
                    <td><input className="pb-cell" style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12 }} value={c.global} placeholder="none" onChange={(e) => upS((x) => { x.crew.find((y) => y.id === c.id)!.global = e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_"); })} /></td>
                    <td style={{ width: 80 }}><input className="pb-cell num" type="number" min={1} value={c.start + 1} onChange={(e) => upS((x) => { x.crew.find((y) => y.id === c.id)!.start = Math.max(0, (+e.target.value || 1) - 1); })} /></td>
                    <td style={{ width: 80 }}><input className="pb-cell num" type="number" min={1} value={c.length} onChange={(e) => upS((x) => { x.crew.find((y) => y.id === c.id)!.length = Math.max(1, +e.target.value || 1); })} /></td>
                    <td style={{ width: 90 }}>
                      <select className="pb-cell num" value={c.alloc} onChange={(e) => upS((x) => { x.crew.find((y) => y.id === c.id)!.alloc = +e.target.value; })}>
                        {[1, 0.8, 0.6, 0.5, 0.4, 0.25, 0.2].map((v) => <option key={v} value={v}>{Math.round(v * 100)}%</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="pb-card">
            <div className="pb-card-head"><h2>Feeds the budget</h2></div>
            <table className="pb-table">
              <thead><tr><th>Global</th><th className="num">Value</th><th className="num">Lines</th></tr></thead>
              <tbody>
                {sg.map((g) => (
                  <tr key={g.name}>
                    <td><code>{g.name}</code><div className="muted" style={{ fontSize: 11 }}>{g.desc}</div></td>
                    <td className="num" style={{ width: 80 }}><GlobalValue name={g.name} value={g.value} set={(v) => upS((x) => { setScheduleGlobal(x, g.name, v); })} /></td>
                    <td className="num">{used[g.name] ? <a href="#" onClick={(e) => { e.preventDefault(); go("globals"); }} style={{ textDecoration: "underline" }}>{used[g.name]}</a> : <span className="faint">0</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pb-card">
            <div className="pb-card-head"><h2>Milestones</h2></div>
            <table className="pb-table">
              <tbody>
                {[...s.milestones].sort((a, b) => a.week - b.week).map((m) => (
                  <tr key={m.id}>
                    <td><input className="pb-cell" value={m.name} onChange={(e) => upS((x) => { x.milestones.find((y) => y.id === m.id)!.name = e.target.value; })} /></td>
                    <td style={{ width: 70 }}><input className="pb-cell num" type="number" min={1} value={m.week + 1} title="Week" onChange={(e) => upS((x) => { const y = x.milestones.find((z) => z.id === m.id)!; y.week = Math.max(0, (+e.target.value || 1) - 1); if (y.phase) tieMilestone(x, y); })} /></td>
                    <td style={{ width: 130 }}>
                      <select className="pb-cell" value={m.phase ?? ""} title="Moves with this phase when it moves or changes length" onChange={(e) => upS((x) => {
                        const y = x.milestones.find((z) => z.id === m.id)!; const p = x.phases.find((z) => z.id === e.target.value);
                        if (!p) { y.phase = ""; delete y.at; delete y.off; return; }
                        placeInPhase(y, p); })}>
                        <option value="">Stays put</option>
                        {s.phases.map((p) => <option key={p.id} value={p.id}>Moves with {p.name}</option>)}
                      </select>
                    </td>
                    <td className="muted" style={{ fontSize: 12, whiteSpace: "nowrap", paddingTop: 11 }}>{fmtDate(weekDate(s.start, m.week), { month: "short", day: "numeric", year: "2-digit" })}</td>
                    <td style={{ width: 34 }}><button className="pb-iconbtn" aria-label="Delete milestone" onClick={() => upS((x) => { x.milestones = x.milestones.filter((y) => y.id !== m.id); })}><Icon name="trash" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pb-card pb-help">
            <b>How the schedule drives the budget.</b> Each phase, shoot type or crew row with a global name becomes a number on the Globals page, and budget lines use that name in their # column. Change the edit from 40 to 44 weeks here and every line priced on <code>EDIT_WEEKS</code> updates. Office and admin lines run on <code>TOTAL_MONTHS</code> (total weeks ÷ 4.33).
          </div>
        </div>
      </div>
    </div>
  );
}

function endOfWeek(start: string, w: number) { const d = weekDate(start, w); d.setDate(d.getDate() + 6); return d; }

function swap<T extends { id: string }>(arr: T[], id: string, dir: -1 | 1) {
  const i = arr.findIndex((x) => x.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="pb-card tight">
      <div className="pb-field">{label}</div>
      <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.02em", marginTop: 4 }}>{value}</div>
      <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{sub}</div>
    </div>
  );
}

function Section({ title, weeks, W, onAdd }: { title: string; weeks: number; W: number; onAdd: () => void }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `${LEFT}px ${weeks * W}px` }}>
      <div className="sec">{title}<button className="pb-btn sm ghost" style={{ marginLeft: "auto", padding: "2px 8px" }} onClick={onAdd}><Icon name="plus" /> Add</button></div>
      <div className="sec-fill" />
    </div>
  );
}

function RowMenu({ onDelete, onUp, onDown }: { onDelete: () => void; onUp: () => void; onDown: () => void }) {
  return <Menu items={[{ label: "Move up", run: onUp }, { label: "Move down", run: onDown }, { label: "-", run: () => {} }, { label: "Delete", danger: true, run: onDelete }]} />;
}

function Fill({ onFill }: { onFill: (from: number, to: number, n: number) => void }) {
  const [from, setFrom] = useState(1), [to, setTo] = useState(4), [n, setN] = useState(1);
  return (
    <span style={{ display: "inline-flex", gap: 4, alignItems: "center", fontSize: 12 }} className="muted">
      <input className="pb-cell num" style={{ width: 42 }} type="number" min={0} max={7} value={n} onChange={(e) => setN(+e.target.value)} title="Days per week" />d/wk, wk
      <input className="pb-cell num" style={{ width: 48 }} type="number" min={1} value={from} onChange={(e) => setFrom(+e.target.value)} />–
      <input className="pb-cell num" style={{ width: 48 }} type="number" min={1} value={to} onChange={(e) => setTo(+e.target.value)} />
      <button className="pb-btn sm" onClick={() => onFill(Math.max(0, from - 1), Math.max(0, to - 1), Math.max(0, Math.min(7, n)))}>Set</button>
    </span>
  );
}
