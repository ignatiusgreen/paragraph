import Link from "next/link";
import { notFound } from "next/navigation";
import { loadPrivacy } from "@/lib/privacy";
import { Card, Empty, EventFields, JobFields, PageHead, ProjectFields, RowForm, TodoItem } from "@/components/ui";
import { AutoSelect, Modal, ScrollList, Submit } from "@/components/client";
import { Gantt } from "@/components/Gantt";
import { MoodBoard } from "@/components/MoodBoard";
import { NoteCard } from "@/components/notes";
import { NewNoteButton, NoteDraft } from "@/components/NewNote";
import { Tabs } from "@/components/Tabs";
import { WidgetGrid } from "@/components/WidgetGrid";
import { ProjectLinks } from "@/components/ProjectLinks";
import { StageBar } from "@/components/StageBar";
import { CompleteButton } from "@/components/CompleteButton";
import { saveRow, setProjectRole, syncWorkbackNow } from "@/app/(app)/actions";
import { after } from "next/server";
import { adminDb } from "@/lib/supabase/admin";
import { syncWorkback, WORKBACK_CHECK_MS } from "@/lib/workback";
import { roleMatters } from "@/lib/milestones";
import { db } from "@/lib/supabase/server";
import { getClients, getEvents, getNotes, getProjects, getSettings, getTodos, getTz } from "@/lib/data";
import { driveFolderUrl, getGoogle } from "@/lib/google";
import { addDays, fmtDate, money, today } from "@/lib/format";
import { KIND_LABEL, KIND_PATH, NOTE_TAGS, STAGES, stageLabel, type MoodItem, type Project, type ProjectFile, type TimelineItem, type Todo, isClientWork } from "@/lib/types";

const SECTION = { client: "clients", documentary: "documentary", narrative: "narrative", architecture: "architecture", venture: "ventures" } as const;
/** Urgent first, then soonest deadline, then oldest. */
const byPriority = (a: Todo, b: Todo) =>
  Number(b.urgent) - Number(a.urgent) || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || a.created_at.localeCompare(b.created_at);

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  await loadPrivacy();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const tz = await getTz();
  const t = today(tz);
  const supabase = await db();
  const [{ data }, { data: timelineRows }, { data: moodRows }, { data: fileRows }, clients, todos, events, notes, projects, google, settings] = await Promise.all([
    supabase.from("projects").select("*").eq("id", id).maybeSingle(),
    supabase.from("timeline_items").select("*").eq("project_id", id).order("start_date"),
    supabase.from("mood_items").select("*").eq("project_id", id).order("created_at"),
    supabase.from("project_files").select("*").eq("project_id", id).order("created_at"),
    getClients(), getTodos(), getEvents(addDays(t, -1), addDays(t, 365)), getNotes(), getProjects(), getGoogle(), getSettings(),
  ]);
  // One arrangement of panels, shared by every project page.
  const savedLayout = Array.isArray(settings.project_layout) ? (settings.project_layout as { id: string; span: string }[]) : null;
  const project = data as Project | null;
  if (!project) notFound();

  const timeline = (timelineRows ?? []) as TimelineItem[];
  const client = clients.find((c) => c.id === project.client_id);
  const stages = STAGES[project.kind];
  const mine = todos.filter((x) => x.project_id === project.id);
  const open = mine.filter((x) => !x.done).sort(byPriority);
  const done = mine.filter((x) => x.done).sort((a, b) => (b.done_at ?? "").localeCompare(a.done_at ?? ""));
  const schedule = events.filter((e) => e.project_id === project.id && (e.end_date ?? e.date) >= t);
  const linkedNotes = notes.filter((n) => n.project_id === project.id);
  const currentNotes = linkedNotes.filter((n) => !n.archived), archivedNotes = linkedNotes.filter((n) => n.archived);
  const noteTags = [...new Set([...NOTE_TAGS, ...notes.flatMap((n) => n.tags)])];
  const moodItems = (moodRows ?? []) as MoodItem[];
  const invest = project.kind === "architecture"; // an investment, not client work: one figure, the estimated budget
  const hasMoney = project.kind !== "narrative" && (invest ? project.budget != null : project.budget != null || project.hard_costs != null || project.invoiced != null);

  // A Branded project in Production or Post needs to know who is doing what before its milestones go on the timeline.
  const phase = project.kind === "client" ? stages.find((s) => s.value === project.stage)?.group : undefined;
  const askRole = !!phase && roleMatters(phase) && project.stage !== "delivered" && !project.our_role;

  // A linked workback sheet is looked at again (in the background) when the page is opened, at most every ten minutes.
  if (project.workback_url && (!project.workback_checked_at || Date.now() - Date.parse(project.workback_checked_at) > WORKBACK_CHECK_MS)) {
    after(() => syncWorkback(adminDb(), project.id, { today: t }).then(() => undefined));
  }

  return (
    <>
      <PageHead section={SECTION[project.kind]} image={project.image_url} title={project.title}
        eyebrow={[KIND_LABEL[project.kind], stageLabel(project.kind, project.stage), client?.name, project.archived ? (project.cancelled ? "Cancelled" : "Completed") : null].filter(Boolean).join(" · ")}
        sub={project.logline ?? undefined}>
        <Link className="btn ghost" href={KIND_PATH[project.kind]}>‹ All {KIND_LABEL[project.kind].toLowerCase()}</Link>
        <CompleteButton id={project.id} archived={!!project.archived} />
        <Modal label="Edit project" title={project.title}>
          <RowForm table="projects" id={project.id} bools={["archived", "cancelled"]} what="this project" hidden={{ _after_delete: KIND_PATH[project.kind] }}>
            <ProjectFields kind={project.kind} project={project} clients={clients} />
          </RowForm>
        </Modal>
      </PageHead>

      {/* Where the project stands. Branded shows the steps of its current phase (Creative Development, Production or Post), as its board does. */}
      <StageBar projectId={project.id} stage={project.stage} steps={(project.kind === "client" && phase ? stages.filter((s) => s.group === phase) : stages).map((s) => ({ value: s.value, label: s.label, group: s.group }))} />

      {/* Key info, as on the contract: always at the top. Start and finish fall back to the timeline's first and last dates. */}
      <section className="keyinfo" aria-label="Key info">
        {(() => {
          const dates = timeline.flatMap((i) => [i.start_date, i.end_date ?? i.start_date]).sort();
          const start = project.start_on ?? dates[0] ?? null, finish = project.finish_on ?? dates[dates.length - 1] ?? null;
          const cells: [string, React.ReactNode, boolean?][] = [
            // A personal project has no client and no job number.
            ...(isClientWork(project.kind) && !project.personal ? [["Client", client?.name ?? "—"] as [string, React.ReactNode]] : []),
            ["Job name", project.job_name || project.title],
            ...(project.personal ? [] : [["Job number", project.job_number || "—"] as [string, React.ReactNode]]),
            ["Start", start ? fmtDate(start, "long") : "—", !project.start_on && !!start],
            ["Finish", finish ? fmtDate(finish, "long") : "—", !project.finish_on && !!finish],
            ["Budget", project.budget != null ? money(project.budget) : "—"],
          ];
          return cells.map(([label, value, fromTimeline]) => (
            <div key={label} className="keyinfo-cell">
              <span className="keyinfo-label">{label}</span>
              <span className="keyinfo-value">{value}</span>
              {fromTimeline ? <span className="keyinfo-note">from timeline</span> : null}
            </div>
          ));
        })()}
        <Modal label="Edit" title={`Key info · ${project.title}`} className="btn ghost sm keyinfo-edit">
          <RowForm table="projects" id={project.id} noDelete><JobFields project={project} clients={clients} /></RowForm>
        </Modal>
      </section>

      {askRole ? (
        <div className="role-ask">
          <div className="grow">
            <strong>Is Paragraph producing {project.title}, or is jG directing only?</strong>
            <span>The {phase} milestones go on the timeline once you answer. Directing only leaves out what the production company handles.</span>
          </div>
          {[["producing", "Paragraph is producing", "btn"], ["directing", "jG is directing only", "btn ghost"]].map(([value, label, cls]) => (
            <form key={value} action={setProjectRole}>
              <input type="hidden" name="id" value={project.id} />
              <input type="hidden" name="our_role" value={value} />
              <Submit className={cls}>{label}</Submit>
            </form>
          ))}
        </div>
      ) : null}

      <WidgetGrid layoutKey="project_layout" noun="panels" saved={savedLayout} items={[
        // The project's notebook: its notes and its mood board, both worked on right here.
        { id: "notebook", label: "Notebook", span: "s12", node: (
        <Card title="Notebook" actions={
          <NewNoteButton className="btn sm" />
        }>
          <Tabs label="Notebook" initial={currentNotes.length || !moodItems.length ? "notes" : "mood"} tabs={[
            { id: "notes", label: `Notes · ${currentNotes.length}`, node: (
              <>
                <div className="notes project-notes">
                  <NoteDraft date={fmtDate(t, "weekday")} projectId={project.id} />
                  {currentNotes.map((n) => <NoteCard key={n.id} note={n} projects={projects} todos={todos} tags={noteTags} today={t} inProject />)}
                </div>
                {currentNotes.length ? null : <p className="small muted" style={{ margin: 0 }}>No notes for this project yet. Add one with “+ Note”.</p>}
                {archivedNotes.length ? <p className="tiny muted" style={{ margin: 0 }}>{archivedNotes.length} archived note{archivedNotes.length === 1 ? "" : "s"} for this project {archivedNotes.length === 1 ? "is" : "are"} in the <Link href="/notebook">Notebook’s archive</Link>.</p> : null}
              </>
            ) },
            { id: "mood", label: `Mood board · ${moodItems.length}`, node: (
              <MoodBoard projectId={project.id} initial={moodItems} google={!!google}
                driveUrl={project.mood_folder_id ? driveFolderUrl(project.mood_folder_id) : null} />
            ) },
          ]} />
        </Card>
        ) },

        { id: "todos", label: "To-dos", span: "s8", node: (
        <Card title={`To-dos · ${open.length} open`}>
          <form action={saveRow} className="quick">
            <input type="hidden" name="_table" value="todos" />
            <input type="hidden" name="_bools" value="urgent" />
            <input type="hidden" name="project_id" value={project.id} />
            <div className="field wide"><label htmlFor="p-todo">Add a to-do for this project</label><input id="p-todo" name="title" required placeholder="What needs doing?" /></div>
            <div className="field"><label htmlFor="p-due">Deadline</label><input id="p-due" name="due_date" type="date" /></div>
            <label className="check"><input type="checkbox" name="urgent" />Urgent</label>
            <Submit>Add</Submit>
          </form>
          {open.length ? (
            <ScrollList show={6} label={`Open to-dos for ${project.title}`}>
              {open.map((x) => <TodoItem key={x.id} todo={x} projects={projects} hideProject today={t} synced={!!google} />)}
            </ScrollList>
          ) : <Empty>No open to-dos for this project yet. Add the first one above.</Empty>}
          {open.length > 6 ? <p className="tiny muted" style={{ marginTop: -6 }}>Scroll for {open.length - 6} more</p> : null}
          {done.length ? (
            <details>
              <summary className="small">Done · {done.length}</summary>
              <div className="list" style={{ marginTop: 10 }}>
                {done.slice(0, 30).map((x) => <TodoItem key={x.id} todo={x} projects={projects} hideProject today={t} />)}
              </div>
            </details>
          ) : null}
        </Card>
        ) },

        { id: "links", label: "Links + files", span: "s4", node: (
        <Card className="side-links" title="Links + files">
          <ProjectLinks projectId={project.id} initialLinks={project.links ?? []} initialFiles={(fileRows ?? []) as ProjectFile[]} google={!!google}
            folderUrl={project.files_folder_id ? driveFolderUrl(project.files_folder_id) : null} />
        </Card>
        ) },

        { id: "timeline", label: "Timeline", span: "s12", node: (
        <Card title="Timeline" actions={
          <form action={saveRow} className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
            <input type="hidden" name="_table" value="projects" />
            <input type="hidden" name="_id" value={project.id} />
            <label htmlFor="stage" className="small muted">Stage</label>
            <AutoSelect id="stage" name="stage" defaultValue={project.stage} aria-label="Stage" style={{ width: 230 }}>
              {stages.map((s) => <option key={s.value} value={s.value}>{s.group ? `${s.group}: ` : ""}{s.label}</option>)}
            </AutoSelect>
          </form>
        }>
          <Gantt owner={{ project_id: project.id }} items={timeline} todos={mine} events={schedule} today={t} phaseHints={stages.map((s) => s.label)}
            addEvent={
              <Modal label="+ Event" title={`New event for ${project.title}`} className="btn ghost sm">
                <RowForm table="events" submit="Add event"><EventFields projects={projects} date={t} event={{ project_id: project.id } as never} /></RowForm>
              </Modal>
            } />
          {timeline.length ? (
            <div className="legend">
              <span><i style={{ background: "var(--saffron)" }} />Today</span>
              <span><i style={{ background: "var(--dusk)", transform: "rotate(45deg) scale(0.8)" }} />Milestone</span>
              <span><i style={{ background: "var(--saffron)", borderRadius: "50%" }} />To-do deadline</span>
              <span><i style={{ background: "#4f7bc4", borderRadius: "50%" }} />Scheduled event</span>
              <span className="muted">Hover a diamond to see the milestone, click it to change the date, complete or delete it.</span>
            </div>
          ) : null}
          {project.workback_url ? (
            <form action={syncWorkbackNow} className="workback-line small muted">
              <input type="hidden" name="id" value={project.id} />
              <span>Follows the <a href={project.workback_url} target="_blank" rel="noreferrer">workback sheet</a>{project.workback_checked_at ? ` · checked ${fmtDate(project.workback_checked_at.slice(0, 10))}` : ""}{project.workback_status ? ` · ${project.workback_status}` : ""}</span>
              <Submit className="btn ghost sm">Sync now</Submit>
            </form>
          ) : null}
          {project.notes ? <p style={{ whiteSpace: "pre-wrap" }}>{project.notes}</p> : null}
        </Card>
        ) },

        ...(hasMoney ? [{ id: "money", label: invest ? "Budget" : "Money", span: "s12", node: (
          <Card tone="teal" title={invest ? "Budget" : "Money"}>
            <div className="tiles two">
              <div className="tile"><span className="tile-label">{project.kind === "architecture" ? "Estimated budget" : isClientWork(project.kind) ? "Budget" : "Expected revenue"}</span><span className="tile-value">{money(project.budget, { compact: true })}</span></div>
              {invest ? null : (
                <>
                <div className="tile"><span className="tile-label">Hard costs</span><span className="tile-value">{money(project.hard_costs, { compact: true })}</span></div>
                <div className="tile"><span className="tile-label">Invoiced</span><span className="tile-value">{money(project.invoiced, { compact: true })}</span></div>
                <div className="tile"><span className="tile-label">Margin</span><span className="tile-value">{money(project.budget != null ? Number(project.budget) - Number(project.hard_costs ?? 0) : null, { compact: true })}</span></div>
                </>
              )}
            </div>
            {project.expected_on && !invest ? <p className="small muted">Money expected by {fmtDate(project.expected_on, "long")}.</p> : null}
          </Card>
        ) }] : []),
      ]} />
    </>
  );
}
