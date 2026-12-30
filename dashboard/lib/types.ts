export type LinkItem = { label: string; url: string };
export type Kind = "client" | "documentary" | "narrative" | "architecture" | "venture";
/** Every kind of project, in the order the sections appear. */
export const KINDS: Kind[] = ["client", "documentary", "narrative", "architecture", "venture"];

export type Client = { id: string; name: string; qbo_id: string | null; email: string | null; phone: string | null; notes: string | null };
export type Project = {
  id: string; kind: Kind; title: string; client_id: string | null; stage: string; logline: string | null; notes: string | null;
  image_url: string | null; links: LinkItem[]; budget: number | null; hard_costs: number | null; invoiced: number | null;
  probability: number | null; expected_on: string | null; archived: boolean; created_at: string; personal?: boolean; cancelled?: boolean; closed_at?: string | null; mood_folder_id?: string | null; files_folder_id?: string | null;
  /** Branded: is Paragraph producing, or is jG only directing? Null until asked. */
  our_role?: "producing" | "directing" | null;
  /** The agency's workback sheet (Drive link) the timeline follows, and the last sync. */
  workback_url?: string | null; workback_checked_at?: string | null; workback_status?: string | null;
  /** The job as contracted: name and number on the SOW, and its start and finish. */
  job_name?: string | null; job_number?: string | null; start_on?: string | null; finish_on?: string | null;
};
export type Todo = {
  id: string; title: string; notes: string | null; project_id: string | null; note_id: string | null; urgent: boolean; category: TodoCategory | null; lead_id: string | null;
  due_date: string | null; due_time: string | null; remind_minutes: number | null; done: boolean; done_at: string | null;
  gcal_event_id: string | null; source: string; created_at: string;
};
export type Event = {
  id: string; title: string; date: string; end_date: string | null; start_time: string | null; end_time: string | null;
  location: string | null; notes: string | null; project_id: string | null; gcal_event_id: string | null; source: string;
};
export type Note = {
  id: string; title: string; body: string | null; tags: string[]; links: LinkItem[]; image_url: string | null;
  project_id: string | null; noted_on: string; created_at: string; archived?: boolean;
  /** The formatted version of `body` (bold, colour, …), when the note has any formatting. */
  body_html?: string | null;
};
export type Lead = {
  id: string; name: string; company: string | null; email: string | null; source: string | null; status: string;
  est_value: number | null; next_step: string | null; next_on: string | null; notes: string | null;
  project_start?: string | null; project_end?: string | null; paid_on?: string | null; paid_on_2?: string | null; probability?: number | null;
  /** The section the work would belong to, and the project the lead became once awarded. */
  kind?: Kind | null; project_id?: string | null;
};
/** Money still to come from a current project that hasn't been invoiced yet. */
export type ExpectedPayment = { id: string; project_id: string | null; label: string; amount: number; expected_on: string; notes: string | null };
export type Contact = { id: string; email: string; name: string | null; company: string | null; tags: string[]; subscribed: boolean };
export type Gift = { id: string; year: number; recipient: string; company: string | null; gift: string | null; cost: number | null; status: string; address: string | null; notes: string | null };
export type Metric = { id: string; channel: string; metric: string; value: number; recorded_on: string; source: string };
export type Overhead = { id: string; name: string; category: "salary" | "opex"; monthly: number; notes: string | null };
export type Gear = {
  id: string; list: "inventory" | "sell" | "buy"; name: string; category: string | null; serial: string | null; condition: string | null;
  location: string | null; purchase_price: number | null; purchased_on: string | null; ask_price: number | null; sold_price: number | null;
  sell_status: string | null; ebay_url: string | null; fb_url: string | null; buy_url: string | null; est_cost: number | null;
  priority: string | null; image_url: string | null; notes: string | null;
};
export type IndustryEvent = { id: string; title: string; org: string | null; kind: "deadline" | "event"; date: string | null; end_date: string | null; url: string | null; notes: string | null };
export type TimelineItem = { id: string; project_id: string | null; scope: string | null; todo_id: string | null; kind: "task" | "milestone"; title: string; group_name: string | null; start_date: string; end_date: string | null; done?: boolean | null };
export type MoodItem = {
  id: string; project_id: string; kind: "image" | "link"; image_url: string | null; source_url: string | null; title: string | null;
  x: number; y: number; w: number; z: number; drive_file_id: string | null;
};
export type ProjectFile = { id: string; project_id: string; name: string; drive_file_id: string; url: string; mime: string | null; size: number | null; created_at: string };
export type Pin = { id: string; image_url: string; caption: string | null; source_url: string | null };
/** Row in `sections` holding the background shared by every page. */
export const GLOBAL_SECTION = "_global";
export type Section = { key: string; header_url: string | null; background_url: string | null; background_color: string | null };

/** A stage. `group` is the phase it belongs to; `sub` and `short` mark a step inside a stage (Branded's Prep), shown as
 * `short` under a `sub` heading on the board and as the full `label` in pickers. */
export type Stage = { group?: string; value: string; label: string; sub?: string; short?: string };
const prep = (value: string, short: string): Stage => ({ group: "Production", value, label: `Prep · ${short}`, sub: "Prep", short });
export const STAGES: Record<Kind, Stage[]> = {
  // Branded runs through three phases, each shown as its own process map on the Branded page.
  client: [
    { group: "Creative Development", value: "cd_kickoff", label: "Kickoff" },
    { group: "Creative Development", value: "research", label: "Research" },
    { group: "Creative Development", value: "concept_dev", label: "Concept dev" },
    { group: "Creative Development", value: "script_dev", label: "Script dev" },
    { group: "Creative Development", value: "dir_treatment", label: "Dir treatment" },
    { group: "Creative Development", value: "bidding", label: "Bidding" },
    { group: "Production", value: "pr_kickoff", label: "Kickoff" },
    prep("prep_crew_hire", "Crew hire"), prep("prep_location_scout", "Location scout"), prep("prep_director_scout", "Director scout"),
    prep("prep_dept_heads", "Dept head meetings"), prep("prep_prepro", "Pre pro meeting"),
    { group: "Production", value: "shooting", label: "Shooting" },
    { group: "Production", value: "wrap", label: "Wrap" },
    { group: "Post Production", value: "post_kickoff", label: "Kickoff" },
    { group: "Post Production", value: "rough_cut", label: "Rough cut" },
    { group: "Post Production", value: "fine_cut", label: "Fine cut" },
    { group: "Post Production", value: "picture_lock", label: "Picture lock" },
    { group: "Post Production", value: "vfx", label: "Visual effects" },
    { group: "Post Production", value: "music_sound", label: "Music and sound" },
    { group: "Post Production", value: "color", label: "Color" },
    { group: "Post Production", value: "output", label: "Output" },
    { group: "Post Production", value: "delivered", label: "Delivered" },
  ],
  documentary: [
    { group: "In development", value: "research", label: "Research" },
    { group: "In development", value: "concept_dev", label: "Concept dev" },
    { group: "In development", value: "access", label: "Access" },
    { group: "In development", value: "pitch_dev", label: "Pitch dev" },
    { group: "In development", value: "pitching_finance", label: "Pitching + finance" },
    { group: "In production", value: "prep", label: "Prep" },
    { group: "In production", value: "shooting", label: "Shooting" },
    { group: "In production", value: "post", label: "Post" },
  ],
  narrative: [
    { value: "ideation", label: "Ideation" },
    { value: "research", label: "Research" },
    { value: "in_development", label: "In development" },
    { value: "writing", label: "Currently writing" },
  ],
  architecture: [
    { value: "research", label: "Research" },
    { value: "design", label: "Design" },
    { value: "bidding", label: "Bidding" },
    { value: "construction", label: "Construction" },
    { value: "finishes", label: "Finishes" },
  ],
  venture: [
    { value: "ideation", label: "Ideation" },
    { value: "research", label: "Research" },
    { value: "build", label: "Build" },
    { value: "test", label: "Test" },
    { value: "refine", label: "Refine" },
    { value: "launch", label: "Launched" },
  ],
};
/** The stage a new project starts in. Research is there to choose, but new projects begin where they always have. */
const FIRST_STAGE: Record<Kind, string> = { client: "bidding", documentary: "concept_dev", narrative: "ideation", architecture: "research", venture: "ideation" };
export const firstStage = (kind: Kind) => FIRST_STAGE[kind];
/** Where an awarded New Biz lead's project starts unless another stage is chosen: the work has been won. */
export const awardStage = (kind: Kind) => (kind === "client" ? "pr_kickoff" : kind === "architecture" ? "construction" : FIRST_STAGE[kind]);
export const stageLabel = (kind: Kind, stage: string) => STAGES[kind].find((s) => s.value === stage)?.label ?? stage;
export const KIND_PATH: Record<Kind, string> = { client: "/clients", documentary: "/documentary", narrative: "/narrative", architecture: "/architecture", venture: "/ventures" };
export const KIND_LABEL: Record<Kind, string> = { client: "Branded", documentary: "Documentary", narrative: "Narrative", architecture: "Architecture", venture: "Ventures" };
/** Work done for a client: it has a client, money fields from the start, and is active until delivered. */
export const isClientWork = (kind: Kind) => kind === "client" || kind === "architecture";
/** Project-picker values for to-dos with no project that belong to a named list (the Operations and Personal columns). */
export type TodoCategory = "personal" | "operations" | "newbiz" | "notebook";
export const NEWBIZ = "__newbiz";
export const OPERATIONS = "__operations";
export const PERSONAL = "__personal";
export const NOTEBOOK = "__notebook";
export const TODO_LISTS: Record<string, { category: TodoCategory; label: string }> = {
  [NEWBIZ]: { category: "newbiz", label: "New Biz" },
  [OPERATIONS]: { category: "operations", label: "Operations" },
  [PERSONAL]: { category: "personal", label: "Personal" },
  [NOTEBOOK]: { category: "notebook", label: "Notebook" },
};
export const categoryLabel = (category: string | null | undefined) => Object.values(TODO_LISTS).find((l) => l.category === category)?.label ?? "";
export const listValue = (category: string | null | undefined) => Object.keys(TODO_LISTS).find((k) => TODO_LISTS[k].category === category);
export const NOTE_TAGS = ["film", "random", "new biz", "documentary"];
export const REMINDERS = [
  { value: "0", label: "At time of event" },
  { value: "30", label: "30 minutes before" },
  { value: "60", label: "1 hour before" },
  { value: "1440", label: "1 day before" },
  { value: "2880", label: "2 days before" },
  { value: "10080", label: "1 week before" },
];
