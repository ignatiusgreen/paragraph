// The home page's "Most active" widget: for each section, the project with the most going on lately.
// No imports on purpose: the tests load this file directly.

type P = { id: string; kind: string; title: string; stage: string; archived: boolean; created_at: string };
type T = { project_id: string | null; done: boolean; created_at: string; done_at: string | null };
type N = { project_id: string | null; created_at: string };
type I = { project_id: string | null; title: string; start_date: string; created_at?: string; kind: string; done?: boolean | null };
type E = { project_id: string | null; title: string; date: string };

export type Activity = {
  score: number; openTodos: number; recent: number;
  /** The next dated thing on the project: a timeline item or an event. */
  next: { title: string; date: string } | null;
};

const day = (iso: string) => iso.slice(0, 10);
const shift = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10);
};

/**
 * Scores every project on what happened in the last 30 days and what is coming in the next 30:
 * to-dos added or done, open to-dos, notes written, timeline items added or coming up, and events.
 */
export function scoreProjects(today: string, projects: P[], todos: T[], notes: N[], items: I[], events: E[]) {
  const since = shift(today, -30), until = shift(today, 30), lately = shift(today, -7);
  const out = new Map<string, Activity>();
  for (const p of projects) out.set(p.id, { score: day(p.created_at) >= since ? 3 : 0, openTodos: 0, recent: 0, next: null });
  const at = (id: string | null) => (id ? out.get(id) : undefined);
  const soon = (a: Activity, title: string, date: string) => {
    if (date >= today && (!a.next || date < a.next.date)) a.next = { title, date };
  };
  for (const x of todos) {
    const a = at(x.project_id); if (!a) continue;
    if (!x.done) { a.openTodos++; a.score += 1; }
    if (day(x.created_at) >= since) { a.score += 2; a.recent++; }
    if (x.done_at && day(x.done_at) >= since) { a.score += 3; a.recent++; }
  }
  for (const n of notes) {
    const a = at(n.project_id); if (!a) continue;
    if (day(n.created_at) >= since) { a.score += 2; a.recent++; }
  }
  for (const i of items) {
    const a = at(i.project_id); if (!a) continue;
    if (i.created_at && day(i.created_at) >= since) { a.score += 1; a.recent++; }
    if (!i.done && i.start_date >= lately && i.start_date <= until) a.score += 2;
    if (!i.done) soon(a, i.title, i.start_date);
  }
  for (const e of events) {
    const a = at(e.project_id); if (!a) continue;
    if (e.date >= shift(today, -14) && e.date <= until) a.score += 2;
    soon(a, e.title, e.date);
  }
  return out;
}

/** One project per section, in the given section order: the highest score, then the newest. Sections with nothing active are left out. */
export function topPerSection<X extends P>(kinds: readonly string[], active: X[], scores: Map<string, Activity>) {
  return kinds.flatMap((kind) => {
    const pool = active.filter((p) => p.kind === kind && !p.archived);
    if (!pool.length) return [];
    const best = [...pool].sort((a, b) => (scores.get(b.id)?.score ?? 0) - (scores.get(a.id)?.score ?? 0) || b.created_at.localeCompare(a.created_at))[0];
    return [{ kind, project: best, activity: scores.get(best.id)! }];
  });
}
