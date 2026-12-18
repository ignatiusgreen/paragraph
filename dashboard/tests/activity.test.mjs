// Unit tests for the home page's Most active widget. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { scoreProjects, topPerSection } from "../lib/activity.ts";

const P = (id, kind, created_at = "2025-01-01T00:00:00Z") => ({ id, kind, title: id, stage: "x", archived: false, created_at });

test("picks the busiest project in each section, in section order", () => {
  const projects = [P("a", "client"), P("b", "client"), P("c", "documentary"), P("d", "documentary", "2025-06-01T00:00:00Z")];
  const todos = [
    { project_id: "b", done: false, created_at: "2026-12-10T00:00:00Z", done_at: null },
    { project_id: "b", done: true, created_at: "2026-11-01T00:00:00Z", done_at: "2026-12-12T00:00:00Z" },
    { project_id: "a", done: false, created_at: "2025-01-01T00:00:00Z", done_at: null },
  ];
  const items = [{ project_id: "c", title: "Shoot", start_date: "2026-12-28", kind: "milestone" }];
  const s = scoreProjects("2026-12-18", projects, todos, [], items, []);
  const top = topPerSection(["client", "documentary", "narrative"], projects, s);
  assert.deepEqual(top.map((x) => x.project.id), ["b", "c"]);
  assert.equal(top[0].activity.openTodos, 1);
  assert.deepEqual(top[1].activity.next, { title: "Shoot", date: "2026-12-28" });
});

test("with no activity the newest project wins", () => {
  const projects = [P("old", "venture"), P("new", "venture", "2025-09-01T00:00:00Z")];
  const top = topPerSection(["venture"], projects, scoreProjects("2026-12-18", projects, [], [], [], []));
  assert.equal(top[0].project.id, "new");
});
