// Unit tests for workback sync's checks. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { checkPlan, workbackFileId } from "../lib/workback-plan.ts";

test("reads the file id from Sheets and Drive links", () => {
  assert.equal(workbackFileId("https://docs.google.com/spreadsheets/d/1KPKsaoNidjqk0unOHEaC5aeZgER4rVip/edit?usp=sharing"), "1KPKsaoNidjqk0unOHEaC5aeZgER4rVip");
  assert.equal(workbackFileId("https://drive.google.com/open?id=1KPKsaoNidjqk0unOHEaC5aeZgER4rVip"), "1KPKsaoNidjqk0unOHEaC5aeZgER4rVip");
  assert.equal(workbackFileId("https://example.com/sheet"), null);
  assert.equal(workbackFileId(""), null);
});

test("a plan only moves known items, never removes hand-made ones, and keeps milestones to one day", () => {
  const items = [
    { id: "a", kind: "milestone", title: "Lock Concept", group_name: "Creative Development", start_date: "2027-01-01", end_date: null, source: null },
    { id: "b", kind: "task", title: "R1 Scripts", group_name: "Round One Scripts", start_date: "2027-01-04", end_date: "2027-01-05", source: null },
    { id: "c", kind: "milestone", title: "ECD Check-in", group_name: "Creative Development", start_date: "2027-01-08", end_date: null, source: "workback" },
  ];
  const r = checkPlan({
    updates: [
      { id: "a", start_date: "2027-01-15", end_date: "2027-01-16" },
      { id: "b", start_date: "2027-01-18", end_date: "2027-01-17" },
      { id: "zzz", start_date: "2027-01-01", end_date: null },
      { id: "c", start_date: "2027-01-08", end_date: null },
    ],
    additions: [{ kind: "milestone", title: " Treatment Review ", group_name: "Creative Development", start_date: "2027-01-28", end_date: "2027-01-29" }],
    removals: ["a", "c"],
    summary: "",
  }, items);
  assert.deepEqual(r.updates, [{ id: "a", start_date: "2027-01-15", end_date: null }, { id: "b", start_date: "2027-01-18", end_date: "2027-01-18" }]);
  assert.deepEqual(r.additions, [{ kind: "milestone", title: "Treatment Review", group_name: "Creative Development", start_date: "2027-01-28", end_date: null, source: "workback" }]);
  assert.deepEqual(r.removals, ["c"]);
});
