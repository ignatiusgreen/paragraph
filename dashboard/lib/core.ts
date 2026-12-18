import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { deleteGcal, driveTrash, pushEvent, pushTodo } from "./google";
import { phaseItems, phaseTitles, roleMatters } from "./milestones";
import { awardStage, firstStage, STAGES, type Event, type ExpectedPayment, type Kind, type Lead, type Project, type Todo } from "./types";

type Result<T> = { row: T | null; error?: string; warning?: string };

/** Create or update a to-do, then mirror it to Google Calendar. */
export async function saveTodo(sb: SupabaseClient, id: string | null, patch: Partial<Todo>, tz: string): Promise<Result<Todo>> {
  if (patch.done !== undefined) patch.done_at = patch.done ? new Date().toISOString() : null;
  const q = id ? sb.from("todos").update(patch).eq("id", id) : sb.from("todos").insert(patch);
  const { data, error } = await q.select().maybeSingle();
  if (error || !data) return { row: null, error: error?.message ?? "To-do not found" };
  const todo = data as Todo;
  try {
    const gid = await pushTodo(todo, tz);
    if (gid !== todo.gcal_event_id) {
      await sb.from("todos").update({ gcal_event_id: gid }).eq("id", todo.id);
      todo.gcal_event_id = gid;
    }
  } catch (e) {
    return { row: todo, warning: `Saved, but Google Calendar didn't update: ${(e as Error).message}` };
  }
  // Finishing a to-do that came from a lead's next step clears that next step, ready for the following one.
  if (patch.done && todo.lead_id) {
    await sb.from("leads").update({ next_step: null, next_on: null }).eq("id", todo.lead_id).eq("next_step", todo.title);
  }
  return { row: todo };
}

/**
 * Keep a lead's "next step" on the to-do list: one open to-do per lead, filed under New Biz, with the
 * step as its title and the "by" date as its deadline. Changing the step updates it; clearing the step removes it.
 */
export async function syncLeadTodo(sb: SupabaseClient, leadId: string, tz: string): Promise<{ warning?: string }> {
  const { data: lead } = await sb.from("leads").select("id,name,company,next_step,next_on,status").eq("id", leadId).maybeSingle();
  if (!lead) return {};
  const { data: open } = await sb.from("todos").select("*").eq("lead_id", leadId).eq("done", false).order("created_at").limit(1);
  const current = (open?.[0] as Todo | undefined) ?? null;
  const step = (lead.next_step ?? "").trim();
  if (!step) {
    if (current) await removeTodo(sb, current.id);
    return {};
  }
  const patch: Partial<Todo> = {
    title: step, due_date: lead.next_on ?? null, category: "newbiz", lead_id: lead.id, project_id: null,
    notes: `Next step for ${[lead.name, lead.company].filter(Boolean).join(", ")} (New Biz lead).`,
  };
  if (current) {
    if (current.title === step && (current.due_date ?? null) === (lead.next_on ?? null)) return {};
    const r = await saveTodo(sb, current.id, { title: patch.title, due_date: patch.due_date, notes: patch.notes }, tz);
    return { warning: r.error ?? r.warning };
  }
  // Don't recreate a step that was already ticked off (the lead still shows it until it is changed).
  const { data: finished } = await sb.from("todos").select("id").eq("lead_id", leadId).eq("done", true).eq("title", step).limit(1);
  if (finished?.length) return {};
  const r = await saveTodo(sb, null, patch, tz);
  return { warning: r.error ?? r.warning };
}

/**
 * Put a to-do on a Gantt chart as a task bar (or take it off). The bar lives on the to-do's project timeline,
 * or on the Ops timeline for Operations to-dos, and follows the to-do's title.
 */
export async function syncTodoBar(
  sb: SupabaseClient, todo: Todo, opts: { on: boolean; start: string; end: string; phase: string; today: string },
): Promise<string | undefined> {
  const { data: existing } = await sb.from("timeline_items").select("id").eq("todo_id", todo.id).maybeSingle();
  if (!opts.on) {
    if (existing) await sb.from("timeline_items").delete().eq("id", existing.id);
    return undefined;
  }
  const owner: { project_id: string | null; scope: string | null } | null =
    todo.project_id ? { project_id: todo.project_id, scope: null } : todo.category === "operations" ? { project_id: null, scope: "ops" } : null;
  if (!owner) {
    if (existing) await sb.from("timeline_items").delete().eq("id", existing.id);
    return "Saved. Only to-dos tagged to a project or to Operations can go on a Gantt chart, so no bar was added.";
  }
  const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
  // Blank dates: from today (or the deadline, if that is earlier) through the deadline.
  let end = isDate(opts.end) ? opts.end : todo.due_date ?? (isDate(opts.start) ? opts.start : opts.today);
  let start = isDate(opts.start) ? opts.start : end < opts.today ? end : opts.today;
  if (end < start) [start, end] = [end, start];
  const row = { ...owner, kind: "task", title: todo.title, group_name: opts.phase || null, start_date: start, end_date: end, todo_id: todo.id };
  const { error } = existing ? await sb.from("timeline_items").update(row).eq("id", existing.id) : await sb.from("timeline_items").insert(row);
  return error ? `Saved, but the timeline bar couldn't be updated: ${error.message}` : undefined;
}

export async function removeTodo(sb: SupabaseClient, id: string) {
  const { data } = await sb.from("todos").select("gcal_event_id").eq("id", id).maybeSingle();
  const { error } = await sb.from("todos").delete().eq("id", id);
  if (!error) await deleteGcal(data?.gcal_event_id ?? null);
  return { error: error?.message };
}

export async function saveEvent(sb: SupabaseClient, id: string | null, patch: Partial<Event>, tz: string): Promise<Result<Event>> {
  const q = id ? sb.from("events").update(patch).eq("id", id) : sb.from("events").insert(patch);
  const { data, error } = await q.select().maybeSingle();
  if (error || !data) return { row: null, error: error?.message ?? "Event not found" };
  const event = data as Event;
  // Events read from another calendar's iCal link stay out of Google Calendar.
  if (event.source === "ics") return { row: event };
  try {
    const gid = await pushEvent(event, tz);
    if (gid !== event.gcal_event_id) {
      await sb.from("events").update({ gcal_event_id: gid }).eq("id", event.id);
      event.gcal_event_id = gid;
    }
  } catch (e) {
    return { row: event, warning: `Saved, but Google Calendar didn't update: ${(e as Error).message}` };
  }
  return { row: event };
}

export async function removeEvent(sb: SupabaseClient, id: string) {
  const { data } = await sb.from("events").select("gcal_event_id").eq("id", id).maybeSingle();
  const { error } = await sb.from("events").delete().eq("id", id);
  if (!error) await deleteGcal(data?.gcal_event_id ?? null);
  return { error: error?.message };
}

/**
 * Start a project. Without a stage it begins in the first stage of its type. It is also remembered on the
 * To-dos board, so its column shows there even before it has a to-do.
 */
export async function createProject(sb: SupabaseClient, row: Partial<Project> & { title: string; kind: Kind }): Promise<{ row: Project | null; error?: string }> {
  const title = (row.title ?? "").trim();
  if (!title || !STAGES[row.kind]) return { row: null, error: "Give the project a name and a type." };
  const stage = row.stage ?? firstStage(row.kind);
  if (!STAGES[row.kind].some((s) => s.value === stage)) return { row: null, error: `"${stage}" isn't a ${row.kind} stage.` };
  const { data, error } = await sb.from("projects").insert({ ...row, title, stage }).select().maybeSingle();
  if (error || !data) return { row: null, error: `Couldn't create the project: ${error?.message ?? "unknown error"}` };
  const { data: pinned } = await sb.from("settings").select("value").eq("key", "todo_board_projects").maybeSingle();
  const ids = [...(Array.isArray(pinned?.value) ? (pinned.value as string[]) : []), data.id].slice(-50);
  await sb.from("settings").upsert({ key: "todo_board_projects", value: ids, updated_at: new Date().toISOString() });
  await seedPhaseMilestones(sb, data.id);
  return { row: data as Project };
}

/**
 * A Branded project in a phase gets that phase's milestones on its timeline, dated from today as a first draft.
 * Runs when a project is created or changes stage; a phase whose milestones are already there (any of them) is left alone.
 */
export async function seedPhaseMilestones(sb: SupabaseClient, projectId: string, today?: string) {
  const { data: p } = await sb.from("projects").select("id,kind,stage,our_role").eq("id", projectId).maybeSingle();
  if (!p || p.kind !== "client") return;
  const phase = STAGES.client.find((s) => s.value === p.stage)?.group;
  if (!phase || p.stage === "delivered") return;
  // Production and Post differ when jG is only directing: until that's answered (the project page asks), wait.
  if (roleMatters(phase) && !p.our_role) return;
  const titles = phaseTitles(phase);
  if (!titles.length) return;
  const { data: have } = await sb.from("timeline_items").select("id").eq("project_id", projectId).in("title", titles).limit(1);
  if (have?.length) return;
  const start = today ?? new Date().toISOString().slice(0, 10);
  const { error } = await sb.from("timeline_items").insert(phaseItems(phase, start, p.our_role).map((r) => ({ ...r, project_id: projectId })));
  if (error) console.error(`Phase milestones for project ${projectId} (${phase}) were not added: ${error.message}`);
}

/** Delete a lead, taking its open next-step to-do with it. */
export async function removeLead(sb: SupabaseClient, id: string) {
  const { data: linked } = await sb.from("todos").select("id").eq("lead_id", id).eq("done", false);
  for (const t of linked ?? []) await removeTodo(sb, t.id);
  return { error: (await sb.from("leads").delete().eq("id", id)).error?.message };
}

/** Remove a file from a project's list and move it to the trash in Google Drive. */
export async function removeProjectFile(sb: SupabaseClient, id: string) {
  const { data } = await sb.from("project_files").select("drive_file_id").eq("id", id).maybeSingle();
  const { error } = await sb.from("project_files").delete().eq("id", id);
  if (!error && data?.drive_file_id) await driveTrash(data.drive_file_id);
  return { error: error?.message };
}

/**
 * A lead has turned into real work: list its money under "not yet invoiced" (confirmed in the cash flow projection)
 * and mark the lead won, so it is no longer counted as projected. Amount and date default to the lead's own.
 */
export async function leadToPayment(
  sb: SupabaseClient, leadId: string,
  opts: { label?: string | null; amount?: number | null; expected_on?: string | null; expected_on_2?: string | null; project_id?: string | null; today: string },
): Promise<{ payment: ExpectedPayment | null; payments?: ExpectedPayment[]; lead?: Lead; error?: string }> {
  const { data } = await sb.from("leads").select("*").eq("id", leadId).maybeSingle();
  const lead = data as Lead | null;
  if (!lead) return { payment: null, error: "That lead wasn't found." };
  const amount = opts.amount ?? (lead.est_value != null ? Number(lead.est_value) : null);
  if (amount == null || !Number.isFinite(amount) || amount < 0) return { payment: null, error: "Give an amount: the lead has no estimated value." };
  // Dates given with the request win; otherwise the lead's own payment dates, then the project's end.
  const given = [opts.expected_on, opts.expected_on_2].filter((d): d is string => !!d);
  const dates = (given.length ? given : [lead.paid_on, lead.paid_on_2].filter((d): d is string => !!d)).sort();
  if (!dates.length && lead.project_end) dates.push(lead.project_end);
  if (!dates.length) return { payment: null, error: "Give the date you expect to be paid: the lead has none." };
  const label = ((opts.label ?? "").trim() || [lead.company, lead.name].filter(Boolean).join(" · ")).slice(0, 270);
  // Two dates: half on each (any odd cent goes on the second).
  const first = dates.length > 1 ? Math.round((amount / 2) * 100) / 100 : amount;
  const lines = dates.slice(0, 2).map((expected_on, i) => ({
    label: dates.length > 1 ? `${label} (payment ${i + 1} of 2)` : label, amount: i === 0 ? first : Math.round((amount - first) * 100) / 100,
    expected_on, project_id: opts.project_id || null, notes: `From New Biz lead: ${lead.name}`,
  }));
  const { data: rows, error } = await sb.from("expected_payments").insert(lines).select();
  const payments = ((rows ?? []) as ExpectedPayment[]).sort((x, y) => x.expected_on.localeCompare(y.expected_on));
  if (error || !payments.length) return { payment: null, error: error?.message ?? "The amount couldn't be added." };
  const { data: updated } = await sb.from("leads").update({ status: "won" }).eq("id", leadId).select();
  return { payment: payments[0], payments, lead: (updated?.[0] as Lead | undefined) ?? lead };
}

/**
 * A lead has been awarded: it becomes a project in the section it is tagged for, and the lead is marked won and
 * linked to that project. Branded and Architecture work starts past bidding; other kinds start in their first stage.
 * If the lead has a value and a payment date, the money is listed under "not yet invoiced" against the new project,
 * so it stays in the cash flow projection as confirmed.
 */
export async function awardLead(
  sb: SupabaseClient, leadId: string, opts: { kind?: Kind | null; title?: string | null; stage?: string | null; role?: string | null; today: string },
): Promise<{ project: Project | null; payments?: ExpectedPayment[]; lead?: Lead; error?: string; warning?: string }> {
  const { data } = await sb.from("leads").select("*").eq("id", leadId).maybeSingle();
  const lead = data as Lead | null;
  if (!lead) return { project: null, error: "That lead wasn't found." };
  if (lead.project_id) return { project: null, error: "That lead has already been awarded and has a project." };
  const kind = (opts.kind || lead.kind) as Kind | undefined;
  if (!kind || !STAGES[kind]) return { project: null, error: "Choose which section the project belongs in (Branded, Documentary, Narrative…)." };
  const title = (opts.title ?? "").trim() || lead.name;
  const stage = opts.stage || awardStage(kind);
  if (!STAGES[kind].some((s) => s.value === stage)) return { project: null, error: `"${stage}" isn't a stage in that section.` };
  const notes = [lead.notes, `From New Biz lead: ${[lead.name, lead.company, lead.email].filter(Boolean).join(", ")}${lead.source ? ` (${lead.source})` : ""}`].filter(Boolean).join("\n\n");
  const role = kind === "client" && (opts.role === "producing" || opts.role === "directing") ? opts.role : null;
  const made = await createProject(sb, { title, kind, stage, notes, ...(role ? { our_role: role } : {}), ...(kind === "client" && lead.est_value != null ? { budget: Number(lead.est_value) } : {}) });
  if (!made.row) return { project: null, error: made.error };
  let payments: ExpectedPayment[] | undefined, warning: string | undefined;
  if (lead.est_value != null && Number(lead.est_value) > 0 && (lead.paid_on || lead.paid_on_2 || lead.project_end)) {
    const r = await leadToPayment(sb, leadId, { project_id: made.row.id, label: title, today: opts.today });
    payments = r.payments;
    if (r.error) warning = `The project was created, but the money couldn't be listed under Not yet invoiced: ${r.error}`;
  }
  const { data: updated } = await sb.from("leads").update({ status: "won", project_id: made.row.id, kind }).eq("id", leadId).select();
  // An awarded lead is archived: its next step comes off the to-do list (the work now lives on the project).
  const { data: steps } = await sb.from("todos").select("id").eq("lead_id", leadId).eq("done", false);
  for (const s of steps ?? []) await removeTodo(sb, s.id);
  return { project: made.row, payments, lead: (updated?.[0] as Lead | undefined) ?? lead, warning };
}
