// The pure half of workback sync (no imports, so the tests load it directly): reading a Drive link, and checking
// Claude's plan so it only changes what it may.

export type Item = { id: string; kind: "task" | "milestone"; title: string; group_name: string | null; start_date: string; end_date: string | null; source: string | null };
export type WorkbackPlan = {
  updates: { id: string; start_date: string; end_date: string | null }[];
  additions: { kind: "task" | "milestone"; title: string; group_name: string; start_date: string; end_date: string | null }[];
  removals: string[];
  summary: string;
};

/** The Drive file id in a Google Sheets / Drive link (or a bare id). */
export function workbackFileId(url: string | null | undefined): string | null {
  const s = (url ?? "").trim();
  if (!s) return null;
  const m = s.match(/\/d\/([\w-]{20,})/) ?? s.match(/[?&]id=([\w-]{20,})/) ?? s.match(/^([\w-]{20,})$/);
  return m ? m[1] : null;
}

/** Apply a plan, keeping only what it is allowed to change. Returns counts. */
export function checkPlan(plan: WorkbackPlan, items: Item[]) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const updates = plan.updates.filter((u) => byId.has(u.id)).map((u) => {
    const it = byId.get(u.id)!;
    const end = it.kind === "milestone" ? null : u.end_date && u.end_date >= u.start_date ? u.end_date : u.start_date;
    return { id: u.id, start_date: u.start_date, end_date: end };
  }).filter((u) => { const it = byId.get(u.id)!; return it.start_date !== u.start_date || (it.end_date ?? null) !== u.end_date; });
  const additions = plan.additions.filter((a) => a.title.trim()).map((a) => ({
    kind: a.kind, title: a.title.trim().slice(0, 300), group_name: a.group_name.trim().slice(0, 120) || null, start_date: a.start_date,
    end_date: a.kind === "milestone" ? null : a.end_date && a.end_date >= a.start_date ? a.end_date : a.start_date, source: "workback",
  }));
  const removals = plan.removals.filter((id) => byId.get(id)?.source === "workback");
  return { updates, additions, removals };
}

