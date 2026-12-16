"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { getVersion, listVersions, saveVersion } from "@/app/budget/actions";
import { type BudgetDoc, type FinanceRow, type Meta, evalExpr, feeBase, fmtDate, money, num, pctFmt, scheduleGlobals, scheduleSpan, shootTotal, uid, weekDate } from "@/lib/budget/model";
import { Icon } from "./icons";
import type { ViewProps } from "./types";

const PALETTE = ["#5b7cfa", "#2fa37a", "#e4a52b", "#e86f8e", "#8f6fe8", "#3fb6c6", "#c8a15a", "#9aa3a8"];

// ---------------- Overview ----------------
export function OverviewView({ doc, calc, go }: ViewProps) {
  const s = doc.schedule;
  const secured = doc.finance.secured.reduce((a, r) => a + evalExpr(r.amount, {}).value, 0);
  const pending = doc.finance.pending.reduce((a, r) => a + evalExpr(r.amount, {}).value, 0);
  const g = calc.grand || 1;
  const sg = Object.fromEntries(scheduleGlobals(s).map((x) => [x.name, x.value]));
  const span = scheduleSpan(s);
  const nowWeek = (Date.now() - new Date(s.start + "T12:00:00").getTime()) / (7 * 864e5);
  const ms = [...s.milestones].sort((a, b) => a.week - b.week);
  const upcoming = ms.filter((m) => m.week >= Math.floor(nowWeek)).slice(0, 4);
  const shown = upcoming.length ? upcoming : ms.slice(-4);
  const top = [...doc.accounts].map((a) => ({ a, t: calc.accounts[a.id].total })).filter((x) => x.t > 0).sort((x, y) => y.t - x.t).slice(0, 8);
  const hour = new Date().getHours();
  const editWeeks = s.phases.find((p) => p.global === "EDIT_WEEKS")?.length;
  const phaseNow = s.phases.filter((p) => nowWeek >= p.start && nowWeek < p.start + p.length).map((p) => p.name);

  return (
    <div className="pb-page">
      <div className="pb-head">
        <div>
          <h1>{hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"} <span style={{ fontWeight: 400 }}>· {doc.meta.title || "Untitled"}</span></h1>
          <p>{doc.meta.subtitle ? `${doc.meta.subtitle} · ` : ""}{doc.chart === "studio" ? "Studio chart of accounts" : "IDA documentary chart of accounts"} · budget dated {doc.meta.budgetDate ? fmtDate(new Date(doc.meta.budgetDate + "T12:00:00")) : "–"}{phaseNow.length ? ` · now in ${phaseNow.join(", ").toLowerCase()}` : ""}</p>
        </div>
      </div>

      <div className="pb-grid pb-g3">
        <Progress title="Above the line" icon="people" color="#e4a52b" action="Top sheet" onAction={() => go("topsheet")} label="Share of grand total" value={calc.atl} pct={calc.atl / g} />
        <Progress title="Below the line" icon="film" color="#8f6fe8" action="Detail" onAction={() => go("detail")} label="Share of grand total" value={calc.btl} pct={calc.btl / g} />
        <Progress title="Financing" icon="coins" color="#2fa37a" action="Finance plan" onAction={() => go("finance")} label="Secured of budget" value={secured} pct={secured / g} extra={pending / g} />
      </div>

      <h2 style={{ padding: "6px 6px 0" }}>At a glance</h2>
      <div className="pb-grid pb-g4">
        <Tile bg="#f1f3fe" icon="calendar" big={`${sg.TOTAL_WEEKS ?? span.total} wks`} lbl={`Schedule · ${num((sg.TOTAL_WEEKS ?? span.total) / 4.33)} months`} onClick={() => go("schedule")} />
        <Tile bg="#fdf4ea" icon="film" big={`${s.shoot.reduce((a, t) => a + shootTotal(t), 0)} days`} lbl={s.shoot.map((t) => `${shootTotal(t)} ${t.name.toLowerCase()}`).join(" · ") || "Shoot days"} onClick={() => go("schedule")} />
        <Tile bg="#fdf9e7" icon="clock" big={editWeeks ? `${editWeeks} wks` : `${s.crew.length} crew`} lbl={editWeeks ? "Edit" : "Crew on schedule"} onClick={() => go("schedule")} />
        <Tile bg="#eef8f6" icon="sigma" big={money(calc.feesTotal)} lbl="Contingency & fees" onClick={() => go("topsheet")} />
      </div>

      <div className="pb-grid pb-g21">
        <div className="pb-card">
          <div className="pb-card-head"><h2>Where the money goes</h2><a className="act" href="#" onClick={(e) => { e.preventDefault(); go("topsheet"); }}>Top sheet</a></div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {top.map(({ a, t }, i) => (
              <a key={a.id} href="#" onClick={(e) => { e.preventDefault(); go("detail", a.id); }} style={{ display: "grid", gridTemplateColumns: "minmax(0, 220px) minmax(0, 1fr) 100px", gap: 12, alignItems: "center" }}>
                <span style={{ fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}><span className="faint" style={{ marginRight: 8 }}>{a.code}</span>{a.name}</span>
                <span className="pb-bar"><i style={{ width: `${(t / top[0].t) * 100}%`, background: PALETTE[i % PALETTE.length] }} /></span>
                <span className="num" style={{ fontSize: 13, fontWeight: 600 }}>{money(t)}</span>
              </a>
            ))}
          </div>
        </div>
        <div className="pb-card">
          <div className="pb-card-head"><h2>Totals</h2></div>
          <table className="pb-table">
            <tbody>
              {doc.groups.map((gr) => <tr key={gr.id}><td>{gr.name}</td><td className="num">{money(calc.groups[gr.id] ?? 0)}</td></tr>)}
              {doc.fees.map((f) => calc.fees[f.id] ? <tr key={f.id}><td>{f.label}</td><td className="num">{money(calc.fees[f.id])}</td></tr> : null)}
              <tr className="grand-row"><td style={{ borderRadius: "10px 0 0 10px" }}>Grand total</td><td className="num" style={{ borderRadius: "0 10px 10px 0" }}>{money(calc.grand)}</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <h2 style={{ padding: "6px 6px 0" }}>Schedule</h2>
      <div className="pb-grid" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 2fr)" }}>
        <MiniCalendar doc={doc} />
        <div className="pb-grid pb-g2">
          {shown.map((m, i) => {
            const d = weekDate(s.start, m.week);
            const days = Math.ceil((d.getTime() - Date.now()) / 864e5);
            const total = Math.max(1, m.week * 7);
            const done = Math.min(1, Math.max(0, nowWeek * 7 / total));
            return (
              <div key={m.id} className="pb-card">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ width: 12, height: 12, borderRadius: 99, border: `2px solid ${PALETTE[i]}` }} />
                  <b style={{ flex: 1 }}>{m.name}</b>
                  <span className="pb-chip">Week {m.week + 1}</span>
                </div>
                <div style={{ fontSize: 26, fontWeight: 600, margin: "12px 0 4px", letterSpacing: "-0.02em" }}>{d.getDate()} <span className="faint" style={{ fontSize: 15, fontWeight: 400 }}>{d.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, margin: "10px 0 8px" }} className="muted"><span>{days >= 0 ? "Days remaining" : "Days ago"}</span><b style={{ color: "var(--ink)" }}>{Math.abs(days)} days</b></div>
                <div className="pb-bar"><i style={{ width: `${done * 100}%`, background: PALETTE[i] }} /></div>
              </div>
            );
          })}
          {!shown.length ? <div className="pb-card pb-empty">Add milestones on the Schedule page.</div> : null}
        </div>
      </div>
    </div>
  );
}

function Progress({ title, icon, color, action, onAction, label, value, pct, extra }: { title: string; icon: string; color: string; action: string; onAction: () => void; label: string; value: number; pct: number; extra?: number }) {
  return (
    <div className="pb-card">
      <div className="pb-card-head" style={{ marginBottom: 0 }}>
        <span className="pb-stat-label"><span className="pb-dot" style={{ background: color + "22", color }}><Icon name={icon} className="ic" /></span>{title}</span>
        <a className="act" href="#" onClick={(e) => { e.preventDefault(); onAction(); }}>{action}</a>
      </div>
      <div className="pb-stat-big">{money(value)}</div>
      <div className="pb-stat-row"><span className="muted">{label}</span><b>{Math.round(pct * 100)}%</b></div>
      <div className="pb-bar">
        <i style={{ width: `${Math.min(100, pct * 100)}%`, background: color }} />
        {extra ? <i style={{ width: `${Math.min(100 - pct * 100, extra * 100)}%`, background: color, opacity: 0.35 }} title="Pending" /> : null}
      </div>
    </div>
  );
}

function Tile({ bg, icon, big, lbl, onClick }: { bg: string; icon: string; big: string; lbl: string; onClick: () => void }) {
  return (
    <button className="pb-tile" style={{ background: bg, border: 0, textAlign: "left" }} onClick={onClick}>
      <span className="ico"><Icon name={icon} /></span>
      <span style={{ flex: 1, minWidth: 0 }}><div className="big">{big}</div><div className="lbl" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{lbl}</div></span>
      <Icon name="chev" />
    </button>
  );
}

function MiniCalendar({ doc }: { doc: BudgetDoc }) {
  const s = doc.schedule;
  // Days with shoots: spread each week's shoot days over Monday onwards.
  const shootDays = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of s.shoot) for (const [w, n] of Object.entries(t.days)) {
      for (let i = 0; i < Math.min(7, n); i++) { const d = weekDate(s.start, +w); d.setDate(d.getDate() + i); m.set(d.toDateString(), t.color); }
    }
    return m;
  }, [s]);
  const firstShoot = useMemo(() => {
    const ws = s.shoot.flatMap((t) => Object.keys(t.days).map(Number));
    return ws.length ? Math.min(...ws) : 0;
  }, [s]);
  const today = new Date();
  const startWeek = weekDate(s.start, 0);
  const init = today >= startWeek ? today : weekDate(s.start, firstShoot);
  const [cur, setCur] = useState(new Date(init.getFullYear(), init.getMonth(), 1));
  const days: (Date | null)[] = [];
  const lead = (cur.getDay() + 6) % 7;
  for (let i = 0; i < lead; i++) days.push(null);
  const n = new Date(cur.getFullYear(), cur.getMonth() + 1, 0).getDate();
  for (let i = 1; i <= n; i++) days.push(new Date(cur.getFullYear(), cur.getMonth(), i));
  const msDays = new Set(s.milestones.map((m) => weekDate(s.start, m.week).toDateString()));
  return (
    <div className="pb-card">
      <div className="pb-card-head">
        <h3 style={{ flex: 1 }}>{cur.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</h3>
        <button className="pb-iconbtn" aria-label="Previous month" onClick={() => setCur(new Date(cur.getFullYear(), cur.getMonth() - 1, 1))}><Icon name="back" /></button>
        <button className="pb-iconbtn" aria-label="Next month" onClick={() => setCur(new Date(cur.getFullYear(), cur.getMonth() + 1, 1))}><Icon name="chev" /></button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, textAlign: "center", fontSize: 12 }}>
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <div key={d} className="muted" style={{ padding: "4px 0", fontWeight: 500 }}>{d}</div>)}
        {days.map((d, i) => {
          if (!d) return <div key={i} />;
          const c = shootDays.get(d.toDateString());
          const isToday = d.toDateString() === today.toDateString();
          return (
            <div key={i} style={{ aspectRatio: "1", borderRadius: 99, display: "grid", placeItems: "center", position: "relative", background: c ? c + "26" : isToday ? "var(--ink)" : "transparent", color: isToday && !c ? "#fff" : d.getDay() === 0 || d.getDay() === 6 ? "var(--faint)" : "var(--ink)", fontWeight: c ? 600 : 400 }}>
              {d.getDate()}
              {msDays.has(d.toDateString()) ? <span style={{ position: "absolute", bottom: 3, width: 4, height: 4, borderRadius: 9, background: "#e86f8e" }} /> : null}
            </div>
          );
        })}
      </div>
      <div className="pb-legend" style={{ marginTop: 10 }}>
        {s.shoot.map((t) => <span key={t.id}><span className="pb-swatch" style={{ background: t.color }} />{t.name}</span>)}
        <span><span className="pb-swatch" style={{ background: "#e86f8e", borderRadius: 9, width: 6, height: 6 }} />Milestone</span>
      </div>
    </div>
  );
}

// ---------------- Globals ----------------
export function GlobalsView({ doc, calc, update, go }: ViewProps) {
  const sg = scheduleGlobals(doc.schedule);
  const names = new Set(sg.map((g) => g.name));
  const usage = useMemo(() => {
    const m: Record<string, number> = {};
    const re = /[A-Za-z_][A-Za-z0-9_]*/g;
    for (const a of doc.accounts) for (const l of a.lines) {
      const seen = new Set<string>();
      for (const f of [l.qty, l.x, l.rate]) for (const t of f.match(re) ?? []) seen.add(t.toUpperCase());
      for (const t of seen) m[t] = (m[t] ?? 0) + 1;
    }
    for (const f of doc.fees) for (const t of `${f.pct} ${f.customBase} ${f.flat}`.match(re) ?? []) m[t.toUpperCase()] = (m[t.toUpperCase()] ?? 0) + 1;
    return m;
  }, [doc.accounts, doc.fees]);
  const show = (v: number, raw: string) => /%/.test(raw) || (Math.abs(v) < 1 && v !== 0 && /[A-Z]/i.test(raw) === false) ? pctFmt(v) : num(v);
  return (
    <div className="pb-page">
      <div className="pb-head">
        <div>
          <h1>Budget globals</h1>
          <p>Numbers used across the budget. Enter one once here and every line that names it updates. Schedule globals come from the Schedule page; your own can be a number, a percent or a formula of other globals.</p>
        </div>
      </div>
      <div className="pb-grid pb-g2">
        <div className="pb-card">
          <div className="pb-card-head"><h2>From the schedule</h2><a className="act" href="#" onClick={(e) => { e.preventDefault(); go("schedule"); }}>Edit schedule</a></div>
          <table className="pb-table">
            <thead><tr><th>Global</th><th className="num">Value</th><th>Description</th><th className="num">Used</th></tr></thead>
            <tbody>
              {sg.map((g) => <tr key={g.name}><td><code>{g.name}</code></td><td className="num"><b>{num(g.value)}</b></td><td className="muted">{g.desc}</td><td className="num">{usage[g.name] ?? 0}</td></tr>)}
            </tbody>
          </table>
        </div>
        <div className="pb-card">
          <div className="pb-card-head"><h2>Your globals</h2><button className="pb-btn sm" style={{ marginLeft: "auto" }} onClick={() => update((d) => { d.globals.push({ id: uid(), name: "NEW_GLOBAL", value: "0", desc: "" }); })}><Icon name="plus" /> Global</button></div>
          <table className="pb-table">
            <thead><tr><th>Global</th><th>Value or formula</th><th className="num">=</th><th>Description</th><th className="num">Used</th><th /></tr></thead>
            <tbody>
              {doc.globals.map((g) => {
                const v = calc.env[g.name.toUpperCase()] ?? 0;
                const clash = names.has(g.name.toUpperCase());
                return (
                  <tr key={g.id}>
                    <td style={{ width: 170 }}><input className={`pb-cell ${clash ? "bad" : ""}`} title={clash ? "Same name as a schedule global" : undefined} style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12 }} value={g.name} onChange={(e) => update((d) => { d.globals.find((x) => x.id === g.id)!.name = e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_"); })} /></td>
                    <td style={{ width: 150 }}><input className={`pb-cell ${calc.globalErrors[g.id] ? "bad" : ""}`} value={g.value} onChange={(e) => update((d) => { d.globals.find((x) => x.id === g.id)!.value = e.target.value; })} />{calc.globalErrors[g.id] ? <div className="pb-eval" style={{ color: "#c43c3c" }}>{calc.globalErrors[g.id]}</div> : null}</td>
                    <td className="num" style={{ paddingTop: 11 }}><b>{show(v, g.value)}</b></td>
                    <td><input className="pb-cell" value={g.desc} onChange={(e) => update((d) => { d.globals.find((x) => x.id === g.id)!.desc = e.target.value; })} /></td>
                    <td className="num" style={{ paddingTop: 11 }}>{usage[g.name] ?? 0}</td>
                    <td><button className="pb-iconbtn" aria-label="Delete global" onClick={() => update((d) => { d.globals = d.globals.filter((x) => x.id !== g.id); })}><Icon name="trash" /></button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="pb-help" style={{ marginTop: 12 }}>Formulas can use <code>+ - * / ( )</code> and percents, e.g. <code>SHOOTINTW_DAYS</code>, <code>(EDIT_WEEKS+FINISH_WEEKS)/4.33</code>, <code>18.35%</code>.</p>
        </div>
      </div>
    </div>
  );
}

// ---------------- Top sheet ----------------
export function TopsheetView({ doc, calc, update, go }: ViewProps) {
  const btlGroups = doc.groups.filter((g) => g.line === "btl");
  const lastBtl = btlGroups[btlGroups.length - 1]?.id;
  return (
    <div className="pb-page">
      <div className="pb-head">
        <div><h1>Top sheet</h1><p>The summary funders read first. Click an account to open it in the detail.</p></div>
      </div>
      <div className="pb-grid pb-g21">
        <div className="pb-card">
          <table className="pb-table">
            <thead><tr><th style={{ width: 80 }}>Acct</th><th>Description</th><th className="num">Total</th></tr></thead>
            <tbody>
              {doc.groups.map((g) => (
                <GroupRows key={g.id}>
                  {doc.accounts.filter((a) => a.group === g.id).map((a) => (
                    <tr key={a.id} style={{ cursor: "pointer" }} onClick={() => go("detail", a.id)}>
                      <td className="muted">{a.code}</td><td>{a.name}</td><td className="num">{money(calc.accounts[a.id].total)}</td>
                    </tr>
                  ))}
                  <tr className="total-row"><td /><td>{g.totalLabel}</td><td className="num">{money(calc.groups[g.id] ?? 0)}</td></tr>
                  {g.id === lastBtl ? <tr className="total-row"><td /><td>SUBTOTAL BELOW-THE-LINE (BTL)</td><td className="num">{money(calc.btl)}</td></tr> : null}
                </GroupRows>
              ))}
              <tr className="total-row"><td /><td>{doc.chart === "studio" ? "TOTAL ABOVE AND BELOW-THE-LINE" : "SUBTOTAL"}</td><td className="num">{money(calc.subtotal)}</td></tr>
              {doc.fees.map((f) => (
                <tr key={f.id}><td className="muted">{f.code}</td><td>{f.label}{f.pct ? <span className="muted"> · {pctFmt(evalExpr(f.pct, calc.env).value)} of {money(feeBase(f, calc))}</span> : null}</td><td className="num">{money(calc.fees[f.id])}</td></tr>
              ))}
              <tr className="grand-row"><td /><td>GRAND TOTAL</td><td className="num">{money(calc.grand)}</td></tr>
            </tbody>
          </table>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="pb-card">
            <div className="pb-card-head"><h2>Contingency & fees</h2><button className="pb-btn sm" style={{ marginLeft: "auto" }} onClick={() => update((d) => { d.fees.push({ id: uid(), code: "", label: "NEW FEE", pct: "10%", base: "subtotal", customBase: "", flat: "" }); })}><Icon name="plus" /> Fee</button></div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {doc.fees.map((f) => {
                const set = (p: Partial<typeof f>) => update((d) => { Object.assign(d.fees.find((x) => x.id === f.id)!, p); });
                return (
                  <div key={f.id} style={{ borderBottom: "1px solid var(--line)", paddingBottom: 12, display: "grid", gap: 6 }}>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input className="pb-input" style={{ width: 70 }} placeholder="Acct" value={f.code} onChange={(e) => set({ code: e.target.value })} />
                      <input className="pb-input" value={f.label} onChange={(e) => set({ label: e.target.value })} />
                      <b className="num" style={{ alignSelf: "center", minWidth: 80 }}>{money(calc.fees[f.id])}</b>
                      <button className="pb-iconbtn" aria-label="Delete fee" onClick={() => update((d) => { d.fees = d.fees.filter((x) => x.id !== f.id); })}><Icon name="trash" /></button>
                    </div>
                    <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, flexWrap: "wrap" }} className="muted">
                      <input className="pb-input" style={{ width: 120 }} placeholder="% or global" value={f.pct} onChange={(e) => set({ pct: e.target.value })} />
                      {f.pct ? (
                        <>of
                          <select className="pb-input" style={{ width: "auto" }} value={f.base} onChange={(e) => set({ base: e.target.value as typeof f.base })}>
                            <option value="subtotal">subtotal</option><option value="atl">above the line</option><option value="btl">below the line</option><option value="custom">a set amount</option>
                          </select>
                          {f.base === "custom" ? <input className="pb-input" style={{ width: 110 }} value={f.customBase} onChange={(e) => set({ customBase: e.target.value })} placeholder="Amount" /> : null}
                        </>
                      ) : (<>or flat <input className="pb-input" style={{ width: 110 }} value={f.flat} onChange={(e) => set({ flat: e.target.value })} placeholder="Amount" /></>)}
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="pb-help" style={{ marginTop: 10 }}>Contingency is typically 6% to 10%. The fiscal sponsor fee applies only to charitable funds that pass through the sponsor. A production services fee (about 10%) is for commissioned films.</p>
          </div>
          <div className="pb-card">
            <div className="pb-card-head"><h2>Top sheet groups</h2></div>
            {doc.groups.map((g) => (
              <div key={g.id} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 100px", gap: 6, marginBottom: 6 }}>
                <input className="pb-input" value={g.name} onChange={(e) => update((d) => { d.groups.find((x) => x.id === g.id)!.name = e.target.value; })} />
                <input className="pb-input" value={g.totalLabel} onChange={(e) => update((d) => { d.groups.find((x) => x.id === g.id)!.totalLabel = e.target.value; })} />
                <select className="pb-input" value={g.line} onChange={(e) => update((d) => { d.groups.find((x) => x.id === g.id)!.line = e.target.value as "atl"; })}>
                  <option value="atl">ATL</option><option value="btl">BTL</option><option value="other">Other</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
function GroupRows({ children }: { children: React.ReactNode }) { return <>{children}</>; }

// ---------------- Finance plan ----------------
export function FinanceView({ doc, calc, update }: ViewProps) {
  const amt = (r: FinanceRow) => evalExpr(r.amount, {}).value;
  const sec = doc.finance.secured.reduce((a, r) => a + amt(r), 0);
  const pen = doc.finance.pending.reduce((a, r) => a + amt(r), 0);
  const gap = calc.grand - sec - pen;
  const pct = (n: number) => (calc.grand ? `${Math.round((n / calc.grand) * 100)}%` : "–");
  const table = (key: "secured" | "pending", cols: [string, string]) => (
    <table className="pb-table">
      <thead><tr><th>Source</th><th className="num">Amount</th><th className="num">%</th><th>{cols[0]}</th><th>{cols[1]}</th><th /></tr></thead>
      <tbody>
        {doc.finance[key].map((r) => {
          const set = (p: Partial<FinanceRow>) => update((d) => { Object.assign(d.finance[key].find((x) => x.id === r.id)!, p); });
          return (
            <tr key={r.id}>
              <td><input className="pb-cell" value={r.source} onChange={(e) => set({ source: e.target.value })} /></td>
              <td style={{ width: 130 }}><input className="pb-cell num" value={r.amount} onChange={(e) => set({ amount: e.target.value })} /></td>
              <td className="num muted" style={{ paddingTop: 11 }}>{pct(amt(r))}</td>
              <td><input className="pb-cell" value={key === "secured" ? r.rights : r.participation} onChange={(e) => set(key === "secured" ? { rights: e.target.value } : { participation: e.target.value })} /></td>
              <td><input className="pb-cell" value={key === "secured" ? r.participation : r.date} onChange={(e) => set(key === "secured" ? { participation: e.target.value } : { date: e.target.value })} /></td>
              <td style={{ width: 34 }}><button className="pb-iconbtn" aria-label="Delete row" onClick={() => update((d) => { d.finance[key] = d.finance[key].filter((x) => x.id !== r.id); })}><Icon name="trash" /></button></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
  return (
    <div className="pb-page">
      <div className="pb-head"><div><h1>Finance plan</h1><p>Funds secured and pending against the grand total. Producer cash goes under secured; deferments and future in-kind don&apos;t count as funding.</p></div></div>
      <div className="pb-grid pb-g3">
        <div className="pb-card"><div className="pb-field">Secured</div><div className="pb-stat-big">{money(sec)}</div><div className="muted">{pct(sec)} of budget</div></div>
        <div className="pb-card"><div className="pb-field">Pending</div><div className="pb-stat-big">{money(pen)}</div><div className="muted">{pct(pen)} of budget</div></div>
        <div className="pb-card"><div className="pb-field">{gap >= 0 ? "Still to raise" : "Over-funded by"}</div><div className="pb-stat-big" style={{ color: gap > 0 ? "#b8456a" : "#1f7f5c" }}>{money(Math.abs(gap))}</div><div className="muted">Budget {money(calc.grand)}</div></div>
      </div>
      <div className="pb-card">
        <div className="pb-card-head"><h2>Funds secured</h2><button className="pb-btn sm" style={{ marginLeft: "auto" }} onClick={() => update((d) => { d.finance.secured.push({ id: uid(), source: "", amount: "", rights: "none", participation: "none", date: "" }); })}><Icon name="plus" /> Source</button></div>
        {table("secured", ["Rights granted", "Revenue participation"])}
      </div>
      <div className="pb-card">
        <div className="pb-card-head"><h2>Funds pending / still to be raised</h2><button className="pb-btn sm" style={{ marginLeft: "auto" }} onClick={() => update((d) => { d.finance.pending.push({ id: uid(), source: "", amount: "", rights: "", participation: "Will apply", date: "" }); })}><Icon name="plus" /> Source</button></div>
        {table("pending", ["Status", "Expected notification"])}
        <table className="pb-table" style={{ marginTop: 8 }}>
          <tbody>
            <tr><td className="muted">TBD / additional funding to be sought</td><td className="num">{money(Math.max(0, gap))}</td></tr>
            <tr className="total-row"><td>FUNDS SECURED + PENDING</td><td className="num">{money(sec + pen)} · {pct(sec + pen)}</td></tr>
            <tr className="grand-row"><td>TOTAL BUDGET</td><td className="num">{money(calc.grand)}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------- Project info ----------------
const FIELDS: [keyof Meta, string][] = [
  ["title", "Film / series title"], ["subtitle", "Subtitle (e.g. 3 Episodes)"], ["budgetDate", "Budget date"], ["company", "Production company"],
  ["execProducers", "Executive producers"], ["director", "Director"], ["producer", "Producer"], ["editor", "Editor"], ["dop", "Director of photography"],
  ["lineProducer", "Line producer"], ["preparedBy", "Budget prepared by"], ["length", "Length"], ["originalFootage", "Original footage"],
  ["archivalFootage", "Archival footage"], ["graphics", "Graphics / animation"], ["shootingFormat", "Shooting format"], ["editingFormat", "Editing format"],
  ["finishingFormat", "Finishing format"], ["locations", "Locations"], ["union", "Union / guild"], ["deliveryDate", "Delivery date"],
];

export function InfoView({ doc, update }: ViewProps) {
  return (
    <div className="pb-page">
      <div className="pb-head"><div><h1>Project info</h1><p>The assumptions at the top of the budget and the PDF: who, what length, which formats, where.</p></div></div>
      <div className="pb-card">
        <div className="pb-form">
          {FIELDS.map(([k, label]) => (
            <label key={k} className="pb-field">{label}
              <input className="pb-input" type={k === "budgetDate" ? "date" : "text"} value={String(doc.meta[k] ?? "")} onChange={(e) => update((d) => { (d.meta[k] as string) = e.target.value; })} />
            </label>
          ))}
        </div>
        <div className="pb-form" style={{ marginTop: 12 }}>
          {[0, 1, 2].map((i) => (
            <label key={i} className="pb-field">Additional note #{i + 1}
              <input className="pb-input" value={doc.meta.notes[i] ?? ""} onChange={(e) => update((d) => { d.meta.notes[i] = e.target.value; })} />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------------- Versions ----------------
export function VersionsView({ doc, budgetId, replace }: ViewProps & { replace: (d: BudgetDoc) => void }) {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof listVersions>>>([]);
  const [label, setLabel] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const load = () => listVersions(budgetId).then(setRows).catch(() => setRows([]));
  useEffect(() => { load(); }, [budgetId]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="pb-page">
      <div className="pb-head"><div><h1>Versions</h1><p>Save a copy when you send a budget out (&ldquo;v.5 submitted to funder&rdquo;), so you can always get back to exactly what they saw. For a different plan (Plan B or C), use Duplicate in the ⋯ menu instead.</p></div></div>
      <div className="pb-card">
        <form style={{ display: "flex", gap: 8 }} onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await saveVersion(budgetId, label || `v.${rows.length + 1}`, doc); setMsg(r.ok ? "Saved." : `Couldn't save: ${r.error}`); setLabel(""); load(); }); }}>
          <input className="pb-input" placeholder={`v.${rows.length + 1} SUBMITTED`} value={label} onChange={(e) => setLabel(e.target.value)} />
          <button className="pb-btn dark" disabled={pending}>Save version</button>
        </form>
        {msg ? <p className="muted" style={{ marginTop: 8 }}>{msg}</p> : null}
      </div>
      <div className="pb-card">
        {rows.length ? (
          <table className="pb-table">
            <thead><tr><th>Version</th><th>Saved</th><th className="num">Grand total</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><b>{r.label}</b></td>
                  <td className="muted">{new Date(r.created_at).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}{r.created_by ? ` · ${r.created_by.split("@")[0]}` : ""}</td>
                  <td className="num">{money(Number(r.grand_total))}</td>
                  <td className="num"><button className="pb-btn sm" disabled={pending} onClick={() => start(async () => { const d = await getVersion(r.id); if (d && confirm(`Replace the current budget with "${r.label}"? You can undo this.`)) replace(d); })}>Restore</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="pb-empty">No saved versions yet.</div>}
      </div>
    </div>
  );
}
