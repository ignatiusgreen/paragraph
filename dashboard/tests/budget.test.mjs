// Budget math against the IDA Documentary Budget Template. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { calcBudget, evalExpr } from "../lib/budget/model.ts";
import { newBudget } from "../lib/budget/templates/index.ts";

test("expressions", () => {
  assert.equal(evalExpr("(EDIT_WEEKS+FINISH_WEEKS)/4.33", { EDIT_WEEKS: 40, FINISH_WEEKS: 16 }).value, 56 / 4.33);
  assert.ok(Math.abs(evalExpr("18.35%", {}).value - 0.1835) < 1e-12);
  assert.equal(evalExpr("1,500", {}).value, 1500);
  assert.ok(evalExpr("NOPE", {}).error);
});

test("IDA sample budget matches the template's totals", () => {
  const d = newBudget("ida-sample");
  const c = calcBudget(d);
  const acct = (code) => Math.round(c.accounts[d.accounts.find((a) => a.code === code).id].total);
  assert.equal(acct("1000"), 10615);
  assert.equal(acct("4000"), 180537);
  assert.equal(acct("4100"), 87332);
  assert.equal(acct("4200"), 271109);
  assert.equal(Math.round(c.atl), 255615);
  // The template prices 9074 on 24 months and the rest on 24.02, so allow a few dollars.
  assert.ok(Math.abs(c.grand - 1286182) < 10, `grand ${c.grand}`);
});

test("schedule drives the budget", () => {
  const d = newBudget("ida-sample");
  const before = calcBudget(d).grand;
  d.schedule.phases.find((p) => p.global === "EDIT_WEEKS").length += 4;
  assert.ok(calcBudget(d).grand > before);
});

test("milestones follow their phase", async () => {
  const { tieMilestone, syncMilestones } = await import("../lib/budget/model.ts");
  const s = { start: "2026-01-05", phases: [{ id: "e", name: "Edit", start: 10, length: 40, color: "", global: "", note: "" }], shoot: [], crew: [], milestones: [{ id: "m", name: "Cut 1", week: 30 }], extraWeeks: 2 };
  tieMilestone(s, s.milestones[0]);
  assert.equal(s.milestones[0].phase, "e");
  s.phases[0].length = 60; syncMilestones(s);
  assert.equal(s.milestones[0].week, 40);
  s.phases[0].start = 20; syncMilestones(s);
  assert.equal(s.milestones[0].week, 50);
  // After the phase: keeps its distance from the end.
  const lock = { id: "l", name: "Picture lock", week: 85 };
  s.milestones.push(lock); tieMilestone(s, lock);
  assert.equal(lock.phase, "e");
  s.phases[0].length = 70; syncMilestones(s);
  assert.equal(lock.week, 95);
});

test("shoot days from a global fill 5-day weeks", async () => {
  const { setShootDays, shootTotal } = await import("../lib/budget/model.ts");
  const s = { phases: [{ id: "p", name: "Production (shoot)", start: 8, length: 10 }], shoot: [], crew: [], milestones: [] };
  const t = { days: {} };
  setShootDays(s, t, 12);
  assert.deepEqual(t.days, { 8: 5, 9: 5, 10: 2 });
  setShootDays(s, t, 16);
  assert.deepEqual(t.days, { 8: 5, 9: 5, 10: 5, 11: 1 });
  setShootDays(s, t, 7);
  assert.deepEqual(t.days, { 8: 5, 9: 2 });
  assert.equal(shootTotal(t), 7);
});
