import Link from "next/link";
import { ClientPicker } from "./ClientPicker";
import { PersonalTabs } from "./PersonalTabs";
import { ActionForm, ColorField, Delete, ImageField, Modal, ProjectPicker, StageBoard, Submit, TodoCheck } from "./client";
import { deleteRow, saveRow, saveSection } from "@/app/(app)/actions";
import { db } from "@/lib/supabase/server";
import { getSection, getTodoBars } from "@/lib/data";
import { fmtDate, fmtTime, money, relDay } from "@/lib/format";
import { categoryLabel, GLOBAL_SECTION, KIND_LABEL, listValue, REMINDERS, TODO_LISTS, STAGES, stageLabel, type Client, type Event, type Kind, type Project, type Section, type Todo, firstStage, type Lead, isClientWork } from "@/lib/types";

/** Perceived brightness of a #rrggbb colour: true when white text reads better on it. */
function isDark(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 < 140;
}
/** Text that sits directly on the page (outside cards) turns light when the page background is dark. */
const ON_DARK = `.wrap{color:#fff;--muted:rgba(255,255,255,.8);--line:rgba(255,255,255,.2);--line-strong:rgba(255,255,255,.45)}`
  + `.wrap .seg a{background:rgba(255,255,255,.16);color:#fff}.wrap .seg a[aria-current="true"]{background:#fff;color:#041b21}`
  + `.wrap>.row>.btn.ghost,.wrap>section>.btn.ghost{color:#fff}.col{background:rgba(255,255,255,.88)}`;

/** Big page title, with the section's optional header and background images. */
export async function PageHead({ section, title, eyebrow, sub, facts, children, image }: {
  section: string; title: string; eyebrow?: string; sub?: React.ReactNode; children?: React.ReactNode; image?: string | null;
  /** Short labelled facts under the title, e.g. job number and dates. */
  facts?: [string, React.ReactNode][];
}) {
  const [s, shared] = await Promise.all([getSection(section), getSection(GLOBAL_SECTION)]);
  // A page uses its own background if it has one, otherwise the one shared by all pages.
  const own = !!(s?.background_url || s?.background_color);
  const bg = own ? s : shared;
  const bgUrl = bg?.background_url ?? null;
  // A background image gets a dark wash so cards stand out; a custom colour replaces the default mint.
  const color = bg?.background_color && /^#[0-9a-f]{6}$/i.test(bg.background_color) ? bg.background_color : null;
  const dark = !!bgUrl || (color ? isDark(color) : false);
  const css = [
    color ? `.shell{background-color:${color}}` : "",
    bgUrl ? `.shell{background-image:linear-gradient(rgba(4,27,33,.62),rgba(4,27,33,.62)),url("${bgUrl}")}` : "",
    dark ? ON_DARK : "",
  ].join("");
  return (
    <header className={`hero${image || s?.header_url ? " has-image" : ""}`} style={image || s?.header_url ? { backgroundImage: `url("${image || s?.header_url}")` } : undefined}>
      {css ? <style>{css}</style> : null}
      <div>
        {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
        <h1>{title}</h1>
        {sub ? <p className="hero-sub">{sub}</p> : null}
        {facts?.length ? (
          <dl className="hero-facts">
            {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        ) : null}
      </div>
      {children ? <div className="hero-actions">{children}</div> : null}
    </header>
  );
}

/** Appearance form for one page (or, with section = GLOBAL_SECTION, the background shared by every page). Used in Settings. */
export function AppearanceForm({ section, current }: { section: string; current: Section | null }) {
  const shared = section === GLOBAL_SECTION;
  const color = current?.background_color && /^#[0-9a-f]{6}$/i.test(current.background_color) ? current.background_color : null;
  return (
    <form action={saveSection} className="stack">
      <input type="hidden" name="key" value={section} />
      {shared ? null : <ImageField name="header_url" label="Header image (behind the page title)" defaultValue={current?.header_url} folder="sections" />}
      <ImageField name="background_url" label={shared ? "Background image (darkened so cards stand out)" : "This page's own background image"} defaultValue={current?.background_url} folder="sections" />
      <ColorField name="background_color" label={shared ? "Background color" : "This page's own background color"} defaultValue={color} mintLabel={shared ? "Mint (default)" : "None (use the shared background)"} />
      {shared ? null : <p className="tiny muted">Leave the image and color empty to use the background shared by all pages.</p>}
      <div className="form-foot"><span /><Submit>Save</Submit></div>
    </form>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Card({ title, tone = "", more, actions, children, className = "" }: {
  title?: string; tone?: string; more?: string; actions?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <section className={`card ${tone} ${className}`}>
      {title ? (
        <div className="card-head">
          <h2 className="card-title">{title}</h2>
          <div className="row">
            {actions}
            {more ? <a className="more" href={more} aria-label={`Open ${title}`}>›</a> : null}
          </div>
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** Form that creates or edits one row of a table through the generic save action. */
export function RowForm({ table, id, bools, hidden, children, submit = "Save", what, noDelete }: {
  table: string; id?: string; bools?: string[]; hidden?: Record<string, string>; children: React.ReactNode; submit?: string; what?: string; noDelete?: boolean;
}) {
  return (
    <ActionForm action={saveRow} className="stack">
      <input type="hidden" name="_table" value={table} />
      {id ? <input type="hidden" name="_id" value={id} /> : null}
      {bools ? <input type="hidden" name="_bools" value={bools.join(",")} /> : null}
      {Object.entries(hidden ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <div className="form-foot">
        {id && !noDelete ? <Delete action={deleteRow} what={what} /> : <span />}
        <Submit>{submit}</Submit>
      </div>
    </ActionForm>
  );
}

let uid = 0;
export function F({ label, name, type = "text", defaultValue, full, required, placeholder, step, options, blank, rows, min, max }: {
  label: string; name: string; type?: string; defaultValue?: string | number | null; full?: boolean; required?: boolean; placeholder?: string;
  step?: string; options?: { value: string; label: string; group?: string }[]; blank?: string; rows?: number; min?: number; max?: number;
}) {
  const id = `f${++uid}-${name}`;
  const v = defaultValue ?? "";
  const groups = options ? [...new Set(options.map((o) => o.group))] : [];
  return (
    <div className={`field${full ? " full" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {options ? (
        <select id={id} name={name} defaultValue={String(v)} required={required}>
          {blank !== undefined ? <option value="">{blank}</option> : null}
          {groups.map((g) => {
            const opts = options.filter((o) => o.group === g).map((o) => <option key={o.value} value={o.value}>{o.label}</option>);
            return g ? <optgroup key={g} label={g}>{opts}</optgroup> : opts;
          })}
        </select>
      ) : type === "textarea" ? (
        <textarea id={id} name={name} defaultValue={String(v)} required={required} placeholder={placeholder} rows={rows} />
      ) : (
        <input id={id} name={name} type={type} defaultValue={type === "time" ? String(v).slice(0, 5) : String(v)} required={required}
          placeholder={placeholder} step={step ?? (type === "number" ? "any" : undefined)} min={min} max={max} inputMode={type === "number" ? "decimal" : undefined} />
      )}
    </div>
  );
}
export function Check({ label, name, defaultChecked }: { label: string; name: string; defaultChecked?: boolean }) {
  return <label className="check"><input type="checkbox" name={name} defaultChecked={defaultChecked} />{label}</label>;
}

export const projectOptions = (projects: Project[]) =>
  projects.map((p) => ({ value: p.id, label: p.title, group: KIND_LABEL[p.kind] }));

/** Chip colour for a project tag, by the kind of project: Branded sky blue, Documentary green, Narrative dark. */
export const KIND_CHIP: Record<Kind, string> = { client: "branded", documentary: "leaf", narrative: "dusk", architecture: "arch", venture: "violet" };

/** Project choices for a to-do: Operations and Personal first, then the projects. */
export const todoProjectOptions = (projects: Project[]) => [...Object.entries(TODO_LISTS).map(([value, l]) => ({ value, label: l.label })), ...projectOptions(projects)];

// ---------------- To-dos ----------------
export async function TodoFields({ todo, projects }: { todo?: Todo; projects: Project[] }) {
  // The bar this to-do already has on a timeline, if any.
  const bar = todo ? (await getTodoBars()).get(todo.id) : undefined;
  const start = bar?.start_date ?? "";
  const end = bar?.end_date ?? todo?.due_date ?? "";
  return (
    <div className="fgrid">
      <F label="To-do" name="title" defaultValue={todo?.title} required full />
      <ProjectPicker options={todoProjectOptions(projects)} defaultValue={listValue(todo?.category) ?? todo?.project_id} />
      <F label="Deadline" name="due_date" type="date" defaultValue={todo?.due_date} />
      <F label="Time (optional)" name="due_time" type="time" defaultValue={todo?.due_time} />
      <F label="Reminder" name="remind_minutes" options={REMINDERS} blank="No reminder" defaultValue={todo?.remind_minutes} />
      <F label="Notes" name="notes" type="textarea" defaultValue={todo?.notes} full rows={3} />
      <Check label="Urgent" name="urgent" defaultChecked={todo?.urgent} />
      <fieldset className="full tl-fields">
        <legend>Timeline</legend>
        <input type="hidden" name="tl_present" value="1" />
        <Check label="Show as a task on the Gantt chart" name="tl_on" defaultChecked={!!bar} />
        <div className="fgrid">
          <F label="Starts" name="tl_start" type="date" defaultValue={start} />
          <F label="Ends" name="tl_end" type="date" defaultValue={end} />
          <F label="Phase (optional)" name="tl_phase" defaultValue={bar?.group_name} full placeholder="e.g. Prep, Post, Finance" />
        </div>
        <span className="tiny muted">The bar goes on the timeline of this to-do’s project, or on the Ops timeline for Operations to-dos. Leave the dates empty to use today through the deadline.</span>
      </fieldset>
    </div>
  );
}

export function TodoItem({ todo, projects, today, synced, hideProject }: { todo: Todo; projects: Project[]; today: string; synced?: boolean; hideProject?: boolean }) {
  const project = projects.find((p) => p.id === todo.project_id);
  const late = !todo.done && todo.due_date && todo.due_date < today;
  return (
    <div className={`item${todo.done ? " done" : ""}`}>
      <TodoCheck id={todo.id} done={todo.done} title={todo.title} />
      <div className="grow">
        <Modal label={<span className="rowtitle">{todo.title}</span>} title="Edit to-do" className="rowbtn" ariaLabel={`Edit ${todo.title}`}>
          <RowForm table="todos" id={todo.id} bools={["urgent"]} what="this to-do"><TodoFields todo={todo} projects={projects} /></RowForm>
        </Modal>
        <div className="meta">
          {todo.urgent && !todo.done ? <span className="chip urgent">Urgent</span> : null}
          {todo.due_date ? <span className={`chip${late ? " late" : ""}`}>{late ? "Overdue · " : ""}{relDay(todo.due_date, today)}{todo.due_time ? ` ${fmtTime(todo.due_time)}` : ""}</span> : null}
          {hideProject ? null : project
            ? <Link href={`/projects/${project.id}`} className={`chip ${KIND_CHIP[project.kind]}`} title={`${KIND_LABEL[project.kind]} project: open its page`}>{project.title}</Link>
            : todo.category ? <span className={`chip ${todo.category === "personal" ? "teal" : todo.category === "newbiz" ? "sun" : "outline"}`}>{categoryLabel(todo.category)}</span> : null}
          {todo.remind_minutes != null ? <span title="Reminder set">⏰ {REMINDERS.find((r) => r.value === String(todo.remind_minutes))?.label ?? `${todo.remind_minutes} min before`}</span> : null}
          {synced && todo.gcal_event_id ? <span title="On Google Calendar">▣ Calendar</span> : null}
          {todo.source === "agent" ? <span title="Added by the AI assistant">✦ AI</span> : null}
        </div>
      </div>
    </div>
  );
}

// ---------------- Events ----------------
export function EventFields({ event, projects, date }: { event?: Event; projects: Project[]; date?: string }) {
  return (
    <div className="fgrid">
      <F label="Title" name="title" defaultValue={event?.title} required full />
      <F label="Date" name="date" type="date" defaultValue={event?.date ?? date} required />
      <F label="Last day (multi-day)" name="end_date" type="date" defaultValue={event?.end_date} />
      <F label="Starts (blank = all day)" name="start_time" type="time" defaultValue={event?.start_time} />
      <F label="Ends" name="end_time" type="time" defaultValue={event?.end_time} />
      <F label="Location" name="location" defaultValue={event?.location} />
      <ProjectPicker options={projectOptions(projects)} defaultValue={event?.project_id} />
      <F label="Notes" name="notes" type="textarea" defaultValue={event?.notes} full rows={3} />
    </div>
  );
}
export const eventWhen = (e: Event) =>
  e.start_time ? `${fmtTime(e.start_time)}${e.end_time ? `–${fmtTime(e.end_time)}` : ""}` : e.end_date ? `Through ${fmtDate(e.end_date)}` : "All day";

// ---------------- Projects ----------------
const MONEY_LABEL: Record<Kind, [string, string]> = {
  client: ["Budget", "Estimated hard costs"],
  documentary: ["Expected revenue to Paragraph", "Estimated hard costs"],
  narrative: ["Expected revenue to Paragraph", "Estimated hard costs"],
  architecture: ["Budget", "Hard costs"],
  venture: ["Expected revenue to Paragraph", "Estimated costs"],
};

export function ProjectFields({ kind, project, clients, stage }: { kind: Kind; project?: Project; clients: Client[]; stage?: string }) {
  const [budget, costs] = MONEY_LABEL[kind];
  return (
    <div className="fgrid">
      <PersonalTabs defaultPersonal={!!project?.personal} />
      <F label="Title" name="title" defaultValue={project?.title} required full={!isClientWork(kind)} />
      {isClientWork(kind) ? <div className="work-only"><ClientPicker clients={clients} defaultValue={project?.client_id} /></div> : null}
      <F label="Stage" name="stage" options={STAGES[kind]} defaultValue={project?.stage ?? stage ?? firstStage(kind)} required />
      {kind === "client" ? <F label="Our role" name="our_role" options={ROLE_OPTIONS} blank="Not decided yet" defaultValue={project?.our_role} /> : null}
      {kind === "client" ? <F label="Workback sheet (Google Sheets or Excel link in Drive; the timeline follows it)" name="workback_url" type="url" defaultValue={project?.workback_url} placeholder="https://docs.google.com/spreadsheets/d/…" full /> : null}
      {/* Money fields: always for Branded; for documentary and ventures only under Edit project; never for narrative.
          Architecture projects are investments, not client work: they carry one figure, the estimated budget. */}
      {kind === "architecture" ? (
        project ? <F label="Estimated budget" name="budget" type="number" defaultValue={project.budget} placeholder="0" /> : null
      ) : kind === "client" || (project && kind !== "narrative") ? (
        <>
          <F label="Money expected by" name="expected_on" type="date" defaultValue={project?.expected_on} />
          <F label={budget} name="budget" type="number" defaultValue={project?.budget} placeholder="0" />
          <F label={costs} name="hard_costs" type="number" defaultValue={project?.hard_costs} placeholder="0" />
          <F label="Invoiced so far" name="invoiced" type="number" defaultValue={project?.invoiced} placeholder="0" />
          <F label="Odds of landing, % (if not booked)" name="probability" type="number" min={0} max={100} defaultValue={project?.probability} placeholder="e.g. 50" />
        </>
      ) : null}
      <F label={isClientWork(kind) ? "Brief" : "Logline"} name="logline" type="textarea" defaultValue={project?.logline} full rows={2} />
      <div className="full"><ImageField name="image_url" label={isClientWork(kind) ? "Thumbnail" : "Key art / thumbnail"} defaultValue={project?.image_url} folder="projects" /></div>
      {project ? (
        <>
          <F label="Job name" name="job_name" defaultValue={project.job_name} placeholder={project.title} />
          <div className="work-only"><F label="Job number" name="job_number" defaultValue={project.job_number} placeholder="e.g. LC.2601" /></div>
          <F label="Start date (blank: first date on the timeline)" name="start_on" type="date" defaultValue={project.start_on} />
          <F label="Completion date (blank: last date on the timeline)" name="finish_on" type="date" defaultValue={project.finish_on} />
        </>
      ) : null}
      <F label="Notes" name="notes" type="textarea" defaultValue={project?.notes} full rows={3} />
      {project ? <Check label="Archive (hide from boards)" name="archived" defaultChecked={project.archived} /> : null}
      {project ? <Check label="Cancelled (stopped before it was finished; moves to the Cancelled list)" name="cancelled" defaultChecked={!!project.cancelled} /> : null}
    </div>
  );
}

/** The project's key info as contracted: the fields behind the panel at the top of its page. */
export function JobFields({ project, clients }: { project: Project; clients: Client[] }) {
  return (
    <div className="fgrid">
      {isClientWork(project.kind) && !project.personal ? <ClientPicker clients={clients} defaultValue={project.client_id} /> : null}
      <F label="Job name" name="job_name" defaultValue={project.job_name} placeholder={project.title} />
      {project.personal ? null : <F label="Job number" name="job_number" defaultValue={project.job_number} placeholder="e.g. LC.2601" />}
      <F label="Start date" name="start_on" type="date" defaultValue={project.start_on} />
      <F label="Finish date" name="finish_on" type="date" defaultValue={project.finish_on} />
      <F label="Budget" name="budget" type="number" defaultValue={project.budget} placeholder="0" />
    </div>
  );
}

/** Branded projects: who is doing what. Decides the Production and Post milestones. */
export const ROLE_OPTIONS = [
  { value: "producing", label: "Paragraph is producing" },
  { value: "directing", label: "jG is directing only" },
];

/** "We got it": move a New Biz lead's money to Finance's not-yet-invoiced list, optionally starting a project for it. */
export function LeadToInvoice({ lead, projects, action }: { lead: Lead; projects: Project[]; action: (f: FormData) => void }) {
  return (
    <form action={action} className="stack lead-move">
      <input type="hidden" name="lead_id" value={lead.id} />
      <p className="small muted">Landed it? This lists the money under <strong>Current projects, not yet invoiced</strong> in Finance, where it counts as confirmed, and marks the lead as won. With two payment dates the amount is split in half, one line for each.</p>
      <div className="fgrid">
        <F label="What it's for" name="label" defaultValue={[lead.company, lead.name].filter(Boolean).join(" · ")} required full />
        <F label="Amount" name="amount" type="number" min={0} defaultValue={lead.est_value} required />
        <F label="Payment one, expected by" name="expected_on" type="date" defaultValue={lead.paid_on ?? lead.paid_on_2 ?? lead.project_end} required />
        <F label="Payment two, expected by (optional)" name="expected_on_2" type="date" defaultValue={lead.paid_on ? lead.paid_on_2 : null} />
        <ProjectPicker options={projectOptions(projects)} defaultValue="__new" newName={lead.name} newKind="client" />
      </div>
      <div className="form-foot"><span /><Submit>Move to Not yet invoiced</Submit></div>
    </form>
  );
}

export function NewProject({ kind, clients, label = "Add project" }: { kind: Kind; clients: Client[]; label?: string }) {
  return (
    <Modal label={label} title={`New ${KIND_LABEL[kind].toLowerCase()} project`}>
      <RowForm table="projects" hidden={{ kind }} submit="Add project"><ProjectFields kind={kind} clients={clients} /></RowForm>
    </Modal>
  );
}

export function ProjectCard({ project, clients, todos, list }: { project: Project; clients: Client[]; todos: Todo[]; list?: boolean }) {
  const client = clients.find((c) => c.id === project.client_id);
  const open = todos.filter((t) => t.project_id === project.id && !t.done).length;
  return (
    <div className="pcard-wrap" data-project={project.id} data-kind={project.kind} data-stage-now={project.stage} data-title={project.title}>
      <Link className={`pcard${list ? " listed" : ""}`} href={`/projects/${project.id}`} aria-label={`Open ${project.title}`} draggable={false}>
        {/* List view: no artwork block; a small thumbnail only when the project has key art. */}
        {list
          ? (project.image_url ? <span className="thumb" style={{ backgroundImage: `url("${project.image_url}")` }} /> : null)
          : <span className="art" style={project.image_url ? { backgroundImage: `url("${project.image_url}")` } : undefined}>{project.image_url ? "" : project.title.slice(0, 1)}</span>}
        <span className="body">
          {client ? <span className="eyebrow">{client.name}</span> : null}
          <span className="title">{project.title}</span>
          {project.logline ? <span className="logline">{project.logline}</span> : null}
          <span className="row" style={{ gap: 6 }}>
            {project.budget != null ? <span className="chip">{money(project.budget, { compact: true })}</span> : null}
            {project.hard_costs != null ? <span className="chip" title="Estimated hard costs">− {money(project.hard_costs, { compact: true })}</span> : null}
            {open ? <span className="chip sun">{open} to-do{open === 1 ? "" : "s"}</span> : null}
          </span>
        </span>
      </Link>
    </div>
  );
}

export function Board({ kind, stages, projects, clients, todos, list }: { kind: Kind; stages: { value: string; label: string; sub?: string; short?: string }[]; projects: Project[]; clients: Client[]; todos: Todo[]; list?: boolean }) {
  return (
    <StageBoard kind={kind} className={`board${list ? " listed" : ""}`} style={{ gridAutoColumns: `minmax(${stages.length > 4 ? 190 : 230}px, ${stages.length <= 2 && !list ? "420px" : "1fr"})` }}>
      {stages.map((s) => {
        const items = projects.filter((p) => p.kind === kind && p.stage === s.value);
        return (
          <div className={`col${s.sub ? " col-sub" : ""}`} key={s.value} data-stage={s.value} data-stage-label={s.label}>
            <div className="col-head"><span>{s.sub ? <small className="col-over">{s.sub}</small> : null}{s.short ?? s.label}</span><span>{items.length}</span></div>
            {items.map((p) => <ProjectCard key={p.id} project={p} clients={clients} todos={todos} list={list} />)}
            {!items.length ? <span className="tiny muted">Nothing here yet.</span> : null}
          </div>
        );
      })}
    </StageBoard>
  );
}
export { stageLabel };

/** The bottom of a section page: completed projects as tiles, then cancelled ones as a list. */
export async function DoneProjects({ kind, clients }: { kind: Kind; clients: Client[] }) {
  const supabase = await db();
  const { data } = await supabase.from("projects").select("*").eq("kind", kind).eq("archived", true).order("closed_at", { ascending: false, nullsFirst: false });
  const all = (data ?? []) as Project[];
  const completed = all.filter((p) => !p.cancelled), cancelled = all.filter((p) => p.cancelled);
  const when = (p: Project) => (p.closed_at ? new Date(p.closed_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" }) : "");
  return (
    <>
      <Card title={`Completed · ${completed.length}`} className="done-card">
        {completed.length ? (
          <div className="done-grid">
            {completed.map((p) => (
              <div key={p.id} className="done-tile">
                <ProjectCard project={p} clients={clients} todos={[]} />
                {p.closed_at ? <span className="tiny muted">Completed {when(p)}</span> : null}
              </div>
            ))}
          </div>
        ) : <Empty>Projects you mark Completed show up here.</Empty>}
      </Card>
      <Card title={`Cancelled · ${cancelled.length}`} className="done-card">
        {cancelled.length ? (
          <div className="tablewrap"><table>
            <thead><tr><th>Project</th>{isClientWork(kind) ? <th>Client</th> : null}<th>Stopped at</th><th>Cancelled</th></tr></thead>
            <tbody>
              {cancelled.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/projects/${p.id}`}>{p.title}</Link></td>
                  {isClientWork(kind) ? <td>{clients.find((c) => c.id === p.client_id)?.name ?? "—"}</td> : null}
                  <td>{stageLabel(kind, p.stage)}</td>
                  <td className="muted">{when(p) || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <Empty>To cancel a project, open it, choose Edit project and tick Cancelled.</Empty>}
      </Card>
    </>
  );
}
