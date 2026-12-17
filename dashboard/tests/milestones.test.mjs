// Unit tests for the Branded phase milestones. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { PHASE_MILESTONES, phaseItems, phaseTitles } from "../lib/milestones.ts";

test("every phase on the Branded page has a list", () => {
  assert.deepEqual(Object.keys(PHASE_MILESTONES), ["Creative Development", "Production", "Post Production"]);
});

test("Creative Development keeps jG's order, headings as groups", () => {
  const rows = phaseItems("Creative Development", "2026-12-17");
  assert.deepEqual(rows.map((r) => r.title).slice(0, 8), ["Research Brief", "R1 Concept Descriptions", "R1 Concept Deck", "Present R1 Concepts to Client", "R2 Revised Concepts", "R2 Revised Deck", "R2 Present to Client", "Lock Concept"]);
  assert.equal(rows.find((r) => r.title === "R1 Concept Deck").group_name, "Round One Concepts");
  assert.equal(rows.find((r) => r.title === "Lock Script").group_name, "Creative Development");
  assert.equal(new Set(phaseTitles("Creative Development")).size, phaseTitles("Creative Development").length, "titles are unique");
});

test("dates run forward on weekdays only; tasks span two days, milestones one", () => {
  const rows = phaseItems("Creative Development", "2026-12-19"); // a Saturday
  assert.equal(rows[0].start_date, "2026-12-21"); // Monday
  for (const r of rows) {
    for (const d of [r.start_date, r.end_date].filter(Boolean)) assert.ok(![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()), `${r.title} on a weekend`);
    if (r.kind === "milestone") assert.equal(r.end_date, null); else assert.ok(r.end_date > r.start_date);
  }
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].start_date > rows[i - 1].start_date, `${rows[i].title} comes after ${rows[i - 1].title}`);
});

test("an unknown phase gives nothing", () => {
  assert.deepEqual(phaseItems("Nope", "2026-12-17"), []);
});

test("no title appears in two phases, so each phase is filled in on its own", () => {
  const all = Object.keys(PHASE_MILESTONES).flatMap((p) => phaseTitles(p));
  assert.equal(new Set(all).size, all.length);
});
