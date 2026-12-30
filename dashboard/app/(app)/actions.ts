"use server";
import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { db } from "@/lib/supabase/server";
import { adminDb } from "@/lib/supabase/admin";
import { getMe, getTz } from "@/lib/data";
import { readForm, TABLES } from "@/lib/schema";
import { removeEvent, removeTodo, saveEvent, saveTodo, syncLeadTodo, syncTodoBar, createProject as createProjectRow, removeLead, leadToPayment, awardLead, seedPhaseMilestones } from "@/lib/core";
import { today } from "@/lib/format";
import { pullCalendar, syncNotebook } from "@/lib/google";
import { readIcsCalendars, syncIcs } from "@/lib/ics";
import { syncWorkback } from "@/lib/workback";
import { disconnectMessage, disconnectQbo, syncQbo } from "@/lib/qbo";
import { sameOrigin } from "@/lib/csrf";
import { snapshotMetrics } from "@/lib/metrics";
import { refreshBank } from "@/lib/simplefin";
import { clearIntegration, hasServiceKey } from "@/lib/integrations";
import { hasFormatting, noteHtmlToText, sanitizeNoteHtml } from "@/lib/rich-text";
import { KIND_LABEL, STAGES, TODO_LISTS, type Event, type Kind, type Todo } from "@/lib/types";

async function guard() {
  const me = await getMe();
  if (!me) throw new Error("Not signed in");
  return db();
}

/** Show a banner on the next page load. */
async function flash(message: string) {
  (await cookies()).set("flash", message, { maxAge: 60, path: "/" });
}
const refresh = () => revalidatePath("/", "layout");
const notebookSoon = () => after(async () => { try { await syncNotebook(); } catch { /* shown as "not synced" in Notebook */ } });

/** Create or update a row in any whitelisted table. The form names the table in `_table` and the row in `_id`. */
export async function saveRow(f: FormData) {
  const supabase = await guard();
  const table = String(f.get("_table"));
  const id = (f.get("_id") as string) || null;
  if (!TABLES[table]) throw new Error("Unknown table");
  const row = readForm(table, f);
  // "+ New client…" in a project's Client menu: create the client, then point the project at it.
  if (table === "projects" && row.client_id === "__new") {
    const name = String(f.get("new_client_name") ?? "").trim();
    if (!name) row.client_id = null;
    else {
      const { data: existing } = await supabase.from("clients").select("id").ilike("name", name).maybeSingle();
      const made = existing ?? (await supabase.from("clients").insert({ name }).select("id").single()).data;
      row.client_id = made?.id ?? null;
    }
  }
  // A note's text rewritten in a plain form replaces any formatted version of it.
  if (table === "notes" && "body" in row) row.body_html = null;
  const tz = await getTz();
  let error: string | undefined, warning: string | undefined, savedId: string | null = id;

  // "+ Create Project" in any project picker: make the project first, then attach this row to it.
  if (f.get("project_id") === "__new" && "project_id" in TABLES[table]) {
    const made = await createProject(supabase, String(f.get("new_project_title") ?? "").trim(), String(f.get("new_project_kind")) as Kind);
    if (!made.id) { await flash(made.error!); return refresh(); }
    row.project_id = made.id;
  }

  // A personal project has no client and no job number.
  if (table === "projects" && row.personal === true) { row.client_id = null; row.job_number = null; }
  // A cancelled project leaves the boards too. Note when a project closes (completed or cancelled), for the lists.
  if (table === "projects" && row.cancelled === true) row.archived = true;
  if (table === "projects" && "archived" in row) {
    if (!row.archived) { row.closed_at = null; row.cancelled = false; }
    else {
      const { data: was } = id ? await supabase.from("projects").select("archived").eq("id", id).maybeSingle() : { data: null };
      if (!was?.archived) row.closed_at = new Date().toISOString();
    }
  }

  if (table === "todos") {
    // The project picker also offers "Operations" and "Personal": no project, but filed under that column.
    if ("project_id" in row) {
      const list = TODO_LISTS[String(row.project_id)];
      row.category = list?.category ?? null;
      if (list) row.project_id = null;
    }
    const r = await saveTodo(supabase, id, row as Partial<Todo>, tz);
    error = r.error; warning = r.warning; savedId = r.row?.id ?? null;
    // The to-do form's Timeline section: keep (or remove) this to-do's bar on a Gantt chart.
    if (r.row && f.has("tl_present")) {
      const note = await syncTodoBar(supabase, r.row, {
        on: f.get("tl_on") === "on", start: String(f.get("tl_start") ?? ""), end: String(f.get("tl_end") ?? ""), phase: String(f.get("tl_phase") ?? "").trim(), today: today(tz),
      });
      warning = warning ?? note;
    }
  } else if (table === "events") {
    const r = await saveEvent(supabase, id, row as Partial<Event>, tz);
    error = r.error; warning = r.warning;
  } else {
    const q = id ? supabase.from(table).update(row).eq("id", id) : supabase.from(table).insert(row);
    const { data, error: e } = await q.select("id").maybeSingle();
    error = e?.message; savedId = data?.id ?? id;
  }

  // A Branded project that is new or has changed stage gets its phase's milestones.
  if (!error && table === "projects" && savedId && (!id || "stage" in row)) await seedPhaseMilestones(supabase, savedId, today(tz));
  // A linked workback sheet: read it (in the background) so the timeline follows it.
  if (!error && table === "projects" && savedId && row.workback_url) { const pid = savedId; after(() => syncWorkback(adminDb(), pid, { today: today(tz) }).then(() => undefined)); }

  // A lead's next step is kept on the to-do list, under New Biz.
  if (!error && table === "leads" && savedId) warning = (await syncLeadTodo(supabase, savedId, tz)).warning;

  if (!error && table === "notes") {
    // "Add a to-do" on a note creates a linked to-do.
    const title = String(f.get("todo_title") ?? "").trim();
    if (title && savedId) {
      const r = await saveTodo(supabase, null, {
        title, note_id: savedId, project_id: (row.project_id as string) ?? null, due_date: (f.get("todo_due") as string) || null,
        urgent: f.get("todo_urgent") === "on",
      }, tz);
      error = r.error; warning = r.warning;
    }
    notebookSoon();
  }
  if (error) await flash(`Couldn't save: ${error}`);
  else if (warning) await flash(warning);
  refresh();
}

/** "Awarded" on a lead: it becomes a project in the section it is tagged for, and the lead is marked won. */
export async function awardLeadNow(f: FormData) {
  const supabase = await guard();
  const r = await awardLead(supabase, String(f.get("lead_id")), { kind: (String(f.get("kind") ?? "") || null) as Kind | null, title: String(f.get("title") ?? ""), stage: String(f.get("stage") ?? "") || null, role: String(f.get("our_role") ?? "") || null, today: today(await getTz()) });
  if (!r.project) { await flash(`Couldn't award the lead: ${r.error}`); return refresh(); }
  await flash(r.warning ?? `${r.project.title} is now a ${KIND_LABEL[r.project.kind]} project.${r.payments?.length ? " Its money is listed under Not yet invoiced in Finance." : ""}`);
  refresh();
  redirect(`/projects/${r.project.id}`);
}

/** "Move to Not yet invoiced" on a lead: the lead is marked won and its money becomes a confirmed amount in Finance. */
export async function moveLeadToInvoice(f: FormData) {
  const supabase = await guard();
  const tz = await getTz();
  let projectId = String(f.get("project_id") ?? "");
  if (projectId === "__new") {
    const made = await createProject(supabase, String(f.get("new_project_title") ?? "").trim(), String(f.get("new_project_kind")) as Kind);
    if (!made.id) { await flash(made.error!); return refresh(); }
    projectId = made.id;
  }
  const amount = String(f.get("amount") ?? "").replace(/[$,\s]/g, "");
  const r = await leadToPayment(supabase, String(f.get("lead_id")), {
    label: String(f.get("label") ?? ""), amount: amount === "" ? null : Number(amount), expected_on: String(f.get("expected_on") ?? "") || null, expected_on_2: String(f.get("expected_on_2") ?? "") || null, project_id: projectId || null, today: today(tz),
  });
  await flash(r.error ? `Couldn't move the lead: ${r.error}` : `Moved to Not yet invoiced in Finance. The lead is marked won.`);
  refresh();
}

export async function deleteRow(f: FormData) {
  const supabase = await guard();
  const table = String(f.get("_table"));
  const id = String(f.get("_id"));
  if (!TABLES[table]) throw new Error("Unknown table");
  let error: string | undefined;
  if (table === "todos") error = (await removeTodo(supabase, id)).error;
  else if (table === "events") error = (await removeEvent(supabase, id)).error;
  else if (table === "leads") {
    error = (await removeLead(supabase, id)).error;
  }
  else error = (await supabase.from(table).delete().eq("id", id)).error?.message;
  if (table === "notes") notebookSoon();
  if (error) await flash(`Couldn't delete: ${error}`);
  refresh();
  // A page that just deleted the thing it was showing says where to go next.
  const next = String(f.get("_after_delete") ?? "");
  if (!error && next.startsWith("/") && !next.startsWith("//")) redirect(next);
}

/** Dragging a project card to another column on a board: move the project to that stage. */
export async function moveProjectStage(id: string, stage: string): Promise<{ error?: string }> {
  const supabase = await guard();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Project not found." };
  const { data: project } = await supabase.from("projects").select("kind").eq("id", id).maybeSingle();
  if (!project) return { error: "Project not found." };
  if (!STAGES[project.kind as Kind]?.some((s) => s.value === stage)) return { error: "That stage doesn't belong to this kind of project." };
  const { error } = await supabase.from("projects").update({ stage }).eq("id", id);
  if (error) return { error: error.message };
  await seedPhaseMilestones(supabase, id, today(await getTz()));
  refresh();
  return {};
}

/** Typing straight into a note on the Notebook page: save its title and text. */
export async function saveNoteText(id: string, title: string, html: string): Promise<{ error?: string }> {
  const supabase = await guard();
  const clean = title.trim().slice(0, 500);
  if (!/^[0-9a-f-]{36}$/i.test(id) || !clean) return { error: "A note needs a title." };
  // Only the allowed formatting survives; the plain text is kept alongside for search, the Google Doc and the assistant.
  const safe = sanitizeNoteHtml(html);
  const text = noteHtmlToText(safe).slice(0, 100000);
  const { error } = await supabase.from("notes").update({ title: clean, body: text || null, body_html: text && hasFormatting(safe) ? safe : null }).eq("id", id);
  if (error) return { error: error.message };
  notebookSoon();
  refresh();
  return {};
}

/** "+ Note": a note typed straight onto a blank card. Tags, links and the rest are added later with its gear. */
export async function createNote(title: string, html: string, opts: { projectId?: string | null; tag?: string | null } = {}): Promise<{ id?: string; error?: string }> {
  const supabase = await guard();
  const clean = title.trim().slice(0, 500);
  if (!clean) return { error: "A note needs a title." };
  const safe = sanitizeNoteHtml(html);
  const text = noteHtmlToText(safe).slice(0, 100000);
  const projectId = opts.projectId && /^[0-9a-f-]{36}$/i.test(opts.projectId) ? opts.projectId : null;
  const tag = String(opts.tag ?? "").trim().slice(0, 60);
  const { data, error } = await supabase.from("notes").insert({
    title: clean, body: text || null, body_html: text && hasFormatting(safe) ? safe : null,
    project_id: projectId, tags: tag ? [tag] : [], noted_on: today(await getTz()),
  }).select("id").single();
  if (error) return { error: error.message };
  notebookSoon();
  refresh();
  return { id: data.id };
}

/** Archive a note (it moves to the list at the bottom of the Notebook) or bring it back. */
export async function archiveNote(f: FormData) {
  const supabase = await guard();
  const { error } = await supabase.from("notes").update({ archived: f.get("archived") === "true" }).eq("id", String(f.get("id")));
  if (error) await flash(`Couldn't update the note: ${error.message}`);
  refresh();
}

export async function toggleTodo(id: string, done: boolean) {
  const supabase = await guard();
  const r = await saveTodo(supabase, id, { done }, await getTz());
  if (r.error) await flash(`Couldn't update: ${r.error}`);
  refresh();
}

/** Header and background image for a section. */
export async function saveSection(f: FormData) {
  const supabase = await guard();
  const color = String(f.get("background_color"));
  // `key` is a page's section, or the shared row that holds the background for every page.
  const { error } = await supabase.from("sections").upsert({
    key: String(f.get("key")),
    header_url: (f.get("header_url") as string) || null,
    background_url: (f.get("background_url") as string) || null,
    background_color: /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : null,
  });
  if (error) await flash(`Couldn't save: ${error.message}`);
  refresh();
}

/** Save simple settings: every field named `set:<key>` is stored under that key. */
export async function saveSettings(f: FormData) {
  const supabase = await guard();
  for (const [k, v] of f.entries()) {
    if (!k.startsWith("set:")) continue;
    const key = k.slice(4), raw = String(v).trim();
    let value: unknown = raw;
    if (key === "feeds") value = raw.split(/\s+/).filter((u) => /^https?:\/\//.test(u));
    else if (key === "ics_calendars") {
      // One calendar per line: "Label | link" (or just the link).
      value = readIcsCalendars(raw.split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => {
        const m = l.split("|"); return m.length > 1 ? { label: m[0].trim(), url: m.slice(1).join("|").trim() } : { label: "", url: l };
      }));
    }
    else if (key === "cash_on_hand") value = raw === "" ? null : Number(raw.replace(/[$,\s]/g, ""));
    else if (key === "inspiration_sources") {
      // A JSON list of { label, url, weight }; "reset" goes back to the built-in list.
      if (f.get("reset_sources") === "on") { await supabase.from("settings").delete().eq("key", key); continue; }
      try { value = (JSON.parse(raw) as { label: string; url: string; weight: number }[]).filter((x) => /^https?:\/\//.test(x?.url ?? "")).slice(0, 40); } catch { continue; }
    }
    const { error } = await supabase.from("settings").upsert({ key, value, updated_at: new Date().toISOString() });
    if (error) await flash(`Couldn't save: ${error.message}`);
    // Newly linked calendars are read straight away.
    else if (key === "ics_calendars" && Array.isArray(value) && value.length) {
      try { await syncIcs(await getTz()); } catch { /* the Settings card shows the result */ }
    }
  }
  refresh();
}

/** Paste of "email, name, company" lines into the newsletter list. */
export async function importContacts(f: FormData) {
  const supabase = await guard();
  const rows = String(f.get("csv") ?? "").split(/\r?\n/).map((line) => line.split(/[,\t]/).map((c) => c.trim().replace(/^"|"$/g, "")))
    .filter((c) => /.+@.+\..+/.test(c[0] ?? "")).map((c) => ({ email: c[0].toLowerCase(), name: c[1] || null, company: c[2] || null }));
  if (!rows.length) { await flash("No email addresses found. Use one per line: email, name, company."); return refresh(); }
  const { error } = await supabase.from("contacts").upsert(rows, { onConflict: "email", ignoreDuplicates: true });
  await flash(error ? `Couldn't import: ${error.message}` : `Imported ${rows.length} contact${rows.length === 1 ? "" : "s"}.`);
  refresh();
}

// ---------------- Sync buttons ----------------
async function run(what: string, fn: () => Promise<string | null>) {
  await guard();
  try {
    const msg = await fn();
    await flash(msg ?? `${what} isn't connected yet. Connect it in Settings.`);
  } catch (e) {
    await flash(`${what} sync failed: ${(e as Error).message}`);
  }
  refresh();
}
export async function syncCalendarNow() {
  const tz = await getTz();
  await run("Google Calendar", async () => { const r = await pullCalendar(tz); return r ? `Calendar synced: ${r.count} events.` : null; });
  await run("Other calendars", async () => {
    const s = await syncIcs(tz);
    if (!s) return null;
    const bad = s.results.filter((r) => r.error);
    if (bad.length) throw new Error(bad.map((r) => `${r.label}: ${r.error}`).join("; "));
    return `Other calendars synced: ${s.results.map((r) => `${r.label} ${r.count}`).join(", ")} events.`;
  });
}
export async function syncNotebookNow() {
  await run("Google Docs", async () => ((await syncNotebook()) ? "Notebook synced to Google Docs." : null));
}
export async function syncQboNow() {
  await run("QuickBooks", async () => { const r = await syncQbo(); return r ? `QuickBooks synced: ${r.clients} clients.` : null; });
}
export async function refreshBankNow() {
  await run("Bank balances", async () => {
    const r = await refreshBank();
    return r.error ? `Bank balances couldn't be refreshed: ${r.error}` : `Bank balances updated: ${r.bank?.accounts.length ?? 0} accounts.`;
  });
}
export async function snapshotMetricsNow() {
  await run("Analytics", async () => {
    const { count, failed } = await snapshotMetrics();
    if (!count && !failed.length) return "No analytics keys are set yet. See Settings → Analytics, or add numbers by hand.";
    return [`Recorded ${count} number${count === 1 ? "" : "s"}.`, failed.length ? `Couldn't reach ${failed.join("; ")}.` : ""].join(" ").trim();
  });
}
export async function disconnect(f: FormData) {
  await guard();
  // Refuse anything that didn't come from this app's own pages.
  if (!sameOrigin(await headers())) {
    await flash("Couldn't disconnect: the request didn't come from this dashboard.");
    return refresh();
  }
  const provider = String(f.get("provider"));
  if (provider === "qbo") {
    try {
      await flash(disconnectMessage(await disconnectQbo()));
    } catch (e) {
      await flash(`Couldn't disconnect QuickBooks: ${(e as Error).message}`);
    }
    return refresh();
  }
  await clearIntegration(provider);
  refresh();
}

// ---------------- AI access tokens ----------------
export async function createAgentToken(_prev: { token?: string; error?: string }, f: FormData): Promise<{ token?: string; error?: string }> {
  await guard();
  if (!hasServiceKey()) return { error: "SUPABASE_SERVICE_ROLE_KEY isn't set, so tokens can't be stored yet." };
  const token = `pgf_${randomBytes(24).toString("base64url")}`;
  const { error } = await adminDb().from("agent_tokens").insert({
    name: String(f.get("name") || "INSTINCT AI"), token_hash: createHash("sha256").update(token).digest("hex"),
  });
  if (error) return { error: error.message };
  refresh();
  return { token };
}
export async function revokeAgentToken(f: FormData) {
  await guard();
  await adminDb().from("agent_tokens").delete().eq("id", String(f.get("id")));
  refresh();
}

/** Order and width of the dashboard widgets. */
export async function saveDashboardLayout(layout: { id: string; span: string; hidden?: boolean }[], key: "dashboard_layout" | "project_layout" | "bizdev_layout" = "dashboard_layout") {
  const supabase = await guard();
  if (!["dashboard_layout", "project_layout", "bizdev_layout"].includes(key)) throw new Error("Unknown layout");
  const value = layout.filter((l) => /^[a-z]+$/.test(l.id) && /^s(3|4|6|8|12)$/.test(l.span)).slice(0, 30)
    .map((l) => (l.hidden ? { id: l.id, span: l.span, hidden: true } : { id: l.id, span: l.span }));
  const { error } = await supabase.from("settings").upsert({ key, value, updated_at: new Date().toISOString() });
  if (error) await flash(`Couldn't save the layout: ${error.message}`);
  refresh();
}

/** "New project" on the To-dos page: a title and a type are enough; an optional first to-do goes into its column. */
/** Start a project in the first stage of its type, and remember it so its to-do column shows even while empty. */
async function createProject(supabase: Awaited<ReturnType<typeof guard>>, title: string, kind: Kind): Promise<{ id?: string; error?: string }> {
  const made = await createProjectRow(supabase, { title, kind });
  return made.row ? { id: made.row.id } : { error: made.error };
}

export async function createProjectFromTodos(f: FormData) {
  const supabase = await guard();
  const made = await createProject(supabase, String(f.get("title") ?? "").trim(), String(f.get("kind")) as Kind);
  if (!made.id) { await flash(made.error!); return refresh(); }
  const data = { id: made.id };
  const first = String(f.get("todo_title") ?? "").trim();
  if (first) {
    const r = await saveTodo(supabase, null, { title: first, project_id: data.id }, await getTz());
    if (r.error) await flash(`Project created, but the to-do couldn't be added: ${r.error}`);
    else if (r.warning) await flash(r.warning);
  }
  refresh();
}

/**
 * The timeline's "Edit dates" window: new dates for many milestones and tasks at once. The form carries `d:<id>` (date or
 * start) and, for tasks, `e:<id>` (end) for each row it lists.
 */
export async function saveTimelineDates(f: FormData): Promise<{ error?: string }> {
  const supabase = await guard();
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const ids = [...f.keys()].filter((k) => k.startsWith("d:")).map((k) => k.slice(2)).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  for (const id of ids) {
    const start = String(f.get(`d:${id}`) ?? "");
    if (!day.test(start)) continue;
    const endRaw = f.get(`e:${id}`);
    const row: { start_date: string; end_date?: string } = { start_date: start };
    if (endRaw != null) {
      const end = String(endRaw);
      if (!day.test(end)) continue;
      row.end_date = end < start ? start : end;
    }
    const { error } = await supabase.from("timeline_items").update(row).eq("id", id);
    if (error) return { error: error.message };
  }
  refresh();
  return {};
}

/** A milestone diamond's pop-up: mark it completed (or not). */
export async function setMilestoneDone(f: FormData) {
  const supabase = await guard();
  const id = String(f.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  await supabase.from("timeline_items").update({ done: f.get("done") === "1" }).eq("id", id).eq("kind", "milestone");
  refresh();
}

/** The project page's question for a Branded project entering Production: is Paragraph producing, or is jG only directing? */
export async function setProjectRole(f: FormData) {
  const supabase = await guard();
  const id = String(f.get("id") ?? ""), role = String(f.get("our_role") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["producing", "directing"].includes(role)) return;
  const { error } = await supabase.from("projects").update({ our_role: role }).eq("id", id);
  if (error) { await flash(`Couldn't save that: ${error.message}`); return refresh(); }
  await seedPhaseMilestones(supabase, id, today(await getTz()));
  refresh();
}

/** "Sync now" under a project's timeline: reread its workback sheet even if it looks unchanged. */
export async function syncWorkbackNow(f: FormData) {
  await guard();
  const id = String(f.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  const r = await syncWorkback(adminDb(), id, { force: true, today: today(await getTz()) });
  if (r.status) await flash(r.status);
  refresh();
}

/** Home page "Most active": pin a project for a section, or go back to the automatic pick (empty project). */
export async function setFeaturedProject(form: FormData) {
  const supabase = await guard();
  const kind = String(form.get("kind") ?? ""), id = String(form.get("project_id") ?? "");
  if (!/^[a-z]+$/.test(kind)) throw new Error("Unknown section");
  const { data } = await supabase.from("settings").select("value").eq("key", "featured_projects").maybeSingle();
  const value: Record<string, string> = data?.value && typeof data.value === "object" ? { ...(data.value as Record<string, string>) } : {};
  if (id) value[kind] = id; else delete value[kind];
  const { error } = await supabase.from("settings").upsert({ key: "featured_projects", value, updated_at: new Date().toISOString() });
  if (error) await flash(`Couldn't save the featured project: ${error.message}`);
  refresh();
}

/** Settings → Budget-only logins: give someone a login that opens the budget portal and nothing else. */
export async function addBudgetLogin(f: FormData) {
  await guard();
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  const name = String(f.get("name") ?? "").trim() || null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { await flash("Enter a full email address."); return refresh(); }
  if (!hasServiceKey()) { await flash("Budget logins need SUPABASE_SERVICE_ROLE_KEY in Vercel."); return refresh(); }
  const admin = adminDb();
  const { data: existing } = await admin.from("members").select("role").ilike("email", email).maybeSingle();
  if (existing) { await flash(existing.role === "budget" ? `${email} already has a budget login.` : `${email} already has full dashboard access.`); return refresh(); }
  const { error } = await admin.from("members").insert({ email, name, role: "budget" });
  await flash(error ? `Couldn't add the login: ${error.message}` : `${email} can now sign in at prodbudget.paragraphfilms.com with a code sent to that email.`);
  refresh();
}

/** Remove a budget-only login. Full members can't be removed here. */
export async function removeBudgetLogin(f: FormData) {
  await guard();
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  if (!hasServiceKey()) return refresh();
  const { error } = await adminDb().from("members").delete().ilike("email", email).eq("role", "budget");
  if (!error) await adminDb().from("budget_shares").delete().eq("email", email);
  await flash(error ? `Couldn't remove the login: ${error.message}` : `${email} can no longer open budgets.`);
  refresh();
}

/** The project banner's "Completed": archive the project (or bring it back). */
export async function completeProject(id: string, done: boolean): Promise<{ error?: string }> {
  const supabase = await guard();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Project not found." };
  const { error } = await supabase.from("projects").update({ archived: done, cancelled: false, closed_at: done ? new Date().toISOString() : null }).eq("id", id);
  if (error) return { error: error.message };
  refresh();
  return {};
}
