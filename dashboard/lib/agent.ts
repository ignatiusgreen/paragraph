import "server-only";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { adminDb } from "./supabase/admin";
import { hasServiceKey } from "./integrations";
import { awardLead, createProject, leadToPayment, removeEvent, removeLead, removeProjectFile, removeTodo, saveEvent, saveTodo, seedPhaseMilestones, syncLeadTodo, syncTodoBar } from "./core";
import { pullCalendar, syncNotebook, driveFolderUrl } from "./google";
import { syncQbo } from "./qbo";
import { snapshotMetrics } from "./metrics";
import { addBizLink, readBizLinks, updateBizLink } from "./bizdev-links";
import { createMoodLink, placeMood, removeMoodItem } from "./mood";
import { financeFrom } from "./finance-data";
import { getBank } from "./simplefin";
import { addDays, DEFAULT_TZ, today } from "./format";
import { GLOBAL_SECTION, STAGES, type ExpectedPayment, type Kind, type Lead, type Overhead, type Project, type Todo } from "./types";
import { InputError, toSchema, validate, type Field, type Fields } from "./agent-validate";

/** Check a bearer token (header or ?token=) against the stored hashes. */
export async function agentAuthorized(req: Request) {
  if (!hasServiceKey()) return false;
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : new URL(req.url).searchParams.get("token");
  if (!token) return false;
  const hash = createHash("sha256").update(token).digest("hex");
  const sb = adminDb();
  const { data } = await sb.from("agent_tokens").select("id").eq("token_hash", hash).maybeSingle();
  if (!data) return false;
  await sb.from("agent_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", data.id);
  return true;
}

/** Shown to assistants when they connect (MCP) or list the tools (REST). */
export const INSTRUCTIONS = [
  "Tools for the Paragraph Films dashboard. They act as the dashboard's owner and cover what the owner can do in the app: to-dos, schedule, projects (with timeline and mood board), clients, notebook, New Biz (leads, newsletter contacts, gifts, marketing numbers, the Links + files panel's links), finance (overhead, cash, runway, cash flow projection, not-yet-invoiced amounts), gear (inventory, sell list, purchase list), pinned images, industry events and settings.",
  "Call get_summary first for context. Dates are YYYY-MM-DD and times 24-hour HH:MM in the owner's time zone. Ids come from the list tools; never guess one.",
  "Updates change only the fields you send. Send null to clear an optional field. Unknown fields are refused.",
  "Deleting is permanent. Every delete_ tool first returns what it would remove (needs_confirmation); ask the owner, and only then call it again with confirm: true.",
  "The gear purchase list is list_gear with list \"buy\": add_gear (list \"buy\", buy_url, est_cost, priority, notes), update_gear, mark_gear_purchased (moves the item into inventory) and delete_gear.",
  "Not available here, by design: creating or revoking access tokens, connecting or disconnecting Google or QuickBooks, and uploading files (images are given by web address; project files are uploaded by the owner in the app). QuickBooks is read-only.",
].join(" ");

async function tz() {
  const { data } = await adminDb().from("settings").select("value").eq("key", "timezone").maybeSingle();
  return typeof data?.value === "string" && data.value ? data.value : DEFAULT_TZ;
}

type Args = Record<string, any>;
type ToolDef = { name: string; description: string; fields: Fields; run: (a: Args) => Promise<unknown> };

// ---------------- Small helpers ----------------
const text = (description: string, extra: Partial<Field> = {}): Field => ({ type: "text", description, ...extra });
const num = (description: string, extra: Partial<Field> = {}): Field => ({ type: "num", description, min: 0, ...extra });
const date = (description: string, extra: Partial<Field> = {}): Field => ({ type: "date", description, ...extra });
const time = (description: string): Field => ({ type: "time", description: `${description}. 24-hour HH:MM, in the owner's time zone` });
const bool = (description: string): Field => ({ type: "bool", description });
const url = (description: string, extra: Partial<Field> = {}): Field => ({ type: "url", description, ...extra });
const choice = (values: readonly string[], description: string, extra: Partial<Field> = {}): Field => ({ type: "enum", values, description, ...extra });
const idOf = (what: string): Field => ({ type: "uuid", description: `Id of the ${what}`, required: true });
const CONFIRM: Field = { type: "bool", description: "Must be true to actually delete. Leave it out first to see what would be removed, and ask the owner before confirming." };
const LIMIT: Field = { type: "int", description: "How many to return (default 200)", min: 1, max: 500 };
const PROJECT_REF = {
  project: text("Title (or part of the title) of the project", { maxLength: 200 }),
  project_id: { type: "uuid", description: "Id of the project (alternative to `project`)" } as Field,
};
const KINDS = ["client", "documentary", "narrative", "architecture", "venture"] as const;
/** What callers may send: the dashboard calls client projects "Branded", so that name is accepted too. */
const KIND_NAMES = ["client", "branded", "documentary", "narrative", "architecture", "venture"] as const;
const asKind = (v: unknown) => (v === "branded" ? "client" : v);
const STAGE_HELP = `Stages. client (shown as Branded): ${STAGES.client.map((s) => s.value).join(", ")}; documentary: ${STAGES.documentary.map((s) => s.value).join(", ")}; narrative: ${STAGES.narrative.map((s) => s.value).join(", ")}; architecture: ${STAGES.architecture.map((s) => s.value).join(", ")}; venture: ${STAGES.venture.map((s) => s.value).join(", ")}.`;

/** Settings an assistant may read and change. Everything else in the settings table (sync state, QuickBooks figures) stays private to the app. */
const SETTING_KEYS = ["timezone", "feeds", "cash_on_hand", "inspiration_sources"];
/** Pages that have their own header and background (the Appearance settings). */
const PAGES = ["dashboard", "todos", "schedule", "clients", "documentary", "narrative", "architecture", "ventures", "bizdev", "ops", "finance", "gear", "notebook", "settings"];
/** Widgets on the dashboard's front page. */
const WIDGETS = ["now", "weather", "calendar", "todos", "projects", "bizdev", "video", "finance", "news", "inspiration"];
const webAddress = (v: unknown): v is string => { try { return typeof v === "string" && /^https?:$/.test(new URL(v).protocol); } catch { return false; } };

const fail = (message: string): never => { throw new InputError(message); };
const db = (error: { message: string; code?: string } | null | undefined, doing: string) => {
  if (!error) return;
  throw new InputError(`Couldn't ${doing}: ${error.code === "23505" ? "one with the same details already exists." : error.message}`);
};
const pick = (a: Args, keys: string[]) => Object.fromEntries(keys.filter((k) => a[k] !== undefined).map((k) => [k, a[k]]));
const without = (a: Args, keys: string[]) => Object.fromEntries(Object.entries(a).filter(([k]) => !keys.includes(k)));
const unwrap = <T,>(r: { row: T | null; error?: string; warning?: string }) => {
  if (r.error) throw new InputError(r.error);
  return r.warning ? { ...r.row, warning: r.warning } : r.row;
};
/** The same fields, all optional, for an update. Fields required when adding can be changed but not cleared. */
const optional = (fields: Fields): Fields => Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, { ...f, required: false, notNull: f.notNull || f.required }]));

async function find<T = Record<string, any>>(table: string, id: string, what: string): Promise<T> {
  const { data, error } = await adminDb().from(table).select("*").eq("id", id).maybeSingle();
  db(error, `look up the ${what}`);
  if (!data) fail(`No ${what} has the id ${id}. Use the matching list tool to find it.`);
  return data as T;
}

/** Resolve a project by id or by (part of) its title. `undefined` when neither was sent; null when it was cleared. */
async function projectId(a: Args): Promise<string | null | undefined> {
  if (a.project_id !== undefined) {
    if (a.project_id) await find("projects", a.project_id, "project");
    return a.project_id;
  }
  if (a.project === undefined) return undefined;
  if (a.project === null) return null;
  const { data } = await adminDb().from("projects").select("id,title").ilike("title", `%${String(a.project).replace(/[%_]/g, "\\$&")}%`).limit(2);
  if (!data?.length) fail(`No project matches "${a.project}". Call list_projects to see the titles.`);
  if (data!.length > 1) fail(`More than one project matches "${a.project}". Use project_id.`);
  return data![0].id;
}
async function requireProject(a: Args): Promise<string> {
  return (await projectId(a)) ?? fail("Say which project: send `project` (its title) or `project_id`.");
}

/** Deletes happen only with confirm: true; otherwise the caller is shown what would go. */
async function removal(a: Args, what: string, item: Record<string, unknown>, consequences: string, doIt: () => Promise<{ error?: string } | void>) {
  if (a.confirm !== true) {
    return { deleted: false, needs_confirmation: true, would_delete: item, message: `Deleting this ${what} is permanent. ${consequences} Ask the owner, then call again with confirm: true.`.replace(/\s+/g, " ") };
  }
  const r = await doIt();
  if (r && r.error) fail(`Couldn't delete the ${what}: ${r.error}`);
  return { deleted: true, id: item.id };
}

/** List, add, update and delete for a simple table, with the columns the dashboard's own forms write. */
function crud(o: {
  table: string; noun: string; plural: string; what: string; fields: Fields; order: [string, boolean]; about: string; deleteNote?: string;
  filters?: Fields; filter?: (q: any, a: Args) => any;
  check?: (row: Args, before: Args | null) => void | Promise<void>;
  afterSave?: (row: Args) => Promise<string | undefined>;
  remove?: (id: string) => Promise<{ error?: string }>;
}): ToolDef[] {
  const cols = Object.keys(o.fields);
  const save = async (a: Args, before: Args | null) => {
    const row = pick(a, cols);
    if (before && !Object.keys(row).length) fail("Send at least one field to change.");
    await o.check?.(row, before);
    const q = before ? adminDb().from(o.table).update(row).eq("id", a.id) : adminDb().from(o.table).insert(row);
    const { data, error } = await q.select();
    db(error, `save the ${o.what}`);
    const saved = data?.[0] ?? fail(`The ${o.what} couldn't be saved.`);
    const warning = await o.afterSave?.(saved);
    return warning ? { ...saved, warning } : saved;
  };
  return [
    {
      name: `list_${o.plural}`, description: `List ${o.about}.`, fields: { ...(o.filters ?? {}), limit: LIMIT },
      run: async (a) => {
        let q = adminDb().from(o.table).select("*").order(o.order[0], { ascending: o.order[1] });
        if (o.filter) q = o.filter(q, a);
        const { data, error } = await q.limit(a.limit ?? 200);
        db(error, `list the ${o.plural.replace(/_/g, " ")}`);
        return data;
      },
    },
    { name: `add_${o.noun}`, description: `Add a ${o.what}.`, fields: o.fields, run: (a) => save(a, null) },
    {
      name: `update_${o.noun}`, description: `Change a ${o.what}. Only the fields you send are changed.`, fields: { id: idOf(o.what), ...optional(o.fields) },
      run: async (a) => save(a, await find(o.table, a.id, o.what)),
    },
    {
      name: `delete_${o.noun}`, description: `Delete a ${o.what}. Permanent: needs confirm: true.`, fields: { id: idOf(o.what), confirm: CONFIRM },
      run: async (a) => {
        const row = await find(o.table, a.id, o.what);
        return removal(a, o.what, row, o.deleteNote ?? "", async () => (o.remove ? o.remove(a.id) : { error: (await adminDb().from(o.table).delete().eq("id", a.id)).error?.message }));
      },
    },
  ];
}

// ---------------- Field sets (the columns the dashboard's forms write) ----------------
const todoFields: Fields = {
  title: text("What needs doing", { required: true, maxLength: 500 }),
  notes: text("Extra detail"),
  due_date: date("Deadline"),
  due_time: time("Optional time of day for the deadline"),
  urgent: bool("Mark as urgent"),
  remind_minutes: { type: "int", description: "Reminder this many minutes before the deadline (0, 30, 60, 1440 for a day, 2880, 10080 for a week)", min: 0, max: 40320 },
  ...PROJECT_REF,
  category: choice(["newbiz", "operations", "personal", "notebook"], "For to-dos not tied to a project: file under the New Biz, Operations or Personal column, or the Notebook list (top-level creative ideas to research, also shown on the Notebook page)"),
  on_timeline: bool("true puts this to-do on a Gantt chart as a task bar (its project's timeline, or the Ops timeline for Operations to-dos); false takes it off"),
  timeline_start: date("First day of the bar (default: today)"),
  timeline_end: date("Last day of the bar (default: the deadline)"),
  timeline_phase: text("Phase the bar is grouped under, e.g. Prep", { maxLength: 80 }),
};
const TODO_COLS = ["title", "notes", "due_date", "due_time", "urgent", "remind_minutes", "category"];
const eventFields: Fields = {
  title: text("Event title", { required: true, maxLength: 500 }),
  date: date("Start date", { required: true }),
  end_date: date("Last day, for multi-day events"),
  start_time: time("Start time; leave out for an all-day event"),
  end_time: time("End time"),
  location: text("Where", { maxLength: 500 }),
  notes: text("Description"),
  ...PROJECT_REF,
};
const EVENT_COLS = ["title", "date", "end_date", "start_time", "end_time", "location", "notes"];
const projectFields: Fields = {
  title: text("Project title", { required: true, maxLength: 300 }),
  kind: choice(KIND_NAMES, "Section the project belongs to: branded (the Branded section; stored as client), documentary, narrative, architecture or venture (the Ventures section)", { required: true }),
  stage: text(`Stage; when adding, defaults to bidding for branded/client projects, concept_dev for documentary, ideation for narrative, research for architecture and ideation for venture. ${STAGE_HELP}`, { maxLength: 40, notNull: true }),
  client_id: { type: "uuid", description: "Id of the client (from list_clients), for client projects" },
  logline: text("Logline, or the brief for a client project"),
  notes: text("Notes"),
  image_url: url("Web address of the key art / thumbnail"),
  links: { type: "links", description: "Production documents and links, as a list of { label, url }. Replaces the whole list" },
  budget: num("Expected revenue to Paragraph (for documentary and narrative: the budget)"),
  hard_costs: num("Estimated hard costs"),
  invoiced: num("Invoiced so far"),
  probability: { type: "int", description: "Odds of landing, in percent, if not booked", min: 0, max: 100 },
  our_role: choice(["producing", "directing"], "Branded only: producing (Paragraph produces) or directing (jG only directs; another company produces). Decides the Production and Post milestones"),
  workback_url: url("Link to the agency's workback sheet in Google Drive; the project's timeline follows it"),
  expected_on: date("When the money is expected"),
};
const noteFields: Fields = {
  title: text("Note title", { required: true, maxLength: 500 }),
  body: text("Body copy", { maxLength: 100000 }),
  tags: { type: "tags", description: "Tags. Common ones: film, random, new biz, documentary. Replaces the whole list" },
  links: { type: "links", description: "Links, as a list of { label, url }. Replaces the whole list" },
  image_url: url("Web address of an image for the note"),
  noted_on: date("Date of the note (default: today)", { notNull: true }),
  ...PROJECT_REF,
};
const gearFields: Fields = {
  list: choice(["inventory", "sell", "buy"], "Which list: inventory (owned), sell (for sale) or buy (the purchase list)", { required: true }),
  name: text("Item name", { required: true, maxLength: 300 }),
  category: text("Category, e.g. camera, lens, audio, grip", { maxLength: 100 }),
  priority: choice(["high", "medium", "low"], "Purchase list: priority"),
  est_cost: num("Purchase list: estimated cost / price"),
  buy_url: url("Purchase list: product link"),
  serial: text("Inventory / sell: serial number", { maxLength: 200 }),
  condition: text("Inventory / sell: condition", { maxLength: 200 }),
  location: text("Inventory / sell: where it lives", { maxLength: 200 }),
  purchase_price: num("Inventory / sell: what was paid"),
  purchased_on: date("Inventory / sell: date bought"),
  ask_price: num("Sell list: asking price"),
  sell_status: choice(["draft", "listed", "sold"], "Sell list: sale status"),
  ebay_url: url("Sell list: eBay listing link"),
  fb_url: url("Sell list: Facebook Marketplace link"),
  sold_price: num("Sell list: what it sold for"),
  image_url: url("Web address of a photo"),
  notes: text("Notes"),
};

// ---------------- Tools ----------------
const TOOL_DEFS: ToolDef[] = [
  {
    name: "get_summary",
    description: "Overview of the dashboard: today's date, open and urgent to-dos, the next two weeks of schedule, active projects by stage, and counts for leads and the gear purchase list.",
    fields: {},
    run: async () => {
      const sb = adminDb(), t = today(await tz());
      const [todos, events, projects, leads, gear] = await Promise.all([
        sb.from("todos").select("id,title,urgent,due_date,due_time,project_id,category").eq("done", false).order("due_date", { nullsFirst: false }),
        sb.from("events").select("id,title,date,end_date,start_time,end_time,location").gte("date", t).lte("date", addDays(t, 14)).order("date").order("start_time"),
        sb.from("projects").select("id,kind,title,stage").eq("archived", false),
        sb.from("leads").select("id,status"),
        sb.from("gear").select("id,list"),
      ]);
      const count = (rows: { list?: string }[] | null, list: string) => (rows ?? []).filter((g) => g.list === list).length;
      return {
        today: t, open_todos: todos.data ?? [], upcoming_events: events.data ?? [], projects: projects.data ?? [],
        open_leads: (leads.data ?? []).filter((l) => !["won", "lost"].includes(l.status)).length,
        gear: { inventory: count(gear.data, "inventory"), for_sale: count(gear.data, "sell"), to_buy: count(gear.data, "buy") },
      };
    },
  },

  // ----- To-dos -----
  {
    name: "list_todos",
    description: "List to-dos. By default only open ones.",
    fields: {
      include_done: bool("Include completed to-dos"), urgent_only: bool("Only urgent ones"), due_before: date("Only those due on or before this date"),
      project_id: { type: "uuid", description: "Only this project" }, category: choice(["newbiz", "operations", "personal", "notebook"], "Only this column"), limit: LIMIT,
    },
    run: async (a) => {
      let q = adminDb().from("todos").select("*").order("due_date", { nullsFirst: false }).order("created_at");
      if (!a.include_done) q = q.eq("done", false);
      if (a.urgent_only) q = q.eq("urgent", true);
      if (a.due_before) q = q.lte("due_date", a.due_before);
      if (a.project_id) q = q.eq("project_id", a.project_id);
      if (a.category) q = q.eq("category", a.category);
      const { data, error } = await q.limit(a.limit ?? 200);
      db(error, "list the to-dos");
      return data;
    },
  },
  {
    name: "add_todo",
    description: "Add a to-do. With a due date it also appears on the owner's Google Calendar. It can be tagged to a project, or filed under New Biz, Operations or Personal, and optionally placed on a Gantt chart.",
    fields: todoFields,
    run: async (a) => {
      const pid = (await projectId(a)) ?? null;
      if (pid && a.category) fail("A to-do belongs either to a project or to a column (category), not both.");
      return saveTodoWithBar(null, { ...pick(a, TODO_COLS), project_id: pid, source: "agent" }, a);
    },
  },
  {
    name: "update_todo",
    description: "Change a to-do: any of its fields, or mark it done / not done.",
    fields: { id: idOf("to-do"), ...optional(todoFields), done: bool("true to complete it, false to reopen it") },
    run: async (a) => {
      await find("todos", a.id, "to-do");
      const pid = await projectId(a);
      if (pid && a.category) fail("A to-do belongs either to a project or to a column (category), not both.");
      // As in the dashboard: tagging a project takes the to-do out of its column, and filing it under a column untags the project.
      const move = pid ? { project_id: pid, category: null } : a.category ? { project_id: null } : pid !== undefined ? { project_id: pid } : {};
      return saveTodoWithBar(a.id, { ...pick(a, [...TODO_COLS, "done"]), ...move }, a);
    },
  },
  {
    name: "delete_todo",
    description: "Delete a to-do (and its calendar entry). Permanent: needs confirm: true. To finish a to-do, use update_todo with done: true instead.",
    fields: { id: idOf("to-do"), confirm: CONFIRM },
    run: async (a) => removal(a, "to-do", await find("todos", a.id, "to-do"), "Its Google Calendar entry and any timeline bar go with it.", () => removeTodo(adminDb(), a.id)),
  },

  // ----- Schedule -----
  {
    name: "list_events",
    description: "List schedule events between two dates (default: today through the next 30 days).",
    fields: { from: date("First day"), to: date("Last day"), project_id: { type: "uuid", description: "Only this project" } },
    run: async (a) => {
      const t = today(await tz());
      let q = adminDb().from("events").select("*").gte("date", a.from ?? t).lte("date", a.to ?? addDays(t, 30)).order("date").order("start_time");
      if (a.project_id) q = q.eq("project_id", a.project_id);
      const { data, error } = await q.limit(500);
      db(error, "list the events");
      return data;
    },
  },
  {
    name: "add_event",
    description: "Add an event to the schedule. It is pushed to the owner's Google Calendar.",
    fields: eventFields,
    run: async (a) => { checkSpan(a.date, a.end_date); return unwrap(await saveEvent(adminDb(), null, { ...pick(a, EVENT_COLS), project_id: (await projectId(a)) ?? null, source: "agent" }, await tz())); },
  },
  {
    name: "update_event",
    description: "Change an event (move it, rename it, etc.).",
    fields: { id: idOf("event"), ...optional(eventFields) },
    run: async (a) => {
      const before = await find("events", a.id, "event");
      checkSpan(a.date ?? before.date, a.end_date === undefined ? before.end_date : a.end_date);
      const pid = await projectId(a);
      const patch = { ...pick(a, EVENT_COLS), ...(pid !== undefined ? { project_id: pid } : {}) };
      if (!Object.keys(patch).length) fail("Send at least one field to change.");
      return unwrap(await saveEvent(adminDb(), a.id, patch, await tz()));
    },
  },
  {
    name: "delete_event",
    description: "Delete an event from the schedule and Google Calendar. Permanent: needs confirm: true.",
    fields: { id: idOf("event"), confirm: CONFIRM },
    run: async (a) => removal(a, "event", await find("events", a.id, "event"), "It is also removed from Google Calendar.", () => removeEvent(adminDb(), a.id)),
  },
  {
    name: "sync_calendar",
    description: "Pull the owner's Google Calendar into the schedule now (the dashboard also does this by itself).",
    fields: {},
    run: async () => {
      const r = await pullCalendar(await tz()).catch((e) => fail(`Google Calendar sync failed: ${(e as Error).message}`));
      return r ? { synced: true, events: r.count } : fail("Google isn't connected. The owner connects it in the dashboard's Settings.");
    },
  },

  // ----- Projects -----
  {
    name: "list_projects",
    description: "List client (Branded), documentary, narrative, architecture and venture projects with their stage and details.",
    fields: { kind: choice(KIND_NAMES, "Only this section: branded (same as client), documentary, narrative, architecture or venture"), include_archived: bool("Include archived projects") },
    run: async (a) => {
      let q = adminDb().from("projects").select("*").order("created_at");
      if (!a.include_archived) q = q.eq("archived", false);
      if (a.kind) q = q.eq("kind", asKind(a.kind));
      const { data, error } = await q;
      db(error, "list the projects");
      return data;
    },
  },
  {
    name: "get_project",
    description: "Everything on one project's page: details, client, open and recently finished to-dos, upcoming schedule, timeline (tasks and milestones), linked notes and mood board.",
    fields: PROJECT_REF,
    run: async (a) => {
      const sb = adminDb(), id = await requireProject(a), t = today(await tz());
      const project = await find<Project>("projects", id, "project");
      const [client, todos, events, timeline, notes, mood] = await Promise.all([
        project.client_id ? sb.from("clients").select("id,name,email,phone").eq("id", project.client_id).maybeSingle() : Promise.resolve({ data: null }),
        sb.from("todos").select("*").eq("project_id", id).order("due_date", { nullsFirst: false }),
        sb.from("events").select("*").eq("project_id", id).gte("date", addDays(t, -1)).order("date"),
        sb.from("timeline_items").select("*").eq("project_id", id).order("start_date"),
        sb.from("notes").select("id,title,tags,noted_on").eq("project_id", id).order("noted_on", { ascending: false }),
        sb.from("mood_items").select("id,kind,title,source_url,image_url").eq("project_id", id).order("created_at"),
      ]);
      const files = await sb.from("project_files").select("*").eq("project_id", id).order("created_at");
      const all = (todos.data ?? []) as Todo[];
      return {
        project, client: client.data ?? null,
        open_todos: all.filter((x) => !x.done), done_todos: all.filter((x) => x.done).slice(-20),
        upcoming_events: events.data ?? [], timeline: timeline.data ?? [], notes: notes.data ?? [], mood_board: mood.data ?? [],
        mood_board_drive_folder: project.mood_folder_id ? driveFolderUrl(project.mood_folder_id) : null,
        files: files.data ?? [], files_drive_folder: project.files_folder_id ? driveFolderUrl(project.files_folder_id) : null,
      };
    },
  },
  {
    name: "add_project",
    description: `Create a project (name, section, stage, notes and more), exactly as the dashboard does. It starts in the first stage of its type unless you give one, and gets its own column on the To-dos page. Optionally add a first to-do. ${STAGE_HELP}`,
    fields: { ...projectFields, first_todo: text("Title of a first to-do to add to the project", { maxLength: 500 }) },
    run: async (a) => {
      const row = pick(a, Object.keys(projectFields)) as Partial<Project> & { title: string; kind: Kind };
      row.kind = asKind(row.kind) as Kind;
      if (row.stage === null) delete row.stage;
      await checkProject(row, null);
      const made = await createProject(adminDb(), row);
      const project = made.row ?? fail(made.error ?? "Couldn't create the project.");
      if (!a.first_todo) return project;
      const r = await saveTodo(adminDb(), null, { title: a.first_todo, project_id: project.id, source: "agent" }, await tz());
      return { ...project, first_todo: r.row, ...(r.error || r.warning ? { warning: r.error ? `Project created, but the to-do couldn't be added: ${r.error}` : r.warning } : {}) };
    },
  },
  {
    name: "update_project",
    description: `Change a project's details: title, stage, client, logline, notes, key art, links, money fields, or archive it. ${STAGE_HELP}`,
    fields: { id: idOf("project"), ...optional(projectFields), archived: bool("true hides the project from the boards; false brings it back") },
    run: async (a) => {
      const before = await find<Project>("projects", a.id, "project");
      const row = pick(a, [...Object.keys(projectFields), "archived"]);
      if (row.kind) row.kind = asKind(row.kind);
      if (!Object.keys(row).length) fail("Send at least one field to change.");
      await checkProject(row, before);
      const { data, error } = await adminDb().from("projects").update(row).eq("id", a.id).select();
      db(error, "save the project");
      if (row.stage || row.our_role) await seedPhaseMilestones(adminDb(), a.id, today(await tz()));
      return data?.[0];
    },
  },
  {
    name: "update_project_stage",
    description: `Move a project to another stage. ${STAGE_HELP}`,
    fields: { id: idOf("project"), stage: text("New stage", { required: true, maxLength: 40 }) },
    run: async (a) => {
      const before = await find<Project>("projects", a.id, "project");
      await checkProject({ stage: a.stage }, before);
      const { data, error } = await adminDb().from("projects").update({ stage: a.stage }).eq("id", a.id).select("id,kind,title,stage");
      db(error, "save the project");
      await seedPhaseMilestones(adminDb(), a.id, today(await tz()));
      return data?.[0];
    },
  },
  {
    name: "delete_project",
    description: "Delete a project. Permanent: needs confirm: true. To hide a project instead, use update_project with archived: true.",
    fields: { id: idOf("project"), confirm: CONFIRM },
    run: async (a) => {
      const p = await find<Project>("projects", a.id, "project");
      return removal(a, "project", { id: p.id, title: p.title, kind: p.kind, stage: p.stage },
        "Its timeline, mood board and file list are deleted with it (the files themselves stay in Google Drive); its to-dos, events and notes are kept but lose their project tag. Archiving (update_project with archived: true) is the reversible alternative.",
        async () => ({ error: (await adminDb().from("projects").delete().eq("id", a.id)).error?.message }));
    },
  },

  // ----- Project links + files -----
  {
    name: "list_project_files",
    description: "Files uploaded to a project (they live in the project's Google Drive folder). The project's links are the `links` field of the project itself: change them with update_project.",
    fields: PROJECT_REF,
    run: async (a) => {
      const { data, error } = await adminDb().from("project_files").select("*").eq("project_id", await requireProject(a)).order("created_at");
      db(error, "list the files");
      return data;
    },
  },
  {
    name: "delete_project_file",
    description: "Remove a file from a project and move it to the trash in Google Drive. Needs confirm: true.",
    fields: { id: idOf("project file"), confirm: CONFIRM },
    run: async (a) => removal(a, "project file", await find("project_files", a.id, "project file"), "The file is moved to the trash in Google Drive.", () => removeProjectFile(adminDb(), a.id)),
  },

  // ----- Timeline (Gantt) -----
  {
    name: "list_timeline",
    description: "Tasks and milestones on a project's timeline, or on the Ops timeline (scope \"ops\").",
    fields: { ...PROJECT_REF, scope: choice(["ops"], "\"ops\" for the Operations timeline instead of a project") },
    run: async (a) => {
      const owner = await timelineOwner(a);
      let q = adminDb().from("timeline_items").select("*").order("start_date");
      q = owner.project_id ? q.eq("project_id", owner.project_id) : q.eq("scope", "ops");
      const { data, error } = await q;
      db(error, "list the timeline");
      return data;
    },
  },
  {
    name: "add_timeline_item",
    description: "Add a task (a bar with start and end dates, grouped by phase) or a milestone (a single date) to a project's timeline or the Ops timeline.",
    fields: {
      ...PROJECT_REF, scope: choice(["ops"], "\"ops\" for the Operations timeline instead of a project"),
      kind: choice(["task", "milestone"], "task (default) or milestone"), title: text("Name of the task or milestone", { required: true, maxLength: 300 }),
      start_date: date("Start date (for a milestone: its date)", { required: true }), end_date: date("Last day of a task"),
      group_name: text("Phase the task is grouped and coloured by, e.g. Prep, Shooting, Post", { maxLength: 80 }),
    },
    run: async (a) => {
      const owner = await timelineOwner(a);
      const kind = a.kind ?? "task";
      checkSpan(a.start_date, a.end_date);
      const row = { ...owner, kind, title: a.title, start_date: a.start_date, end_date: kind === "milestone" ? null : a.end_date ?? a.start_date, group_name: kind === "milestone" ? null : a.group_name ?? null };
      const { data, error } = await adminDb().from("timeline_items").insert(row).select();
      db(error, "save the timeline item");
      return data?.[0];
    },
  },
  {
    name: "update_timeline_item",
    description: "Change a task or milestone on a timeline (rename it, move its dates, change its phase).",
    fields: {
      id: idOf("timeline item"), title: text("Name", { maxLength: 300, notNull: true }), start_date: date("Start date", { notNull: true }), end_date: date("Last day of a task"),
      group_name: text("Phase", { maxLength: 80 }), kind: choice(["task", "milestone"], "task or milestone", { notNull: true }),
    },
    run: async (a) => {
      const before = await find("timeline_items", a.id, "timeline item");
      const row = pick(a, ["title", "start_date", "end_date", "group_name", "kind"]);
      if (!Object.keys(row).length) fail("Send at least one field to change.");
      checkSpan(row.start_date ?? before.start_date, row.end_date === undefined ? before.end_date : row.end_date);
      const { data, error } = await adminDb().from("timeline_items").update(row).eq("id", a.id).select();
      db(error, "save the timeline item");
      return data?.[0];
    },
  },
  {
    name: "delete_timeline_item",
    description: "Delete a task or milestone from a timeline. Permanent: needs confirm: true. A bar that stands for a to-do leaves the to-do in place.",
    fields: { id: idOf("timeline item"), confirm: CONFIRM },
    run: async (a) => removal(a, "timeline item", await find("timeline_items", a.id, "timeline item"), "",
      async () => ({ error: (await adminDb().from("timeline_items").delete().eq("id", a.id)).error?.message })),
  },

  // ----- Mood board -----
  {
    name: "list_mood_items",
    description: "The images and links on a project's mood board, with where each sits (the board is 1000 units wide; smaller y is nearer the top).",
    fields: PROJECT_REF,
    run: async (a) => {
      const { data, error } = await adminDb().from("mood_items").select("*").eq("project_id", await requireProject(a)).order("y");
      db(error, "list the mood board");
      return data;
    },
  },
  {
    name: "add_mood_link",
    description: "Put a link on a project's mood board. An image address is added as the image; a web page (YouTube, Vimeo, articles) as a card with its poster or preview image and title. Images are copied to the project's Google Drive folder when Google is connected.",
    fields: { ...PROJECT_REF, url: url("Web address of the image or page", { required: true }), x: num("Left edge, 0 to 1000", { max: 1000 }), y: num("Top edge, 0 upward", { max: 20000 }), w: num("Width, 80 to 1000 (default 260)", { min: 80, max: 1000 }) },
    run: async (a) => {
      const sb = adminDb(), pid = await requireProject(a);
      const { data: existing } = await sb.from("mood_items").select("z").eq("project_id", pid);
      const n = existing?.length ?? 0, step = n % 8;
      const z = (existing ?? []).reduce((m, i) => Math.max(m, Number(i.z) || 0), 0) + 1;
      const res = await createMoodLink(sb, pid, a.url, { x: a.x ?? 24 + step * 34, y: a.y ?? 24 + step * 34, w: a.w, z });
      return res.item ?? fail(res.error ?? "Couldn't add the link.");
    },
  },
  {
    name: "move_mood_item",
    description: "Move or resize an item on a mood board (the board is 1000 units wide; put favourites near the top with a small y).",
    fields: { id: idOf("mood board item"), x: num("Left edge, 0 to 1000", { max: 1000 }), y: num("Top edge", { max: 20000 }), w: num("Width, 80 to 1000", { min: 80, max: 1000 }), z: { type: "int", description: "Stacking order; higher is in front", min: 1, max: 100000 } },
    run: async (a) => {
      await find("mood_items", a.id, "mood board item");
      const place = pick(a, ["x", "y", "w", "z"]);
      if (!Object.values(place).some((v) => v != null)) fail("Send at least one of x, y, w or z.");
      const { data, error } = await placeMood(adminDb(), a.id, place);
      db(error, "move the item");
      return data?.[0];
    },
  },
  {
    name: "delete_mood_item",
    description: "Take an item off a mood board. Permanent: needs confirm: true.",
    fields: { id: idOf("mood board item"), confirm: CONFIRM },
    run: async (a) => {
      const item = await find("mood_items", a.id, "mood board item");
      return removal(a, "mood board item", pick(item, ["id", "kind", "title", "source_url", "image_url", "project_id"]), "Its copy in Google Drive is moved to the trash.", () => removeMoodItem(adminDb(), a.id));
    },
  },

  // ----- Clients -----
  ...crud({
    table: "clients", noun: "client", plural: "clients", what: "client", order: ["name", true], about: "clients (for Branded projects)",
    deleteNote: "Projects for this client are kept but lose the client.",
    fields: { name: text("Client name", { required: true, maxLength: 300 }), email: text("Email", { maxLength: 300 }), phone: text("Phone", { maxLength: 100 }), notes: text("Notes") },
  }),

  // ----- Notebook -----
  {
    name: "list_notes",
    description: "Notebook entries, newest first, optionally filtered by tag, project or a word in the title or body. Archived notes are left out unless asked for.",
    fields: { include_archived: bool("Include archived notes"), tag: text("Only notes with this tag", { maxLength: 100 }), project_id: { type: "uuid", description: "Only notes for this project" }, search: text("Only notes containing this text", { maxLength: 200 }), limit: { ...LIMIT, description: "How many to return (default 50)" } },
    run: async (a) => {
      let q = adminDb().from("notes").select("*").order("noted_on", { ascending: false });
      if (!a.include_archived) q = q.eq("archived", false);
      if (a.tag) q = q.contains("tags", [String(a.tag).toLowerCase()]);
      if (a.project_id) q = q.eq("project_id", a.project_id);
      if (a.search) { const s = String(a.search).replace(/[%_,()]/g, " "); q = q.or(`title.ilike.%${s}%,body.ilike.%${s}%`); }
      const { data, error } = await q.limit(a.limit ?? 50);
      db(error, "list the notes");
      return data;
    },
  },
  {
    name: "add_note",
    description: "Capture an idea in the notebook. Common tags: film, random, new biz, documentary. Optionally create a linked to-do at the same time.",
    fields: {
      ...noteFields, link: url("A single web address to attach (shortcut for `links`)"),
      todo_title: text("Also add a to-do linked to this note, with this title", { maxLength: 500 }), todo_due: date("Deadline for that to-do"), todo_urgent: bool("Mark that to-do urgent"),
    },
    run: async (a) => {
      const zone = await tz();
      const { data, error } = await adminDb().from("notes").insert({
        title: a.title, body: a.body ?? null, tags: a.tags ?? [], links: [...(a.links ?? []), ...(a.link ? [{ label: "", url: a.link }] : [])],
        image_url: a.image_url ?? null, project_id: (await projectId(a)) ?? null, noted_on: a.noted_on ?? today(zone),
      }).select();
      db(error, "save the note");
      const note = data?.[0] ?? fail("The note couldn't be saved.");
      let extra: Record<string, unknown> = {};
      if (a.todo_title) {
        const r = await saveTodo(adminDb(), null, { title: a.todo_title, note_id: note.id, project_id: note.project_id, due_date: a.todo_due ?? null, urgent: !!a.todo_urgent, source: "agent" }, zone);
        extra = { todo: r.row, ...(r.error || r.warning ? { warning: r.error ?? r.warning } : {}) };
      }
      try { await syncNotebook(); } catch { /* the Google Doc catches up on the next sync */ }
      return { ...note, ...extra };
    },
  },
  {
    name: "update_note",
    description: "Change a notebook entry, or archive it (archived: true) or bring it back (archived: false). Only the fields you send are changed.",
    fields: { id: idOf("note"), ...optional(noteFields), archived: bool("true moves the note to the archive list; false brings it back") },
    run: async (a) => {
      await find("notes", a.id, "note");
      const pid = await projectId(a);
      const row = { ...pick(a, ["title", "body", "tags", "links", "image_url", "noted_on", "archived"]), ...(pid !== undefined ? { project_id: pid } : {}) };
      if (a.archived === null) fail('"archived" must be true or false');
      // Text set through the API is plain: it replaces any formatted version typed in the app.
      const patch: Record<string, unknown> = "body" in row ? { ...row, body_html: null } : row;
      if (!Object.keys(row).length) fail("Send at least one field to change.");
      const { data, error } = await adminDb().from("notes").update(patch).eq("id", a.id).select();
      db(error, "save the note");
      try { await syncNotebook(); } catch { /* the Google Doc catches up on the next sync */ }
      return data?.[0];
    },
  },
  {
    name: "delete_note",
    description: "Delete a notebook entry. Permanent: needs confirm: true.",
    fields: { id: idOf("note"), confirm: CONFIRM },
    run: async (a) => {
      const n = await find("notes", a.id, "note");
      return removal(a, "note", pick(n, ["id", "title", "tags", "noted_on"]), "To-dos linked to it are kept.", async () => {
        const { error } = await adminDb().from("notes").delete().eq("id", a.id);
        if (!error) { try { await syncNotebook(); } catch { /* next sync */ } }
        return { error: error?.message };
      });
    },
  },
  {
    name: "sync_notebook",
    description: "Write the notebook to the owner's Google Doc now.",
    fields: {},
    run: async () => {
      const r = await syncNotebook().catch((e) => fail(`Google Docs sync failed: ${(e as Error).message}`));
      return r ? { synced: true } : fail("Google isn't connected. The owner connects it in the dashboard's Settings.");
    },
  },

  // ----- New Biz -----
  ...crud({
    table: "leads", noun: "lead", plural: "leads", what: "lead", order: ["created_at", true], about: "New Biz leads. A lead's next step is kept on the to-do list automatically, under New Biz",
    deleteNote: "Its open next-step to-do is deleted with it.",
    filters: { status: choice(["lead", "contacted", "meeting", "proposal", "won", "lost"], "Only leads with this status") },
    filter: (q, a) => (a.status ? q.eq("status", a.status) : q),
    fields: {
      name: text("Person's name", { required: true, maxLength: 300 }), company: text("Company", { maxLength: 300 }), email: text("Email", { maxLength: 300 }), source: text("Where the lead came from", { maxLength: 300 }),
      status: choice(["lead", "contacted", "meeting", "proposal", "won", "lost"], "Status (default: lead)", { notNull: true }), est_value: num("Estimated value"),
      next_step: text("Next step. It becomes a to-do under New Biz; clearing it removes that to-do", { maxLength: 500 }), next_on: date("When the next step is due"), notes: text("Notes"),
      kind: choice(KIND_NAMES, "Category: the section the project goes in if the lead is awarded"),
      project_start: date("When the project would start (feeds the cash flow projection)"), project_end: date("When the project would end"),
      paid_on: date("Payment one: when the first payment is expected (usually half up front)"),
      paid_on_2: date("Payment two: when the second payment is expected (usually half on delivery). With both dates the lead is counted half in each month; with one, all in that month"),
      probability: { type: "int", description: "Odds of landing, in percent (default by status: lead 10, contacted 20, meeting 35, proposal 50). At 70 or more the lead is counted in full in the cash flow projection; below 70 it is not counted at all", min: 0, max: 100 },
    },
    check: (row, before) => {
      if (row.status === null) delete row.status;
      if (row.kind) row.kind = asKind(row.kind);
      checkSpan(row.project_start ?? before?.project_start, row.project_end === undefined ? before?.project_end : row.project_end);
    },
    afterSave: async (row) => (await syncLeadTodo(adminDb(), row.id, await tz())).warning,
    remove: (id) => removeLead(adminDb(), id),
  }),
  ...crud({
    table: "contacts", noun: "contact", plural: "contacts", what: "newsletter contact", order: ["email", true], about: "newsletter contacts",
    filters: { subscribed_only: bool("Only subscribed contacts") },
    filter: (q, a) => (a.subscribed_only ? q.eq("subscribed", true) : q),
    fields: { email: text("Email address", { required: true, maxLength: 300 }), name: text("Name", { maxLength: 300 }), company: text("Company", { maxLength: 300 }), tags: { type: "tags", description: "Tags. Replaces the whole list" }, subscribed: bool("false to unsubscribe") },
    check: (row) => {
      if (row.email !== undefined) { row.email = String(row.email).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) fail('"email" must be an email address'); }
      if (row.subscribed === null) fail('"subscribed" must be true or false');
    },
  }),
  {
    name: "import_contacts",
    description: "Add several newsletter contacts at once. Addresses already on the list are left as they are.",
    fields: { contacts: { type: "list", description: "List of { email, name, company }", required: true, max: 500 } },
    run: async (a) => {
      const rows = (a.contacts as any[]).map((c, i) => {
        const email = String(c?.email ?? "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(`Entry ${i + 1} of "contacts" needs a valid "email".`);
        return { email, name: c.name ? String(c.name).slice(0, 300) : null, company: c.company ? String(c.company).slice(0, 300) : null };
      });
      if (!rows.length) fail('"contacts" is empty.');
      const { error } = await adminDb().from("contacts").upsert(rows, { onConflict: "email", ignoreDuplicates: true });
      db(error, "import the contacts");
      return { received: rows.length };
    },
  },
  ...crud({
    table: "gifts", noun: "gift", plural: "gifts", what: "client gift", order: ["recipient", true], about: "client gifts, by year",
    filters: { year: { type: "int", description: "Only this year", min: 2000, max: 2100 } },
    filter: (q, a) => (a.year ? q.eq("year", a.year) : q),
    fields: {
      year: { type: "int", description: "Gift year", required: true, min: 2000, max: 2100 }, recipient: text("Who it's for", { required: true, maxLength: 300 }), company: text("Company", { maxLength: 300 }),
      gift: text("What the gift is", { maxLength: 500 }), cost: num("Cost"), status: choice(["idea", "ordered", "sent"], "Status (default: idea)", { notNull: true }), address: text("Shipping address", { maxLength: 1000 }), notes: text("Notes"),
    },
    check: (row) => { if (row.status === null) delete row.status; },
  }),
  {
    name: "list_metrics",
    description: "Marketing numbers recorded over time (website, Vimeo, LinkedIn, Instagram), newest first.",
    fields: { channel: choice(["website", "linkedin", "instagram"], "Only this channel"), limit: LIMIT },
    run: async (a) => {
      let q = adminDb().from("metrics").select("*").order("recorded_on", { ascending: false });
      if (a.channel) q = q.eq("channel", a.channel);
      const { data, error } = await q.limit(a.limit ?? 200);
      db(error, "list the numbers");
      return data;
    },
  },
  {
    name: "record_metric",
    description: "Record a marketing number for a day, e.g. website visitors or Instagram followers. Recording the same channel and metric again for the same day replaces it.",
    fields: {
      channel: choice(["website", "linkedin", "instagram"], "Channel", { required: true }),
      metric: choice(["visitors", "pageviews", "followers", "impressions", "reach"], "What is being counted", { required: true }),
      value: num("The number", { required: true }), recorded_on: date("Day it applies to (default: today)"),
    },
    run: async (a) => {
      const { data, error } = await adminDb().from("metrics").upsert({ channel: a.channel, metric: a.metric, value: a.value, recorded_on: a.recorded_on ?? today(await tz()), source: "manual" }, { onConflict: "channel,metric,recorded_on" }).select();
      db(error, "record the number");
      return data?.[0];
    },
  },
  {
    name: "refresh_metrics",
    description: "Fetch the latest website, LinkedIn and Instagram numbers from their APIs, for the channels whose keys the owner has set up.",
    fields: {},
    run: async () => { const { count: n, failed } = await snapshotMetrics(); return n || failed.length ? { recorded: n, failed } : fail("No analytics keys are set up, so nothing was fetched. Use record_metric to add numbers by hand."); },
  },

  // ----- New Biz: Links + files -----
  {
    name: "list_bizdev_links",
    description: "The links on New Biz → Links + files, in the order the panel shows them, plus the files uploaded there (read-only here: files are uploaded and removed by the owner in the app). A link is identified by its url.",
    fields: {},
    run: async () => {
      const sb = adminDb();
      const [links, files, folder] = await Promise.all([
        readBizLinks(sb),
        sb.from("settings").select("value").eq("key", "bizdev_files").maybeSingle(),
        sb.from("settings").select("value").eq("key", "bizdev_files_folder").maybeSingle(),
      ]);
      const list = Array.isArray(files.data?.value) ? (files.data.value as { name: string; url: string; mime: string | null; size: number | null; created_at: string }[]) : [];
      return {
        links,
        files: list.map(({ name, url, mime, size, created_at }) => ({ name, url, mime, size, created_at })),
        drive_folder: typeof folder.data?.value === "string" ? driveFolderUrl(folder.data.value) : null,
      };
    },
  },
  {
    name: "add_bizdev_link",
    description: "Add a link to New Biz → Links + files. A missing https:// is filled in. Without a label the panel shows the site's name. The same address can't be added twice.",
    fields: { url: text("The web address", { required: true, maxLength: 2000 }), label: text("Name to show (optional)", { maxLength: 200 }) },
    run: async (a) => {
      const r = await addBizLink(adminDb(), a.url, a.label ?? "");
      if (r.error) fail(r.error);
      revalidatePath("/bizdev");
      return { added: r.link, links: r.links };
    },
  },
  {
    name: "update_bizdev_link",
    description: "Rename a link on New Biz → Links + files, or change its address. Find it by its current url (from list_bizdev_links); it keeps its place in the list.",
    fields: {
      url: text("The link's current address", { required: true, maxLength: 2000 }),
      new_url: text("New address", { maxLength: 2000 }), label: text("New name to show (empty to show the site's name)", { maxLength: 200 }),
    },
    run: async (a) => {
      if (a.new_url === undefined && a.label === undefined) fail("Send new_url, label or both.");
      const r = await updateBizLink(adminDb(), a.url, { url: a.new_url ?? undefined, label: a.label === null ? "" : a.label });
      if (r.error) fail(r.error);
      revalidatePath("/bizdev");
      return { updated: r.link, links: r.links };
    },
  },

  // ----- Finance -----
  {
    name: "get_finance_summary",
    description: "The Finance page's picture: cash (live bank balances when set up, else QuickBooks, else the figure entered by hand), receivables, monthly overhead, booked and pitched work, and months of runway.",
    fields: {},
    run: async () => {
      const sb = adminDb();
      const [settings, projects, overhead, zone, live, leads, payments] = await Promise.all([
        sb.from("settings").select("key,value").in("key", ["cash_on_hand", "qbo_snapshot"]), sb.from("projects").select("*").eq("archived", false),
        sb.from("overhead").select("*").order("monthly", { ascending: false }), tz(), getBank(),
        sb.from("leads").select("*"), sb.from("expected_payments").select("*"),
      ]);
      const f = financeFrom(Object.fromEntries((settings.data ?? []).map((r) => [r.key, r.value])), (projects.data ?? []) as Project[], (overhead.data ?? []) as Overhead[], today(zone), live.bank, live.error,
        { leads: (leads.data ?? []) as Lead[], payments: (payments.data ?? []) as ExpectedPayment[], bankPending: live.pending });
      return {
        cash: f.cash, cash_source: f.bank ? "live bank balances" : f.qbo ? "quickbooks" : f.manualCash != null ? "entered by hand" : null,
        bank_accounts: f.bank ? f.bank.accounts.map((a) => ({ name: a.name, bank: a.org, balance: a.balance, counted_as_cash: a.counted })) : null,
        ...(f.bankError ? { bank_error: f.bankError } : {}), receivables: f.receivables,
        monthly_overhead: f.burn, booked_remaining: f.booked, pitched_weighted: f.pitched,
        months_of_runway: { cash_only: f.monthsCashOnly, with_booked_work: f.monthsBooked, with_pitches: f.monthsWithPitches },
        pipeline: f.pipe.map((p) => ({ project_id: p.project.id, title: p.project.title, booked: p.booked, net: p.net, remaining: p.remaining, probability: p.probability, weighted: p.weighted })),
        credit_card_balance_owed: f.cardBalance, credit_card_bill_paid_in: f.cardDue,
        not_yet_invoiced: f.payments, not_yet_invoiced_total: f.uninvoiced,
        new_biz_projected: f.leads.map((l) => ({ lead_id: l.lead.id, name: l.lead.name, company: l.lead.company, value: l.lead.est_value, probability: l.probability, weighted: l.weighted, pays_in: l.month, payments: l.parts })),
        projection: f.series.map((m) => ({ month: m.month, starting_cash: m.start, confirmed_in: m.inBooked, projected_in: m.inPitches, salary_out: m.salary, opex_out: m.opex, card_bill_out: m.cards, ending_cash: m.booked, ending_cash_with_projected: m.withPitches })),
      };
    },
  },
  ...crud({
    table: "overhead", noun: "overhead_item", plural: "overhead", what: "overhead line", order: ["monthly", false], about: "monthly overhead lines (salaries and operating costs)",
    fields: { name: text("What the cost is", { required: true, maxLength: 300 }), category: choice(["salary", "opex"], "salary or opex (operating cost)", { required: true }), monthly: num("Monthly amount", { notNull: true }), notes: text("Notes") },
    check: (row) => { if (row.monthly === null) delete row.monthly; },
  }),
  {
    name: "award_lead",
    description: "A lead has been awarded: create a project for it in the section it is tagged for (its category), mark the lead won and link the two. If the lead has a value and a payment date, the money is also listed under not-yet-invoiced against the new project. Pass kind when the lead has no category.",
    fields: { id: idOf("lead"), kind: choice(KIND_NAMES, "Section for the project, when the lead has no category or to override it"), title: text("Project name (default: the lead's name)", { maxLength: 300 }), stage: text(`Stage the project starts in (default: Branded at Production kickoff, architecture at construction, others at their first stage). ${STAGE_HELP}`, { maxLength: 40 }), our_role: choice(["producing", "directing"], "Branded only: producing (Paragraph produces) or directing (jG only directs)") },
    run: async (a) => {
      const r = await awardLead(adminDb(), a.id, { kind: a.kind ? (asKind(a.kind) as Kind) : null, title: a.title, stage: a.stage, role: a.our_role, today: today(await tz()) });
      return r.project ? { project: r.project, lead: r.lead, not_yet_invoiced: r.payments ?? [], ...(r.warning ? { warning: r.warning } : {}) } : fail(r.error ?? "Couldn't award the lead.");
    },
  },
  {
    name: "move_lead_to_not_yet_invoiced",
    description: "A lead has been landed: list its money under Finance's not-yet-invoiced amounts (confirmed in the cash flow projection) and mark the lead won. Amount and date default to the lead's estimated value and expected pay date. Optionally attach or create a project.",
    fields: {
      id: idOf("lead"), label: text("What the money is for (default: the lead's company and name)", { maxLength: 300 }), amount: num("Amount (default: the lead's estimated value)"),
      expected_on: date("Date payment one is expected (default: the lead's payment dates)"), expected_on_2: date("Date payment two is expected; with two dates the amount is split in half, one line each"), project_id: { type: "uuid", description: "Existing project to attach it to" },
      new_project_title: text("Create a project with this name and attach it", { maxLength: 300 }), new_project_kind: choice(KIND_NAMES, "Section for the new project (default: branded)"),
    },
    run: async (a) => {
      await find("leads", a.id, "lead");
      if (a.project_id && a.new_project_title) fail("Send either project_id or new_project_title, not both.");
      let pid: string | null = a.project_id ?? null;
      if (pid) await find("projects", pid, "project");
      if (a.new_project_title) {
        const made = await createProject(adminDb(), { title: a.new_project_title, kind: asKind(a.new_project_kind ?? "client") as Kind });
        pid = made.row?.id ?? fail(made.error ?? "Couldn't create the project.");
      }
      const r = await leadToPayment(adminDb(), a.id, { label: a.label, amount: a.amount, expected_on: a.expected_on, expected_on_2: a.expected_on_2, project_id: pid, today: today(await tz()) });
      return r.payment ? { payment: r.payment, payments: r.payments, lead: r.lead } : fail(r.error ?? "Couldn't move the lead.");
    },
  },
  ...crud({
    table: "expected_payments", noun: "expected_payment", plural: "expected_payments", what: "not-yet-invoiced amount", order: ["expected_on", true],
    about: "amounts still to come from current projects that haven't been invoiced yet, with the date payment is expected. They count as confirmed money in the cash flow projection",
    fields: {
      label: text("What the money is for, e.g. Second half on delivery", { required: true, maxLength: 300 }), amount: num("Amount", { required: true }),
      expected_on: date("Date payment is expected", { required: true }), project_id: { type: "uuid", description: "Id of the project it belongs to (optional)" }, notes: text("Notes"),
    },
    check: async (row) => { if (row.project_id) await find("projects", row.project_id, "project"); },
  }),
  {
    name: "sync_quickbooks",
    description: "Refresh the read-only figures from QuickBooks now (cash, receivables, clients). Nothing is ever written to QuickBooks.",
    fields: {},
    run: async () => {
      const r = await syncQbo().catch((e) => fail(`QuickBooks sync failed: ${(e as Error).message}`));
      return r ? { synced: true, clients: r.clients } : fail("QuickBooks isn't connected. The owner connects it in the dashboard's Settings.");
    },
  },

  // ----- Gear -----
  ...crud({
    table: "gear", noun: "gear", plural: "gear", what: "gear item", order: ["name", true],
    about: "gear: the inventory, the sell list and the purchase list. Use list \"buy\" for the purchase (gear-to-buy) list",
    filters: { list: choice(["inventory", "sell", "buy"], "Only this list: inventory, sell, or buy (the purchase list)") },
    filter: (q, a) => (a.list ? q.eq("list", a.list) : q),
    fields: gearFields,
  }).map((t) => (t.name === "add_gear" ? { ...t, description: "Add a gear item to the inventory, the sell list or the purchase list. For the purchase list send list \"buy\" with the product link (buy_url), price (est_cost), priority and notes." } : t)),
  {
    name: "mark_gear_purchased",
    description: "Mark an item on the purchase list as bought: it moves to the inventory with what was paid and the date, keeping its link and notes.",
    fields: {
      id: idOf("gear item"), price_paid: num("What was paid (default: the item's estimated cost)"), purchased_on: date("Date bought (default: today)"),
      serial: text("Serial number", { maxLength: 200 }), condition: text("Condition", { maxLength: 200 }), location: text("Where it lives", { maxLength: 200 }),
    },
    run: async (a) => {
      const g = await find("gear", a.id, "gear item");
      if (g.list !== "buy") fail(`"${g.name}" is on the ${g.list === "sell" ? "sell list" : "inventory"}, not the purchase list, so it can't be marked purchased.`);
      const row = { list: "inventory", purchase_price: a.price_paid ?? g.est_cost ?? null, purchased_on: a.purchased_on ?? today(await tz()), ...pick(a, ["serial", "condition", "location"]) };
      const { data, error } = await adminDb().from("gear").update(row).eq("id", a.id).select();
      db(error, "update the gear item");
      return data?.[0];
    },
  },

  // ----- Visual inspiration pins -----
  ...crud({
    table: "pins", noun: "pin", plural: "pins", what: "pinned image", order: ["created_at", false], about: "images pinned to the dashboard's Visual inspiration panel",
    fields: { image_url: url("Web address of the image", { required: true }), caption: text("Caption: film, artist, where it's from", { maxLength: 500 }), source_url: url("Link to where it came from") },
  }),

  // ----- Industry events -----
  {
    name: "list_industry_events",
    description: "Festival submission deadlines and industry events shown on the dashboard.",
    fields: {},
    run: async () => {
      const { data, error } = await adminDb().from("industry_events").select("*").order("date", { nullsFirst: false });
      db(error, "list the industry events");
      return data;
    },
  },
  {
    name: "save_industry_event",
    description: "Add a festival deadline or industry event to the dashboard, or update one (pass its id). Only record dates confirmed on the organiser's own site.",
    fields: {
      id: { type: "uuid", description: "Id of an existing entry to update" }, title: text("What it is, e.g. 'Sundance feature film — late deadline'", { maxLength: 500, notNull: true }), org: text("Festival or organisation", { maxLength: 300 }),
      kind: choice(["deadline", "event"], "deadline or event", { notNull: true }), date: date("Date"), end_date: date("Last day, for multi-day events"), url: url("Link to the organiser's page"), notes: text("Notes"),
    },
    run: async (a) => {
      const row = pick(a, ["title", "org", "kind", "date", "end_date", "url", "notes"]);
      if (a.id) await find("industry_events", a.id, "industry event");
      else if (!a.title) fail('Missing "title".');
      if (a.id && !Object.keys(row).length) fail("Send at least one field to change.");
      const q = a.id ? adminDb().from("industry_events").update(row).eq("id", a.id) : adminDb().from("industry_events").insert(row);
      const { data, error } = await q.select();
      db(error, "save the industry event");
      return data?.[0];
    },
  },
  {
    name: "delete_industry_event",
    description: "Delete a festival deadline or industry event. Permanent: needs confirm: true.",
    fields: { id: idOf("industry event"), confirm: CONFIRM },
    run: async (a) => removal(a, "industry event", await find("industry_events", a.id, "industry event"), "",
      async () => ({ error: (await adminDb().from("industry_events").delete().eq("id", a.id)).error?.message })),
  },

  // ----- Settings -----
  {
    name: "get_settings",
    description: "The dashboard settings an assistant may read: time zone, news feeds, cash on hand entered by hand, visual-inspiration sources, dashboard widget layout, and each page's header and background images.",
    fields: {},
    run: async () => {
      const sb = adminDb();
      const [settings, sections] = await Promise.all([sb.from("settings").select("key,value").in("key", [...SETTING_KEYS, "dashboard_layout"]), sb.from("sections").select("*")]);
      const s = Object.fromEntries((settings.data ?? []).map((r) => [r.key, r.value]));
      return {
        timezone: s.timezone ?? DEFAULT_TZ, feeds: s.feeds ?? null, cash_on_hand: s.cash_on_hand ?? null, inspiration_sources: s.inspiration_sources ?? null, dashboard_layout: s.dashboard_layout ?? null,
        appearance: (sections.data ?? []).map((r) => ({ ...r, page: r.key === GLOBAL_SECTION ? "all" : r.key })),
        note: "null means the built-in default is in use.",
      };
    },
  },
  {
    name: "update_settings",
    description: "Change dashboard settings: time zone, industry-news feeds, the cash-on-hand figure used when QuickBooks isn't connected, and the visual-inspiration sources.",
    fields: {
      timezone: text("IANA time zone, e.g. America/Chicago", { maxLength: 60 }),
      feeds: { type: "list", description: "Industry news RSS feed addresses. Replaces the whole list", max: 40 },
      cash_on_hand: num("Cash on hand, used for runway when QuickBooks isn't connected. null clears it"),
      inspiration_sources: { type: "list", description: "Visual-inspiration sources as a list of { label, url, weight } (weight 1 to 5). Replaces the whole list", max: 40 },
      reset_inspiration_sources: bool("true goes back to the built-in list of sources"),
    },
    run: async (a) => {
      const sb = adminDb(), changes: Record<string, unknown> = {};
      if (a.timezone != null) {
        try { new Intl.DateTimeFormat("en-US", { timeZone: a.timezone }); } catch { fail(`"${a.timezone}" isn't a time zone. Use an IANA name such as America/Chicago.`); }
        changes.timezone = a.timezone;
      }
      if (a.feeds != null) changes.feeds = (a.feeds as unknown[]).map((u, i) => (webAddress(u) ? u : fail(`Entry ${i + 1} of "feeds" must be a web address.`)));
      if (a.cash_on_hand !== undefined) changes.cash_on_hand = a.cash_on_hand;
      if (a.inspiration_sources != null) {
        changes.inspiration_sources = (a.inspiration_sources as any[]).map((x, i) => {
          if (!webAddress(x?.url)) fail(`Entry ${i + 1} of "inspiration_sources" needs a "url".`);
          return { label: String(x.label ?? new URL(x.url).hostname).slice(0, 120), url: x.url, weight: Math.min(5, Math.max(1, Math.round(Number(x.weight) || 1))) };
        });
      }
      if (!Object.keys(changes).length && !a.reset_inspiration_sources) fail("Send at least one setting to change.");
      for (const [key, value] of Object.entries(changes)) db((await sb.from("settings").upsert({ key, value, updated_at: new Date().toISOString() })).error, `save ${key}`);
      if (a.reset_inspiration_sources) db((await sb.from("settings").delete().eq("key", "inspiration_sources")).error, "reset the sources");
      return { saved: [...Object.keys(changes), ...(a.reset_inspiration_sources ? ["inspiration_sources (reset)"] : [])] };
    },
  },
  {
    name: "set_page_appearance",
    description: "Set a page's header image, background image or background colour (the Appearance settings). Page \"all\" sets the background shared by every page.",
    fields: {
      page: choice(["all", ...PAGES], "Which page; \"all\" for the shared background", { required: true }),
      header_url: url("Web address of the header image behind the page title (not used for \"all\")"), background_url: url("Web address of the background image"),
      background_color: { type: "color", description: "Background colour as #rrggbb" },
    },
    run: async (a) => {
      const key = a.page === "all" ? GLOBAL_SECTION : a.page;
      const change = pick(a, ["header_url", "background_url", "background_color"]);
      if (!Object.keys(change).length) fail("Send at least one of header_url, background_url or background_color (null clears one).");
      if (key === GLOBAL_SECTION && change.header_url) fail('The shared background ("all") has no header image.');
      const sb = adminDb();
      const { data: current } = await sb.from("sections").select("*").eq("key", key).maybeSingle();
      const { data, error } = await sb.from("sections").upsert({ key, header_url: current?.header_url ?? null, background_url: current?.background_url ?? null, background_color: current?.background_color ?? null, ...change }).select();
      db(error, "save the appearance");
      return data?.[0];
    },
  },
  {
    name: "set_dashboard_layout",
    description: "Set the order and width of the dashboard's widgets (what \"Arrange widgets\" does). Widths: s3, s4, s6, s8, s12 (twelfths of the row). Widgets left out keep their default place after the listed ones.",
    fields: { layout: { type: "list", description: `Ordered list of { id, span }. Widget ids: ${WIDGETS.join(", ")}`, required: true, max: 30 } },
    run: async (a) => {
      const layout = (a.layout as any[]).map((l, i) => {
        if (!WIDGETS.includes(l?.id)) fail(`Entry ${i + 1}: "${l?.id}" isn't a widget. Widgets: ${WIDGETS.join(", ")}.`);
        if (!/^s(3|4|6|8|12)$/.test(l.span ?? "")) fail(`Entry ${i + 1}: "span" must be one of s3, s4, s6, s8, s12.`);
        return { id: l.id as string, span: l.span as string };
      });
      if (new Set(layout.map((l) => l.id)).size !== layout.length) fail("Each widget may appear only once.");
      db((await adminDb().from("settings").upsert({ key: "dashboard_layout", value: layout, updated_at: new Date().toISOString() })).error, "save the layout");
      return { layout };
    },
  },
];

function checkSpan(start: string | null | undefined, end: string | null | undefined) {
  if (start && end && end < start) fail("The end date is before the start date.");
}

/** A project's stage must belong to its type, and its client must exist. */
async function checkProject(row: Args, before: Project | null) {
  if (row.archived === null) fail('"archived" must be true or false');
  const kind = (row.kind ?? before?.kind) as Kind;
  const stage = row.stage ?? (row.kind && before && row.kind !== before.kind ? before.stage : undefined);
  if (stage !== undefined && !STAGES[kind].some((s) => s.value === stage)) {
    fail(`"${stage}" isn't a ${kind} stage. ${kind} stages: ${STAGES[kind].map((s) => s.value).join(", ")}.${row.kind && before && row.stage === undefined ? " Send a new `stage` along with the new `kind`." : ""}`);
  }
  if (row.client_id) await find("clients", row.client_id, "client");
}

/** Whose timeline: a project's, or the Ops one. */
async function timelineOwner(a: Args): Promise<{ project_id: string | null; scope: string | null }> {
  const pid = await projectId(a);
  if (pid && a.scope) fail("Send either a project or scope \"ops\", not both.");
  if (pid) return { project_id: pid, scope: null };
  if (a.scope === "ops") return { project_id: null, scope: "ops" };
  return fail("Say whose timeline: send `project` / `project_id`, or scope \"ops\".");
}

/** Save a to-do and, when asked, put it on (or take it off) a Gantt chart, as the to-do form does. */
async function saveTodoWithBar(id: string | null, patch: Partial<Todo>, a: Args) {
  if (patch.urgent === null || patch.done === null) fail('"urgent" and "done" must be true or false');
  const zone = await tz();
  const wantsBar = a.on_timeline !== undefined || a.timeline_start != null || a.timeline_end != null || a.timeline_phase != null;
  const nothingToSave = !!id && !Object.keys(patch).length;
  if (nothingToSave && !wantsBar) fail("Send at least one field to change.");
  // A call that only moves the to-do on or off a timeline leaves the to-do itself alone.
  const r = nothingToSave ? { row: await find<Todo>("todos", id!, "to-do"), error: undefined, warning: undefined } : await saveTodo(adminDb(), id, patch, zone);
  if (r.error || !r.row) fail(r.error ?? "The to-do couldn't be saved.");
  let warning = r.warning;
  let timeline_item: unknown;
  if (wantsBar && a.on_timeline !== null) {
    const note = await syncTodoBar(adminDb(), r.row!, { on: a.on_timeline !== false, start: a.timeline_start ?? "", end: a.timeline_end ?? "", phase: a.timeline_phase ?? "", today: today(zone) });
    warning = warning ?? note;
    timeline_item = (await adminDb().from("timeline_items").select("*").eq("todo_id", r.row!.id).maybeSingle()).data ?? null;
  }
  return { ...r.row, ...(timeline_item !== undefined ? { timeline_item } : {}), ...(warning ? { warning } : {}) };
}

/** Every tool, with the input schema generated from the fields that are enforced. */
export const TOOLS = TOOL_DEFS.map((t) => ({ ...t, inputSchema: toSchema(t.fields) }));

export class UnknownTool extends Error {}

export async function callTool(name: string, args: Args) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new UnknownTool(`Unknown tool "${name}". List the tools to see what is available.`);
  const clean = validate(tool.fields, args ?? {});
  let result: unknown;
  try {
    result = await tool.run(clean);
  } catch (e) {
    if (e instanceof InputError) throw e;
    // Anything unexpected: say so without passing internals along.
    console.error(`agent tool ${name} failed:`, (e as Error).message);
    throw new Error("Something went wrong on the dashboard's side. Nothing may have been saved; check with a list tool before retrying.");
  }
  if (!/^(list_|get_)/.test(name)) revalidatePath("/", "layout");
  return result;
}
