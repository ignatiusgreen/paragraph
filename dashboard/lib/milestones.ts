// Branded projects: the milestones each phase starts with. When a Branded project is created in a phase, or moves into
// one, its timeline is filled with that phase's list (once per phase), dated one after another from that day as a
// first draft to drag into place. Edit the lists here. No imports on purpose: the tests load this file directly.

type Step = { title: string; kind: "task" | "milestone" };
/** A heading groups its steps on the timeline; a bare step sits under the phase's own name. */
type Entry = Step | { heading: string; steps: Step[] };
const task = (title: string): Step => ({ title, kind: "task" });
const ms = (title: string): Step => ({ title, kind: "milestone" });

export const PHASE_MILESTONES: Record<string, Entry[]> = {
  "Creative Development": [
    ms("Research Brief"),
    { heading: "Round One Concepts", steps: [task("R1 Concept Descriptions"), task("R1 Concept Deck"), ms("Present R1 Concepts to Client")] },
    { heading: "Round Two Concepts", steps: [task("R2 Revised Concepts"), task("R2 Revised Deck"), ms("R2 Present to Client")] },
    ms("Lock Concept"),
    { heading: "Round One Scripts", steps: [task("R1 Scripts"), ms("Present R1 Scripts to Client")] },
    { heading: "Round Two Script", steps: [task("R2 Revise Scripts"), ms("Present R2 Scripts")] },
    ms("Lock Script"),
    { heading: "Production Bid for Creative", steps: [task("Production Bid"), ms("Present Bid to Client")] },
  ],
  // A first draft for these two, following the phase's stages: replace with your own lists.
  Production: [
    ms("Production Kickoff"),
    { heading: "Prep", steps: [task("Crew Hire"), task("Location Scout"), task("Director Scout"), task("Dept Head Meetings"), ms("Pre Pro Meeting")] },
    { heading: "Shoot", steps: [task("Shooting")] },
    ms("Wrap"),
  ],
  "Post Production": [
    ms("Post Kickoff"),
    { heading: "Edit", steps: [task("Rough Cut"), ms("Rough Cut to Client"), task("Fine Cut"), ms("Fine Cut to Client"), ms("Picture Lock")] },
    { heading: "Finishing", steps: [task("Visual Effects"), task("Music and Sound"), task("Color"), task("Output")] },
    ms("Delivery"),
  ],
};

const DAY = 86400000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
/** The next weekday on or after a date. */
function weekday(t: number) { let d = t; while ([0, 6].includes(new Date(d).getUTCDay())) d += DAY; return d; }

/** Every title in a phase's list, to tell whether the phase has been filled in already. */
export const phaseTitles = (phase: string) => (PHASE_MILESTONES[phase] ?? []).flatMap((e) => ("heading" in e ? e.steps : [e]).map((s) => s.title));

/**
 * The timeline rows for a phase, starting on `start` (YYYY-MM-DD): each task takes two weekdays, each milestone lands
 * on the next weekday after what came before it.
 */
export function phaseItems(phase: string, start: string) {
  const rows: { kind: "task" | "milestone"; title: string; group_name: string; start_date: string; end_date: string | null }[] = [];
  let at = weekday(Date.parse(`${start}T00:00:00Z`));
  for (const e of PHASE_MILESTONES[phase] ?? []) {
    const group = "heading" in e ? e.heading : phase;
    for (const s of "heading" in e ? e.steps : [e]) {
      if (s.kind === "task") {
        const end = weekday(at + DAY);
        rows.push({ kind: "task", title: s.title, group_name: group, start_date: iso(at), end_date: iso(end) });
        at = weekday(end + DAY);
      } else {
        rows.push({ kind: "milestone", title: s.title, group_name: group, start_date: iso(at), end_date: null });
        at = weekday(at + DAY);
      }
    }
  }
  return rows;
}
