import "server-only";
// Workback sync: a project links the agency's workback sheet (a calendar grid in Google Sheets or Excel, in Drive).
// When the sheet changes, Claude reads it next to the project's timeline and moves the timeline to match: existing
// milestones and tasks keep their names and get the sheet's dates, dated items the timeline lacks are added (marked
// source = 'workback'), and items it added before that have left the sheet are removed. Hand-made items are never removed.
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import ExcelJS from "exceljs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { driveFileMeta, driveSpreadsheetBytes, getGoogle } from "./google";
import { STAGES } from "./types";
import { checkPlan, workbackFileId, type Item, type WorkbackPlan } from "./workback-plan";
export { workbackFileId };

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** The first tab of a workbook as text: one line per row, cells separated by " | ", dates as YYYY-MM-DD. */
export async function sheetText(bytes: Buffer): Promise<{ name: string; text: string }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("The workbook has no sheets.");
  const lines: string[] = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    const cells: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell) => {
      const v = cell.value as unknown;
      let t: string;
      if (v instanceof Date) t = iso(v);
      else if (v && typeof v === "object" && "result" in (v as object)) {
        const r = (v as { result: unknown }).result;
        t = r instanceof Date ? iso(r) : String(r ?? "");
      } else t = cell.text ?? "";
      cells.push(t.replace(/\s+/g, " ").trim());
    });
    while (cells.length && !cells[cells.length - 1]) cells.pop();
    if (cells.some(Boolean)) lines.push(`Row ${n}: ${cells.join(" | ")}`);
  });
  return { name: ws.name, text: lines.join("\n") };
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Plan = z.object({
  updates: z.array(z.object({ id: z.string(), start_date: day, end_date: day.nullable() })),
  additions: z.array(z.object({ kind: z.enum(["task", "milestone"]), title: z.string(), group_name: z.string(), start_date: day, end_date: day.nullable() })),
  removals: z.array(z.string()),
  summary: z.string(),
});


const SYSTEM = `You keep a film production company's project timeline in step with the agency's workback schedule.

The workback is a spreadsheet laid out as a calendar: rows of dates (one week per row, Sunday to Saturday), with the
entries for each day in the rows below them, in the same column. Phase banners (Creative Development, Pre-Production,
Production, Post Production) mark where each phase runs. Entries in capitals are usually client meetings, locks and
deliveries. "PM", "AM" and "EOD" are times of day, not part of the title. The workback's Pre-Production and Production
both belong to the timeline's Production phase. One workback can cover several projects (one per phase): only plan for
the phases this project covers.

You get the timeline of one project and the workback. Return a plan:
- updates: for each timeline item that the workback schedules, its new dates. Match by meaning, not wording
  ("CLIENT CR1" = presenting round one concepts to the client; "LOCK CASTING" = client casting approval). A task spans
  the days the workback gives that work; a milestone gets one date and end_date null. Leave items the workback doesn't
  mention out of updates.
- additions: dated workback entries that matter to this project's phases and that no timeline item covers: client
  reviews and feedback, locks, scouts, meetings, shoot days, deliveries. Skip entries for phases this project doesn't
  cover, notes like "JG OUT" or holidays, and repeats of the same work on consecutive days (make one task spanning them).
  Use the workback's wording in title case without AM/PM. group_name is the timeline group it belongs with (one of the
  project's groups when one fits, otherwise the phase name).
- removals: ids of items marked "added from workback" that the workback no longer has. Never list any other id.
- summary: one plain sentence on what changed, for the project's owner.
Dates are YYYY-MM-DD. If the workback has nothing for this project, return empty lists.`;

/** Ask Claude for the changes that bring a project's timeline in line with the workback. */
export async function planWorkback(input: { project: string; phases: string[]; items: Item[]; sheet: string; today: string }): Promise<WorkbackPlan> {
  const client = new Anthropic();
  const timeline = input.items.map((i) => ({
    id: i.id, kind: i.kind, title: i.title, group: i.group_name ?? "", start: i.start_date, end: i.end_date, ...(i.source === "workback" ? { added_from_workback: true } : {}),
  }));
  // If Opus declines, the API retries on its suggested fallback model inside the same call.
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(Plan) },
    system: SYSTEM,
    messages: [{
      role: "user",
      content: `Today is ${input.today}.\nProject: ${input.project}\nPhases this project covers: ${input.phases.join(", ") || "any"}\n\nTimeline:\n${JSON.stringify(timeline)}\n\nWorkback:\n${input.sheet}`,
    }],
  });
  if (response.stop_reason === "refusal") throw new Error("Claude declined to read this workback.");
  if (!response.parsed_output) throw new Error("Claude's answer couldn't be read.");
  return response.parsed_output;
}

/**
 * Bring one project's timeline in line with its linked workback sheet. Unless `force`, does nothing when the sheet hasn't
 * changed since the last sync. Records the outcome on the project (workback_status) either way.
 */
export async function syncWorkback(sb: SupabaseClient, projectId: string, opts: { force?: boolean; today: string }): Promise<{ status: string; changed: boolean }> {
  const { data: p } = await sb.from("projects").select("id,title,kind,stage,workback_url,workback_modified").eq("id", projectId).maybeSingle();
  if (!p) return { status: "Project not found.", changed: false };
  const fileId = workbackFileId(p.workback_url);
  const done = async (status: string, extra: Record<string, unknown> = {}) => {
    await sb.from("projects").update({ workback_status: status, workback_checked_at: new Date().toISOString(), ...extra }).eq("id", projectId);
    return status;
  };
  if (!fileId) return { status: await done(p.workback_url ? "That workback link isn't a Google Drive or Sheets link." : ""), changed: false };
  if (!(await getGoogle())) return { status: await done("Connect Google in Settings so the dashboard can read the workback."), changed: false };
  if (!process.env.ANTHROPIC_API_KEY) return { status: await done("Add ANTHROPIC_API_KEY in Vercel so Claude can read the workback."), changed: false };
  try {
    let meta;
    try { meta = await driveFileMeta(fileId); } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 403 || status === 404) throw new Error("Google won't let the dashboard open this sheet. Reconnect Google in Settings (it now asks to read Drive files), and make sure the sheet is shared with that account.");
      throw e;
    }
    if (!opts.force && p.workback_modified && p.workback_modified === meta.modifiedTime) {
      await sb.from("projects").update({ workback_checked_at: new Date().toISOString() }).eq("id", projectId);
      return { status: "", changed: false };
    }
    const sheet = await sheetText(await driveSpreadsheetBytes(meta));
    const { data: rows } = await sb.from("timeline_items").select("id,kind,title,group_name,start_date,end_date,source").eq("project_id", projectId);
    const items = (rows ?? []) as Item[];
    const stagePhase = STAGES.client.find((s) => s.value === p.stage)?.group;
    const phases = [...new Set([...(p.kind === "client" && stagePhase ? [stagePhase] : []), ...groupsToPhases(items)])];
    const plan = checkPlan(await planWorkback({ project: p.title, phases, items, sheet: sheet.text, today: opts.today }), items);
    for (const u of plan.updates) await sb.from("timeline_items").update({ start_date: u.start_date, end_date: u.end_date }).eq("id", u.id);
    if (plan.additions.length) await sb.from("timeline_items").insert(plan.additions.map((a) => ({ ...a, project_id: projectId })));
    if (plan.removals.length) await sb.from("timeline_items").delete().in("id", plan.removals).eq("source", "workback");
    const n = plan.updates.length + plan.additions.length + plan.removals.length;
    const parts = [
      plan.updates.length ? `${plan.updates.length} date${plan.updates.length === 1 ? "" : "s"} moved` : "",
      plan.additions.length ? `${plan.additions.length} added` : "",
      plan.removals.length ? `${plan.removals.length} removed` : "",
    ].filter(Boolean);
    const status = n ? `From "${sheet.name}" in ${meta.name}: ${parts.join(", ")}.` : `In step with "${sheet.name}" in ${meta.name}.`;
    return { status: await done(status, { workback_modified: meta.modifiedTime }), changed: n > 0 };
  } catch (e) {
    return { status: await done(`Workback not synced: ${(e as Error).message}`), changed: false };
  }
}

/** Which Branded phases a project's timeline groups belong to (from the seeded lists' headings). */
function groupsToPhases(items: Item[]) {
  const out = new Set<string>();
  const prod = ["Production Kickoff", "Crew Hire", "Select Crew", "Casting", "Locations", "Locations and Permits", "Art, Wardrobe and Props", "Look and Art Direction", "Director Scout", "Shot Planning", "Dept Head Meetings", "Pre Pro Meeting", "Shooting", "Wrap", "Production"];
  const post = ["Post Kickoff", "Rough Cut", "Fine Cut", "Picture Lock", "Visual Effects", "Music and Sound", "Color", "Output", "Post Production"];
  for (const i of items) {
    const g = i.group_name ?? "";
    if (prod.includes(g)) out.add("Production");
    else if (post.includes(g)) out.add("Post Production");
    else if (g) out.add("Creative Development");
  }
  return [...out];
}

/** How long to wait between looks at a sheet when someone opens the project. */
export const WORKBACK_CHECK_MS = 10 * 60 * 1000;
