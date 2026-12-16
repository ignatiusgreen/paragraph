import Link from "next/link";
import { loadPrivacy } from "@/lib/privacy";
import { Card, Check, Empty, F, PageHead, projectOptions, RowForm, TodoItem } from "@/components/ui";
import { ImageField, LinksField, Modal, Submit, TodoCheck, ProjectPicker } from "@/components/client";
import { archiveNote, saveRow, syncNotebookNow } from "@/app/(app)/actions";
import { NoteCard, NoteFields } from "@/components/notes";
import { getNotes, getProjects, getTodos, getTz } from "@/lib/data";
import { getGoogle, notebookDocUrl } from "@/lib/google";
import { fmtDate, today } from "@/lib/format";
import { KIND_PATH, NOTEBOOK, NOTE_TAGS, type Note, type Project, type Todo } from "@/lib/types";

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
      <PageHead section="notebook" title="Notebook" sub={google ? undefined : "Capture ideas here. Connect Google in Settings and they'll also be written to a Google Doc with a tab per tag."}>
        {docUrl ? <a className="btn ghost" href={docUrl} target="_blank" rel="noreferrer">Open Google Doc ↗</a> : null}
        {google ? <form action={syncNotebookNow}><Submit className="btn ghost">Sync doc</Submit></form> : null}
        <Modal label="+ Note" title="New note"><RowForm table="notes" submit="Save note"><NoteFields projects={projects} date={t} tags={tags} /></RowForm></Modal>
      </PageHead>

      <nav className="seg" aria-label="Filter by tag">
        <Link href="/notebook" aria-current={!tag}>All · {current.length}</Link>
        {tags.map((x) => <Link key={x} href={`/notebook?tag=${encodeURIComponent(x)}`} aria-current={tag === x}>{x} · {current.filter((n) => n.tags.includes(x)).length}</Link>)}
      </nav>

      <div className="notebook-layout">
        <aside className="todo-grid notebook-todos" aria-label="Notebook to-dos and archive">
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
          {oldList.length ? (
            <section className="note-archive" aria-label={`Archived notes: ${oldList.length}`}>
              <h2 className="note-archive-head">Archive · {oldList.length}</h2>
              <ul>
                {oldList.map((n) => (
                  <li key={n.id}>
                    <div className="grow">
                      <Modal label={<span className="rowtitle">{n.title}</span>} title="Edit note" className="rowbtn" ariaLabel={`Open ${n.title}`}>
                        <RowForm table="notes" id={n.id} what="this note"><NoteFields note={n} projects={projects} date={t} tags={tags} /></RowForm>
                      </Modal>
                      <div className="tiny muted">{[fmtDate(n.noted_on), ...n.tags].join(" · ")}</div>
                    </div>
                    <form action={archiveNote}>
                      <input type="hidden" name="id" value={n.id} /><input type="hidden" name="archived" value="false" />
                      <button type="submit" className="linklike tiny" aria-label={`Restore ${n.title}`}>Restore</button>
                    </form>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
        <div className="notebook-notes">
      {list.length ? (
        <div className="notes">
          {list.map((n) => <NoteCard key={n.id} note={n} projects={projects} todos={todos} tags={tags} today={t} />)}
        </div>
      ) : <Card><Empty>{tag ? `No notes tagged “${tag}” ${archived.length ? "outside the archive" : "yet"}.` : archived.length ? "Every note is archived. They are listed on the left." : "No notes yet. Start with “+ Note”."}</Empty></Card>}

        </div>
      </div>
    </>
  );
}
