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
  // Following the Branded page's stages, filled out with the usual commercial prep: casting, locations and permits,
  // art, wardrobe and props, insurance, schedule. A suggested list: edit freely.
  Production: [
    { heading: "Production Kickoff", steps: [ms("Award and Kickoff Call"), task("Lock Budget and Production Schedule"), task("Production Insurance and COIs")] },
    { heading: "Crew Hire", steps: [task("Book Key Crew (DP, PD, Stylist, 1st AD)"), task("Book Full Crew and Equipment")] },
    { heading: "Casting", steps: [task("Casting Sessions"), task("Callbacks"), ms("Client Casting Approval"), task("Talent Bookings and Contracts")] },
    { heading: "Locations and Permits", steps: [task("Location Scout"), ms("Client Location Approval"), task("Permits and Location Agreements")] },
    { heading: "Art, Wardrobe and Props", steps: [task("Set Design and Build Plans"), task("Props and Set Dressing"), task("Wardrobe Pulls and Fittings"), ms("Client Wardrobe and Props Approval")] },
    { heading: "Director Scout", steps: [task("Director and Tech Scout"), task("Shot List and Storyboards")] },
    { heading: "Dept Head Meetings", steps: [task("Dept Head Meetings"), task("Shooting Schedule and Call Sheets")] },
    { heading: "Pre Pro Meeting", steps: [task("PPM Book"), ms("Pre Pro Meeting (PPM)")] },
    { heading: "Shooting", steps: [task("Load In and Pre-Light"), task("Shoot Days")] },
    { heading: "Wrap", steps: [task("Wrap and Returns"), task("Footage Backup and Hand Off to Post"), ms("Wrap Book and Actuals")] },
  ],
  "Post Production": [
    { heading: "Post Kickoff", steps: [ms("Post Kickoff"), task("Ingest, Sync and Selects")] },
    { heading: "Rough Cut", steps: [task("Editor's Cut"), task("Director's Cut"), ms("Rough Cut to Client"), task("Rough Cut Revisions")] },
    { heading: "Fine Cut", steps: [task("Fine Cut"), ms("Fine Cut to Client")] },
    { heading: "Picture Lock", steps: [ms("Picture Lock")] },
    { heading: "Visual Effects", steps: [task("VFX, Graphics and Titles"), ms("VFX Review")] },
    { heading: "Music and Sound", steps: [task("Music (Score or License)"), task("VO Record"), task("Sound Design and Mix"), ms("Mix Review")] },
    { heading: "Color", steps: [task("Conform and Online"), task("Color Grade"), ms("Color Review")] },
    { heading: "Output", steps: [task("Legal and Clearance Review"), task("Versions and Cutdowns"), task("Captions and Final QC"), ms("Final Delivery")] },
  ],
};

export type Role = "producing" | "directing";

/**
 * When jG is only directing (another company produces), Production and Post carry the director's creative decisions
 * instead: the producing company owns budget, insurance, bookings, permits, call sheets, wrap and delivery.
 */
export const DIRECTOR_MILESTONES: Record<string, Entry[]> = {
  Production: [
    { heading: "Production Kickoff", steps: [ms("Director Kickoff Call"), task("Refine Treatment and Visual Approach")] },
    { heading: "Select Crew", steps: [task("Select Crew (DP, PD, Stylist, 1st AD)")] },
    { heading: "Casting", steps: [task("Casting Session"), ms("Choose Casting Selects to Go to Client"), ms("Lock Cast")] },
    { heading: "Locations", steps: [task("Review Location Options"), ms("Choose Location Selects to Go to Client"), ms("Lock Locations")] },
    { heading: "Look and Art Direction", steps: [task("Lookbook and Visual References"), ms("Approve Set Design and Dressing"), ms("Choose Wardrobe and Props Selects"), ms("Lock Wardrobe and Props")] },
    { heading: "Director Scout", steps: [task("Director Scout"), task("Tech Scout with DP and 1st AD")] },
    { heading: "Shot Planning", steps: [task("Shot List and Storyboards"), ms("Approve Shooting Schedule with 1st AD")] },
    { heading: "Dept Head Meetings", steps: [task("Creative Walkthrough with Dept Heads")] },
    { heading: "Pre Pro Meeting", steps: [task("Director's PPM Presentation"), ms("Pre Pro Meeting (PPM)")] },
    { heading: "Shooting", steps: [task("Shoot Days")] },
    { heading: "Wrap", steps: [ms("Selects and Notes to Editor")] },
  ],
  "Post Production": [
    { heading: "Post Kickoff", steps: [ms("Editor Briefing")] },
    { heading: "Rough Cut", steps: [task("Review Editor's Cut"), task("Director's Cut"), ms("Rough Cut to Client"), task("Rough Cut Revisions")] },
    { heading: "Fine Cut", steps: [task("Fine Cut"), ms("Fine Cut to Client")] },
    { heading: "Picture Lock", steps: [ms("Picture Lock")] },
    { heading: "Visual Effects", steps: [ms("Approve VFX, Graphics and Titles")] },
    { heading: "Music and Sound", steps: [ms("Choose Music"), task("VO Casting and Record Session"), ms("Mix Review")] },
    { heading: "Color", steps: [task("Color Session"), ms("Color Review")] },
    { heading: "Output", steps: [ms("Final Director Review")] },
  ],
};

/** Phases whose milestones depend on whether Paragraph is producing or jG is only directing. */
export const roleMatters = (phase: string) => phase in DIRECTOR_MILESTONES;
const listFor = (phase: string, role?: Role | null) => (role === "directing" && DIRECTOR_MILESTONES[phase]) || PHASE_MILESTONES[phase] || [];
const titlesOf = (list: Entry[]) => list.flatMap((e) => ("heading" in e ? e.steps : [e]).map((s) => s.title));

const DAY = 86400000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
/** The next weekday on or after a date. */
function weekday(t: number) { let d = t; while ([0, 6].includes(new Date(d).getUTCDay())) d += DAY; return d; }

/** Every title in a phase's list, to tell whether the phase has been filled in already. */
export const phaseTitles = (phase: string, role?: Role | null) =>
  role ? titlesOf(listFor(phase, role)) : [...new Set([...titlesOf(PHASE_MILESTONES[phase] ?? []), ...titlesOf(DIRECTOR_MILESTONES[phase] ?? [])])];

/**
 * The timeline rows for a phase (the director's version when jG is only directing), starting on `start` (YYYY-MM-DD): each task takes two weekdays, each milestone lands
 * on the next weekday after what came before it.
 */
export function phaseItems(phase: string, start: string, role?: Role | null) {
  const rows: { kind: "task" | "milestone"; title: string; group_name: string; start_date: string; end_date: string | null }[] = [];
  let at = weekday(Date.parse(`${start}T00:00:00Z`));
  for (const e of listFor(phase, role)) {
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

/** The weekdays from `from` to `to` (YYYY-MM-DD), both included. */
export function weekdaysBetween(from: string, to: string) {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`), end = Date.parse(`${to}T00:00:00Z`); t <= end; t += DAY) {
    if (![0, 6].includes(new Date(t).getUTCDay())) out.push(iso(t));
  }
  return out;
}

/**
 * Spread a phase's timeline between its start and end dates, in the order given. Each task keeps its share of the time
 * in proportion to how many weekdays it ran before (at least one), each milestone takes one weekday, nothing lands on a
 * weekend, the first item starts on the first weekday and a closing milestone lands on the last one.
 */
export function spreadDates(items: { kind: "task" | "milestone"; start: string; end?: string | null }[], from: string, to: string) {
  const days = weekdaysBetween(from, to);
  if (!items.length || !days.length) return [];
  const weight = items.map((i) => (i.kind === "task" ? Math.max(1, weekdaysBetween(i.start, i.end && i.end >= i.start ? i.end : i.start).length) : 1));
  const total = weight.reduce((a, b) => a + b, 0);
  let before = 0;
  return items.map((it, n) => {
    const a = Math.min(days.length - 1, Math.floor((before / total) * days.length));
    before += weight[n];
    const b = Math.max(a, Math.min(days.length - 1, Math.floor((before / total) * days.length) - 1));
    const last = n === items.length - 1;
    if (it.kind === "milestone") return { start: last ? days[days.length - 1] : days[a], end: null };
    return { start: days[a], end: last ? days[days.length - 1] : days[b] };
  });
}
