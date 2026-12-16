import Link from "next/link";
import { Check, F, projectOptions, RowForm } from "./ui";
import { ImageField, LinksField, Modal, ProjectPicker, TodoCheck } from "./client";
import { NoteEditor } from "./NoteEditor";
import { archiveNote } from "@/app/(app)/actions";
import { fmtDate } from "@/lib/format";
import { KIND_PATH, type Note, type Project, type Todo } from "@/lib/types";

// Note cards and the note form, shared by the Notebook page and each project's Notebook panel.

const icon = { viewBox: "0 0 24 24", width: 18, height: 18, fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const GearIcon = () => (
  <svg {...icon}><circle cx="12" cy="12" r="3.2" /><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.5-2.4 1a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.6 7.6 0 0 0 7 6.5l-2.4-1-2 3.5 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.5 2.4-1a7.6 7.6 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.6-1.5l2.4 1 2-3.5z" /></svg>
);
const ArchiveIcon = () => (
  <svg {...icon}><rect x="3" y="4" width="18" height="5" /><path d="M5 9v11h14V9" /><path d="M10 13h4" /></svg>
);

/** The note form. With `settingsOnly` the title and text are left out: those are typed straight onto the note. */
export function NoteFields({ note, projects, date, tags, settingsOnly, projectId }: {
  note?: Note; projects: Project[]; date: string; tags: string[]; settingsOnly?: boolean;
  /** For a new note started from a project's page: the project it is linked to. */
  projectId?: string;
}) {
  return (
    <div className="fgrid">
      {settingsOnly ? null : (
        <>
          <F label="Title" name="title" defaultValue={note?.title} required full />
          <F label="Body" name="body" type="textarea" defaultValue={note?.body} full rows={7} />
        </>
      )}
      <div className="field full">
        <span className="label">Tags</span>
        <input type="hidden" name="_tags" value="1" />
        <div className="row">
          {tags.map((tag) => <label key={tag} className="check"><input type="checkbox" name="tags" value={tag} defaultChecked={note?.tags.includes(tag)} />{tag}</label>)}
        </div>
        <input name="tags_extra" aria-label="Other tags, comma separated" placeholder="Other tags, comma separated" />
      </div>
      <F label="Date" name="noted_on" type="date" defaultValue={note?.noted_on ?? date} required />
      <ProjectPicker label="Linked project" blank="None" options={projectOptions(projects)} defaultValue={note?.project_id ?? projectId} />
      <div className="full"><LinksField defaultValue={note?.links} placeholder="Label (optional)" /></div>
      <div className="full"><ImageField name="image_url" label="Image" defaultValue={note?.image_url} folder="notes" /></div>
      <div className="field full">
        <label htmlFor={`todo-${note?.id ?? "new"}`}>Add a to-do from this note</label>
        <div className="quick">
          <div className="field wide"><input id={`todo-${note?.id ?? "new"}`} name="todo_title" placeholder="Goes onto the to-do list, linked to this note" /></div>
          <div className="field"><input type="date" name="todo_due" aria-label="To-do deadline" /></div>
          <Check label="Urgent" name="todo_urgent" />
        </div>
      </div>
    </div>
  );
}

/**
 * One note as a card: type straight onto it (pencil), archive it, or open its settings (gear).
 * `inProject` leaves out the project tag, for use on that project's own page.
 */
export function NoteCard({ note: n, projects, todos, tags, today: t, inProject }: { note: Note; projects: Project[]; todos: Todo[]; tags: string[]; today: string; inProject?: boolean }) {
  const project = inProject ? undefined : projects.find((p) => p.id === n.project_id);
  const linked = todos.filter((x) => x.note_id === n.id);
  return (
    <article className="note">
      {n.image_url ? <div className="art" style={{ backgroundImage: `url("${n.image_url}")` }} /> : null}
      <div className="body">
        <NoteEditor id={n.id} date={fmtDate(n.noted_on, "weekday")} title={n.title} body={n.body} html={n.body_html ?? null} actions={
          <>
            <form action={archiveNote}>
              <input type="hidden" name="id" value={n.id} /><input type="hidden" name="archived" value="true" />
              <button type="submit" className="iconbtn" aria-label={`Archive ${n.title}`} title="Archive"><ArchiveIcon /></button>
            </form>
            <Modal label={<GearIcon />} title="Note settings" className="iconbtn" ariaLabel={`Settings for ${n.title}: tags, date, project, links, image, to-do`}>
              <RowForm table="notes" id={n.id} what="this note"><NoteFields note={n} projects={projects} date={t} tags={tags} settingsOnly /></RowForm>
            </Modal>
          </>
        } />
        {n.links?.length ? <div className="row" style={{ gap: 6 }}>{n.links.map((l, i) => <a key={i} className="chip sky" href={l.url} target="_blank" rel="noreferrer">{l.label || new URL(l.url).hostname.replace(/^www\./, "")} ↗</a>)}</div> : null}
        {linked.length ? (
          <div className="list" style={{ marginTop: 4 }}>
            {linked.map((x) => <div key={x.id} className={`item${x.done ? " done" : ""}`} style={{ padding: "6px 0" }}><TodoCheck id={x.id} done={x.done} title={x.title} /><span className="rowtitle small">{x.title}</span></div>)}
          </div>
        ) : null}
        <div className="row" style={{ gap: 6 }}>
          {n.tags.map((x) => <Link key={x} className="chip" href={`/notebook?tag=${encodeURIComponent(x)}`}>{x}</Link>)}
          {project ? <Link className="chip leaf" href={KIND_PATH[project.kind]}>{project.title}</Link> : null}
        </div>
      </div>
    </article>
  );
}
