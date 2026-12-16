"use client";
import { memo, useEffect, useMemo, useState } from "react";
import { type Account, type AccountCalc, type Line, type LineKind, money, num, pctFmt, uid } from "@/lib/budget/model";
import { Icon } from "./icons";
import { Menu } from "./BudgetApp";
import type { Update, ViewProps } from "./types";

const isExpr = (s: string) => /[A-Za-z_]/.test(s) || /[+*/()-]/.test(s.replace(/^-/, ""));

export default function DetailView({ doc, calc, update, focus, clearFocus }: ViewProps & { focus: string | null; clearFocus: () => void }) {
  const [q, setQ] = useState("");
  const [hideEmpty, setHideEmpty] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>(() => (doc.accounts[0] ? { [doc.accounts[0].id]: true } : {}));
  const envKey = useMemo(() => JSON.stringify(calc.env), [calc.env]);
  const globalNames = useMemo(() => Object.keys(calc.env).sort(), [calc.env]);

  useEffect(() => {
    if (!focus) return;
    setOpen((o) => ({ ...o, [focus]: true }));
    requestAnimationFrame(() => document.getElementById(`acct-${focus}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    clearFocus();
  }, [focus, clearFocus]);

  const needle = q.trim().toLowerCase();
  const matches = (a: Account) => !needle || `${a.code} ${a.name}`.toLowerCase().includes(needle) || a.lines.some((l) => `${l.code} ${l.desc}`.toLowerCase().includes(needle));
  const jump = (id: string) => {
    setOpen((o) => ({ ...o, [id]: true }));
    requestAnimationFrame(() => document.getElementById(`acct-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const allOpen = doc.accounts.every((a) => open[a.id]);

  return (
    <div className="pb-page">
      <div className="pb-head">
        <div style={{ flex: 1 }}>
          <h1>Budget detail</h1>
          <p># × X × Rate = Total. Type a number or a global (like <code>SHOOTINTW_DAYS</code> or <code>EDIT_WEEKS/4.33</code>) in any of the three. Payroll lines marked <span className="pb-fr on" style={{ display: "inline-grid", placeItems: "center", width: 18, height: 18 }}>F</span> feed the account&apos;s fringe line.</p>
        </div>
      </div>
      <div className="pb-card tight pb-toolbar">
        <input className="pb-search" placeholder="Search accounts and lines" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="pb-toggle"><input type="checkbox" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)} /> Hide empty lines</label>
        <button className="pb-btn sm" onClick={() => setOpen(allOpen ? {} : Object.fromEntries(doc.accounts.map((a) => [a.id, true])))}>{allOpen ? "Collapse all" : "Expand all"}</button>
        <GlobalsPicker names={globalNames} env={calc.env} />
        <span style={{ marginLeft: "auto" }} className="muted">{doc.accounts.length} accounts · {doc.accounts.reduce((n, a) => n + a.lines.filter((l) => l.kind === "line").length, 0)} lines</span>
      </div>
      <div className="pb-detail">
        <nav className="pb-card pb-acctnav" aria-label="Accounts">
          {doc.groups.map((g) => (
            <div key={g.id}>
              <h4>{g.name}</h4>
              {doc.accounts.filter((a) => a.group === g.id && matches(a) && (!hideEmpty || calc.accounts[a.id].total)).map((a) => (
                <a key={a.id} href={`#acct-${a.id}`} className={calc.accounts[a.id].total ? "" : "zero"} onClick={(e) => { e.preventDefault(); jump(a.id); }}>
                  <span className="c">{a.code}</span><span className="n">{a.name}</span><span className="t">{shortMoney(calc.accounts[a.id].total)}</span>
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
          {doc.groups.map((g) => {
            const accts = doc.accounts.filter((a) => a.group === g.id);
            return (
              <section key={g.id} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", padding: "10px 6px 0" }}>
                  <h2 style={{ flex: 1 }}>{g.name}</h2>
                  <span className="num" style={{ fontWeight: 600 }}>{money(calc.groups[g.id] ?? 0)}</span>
                </div>
                {accts.filter((a) => matches(a) && (!hideEmpty || calc.accounts[a.id].total)).map((a) => (
                  <AccountCard key={a.id} account={a} ac={calc.accounts[a.id]} envKey={envKey} update={update}
                    open={!!open[a.id] || !!needle} toggle={() => setOpen((o) => ({ ...o, [a.id]: !o[a.id] }))}
                    hideEmpty={hideEmpty} needle={needle} groups={doc.groups.map((x) => ({ id: x.id, name: x.name }))} />
                ))}
                <div>
                  <button className="pb-btn sm ghost" onClick={() => {
                    const id = uid();
                    update((d) => {
                      const last = [...d.accounts].reverse().find((x) => x.group === g.id);
                      const code = last ? String(Number(last.code) + 100) : "";
                      const at = last ? d.accounts.indexOf(d.accounts.find((x) => x.id === last.id)!) + 1 : d.accounts.length;
                      d.accounts.splice(at, 0, { id, code, name: "NEW ACCOUNT", group: g.id, lines: [blankLine("line")] });
                    });
                    setOpen((o) => ({ ...o, [id]: true }));
                  }}><Icon name="plus" /> Account in {g.name.toLowerCase()}</button>
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function shortMoney(n: number) {
  if (!n) return "–";
  if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (Math.abs(n) >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

function GlobalsPicker({ names, env }: { names: string[]; env: Record<string, number> }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState("");
  return (
    <div className="pb-menu">
      <button className="pb-btn sm" onClick={() => setOpen((o) => !o)}><Icon name="globe" /> Globals</button>
      {open ? (
        <div className="pb-menu-pop" style={{ left: 0, right: "auto", width: 300, maxHeight: 360, overflow: "auto" }} onMouseLeave={() => setOpen(false)}>
          <div className="pb-help" style={{ padding: "4px 10px 8px" }}>Click to copy, then paste into #, X or Rate.</div>
          {names.map((n) => (
            <button key={n} onClick={() => { navigator.clipboard?.writeText(n); setCopied(n); }} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
              <code>{n}</code><span className="muted num">{copied === n ? "copied" : Math.abs(env[n]) < 1 && env[n] ? pctFmt(env[n]) : num(env[n])}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export const blankLine = (kind: LineKind, code = ""): Line => ({
  id: uid(), kind, code, desc: kind === "fringe" ? "Personnel Taxes (fringes)" : "", qty: "", unit: kind === "line" ? "allow" : kind === "fringe" ? "payroll" : "",
  x: kind === "line" ? "1" : "", rate: kind === "fringe" ? "FRINGE" : "",
});

const KIND_LABEL: Record<LineKind, string> = { line: "Line", sub: "Subaccount", group: "Label", note: "Note", fringe: "Fringe" };

type CardProps = {
  account: Account; ac: AccountCalc; envKey: string; update: Update; open: boolean; toggle: () => void; hideEmpty: boolean; needle: string;
  groups: { id: string; name: string }[];
};

const AccountCard = memo(function AccountCard({ account: a, ac, update, open, toggle, hideEmpty, needle, groups }: CardProps) {
  const up = (fn: (acc: Account) => void) => update((d) => { const x = d.accounts.find((y) => y.id === a.id); if (x) fn(x); });
  const setLine = (lid: string, patch: Partial<Line>) => up((x) => { const l = x.lines.find((y) => y.id === lid); if (l) Object.assign(l, patch); });
  const insert = (at: number, kind: LineKind) => up((x) => x.lines.splice(at, 0, blankLine(kind)));
  const move = (i: number, dir: -1 | 1) => up((x) => { const j = i + dir; if (j < 0 || j >= x.lines.length) return; [x.lines[i], x.lines[j]] = [x.lines[j], x.lines[i]]; });

  // Which rows are hidden by "hide empty" (zero lines, and subaccounts that total zero with everything under them).
  const hidden = new Set<string>();
  if (hideEmpty) {
    let curSubZero = false;
    for (const l of a.lines) {
      if (l.kind === "sub") { curSubZero = !ac.subs[l.id]; if (curSubZero) hidden.add(l.id); continue; }
      if (curSubZero) { hidden.add(l.id); continue; }
      if ((l.kind === "line" || l.kind === "fringe") && !ac.lines[l.id]?.total) hidden.add(l.id);
    }
  }

  return (
    <div className={`pb-card pb-acct ${open ? "open" : ""}`} id={`acct-${a.id}`}>
      <div className="pb-acct-head" onClick={toggle}>
        <Icon name="chev" className="ic chev" />
        <span className="code">{a.code}</span>
        <span className="name">{a.name}</span>
        <span className="tot">{money(ac.total)}</span>
      </div>
      {open ? (
        <div className="pb-acct-body">
          <div style={{ display: "flex", gap: 8, padding: "10px 14px", alignItems: "center", flexWrap: "wrap", borderBottom: "1px solid var(--line)" }}>
            <input className="pb-input" style={{ width: 90 }} value={a.code} onChange={(e) => up((x) => { x.code = e.target.value; })} aria-label="Account number" />
            <input className="pb-input" style={{ flex: 1, minWidth: 200, fontWeight: 600 }} value={a.name} onChange={(e) => up((x) => { x.name = e.target.value; })} aria-label="Account name" />
            <select className="pb-input" style={{ width: "auto" }} value={a.group} onChange={(e) => up((x) => { x.group = e.target.value; })} aria-label="Top sheet group">
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <Menu items={[
              { label: "Move account up", run: () => update((d) => { const i = d.accounts.findIndex((x) => x.id === a.id); if (i > 0) [d.accounts[i - 1], d.accounts[i]] = [d.accounts[i], d.accounts[i - 1]]; }) },
              { label: "Move account down", run: () => update((d) => { const i = d.accounts.findIndex((x) => x.id === a.id); if (i < d.accounts.length - 1) [d.accounts[i + 1], d.accounts[i]] = [d.accounts[i], d.accounts[i + 1]]; }) },
              { label: "Clear all quantities", run: () => up((x) => x.lines.forEach((l) => { if (l.kind === "line") l.qty = ""; })) },
              { label: "-", run: () => {} },
              { label: "Delete account", danger: true, run: () => { if (confirm(`Delete ${a.code} ${a.name} and its ${a.lines.length} lines? (Undo with ⌘Z.)`)) update((d) => { d.accounts = d.accounts.filter((x) => x.id !== a.id); }); } },
            ]} />
          </div>
          <table className="pb-lines">
            <thead>
              <tr>
                <th>Acct</th><th>Description</th><th className="num">#</th><th>Unit</th><th className="num">X</th><th className="num">Rate</th><th className="num">Total</th><th />
              </tr>
            </thead>
            <tbody>
              {a.lines.map((l, i) => {
                if (hidden.has(l.id)) return null;
                if (needle && l.kind === "line" && !`${l.code} ${l.desc}`.toLowerCase().includes(needle) && !`${a.code} ${a.name}`.toLowerCase().includes(needle)) return null;
                const lc = ac.lines[l.id];
                const total = l.kind === "sub" ? ac.subs[l.id] : lc?.total;
                return (
                  <tr key={l.id} className={`k-${l.kind} ${l.kind === "line" && !total ? "zero" : ""}`}>
                    <td className="c-code"><input className="pb-cell" value={l.code} onChange={(e) => setLine(l.id, { code: e.target.value })} aria-label="Account code" /></td>
                    <td><Desc value={l.desc} onChange={(v) => setLine(l.id, { desc: v })} kind={l.kind} /></td>
                    {l.kind === "line" ? (
                      <>
                        <td className="c-qty"><Num value={l.qty} shown={lc?.qty} bad={!!lc?.error && isExpr(l.qty)} onChange={(v) => setLine(l.id, { qty: v })} label="#" /></td>
                        <td className="c-unit"><input className="pb-cell" value={l.unit} onChange={(e) => setLine(l.id, { unit: e.target.value })} aria-label="Unit" /></td>
                        <td className="c-x"><Num value={l.x} shown={lc?.x} onChange={(v) => setLine(l.id, { x: v })} label="X" /></td>
                        <td className="c-rate"><Num value={l.rate} shown={lc?.rate} onChange={(v) => setLine(l.id, { rate: v })} label="Rate" /></td>
                      </>
                    ) : l.kind === "fringe" ? (
                      <>
                        <td className="c-qty" title="Base: the payroll lines marked F in this subaccount, or in the whole account. Type a number to override.">
                          <Num value={l.qty} placeholder={money(lc?.base ?? 0)} shown={lc?.base} onChange={(v) => setLine(l.id, { qty: v })} label="Base" />
                        </td>
                        <td className="c-unit"><input className="pb-cell" value={l.unit} onChange={(e) => setLine(l.id, { unit: e.target.value })} aria-label="Unit" /></td>
                        <td className="c-x" />
                        <td className="c-rate"><Num value={l.rate} shown={lc?.rate} pct onChange={(v) => setLine(l.id, { rate: v })} label="Rate" /></td>
                      </>
                    ) : <td colSpan={4} />}
                    <td className="c-tot num" style={l.kind === "sub" ? { fontWeight: 600 } : undefined}>
                      {l.kind === "line" || l.kind === "fringe" || l.kind === "sub" ? money(total ?? 0) : ""}
                      {lc?.error ? <div className="pb-eval" style={{ color: "#c43c3c", padding: 0 }}>{lc.error}</div> : null}
                    </td>
                    <td className="c-act">
                      {l.kind === "line" ? (
                        <button className={`pb-fr ${l.fringe ? "on" : ""}`} title={l.fringe ? "Payroll: counted in fringes" : "Not payroll (contractor, rental, purchase)"} onClick={() => setLine(l.id, { fringe: !l.fringe })}>F</button>
                      ) : null}
                      <Menu items={[
                        { label: "Insert line below", run: () => insert(i + 1, "line") },
                        { label: "Insert label below", run: () => insert(i + 1, "group") },
                        { label: "Insert subaccount below", run: () => insert(i + 1, "sub") },
                        { label: "Insert fringe below", run: () => insert(i + 1, "fringe") },
                        { label: "Insert note below", run: () => insert(i + 1, "note") },
                        { label: "Duplicate", run: () => up((x) => x.lines.splice(i + 1, 0, { ...structuredClone(l), id: uid() })) },
                        { label: "-", run: () => {} },
                        { label: "Move up", run: () => move(i, -1) },
                        { label: "Move down", run: () => move(i, 1) },
                        ...(["line", "group", "sub", "note", "fringe"] as LineKind[]).filter((k) => k !== l.kind).map((k) => ({
                          label: `Make it a ${KIND_LABEL[k].toLowerCase()}`, run: () => setLine(l.id, { kind: k, ...(k === "fringe" ? { rate: "FRINGE", qty: "" } : {}), ...(k === "line" && !l.x ? { x: "1" } : {}) }),
                        })),
                        { label: "-", run: () => {} },
                        { label: "Delete", danger: true, run: () => up((x) => { x.lines = x.lines.filter((y) => y.id !== l.id); }) },
                      ]} />
                    </td>
                  </tr>
                );
              })}
              <tr className="subtot"><td /><td>Total {a.code} {a.name}</td><td colSpan={4} /><td className="num" style={{ color: "var(--ink)" }}>{money(ac.total)}</td><td /></tr>
            </tbody>
          </table>
          <div className="pb-addrow">
            <button className="pb-btn sm" onClick={() => insert(a.lines.length, "line")}><Icon name="plus" /> Line</button>
            <button className="pb-btn sm ghost" onClick={() => insert(a.lines.length, "sub")}>+ Subaccount</button>
            <button className="pb-btn sm ghost" onClick={() => insert(a.lines.length, "group")}>+ Label</button>
            <button className="pb-btn sm ghost" onClick={() => insert(a.lines.length, "fringe")}>+ Fringe</button>
            <button className="pb-btn sm ghost" onClick={() => insert(a.lines.length, "note")}>+ Note</button>
            {ac.fringeBase ? <span className="muted" style={{ marginLeft: "auto", fontSize: 12, alignSelf: "center" }}>Payroll in this account: {money(ac.fringeBase)}</span> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}, (p, n) => p.account === n.account && p.envKey === n.envKey && p.open === n.open && p.hideEmpty === n.hideEmpty && p.needle === n.needle && p.groups.length === n.groups.length);

function Desc({ value, onChange, kind }: { value: string; onChange: (v: string) => void; kind: LineKind }) {
  const rows = Math.max(1, value.split("\n").reduce((n, s) => n + Math.max(1, Math.ceil(s.length / 95)), 0));
  return (
    <textarea className="pb-cell" rows={Math.min(rows, 8)} value={value} placeholder={kind === "sub" ? "SUBACCOUNT NAME" : kind === "group" ? "Label (e.g. a crew member or a trip)" : kind === "note" ? "Note" : "Description"}
      onChange={(e) => onChange(e.target.value)} aria-label="Description" />
  );
}

function Num({ value, shown, onChange, label, bad, pct, placeholder }: { value: string; shown?: number; onChange: (v: string) => void; label: string; bad?: boolean; pct?: boolean; placeholder?: string }) {
  const expr = isExpr(value) && !/^\s*-?[\d.,]+\s*%?\s*$/.test(value);
  return (
    <div>
      <input className={`pb-cell num ${expr ? "expr" : ""} ${bad ? "bad" : ""}`} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} aria-label={label} spellCheck={false} />
      {expr && shown !== undefined ? <div className="pb-eval">= {pct ? pctFmt(shown) : num(shown)}</div> : null}
    </div>
  );
}
