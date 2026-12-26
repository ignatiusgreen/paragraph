// Production budget model: one JSON document per budget.
// Shape follows the IDA Documentary Budget Template (Robert Bahar, 2024): Schedule -> Globals -> Budget Detail -> Topsheet -> Finance Plan.

export type LineKind = "line" | "sub" | "group" | "note" | "fringe";

export interface Line {
  id: string;
  kind: LineKind;
  code: string;
  desc: string;
  qty: string; // number or expression with globals, e.g. "SHOOTINTW_DAYS" or "(EDIT_WEEKS+FINISH_WEEKS)/4.33"
  unit: string;
  x: string;
  rate: string; // for fringe lines: a percent or global, e.g. "FRINGE" or "6.2%"
  fringe?: boolean; // payroll line: counted in this account's fringe base
  note?: string;
}

export interface Account {
  id: string;
  code: string;
  name: string;
  group: string; // Group id
  lines: Line[];
}

export interface Group {
  id: string;
  name: string; // e.g. "ABOVE-THE-LINE", "PRODUCTION"
  totalLabel: string; // e.g. "SUBTOTAL ABOVE-THE-LINE (ATL)"
  line: "atl" | "btl" | "other";
}

export interface Fee {
  id: string;
  code: string;
  label: string;
  pct: string; // percent or global, "" when flat
  base: "subtotal" | "atl" | "btl" | "custom";
  customBase: string;
  flat: string; // flat amount, used when pct is empty
}

export interface Phase {
  id: string;
  name: string;
  start: number; // week index, 0 = first week
  length: number; // weeks
  color: string;
  global: string; // e.g. "PREP_WEEKS"; "" = none
  note: string;
}

export interface ShootType {
  id: string;
  name: string;
  letter: string; // shown in the grid, e.g. "i" interviews, "v" visuals/verite
  global: string;
  color: string;
  days: Record<string, number>; // week index -> shoot days that week
}

export interface CrewRow {
  id: string;
  role: string;
  start: number;
  length: number;
  alloc: number; // 1 = full time, 0.5 = half time
  global: string;
}

export interface Milestone {
  id: string;
  name: string;
  week: number;
  phase?: string; // id of the phase it moves with; "" = stays put. Missing on older budgets until normalize() ties it.
  at?: number; // where in that phase: 0 = its first week, 1 = the week after its last
  off?: number; // weeks before the phase starts (negative) or after it ends
}

export interface Schedule {
  start: string; // ISO date of the Monday of week 1
  phases: Phase[];
  shoot: ShootType[];
  crew: CrewRow[];
  milestones: Milestone[];
  extraWeeks: number; // weeks shown after the last bar
}

export interface Global {
  id: string;
  name: string;
  value: string; // number, percent or expression
  desc: string;
}

export interface FinanceRow {
  id: string;
  source: string;
  amount: string;
  rights: string;
  participation: string; // secured: revenue participation; pending: status
  date: string; // pending: expected notification date
}

export interface Meta {
  title: string;
  subtitle: string; // e.g. "3 Episodes"
  budgetDate: string;
  company: string;
  execProducers: string;
  director: string;
  producer: string;
  editor: string;
  dop: string;
  lineProducer: string;
  preparedBy: string;
  length: string;
  originalFootage: string;
  archivalFootage: string;
  graphics: string;
  shootingFormat: string;
  editingFormat: string;
  finishingFormat: string;
  locations: string;
  union: string;
  deliveryDate: string;
  notes: string[];
  currency: string;
}

export interface BudgetDoc {
  v: 1;
  chart: "ida" | "studio";
  meta: Meta;
  schedule: Schedule;
  globals: Global[];
  groups: Group[];
  accounts: Account[];
  fees: Fee[];
  finance: { secured: FinanceRow[]; pending: FinanceRow[] };
}

export const uid = () => Math.random().toString(36).slice(2, 10);

// ---------- Expressions ----------
// Numbers, percents, global names, + - * / and parentheses. No eval.
export type Env = Record<string, number>;

export function evalExpr(src: string, env: Env): { value: number; error?: string } {
  const s = (src ?? "").trim().replace(/^=/, "").replace(/,/g, "");
  if (!s) return { value: 0 };
  let i = 0;
  const peek = () => s[i];
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  const fail = (m: string): never => { throw new Error(m); };
  function primary(): number {
    ws();
    const c = peek();
    if (c === "(") { i++; const v = expr(); ws(); if (peek() !== ")") fail("missing )"); i++; return pct(v); }
    if (c === "-") { i++; return -primary(); }
    if (c === "+") { i++; return primary(); }
    if (c === "$") { i++; return primary(); }
    let m = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(s.slice(i));
    if (m) { i += m[0].length; return pct(parseFloat(m[0])); }
    m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
    if (m) {
      i += m[0].length;
      const k = m[0].toUpperCase();
      if (!(k in env)) fail(`unknown global ${m[0]}`);
      return pct(env[k]);
    }
    return fail(`can't read "${s.slice(i, i + 8)}"`);
  }
  function pct(v: number) { ws(); if (peek() === "%") { i++; return v / 100; } return v; }
  function term(): number {
    let v = primary();
    for (;;) { ws(); const c = peek(); if (c === "*") { i++; v *= primary(); } else if (c === "/") { i++; const d = primary(); v = d === 0 ? 0 : v / d; } else return v; }
  }
  function expr(): number {
    let v = term();
    for (;;) { ws(); const c = peek(); if (c === "+") { i++; v += term(); } else if (c === "-") { i++; v -= term(); } else return v; }
  }
  try {
    const v = expr(); ws();
    if (i < s.length) fail(`can't read "${s.slice(i, i + 8)}"`);
    return { value: Number.isFinite(v) ? v : 0 };
  } catch (e) {
    return { value: 0, error: (e as Error).message };
  }
}

// ---------- Schedule ----------
export function scheduleSpan(s: Schedule) {
  const bars = [...s.phases.map((p) => p.start + p.length), ...s.crew.map((c) => c.start + c.length), ...s.milestones.map((m) => m.week + 1),
    ...s.shoot.flatMap((t) => Object.keys(t.days).filter((k) => t.days[k]).map((k) => +k + 1))];
  const end = Math.max(1, ...bars);
  const startMin = Math.min(0, ...s.phases.map((p) => p.start));
  return { first: startMin, end, total: end - startMin };
}

export function shootTotal(t: ShootType) { return Object.values(t.days).reduce((a, b) => a + (+b || 0), 0); }

export function weekDate(start: string, week: number) {
  const d = new Date(start + "T12:00:00");
  d.setDate(d.getDate() + week * 7);
  return d;
}

export const fmtDate = (d: Date, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) => d.toLocaleDateString("en-US", opts);

/** Globals that come from the schedule. Their names are fixed by the schedule rows. */
export function scheduleGlobals(s: Schedule): { name: string; value: number; desc: string }[] {
  const out: { name: string; value: number; desc: string }[] = [];
  for (const t of s.shoot) if (t.global) out.push({ name: t.global.toUpperCase(), value: shootTotal(t), desc: `days ${t.name.toLowerCase()}` });
  for (const p of s.phases) if (p.global) out.push({ name: p.global.toUpperCase(), value: p.length, desc: `weeks ${p.name.toLowerCase()}` });
  for (const c of s.crew) if (c.global) out.push({ name: c.global.toUpperCase(), value: c.length, desc: `weeks ${c.role}${c.alloc !== 1 ? ` (${Math.round(c.alloc * 100)}% time)` : ""}` });
  const span = scheduleSpan(s);
  const phaseEnd = Math.max(0, ...s.phases.map((p) => p.start + p.length));
  const phaseStart = Math.min(...s.phases.map((p) => p.start), phaseEnd);
  const weeks = s.phases.length ? phaseEnd - phaseStart : span.total;
  out.push({ name: "TOTAL_WEEKS", value: weeks, desc: "weeks total (first phase to last)" });
  out.push({ name: "TOTAL_MONTHS", value: weeks / 4.33, desc: "months total (weeks / 4.33)" });
  out.push({ name: "TOTAL_SHOOT_DAYS", value: s.shoot.reduce((a, t) => a + shootTotal(t), 0), desc: "shoot days, all types" });
  return out;
}

// ---------- Milestones follow phases ----------
/** Pick the phase a milestone belongs to: by its name (cuts and picture lock go with the edit), else the shortest phase that holds it, else the nearest one. */
export function pickPhase(s: Schedule, m: Milestone): Phase | null {
  const named = (re: RegExp) => s.phases.find((p) => re.test(p.name));
  if (/edit|cut|assembl|lock|rough|fine/i.test(m.name)) { const p = named(/edit/i); if (p) return p; }
  if (/deliver/i.test(m.name)) { const p = named(/festival|distribut|deliver/i) ?? named(/finish|post/i); if (p) return p; }
  if (/shoot|wrap/i.test(m.name)) { const p = named(/shoot|production/i); if (p) return p; }
  let best: Phase | null = null, bestScore = Infinity;
  for (const p of s.phases) {
    const inside = m.week >= p.start && m.week <= p.start + p.length;
    const dist = inside ? 0 : Math.min(Math.abs(m.week - p.start), Math.abs(m.week - (p.start + p.length)));
    const score = dist * 1000 + p.length;
    if (score < bestScore) { bestScore = score; best = p; }
  }
  return best;
}

/** Record where a milestone sits against its phase: a share of the way through it, or weeks before or after it. */
export function placeInPhase(m: Milestone, p: Phase) {
  m.phase = p.id;
  const end = p.start + p.length;
  if (m.week < p.start) { m.at = 0; m.off = m.week - p.start; }
  else if (m.week > end) { m.at = 1; m.off = m.week - end; }
  else { m.at = p.length ? (m.week - p.start) / p.length : 0; m.off = 0; }
}

/** Tie a milestone to a phase: the one it already follows, or the best match. */
export function tieMilestone(s: Schedule, m: Milestone) {
  const p = (m.phase && s.phases.find((x) => x.id === m.phase)) || pickPhase(s, m);
  if (!p) { m.phase = ""; delete m.at; delete m.off; return; }
  placeInPhase(m, p);
}

/** Move each tied milestone to its place in its phase, after a phase moved or changed length. */
export function syncMilestones(s: Schedule) {
  for (const m of s.milestones) {
    if (!m.phase) continue;
    const p = s.phases.find((x) => x.id === m.phase);
    if (!p) { m.phase = ""; delete m.at; delete m.off; continue; }
    m.week = Math.max(0, p.start + Math.round((m.at ?? 0) * p.length) + (m.off ?? 0));
  }
}

// ---------- Editing schedule numbers from the Globals page ----------
export const DAYS_PER_SHOOT_WEEK = 5;

/** Set a shoot type's total days. Adds days after its last shoot week (topping that week up to 5 first), or removes them from the end. */
export function setShootDays(s: Schedule, t: ShootType, total: number) {
  total = Math.max(0, Math.round(total));
  let have = shootTotal(t);
  const weeksUsed = () => Object.keys(t.days).filter((k) => t.days[k]).map(Number).sort((a, b) => a - b);
  while (have > total) {
    const w = weeksUsed().pop()!;
    const take = Math.min(t.days[w], have - total);
    t.days[w] -= take; have -= take;
    if (!t.days[w]) delete t.days[w];
  }
  if (have < total) {
    const used = weeksUsed();
    const shootPhase = s.phases.find((p) => /shoot|production/i.test(p.name) && !/pre|post/i.test(p.name));
    let w = used.length ? used[used.length - 1] : (shootPhase?.start ?? 0);
    while (have < total) {
      const room = DAYS_PER_SHOOT_WEEK - (t.days[w] ?? 0);
      if (room > 0) { const add = Math.min(room, total - have); t.days[w] = (t.days[w] ?? 0) + add; have += add; }
      w++;
    }
  }
}

/** Change the schedule from a global's new value. Returns false for globals the schedule works out itself (totals). */
export function setScheduleGlobal(s: Schedule, name: string, value: number): boolean {
  const n = name.toUpperCase();
  const t = s.shoot.find((x) => x.global.toUpperCase() === n);
  if (t) { setShootDays(s, t, value); return true; }
  const p = s.phases.find((x) => x.global.toUpperCase() === n);
  if (p) { p.length = Math.max(1, Math.round(value)); syncMilestones(s); return true; }
  const c = s.crew.find((x) => x.global.toUpperCase() === n);
  if (c) { c.length = Math.max(1, Math.round(value)); return true; }
  return false;
}

export function buildEnv(doc: BudgetDoc): { env: Env; errors: Record<string, string> } {
  const env: Env = {};
  const errors: Record<string, string> = {};
  for (const g of scheduleGlobals(doc.schedule)) env[g.name] = g.value;
  // Custom globals may refer to schedule globals and to each other (a few passes settle the order).
  for (let pass = 0; pass < 4; pass++) {
    for (const g of doc.globals) {
      const r = evalExpr(g.value, env);
      env[g.name.toUpperCase()] = r.value;
      if (r.error) errors[g.id] = r.error; else delete errors[g.id];
    }
  }
  return { env, errors };
}

// ---------- Totals ----------
export interface LineCalc { total: number; qty: number; x: number; rate: number; base?: number; error?: string }
export interface AccountCalc { total: number; lines: Record<string, LineCalc>; subs: Record<string, number>; fringeBase: number }

export function calcAccount(a: Account, env: Env): AccountCalc {
  const lines: Record<string, LineCalc> = {};
  let total = 0, fringeBase = 0;
  // Scope of each row: the subaccount it sits under ("" = none). A fringe row totals the payroll lines in its own
  // subaccount; when its subaccount holds no lines of its own (e.g. "1299 Total Fringes"), it covers the whole account.
  const scope: Record<string, string> = {};
  const subHasLines: Record<string, boolean> = {};
  let cur = "";
  for (const l of a.lines) {
    if (l.kind === "sub") { cur = l.id; continue; }
    scope[l.id] = cur;
    if (l.kind === "line") subHasLines[cur] = true;
  }
  const scopeBase: Record<string, number> = {};
  for (const l of a.lines) {
    if (l.kind !== "line") continue;
    const q = evalExpr(l.qty, env), x = l.x.trim() === "" ? { value: 1 } : evalExpr(l.x, env), r = evalExpr(l.rate, env);
    const t = q.value * x.value * r.value;
    lines[l.id] = { total: t, qty: q.value, x: x.value, rate: r.value, error: q.error || x.error || r.error };
    total += t;
    if (l.fringe) { fringeBase += t; scopeBase[scope[l.id]] = (scopeBase[scope[l.id]] ?? 0) + t; }
  }
  for (const l of a.lines) {
    if (l.kind !== "fringe") continue;
    const r = evalExpr(l.rate, env);
    const s = scope[l.id];
    const auto = s && subHasLines[s] ? scopeBase[s] ?? 0 : fringeBase;
    const base = l.qty.trim() ? evalExpr(l.qty, env).value : auto;
    const t = base * r.value;
    lines[l.id] = { total: t, qty: base, x: 1, rate: r.value, base, error: r.error };
    total += t;
  }
  // Subaccount subtotals: a "sub" row totals everything under it until the next "sub".
  const subs: Record<string, number> = {};
  for (const l of a.lines) if (l.kind === "sub") subs[l.id] = 0;
  for (const l of a.lines) if (scope[l.id] && lines[l.id]) subs[scope[l.id]] += lines[l.id].total;
  return { total, lines, subs, fringeBase };
}

export interface BudgetCalc {
  env: Env;
  globalErrors: Record<string, string>;
  accounts: Record<string, AccountCalc>;
  groups: Record<string, number>;
  atl: number; btl: number; other: number; subtotal: number;
  fees: Record<string, number>;
  feesTotal: number;
  grand: number;
}

export function calcBudget(doc: BudgetDoc): BudgetCalc {
  const { env, errors } = buildEnv(doc);
  const accounts: Record<string, AccountCalc> = {};
  const groups: Record<string, number> = {};
  let atl = 0, btl = 0, other = 0;
  for (const g of doc.groups) groups[g.id] = 0;
  for (const a of doc.accounts) {
    const c = calcAccount(a, env);
    accounts[a.id] = c;
    groups[a.group] = (groups[a.group] ?? 0) + c.total;
    const g = doc.groups.find((x) => x.id === a.group);
    if (g?.line === "atl") atl += c.total; else if (g?.line === "btl") btl += c.total; else other += c.total;
  }
  const subtotal = atl + btl + other;
  const fees: Record<string, number> = {};
  let feesTotal = 0;
  for (const f of doc.fees) {
    let v: number;
    if (f.pct.trim()) {
      const base = f.base === "atl" ? atl : f.base === "btl" ? btl : f.base === "custom" ? evalExpr(f.customBase, env).value : subtotal;
      v = base * evalExpr(f.pct, env).value;
    } else v = evalExpr(f.flat, env).value;
    fees[f.id] = v;
    feesTotal += v;
  }
  return { env, globalErrors: errors, accounts, groups, atl, btl, other, subtotal, fees, feesTotal, grand: subtotal + feesTotal };
}

export function feeBase(f: Fee, c: BudgetCalc) {
  return f.base === "atl" ? c.atl : f.base === "btl" ? c.btl : f.base === "custom" ? evalExpr(f.customBase, c.env).value : c.subtotal;
}

// ---------- Formatting ----------
export const money = (n: number, cents = false) =>
  (n < 0 ? "-" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
export const num = (n: number) => (Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
export const pctFmt = (n: number) => `${(Math.round(n * 10000) / 100).toString()}%`;

/** Normalize a doc loaded from the database (older or partial shapes). */
export function normalize(doc: BudgetDoc): BudgetDoc {
  doc.schedule.extraWeeks ??= 4;
  doc.schedule.milestones ??= [];
  for (const m of doc.schedule.milestones) if (m.phase === undefined) tieMilestone(doc.schedule, m);
  doc.finance ??= { secured: [], pending: [] };
  doc.meta.notes ??= ["", "", ""];
  return doc;
}
