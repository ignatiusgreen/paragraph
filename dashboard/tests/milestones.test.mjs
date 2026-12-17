// Unit tests for the Branded phase milestones. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { PHASE_MILESTONES, phaseItems, phaseTitles, spreadDates } from "../lib/milestones.ts";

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

test("spreading a phase between two dates keeps everything on weekdays, in order, inside the range", () => {
  const items = phaseItems("Creative Development", "2026-12-17").map((r) => ({ kind: r.kind, start: r.start_date, end: r.end_date }));
  const out = spreadDates(items, "2027-01-04", "2027-02-26");
  assert.equal(out.length, items.length);
  assert.equal(out[0].start, "2027-01-04");
  assert.equal(out.at(-1).start, "2027-02-26");
  let prev = "";
  for (const d of out) {
    for (const x of [d.start, d.end].filter(Boolean)) assert.ok(![0, 6].includes(new Date(`${x}T00:00:00Z`).getUTCDay()), `${x} is a weekend`);
    assert.ok(d.start >= prev && d.start >= "2027-01-04" && (d.end ?? d.start) <= "2027-02-26");
    prev = d.start;
  }
});

test("a range shorter than the list still fits: items share days rather than spilling over", () => {
  const out = spreadDates([{ kind: "milestone", start: "2027-01-01" }, { kind: "task", start: "2027-01-01", end: "2027-01-05" }, { kind: "milestone", start: "2027-01-09" }], "2027-01-08", "2027-01-11");
  assert.deepEqual(out.map((d) => d.start), ["2027-01-08", "2027-01-08", "2027-01-11"]);
});

test("directing only: Production and Post leave out what the production company owns", () => {
  const prod = phaseItems("Production", "2027-01-04", "directing").map((r) => r.title);
  for (const gone of ["Lock Budget and Production Schedule", "Production Insurance and COIs", "Book Full Crew and Equipment", "Talent Bookings and Contracts", "Permits and Location Agreements", "Shooting Schedule and Call Sheets", "Wrap and Returns", "Footage Backup and Hand Off to Post", "Wrap Book and Actuals"]) assert.ok(!prod.includes(gone), gone);
  for (const kept of ["Select Crew (DP, PD, Stylist, 1st AD)", "Casting Session", "Choose Casting Selects to Go to Client", "Lock Cast"]) assert.ok(prod.includes(kept), kept);
  assert.ok(phaseItems("Post Production", "2027-01-04", "directing").length > 0);
  assert.deepEqual(phaseItems("Creative Development", "2027-01-04", "directing"), phaseItems("Creative Development", "2027-01-04", "producing"));
});
