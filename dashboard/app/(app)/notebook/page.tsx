import Link from "next/link";
import { loadPrivacy } from "@/lib/privacy";
import { Card, Check, Empty, F, PageHead, projectOptions, RowForm, TodoItem } from "@/components/ui";
import { ImageField, LinksField, Modal, Submit, TodoCheck, ProjectPicker } from "@/components/client";
import { archiveNote, saveRow, syncNotebookNow } from "@/app/(app)/actions";
import { NoteEditor } from "@/components/NoteEditor";
import { getNotes, getProjects, getTodos, getTz } from "@/lib/data";
import { getGoogle, notebookDocUrl } from "@/lib/google";
import { fmtDate, today } from "@/lib/format";
import { KIND_PATH, NOTEBOOK, NOTE_TAGS, type Note, type Project, type Todo } from "@/lib/types";

const icon = { viewBox: "0 0 24 24", width: 18, height: 18, fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const GearIcon = () => (
  <svg {...icon}><circle cx="12" cy="12" r="3.2" /><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.5-2.4 1a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.6 7.6 0 0 0 7 6.5l-2.4-1-2 3.5 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.5 2.4-1a7.6 7.6 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.6-1.5l2.4 1 2-3.5z" /></svg>
);
const ArchiveIcon = () => (
  <svg {...icon}><rect x="3" y="4" width="18" height="5" /><path d="M5 9v11h14V9" /><path d="M10 13h4" /></svg>
);

/** The note form. With `settingsOnly` the title and text are left out: those are typed straight onto the note. */
function NoteFields({ note, projects, date, tags, settingsOnly }: { note?: Note; projects: Project[]; date: string; tags: string[]; settingsOnly?: boolean }) {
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
      <ProjectPicker label="Linked project" blank="None" options={projectOptions(projects)} defaultValue={note?.project_id} />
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

export default async function Notebook({ searchParams }: { searchParams: Promise<{ tag?: string }> }) {
  await loadPrivacy();
  const { tag } = await searchParams;
  const [notes, projects, todos, tz, google, docUrl] = await Promise.all([getNotes(), getProjects(), getTodos(), getTz(), getGoogle(), notebookDocUrl()]);
  const t = today(tz);
  const tags = [...new Set([...NOTE_TAGS, ...notes.flatMap((n) => n.tags)])];
  // Archived notes leave the cards and sit in a compact list at the bottom of the page.
  const current = notes.filter((n) => !n.archived), archived = notes.filter((n) => n.archived);
  const list = tag ? current.filter((n) => n.tags.includes(tag)) : current;
  const oldList = tag ? archived.filter((n) => n.tags.includes(tag)) : archived;
  // The Notebook's own to-do list: top-level creative ideas to research. The same to-dos show on the To-dos page.
  const byDeadline = (a: Todo, b: Todo) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || a.created_at.localeCompare(b.created_at);
  const mine = todos.filter((x) => !x.project_id && x.category === "notebook");
  const ideas = mine.filter((x) => !x.done).sort(byDeadline);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const ideasDone = mine.filter((x) => x.done && (x.done_at ?? "") >= weekAgo).sort((a, b) => (b.done_at ?? "").localeCompare(a.done_at ?? ""));
  return (
    <>
      <PageHead section="notebook" title="Notebook" sub={google
        ? "Every note is also written to a Google Doc, with a tab for each tag."
        : "Capture ideas here. Connect Google in Settings and they'll also be written to a Google Doc with a tab per tag."}>
        {docUrl ? <a className="btn ghost" href={docUrl} target="_blank" rel="noreferrer">Open Google Doc ↗</a> : null}
        {google ? <form action={syncNotebookNow}><Submit className="btn ghost">Sync doc</Submit></form> : null}
        <Modal label="+ Note" title="New note"><RowForm table="notes" submit="Save note"><NoteFields projects={projects} date={t} tags={tags} /></RowForm></Modal>
      </PageHead>

      <nav className="seg" aria-label="Filter by tag">
        <Link href="/notebook" aria-current={!tag}>All · {current.length}</Link>
        {tags.map((x) => <Link key={x} href={`/notebook?tag=${encodeURIComponent(x)}`} aria-current={tag === x}>{x} · {current.filter((n) => n.tags.includes(x)).length}</Link>)}
      </nav>

      <div className="notebook-layout">
        <aside className="todo-grid notebook-todos" aria-label="Notebook to-dos">
          <section className="col todo-col notebook">
            <div className="col-head"><span>To-dos<span className="col-note"> · Ideas to research</span></span><span>{ideas.length}</span></div>
            {ideas.map((x) => <div className="todo-card" key={x.id}><TodoItem todo={x} projects={projects} hideProject today={t} synced={!!google} /></div>)}
            {!ideas.length ? <span className="tiny muted">Nothing here yet. Jot down an idea to look into.</span> : null}
            <form action={saveRow} className="todo-add">
              <input type="hidden" name="_table" value="todos" />
              <input type="hidden" name="_bools" value="urgent" />
              <input type="hidden" name="project_id" value={NOTEBOOK} />
              <input name="title" required placeholder="+ Add an idea" aria-label="Add a to-do to the Notebook list" />
            </form>
            {ideasDone.length ? (
              <div className="todo-done" role="group" aria-label={`Completed in the last 7 days: ${ideasDone.length}`}>
                <span className="todo-done-head">Completed · last 7 days</span>
                {ideasDone.slice(0, 3).map((x) => <div className="todo-card" key={x.id}><TodoItem todo={x} projects={projects} hideProject today={t} synced={!!google} /></div>)}
                {ideasDone.length > 3 ? <Link className="tiny" href="/todos">{ideasDone.length - 3} more on the To-dos page</Link> : null}
              </div>
            ) : null}
            <p className="tiny muted" style={{ margin: 0 }}>This list also appears on the <Link href="/todos">To-dos page</Link> as the Notebook panel.</p>
          </section>
        </aside>
        <div className="notebook-notes">
      {list.length ? (
        <div className="notes">
          {list.map((n) => {
            const project = projects.find((p) => p.id === n.project_id);
            const linked = todos.filter((x) => x.note_id === n.id);
            return (
              <article className="note" key={n.id}>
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
          })}
        </div>
      ) : <Card><Empty>{tag ? `No notes tagged “${tag}” ${archived.length ? "outside the archive" : "yet"}.` : archived.length ? "Every note is archived. They are listed below." : "No notes yet. Start with “+ Note”."}</Empty></Card>}

          {oldList.length ? (
            <Card title={`Archive · ${oldList.length}`}>
              <div className="tablewrap">
                <table className="note-archive">
                  <tbody>
                    {oldList.map((n) => (
                      <tr key={n.id}>
                        <td className="muted" style={{ whiteSpace: "nowrap" }}>{fmtDate(n.noted_on)}</td>
                        <td>
                          <Modal label={<span className="rowtitle">{n.title}</span>} title="Edit note" className="rowbtn" ariaLabel={`Open ${n.title}`}>
                            <RowForm table="notes" id={n.id} what="this note"><NoteFields note={n} projects={projects} date={t} tags={tags} /></RowForm>
                          </Modal>
                          {n.tags.length ? <div className="tiny muted">{n.tags.join(" · ")}</div> : null}
                        </td>
                        <td className="num">
                          <form action={archiveNote}>
                            <input type="hidden" name="id" value={n.id} /><input type="hidden" name="archived" value="false" />
                            <button type="submit" className="linklike small" aria-label={`Restore ${n.title}`}>Restore</button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
