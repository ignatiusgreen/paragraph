// Unit tests for the Instagram posting cadence. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { cadenceSummary, igSlots, readCadence, zoned } from "../lib/ig-schedule.ts";

test("wall-clock times turn into the right moment in Chicago", () => {
  assert.equal(zoned("2026-12-21", "09:00", "America/Chicago").toISOString(), "2026-12-21T15:00:00.000Z");
  assert.equal(zoned("2026-07-06", "09:00", "America/Chicago").toISOString(), "2026-07-06T14:00:00.000Z");
});

test("story slots fall on the chosen days, after now", () => {
  const c = readCadence({ story_days: [1, 3, 5], story_time: "09:00" });
  // Saturday Dec 19 2026, 11:00 AM Chicago
  const s = igSlots(c, "story", "America/Chicago", new Date("2026-12-19T17:00:00Z"), 4).map((d) => d.toISOString());
  assert.deepEqual(s, ["2026-12-21T15:00:00.000Z", "2026-12-23T15:00:00.000Z", "2026-12-25T15:00:00.000Z", "2026-12-28T15:00:00.000Z"]);
});

test("a slot later today still counts; one that has passed does not", () => {
  const c = readCadence({ feed_days: [6], feed_time: "12:00" });
  assert.equal(igSlots(c, "feed", "America/Chicago", new Date("2026-12-19T17:00:00Z"), 1)[0].toISOString(), "2026-12-19T18:00:00.000Z");
  assert.equal(igSlots(c, "feed", "America/Chicago", new Date("2026-12-19T19:00:00Z"), 1)[0].toISOString(), "2026-12-26T18:00:00.000Z");
});

test("bad input falls back to the defaults, and the summary reads well", () => {
  const c = readCadence({ story_days: [9, "x"], story_time: "25:00" });
  assert.deepEqual(c.story_days, []);
  assert.equal(c.story_time, "09:00");
  assert.equal(cadenceSummary(readCadence({})), "3 stories + 1 feed post a week");
  assert.equal(cadenceSummary(readCadence({ paused: true })), "Paused");
});
